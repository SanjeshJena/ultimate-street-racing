// Wires Socket.IO events to the room and race managers. Only depends on the small subset of the Socket.IO API used here,
// so the same code is exercised by the in-memory tests and by the real server.
import { GameError, fail } from './errors.js';
import { Race } from './raceManager.js';
import { sanitizeName, validateVehicle, validateSettings, validateState, createLimiter } from './validation.js';

const DEFAULT_VEHICLE = { id: 'vega', config: {} };

export function registerSocketHandlers(io, { config, rooms, now = Date.now, log = () => {} }) {
  const races = new Map();            // room code -> Race
  const createLog = new Map();        // ip -> [timestamps] (room creation rate limit)

  const toRoom = (code, event, payload, opts = {}) => (opts.volatile ? io.to(code).volatile.emit(event, payload) : io.to(code).emit(event, payload));
  const broadcastRoom = (room) => toRoom(room.code, 'room:update', rooms.snapshot(room));

  // ---- room manager events -> broadcasts / race bookkeeping
  rooms.on('changed', (room) => broadcastRoom(room));
  rooms.on('deleted', (code) => { races.get(code)?.stop(); races.delete(code); });
  rooms.on('removed', ({ room, player, reason }) => {
    const race = races.get(room.code);
    if (race) race.playerGone(player.id, reason === 'kicked' ? 'left' : reason === 'timeout' ? 'dnf' : 'left');
    if (reason === 'kicked' && player.socketId) io.to(player.socketId).emit('room:kicked', { code: room.code });
    if (reason === 'kicked' && player.socketId) io.sockets?.sockets?.get?.(player.socketId)?.leave(room.code);
  });

  io.on('connection', (socket) => {
    const ip = String(socket.handshake?.headers?.['x-forwarded-for'] || socket.handshake?.address || 'unknown').split(',')[0].trim();
    const general = createLimiter({ rate: 40, burst: 80 }, now);
    let lastStateAt = 0;

    /** Registers an event with error handling, a request rate limit and an optional acknowledgement. */
    const on = (event, fn) => socket.on(event, async (payload, cb) => {
      if (typeof payload === 'function') { cb = payload; payload = undefined; }
      const reply = (res) => { if (typeof cb === 'function') { try { cb(res); } catch { /* client went away */ } } };
      try {
        if (!general()) throw fail('RATE_LIMITED');
        const out = await fn(payload ?? {});
        reply({ ok: true, ...(out || {}) });
      } catch (err) {
        if (err instanceof GameError) reply({ ok: false, error: { code: err.code, message: err.message } });
        else { log('error', `handler ${event} failed:`, err); reply({ ok: false, error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server.' } }); }
      }
    });

    const session = (room, player) => ({ code: room.code, playerId: player.id, token: player.token, room: rooms.snapshot(room) });
    const vehicleOf = (raw) => validateVehicle(raw) || DEFAULT_VEHICLE;

    on('room:create', (p) => {
      const t = now();
      const recent = (createLog.get(ip) || []).filter((x) => t - x < config.createWindowMs);
      if (recent.length >= config.createLimitPerWindow) throw fail('RATE_LIMITED');
      recent.push(t); createLog.set(ip, recent);
      const { room, player } = rooms.createRoom({ socketId: socket.id, name: sanitizeName(p.name), vehicle: vehicleOf(p.vehicle) });
      socket.join(room.code);
      return session(room, player);
    });

    on('room:join', (p) => {
      const { room, player } = rooms.joinRoom({ code: p.code, socketId: socket.id, name: sanitizeName(p.name), vehicle: vehicleOf(p.vehicle) });
      socket.join(room.code);
      return session(room, player);
    });

    on('room:rejoin', (p) => {
      const { room, player } = rooms.rejoin({ code: p.code, token: p.token, socketId: socket.id });
      socket.join(room.code);
      races.get(room.code)?.playerReconnected(player.id);
      const race = races.get(room.code);
      return { ...session(room, player), race: race && race.phase !== 'idle' ? { raceId: race.raceId, phase: race.phase, elapsed: race.elapsed(), map: race.map.id, time: race.time, laps: race.laps, grid: Object.fromEntries([...race.entries.values()].map((e) => [e.id, e.slot])), checkpoints: race.cpS.length, me: race.entries.get(player.id) ? { epoch: race.entries.get(player.id).epoch, status: race.entries.get(player.id).status } : null } : null, results: room.results };
    });

    on('room:leave', () => {
      const link = rooms.bySocket.get(socket.id);
      if (!link) return {};
      const code = link.code;
      rooms.leave(socket.id, 'left');
      socket.leave(code);
      return {};
    });

    on('room:ready', (p) => { rooms.setReady(socket.id, p.ready); return {}; });

    on('room:vehicle', (p) => {
      const v = validateVehicle(p.vehicle);
      if (!v) throw fail('BAD_REQUEST');
      rooms.setVehicle(socket.id, v);
      return {};
    });

    on('room:settings', (p) => {
      const { room } = rooms.context(socket.id);
      const next = validateSettings(p, room.settings);
      if (!next) throw fail('BAD_REQUEST');
      rooms.setSettings(socket.id, next);
      return {};
    });

    on('room:kick', (p) => { rooms.kick(socket.id, p.playerId); return {}; });

    on('room:lobby', () => { rooms.backToLobby(socket.id); races.delete(rooms.context(socket.id).room.code); return {}; });

    on('race:start', () => {
      const { room, player } = rooms.context(socket.id);
      if (room.hostId !== player.id) throw fail('NOT_HOST');
      const check = rooms.canStart(room);
      if (!check.ok) { const e = new GameError(check.code, check.reason); throw e; }
      for (const p of room.players.values()) p.ready = false;   // lobby state is reset for the next time
      const race = new Race({ room, config, now, emit: (ev, payload, opts) => toRoom(room.code, ev, payload, opts), onEnd: () => broadcastRoom(room), onPhase: () => broadcastRoom(room) });
      races.set(room.code, race);
      race.start();
      broadcastRoom(room);
      return {};
    });

    on('race:respawn', () => {
      const { room, player } = rooms.context(socket.id);
      const pose = races.get(room.code)?.respawn(player.id);
      if (!pose) throw fail('BAD_STATE');
      return { pose };
    });

    on('net:ping', () => ({ t: now() }));

    // Position updates: no acknowledgement, strict rate limit, silently dropped when invalid.
    socket.on('race:state', (payload) => {
      const t = now();
      if (t - lastStateAt < config.minStateIntervalMs) return;
      lastStateAt = t;
      const link = rooms.bySocket.get(socket.id);
      if (!link) return;
      const race = races.get(link.code);
      if (!race) return;
      const s = validateState(payload);
      if (s) race.handleState(link.playerId, s);
    });

    socket.on('disconnect', () => {
      const res = rooms.markDisconnected(socket.id);
      if (res) races.get(res.room.code)?.playerDisconnected(res.player.id);
    });
  });

  return { races, rooms };
}
