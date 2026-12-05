// Server-authoritative room membership: create, join, leave, ready, host, kick, reconnect, cleanup.
import { EventEmitter } from 'node:events';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, sanitizeRoomCode, defaultSettings } from './validation.js';
import { createPlayer, publicPlayer } from './playerManager.js';
import { fail } from './errors.js';

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Events: 'changed' (room), 'deleted' (code), 'removed' ({room, player, reason}). */
export class RoomManager extends EventEmitter {
  constructor({ config, now = Date.now, randomChar = () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)] }) {
    super();
    this.config = config; this.now = now; this.randomChar = randomChar;
    this.rooms = new Map();          // code -> room
    this.bySocket = new Map();       // socketId -> { code, playerId }
  }

  get roomCount() { return this.rooms.size; }
  get playerCount() { let n = 0; for (const r of this.rooms.values()) n += r.players.size; return n; }

  generateCode() {
    for (let attempt = 0; attempt < 50; attempt++) {
      let c = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) c += this.randomChar();
      if (!this.rooms.has(c)) return c;
    }
    throw fail('SERVER_BUSY');
  }

  // ------------------------------------------------------------------ lookup
  getRoom(code) { return this.rooms.get(code) || null; }
  /** The room + player for a socket, or throws NOT_IN_ROOM. */
  context(socketId) {
    const link = this.bySocket.get(socketId);
    const room = link && this.rooms.get(link.code);
    const player = room && room.players.get(link.playerId);
    if (!room || !player) throw fail('NOT_IN_ROOM');
    return { room, player };
  }
  isInRoom(socketId) { return this.bySocket.has(socketId); }
  touch(room) { room.lastActivity = this.now(); }

  // ------------------------------------------------------------------ create / join / rejoin
  createRoom({ socketId, name, vehicle }) {
    if (this.bySocket.has(socketId)) throw fail('ALREADY_IN_ROOM');
    if (this.rooms.size >= this.config.maxRooms) throw fail('SERVER_BUSY');
    const player = createPlayer({ name, vehicle, socketId, now: this.now() });
    const room = {
      code: this.generateCode(), hostId: player.id, status: 'lobby', settings: defaultSettings(),
      players: new Map([[player.id, player]]), createdAt: this.now(), lastActivity: this.now(), race: null, results: null,
    };
    this.rooms.set(room.code, room);
    this.bySocket.set(socketId, { code: room.code, playerId: player.id });
    this.emit('changed', room);
    return { room, player };
  }

  joinRoom({ code: rawCode, socketId, name, vehicle }) {
    const code = sanitizeRoomCode(rawCode);
    if (!code) throw fail('INVALID_CODE');
    if (this.bySocket.has(socketId)) throw fail('ALREADY_IN_ROOM');
    const room = this.rooms.get(code);
    if (!room) throw fail('ROOM_NOT_FOUND');
    if (room.status !== 'lobby') throw fail('RACE_IN_PROGRESS');
    if (room.players.size >= this.config.maxPlayers) throw fail('ROOM_FULL');
    const player = createPlayer({ name, vehicle, socketId, now: this.now() });
    room.players.set(player.id, player);
    this.bySocket.set(socketId, { code, playerId: player.id });
    this.touch(room);
    this.emit('changed', room);
    return { room, player };
  }

  /** Reconnect with the secret token after a dropped connection (works during a race too). */
  rejoin({ code: rawCode, token, socketId }) {
    const code = sanitizeRoomCode(rawCode);
    if (!code) throw fail('INVALID_CODE');
    const room = this.rooms.get(code);
    if (!room) throw fail('ROOM_NOT_FOUND');
    if (typeof token !== 'string' || token.length > 64) throw fail('BAD_SESSION');
    const player = [...room.players.values()].find((p) => safeEqual(p.token, token));
    if (!player) throw fail('BAD_SESSION');
    if (player.socketId && player.socketId !== socketId) this.bySocket.delete(player.socketId); // old (dead) socket
    clearTimeout(player.graceTimer); player.graceTimer = null;
    player.socketId = socketId; player.connected = true; player.disconnectedAt = 0;
    this.bySocket.set(socketId, { code, playerId: player.id });
    this.touch(room);
    this.emit('changed', room);
    return { room, player };
  }

  // ------------------------------------------------------------------ leave / disconnect
  /** The player leaves on purpose (or is kicked): removed immediately. */
  leave(socketId, reason = 'left') {
    const link = this.bySocket.get(socketId);
    if (!link) return null;
    const room = this.rooms.get(link.code), player = room?.players.get(link.playerId);
    this.bySocket.delete(socketId);
    if (!room || !player) return null;
    return this.#remove(room, player, reason);
  }

  removePlayer(room, player, reason) {
    if (player.socketId) this.bySocket.delete(player.socketId);
    return this.#remove(room, player, reason);
  }

  #remove(room, player, reason) {
    clearTimeout(player.graceTimer); player.graceTimer = null;
    room.players.delete(player.id);
    this.emit('removed', { room, player, reason });
    if (room.players.size === 0) { this.#delete(room); return { room, player, deleted: true }; }
    if (room.hostId === player.id) this.reassignHost(room);
    this.touch(room);
    this.emit('changed', room);
    return { room, player, deleted: false };
  }

  #delete(room) {
    for (const p of room.players.values()) clearTimeout(p.graceTimer);
    this.rooms.delete(room.code);
    this.emit('deleted', room.code);
  }

  /** The socket dropped. The player keeps their slot for `reconnectGraceMs`, then is removed. */
  markDisconnected(socketId) {
    const link = this.bySocket.get(socketId);
    if (!link) return null;
    const room = this.rooms.get(link.code), player = room?.players.get(link.playerId);
    this.bySocket.delete(socketId);
    if (!room || !player || player.socketId !== socketId) return null;
    player.connected = false; player.disconnectedAt = this.now(); player.socketId = null; player.ready = room.status === 'lobby' ? false : player.ready;
    if (room.hostId === player.id) this.reassignHost(room);
    clearTimeout(player.graceTimer);
    player.graceTimer = setTimeout(() => {
      if (!player.connected && room.players.get(player.id) === player) this.removePlayer(room, player, 'timeout');
    }, this.config.reconnectGraceMs);
    player.graceTimer.unref?.();
    this.touch(room);
    this.emit('changed', room);
    return { room, player };
  }

  /** Oldest connected player becomes host (if nobody is connected the current host stays until the grace period ends). */
  reassignHost(room) {
    const next = [...room.players.values()].find((p) => p.connected);
    if (next && next.id !== room.hostId) room.hostId = next.id;
    return room.hostId;
  }

  // ------------------------------------------------------------------ lobby actions
  setReady(socketId, ready) {
    const { room, player } = this.context(socketId);
    if (room.status !== 'lobby') throw fail('BAD_STATE');
    player.ready = !!ready;
    this.touch(room); this.emit('changed', room);
    return { room, player };
  }

  setVehicle(socketId, vehicle) {
    const { room, player } = this.context(socketId);
    if (room.status !== 'lobby') throw fail('BAD_STATE');
    player.vehicle = vehicle;
    this.touch(room); this.emit('changed', room);
    return { room, player };
  }

  setSettings(socketId, settings) {
    const { room, player } = this.context(socketId);
    if (room.hostId !== player.id) throw fail('NOT_HOST');
    if (room.status !== 'lobby') throw fail('BAD_STATE');
    room.settings = settings;
    for (const p of room.players.values()) p.ready = false;   // everyone confirms the new settings
    this.touch(room); this.emit('changed', room);
    return { room };
  }

  kick(socketId, targetId) {
    const { room, player } = this.context(socketId);
    if (room.hostId !== player.id) throw fail('NOT_HOST');
    if (room.status !== 'lobby') throw fail('BAD_STATE');
    const target = typeof targetId === 'string' ? room.players.get(targetId) : null;
    if (!target || target.id === player.id) throw fail('BAD_REQUEST');
    return this.removePlayer(room, target, 'kicked');
  }

  /** Host rules: 2+ players, everyone connected and ready (the host is always counted as ready). */
  canStart(room) {
    const players = [...room.players.values()];
    if (room.status !== 'lobby') return { ok: false, code: 'BAD_STATE', reason: 'A race is already running.' };
    if (players.length < this.config.minPlayersToStart) return { ok: false, code: 'NEED_PLAYERS', reason: 'Waiting for more players (2 needed).' };
    const waiting = players.filter((p) => p.id !== room.hostId && (!p.ready || !p.connected));
    if (waiting.length) return { ok: false, code: 'NOT_READY', reason: `Waiting for ${waiting.length} player${waiting.length > 1 ? 's' : ''} to be ready.` };
    return { ok: true };
  }

  backToLobby(socketId) {
    const { room, player } = this.context(socketId);
    if (room.hostId !== player.id) throw fail('NOT_HOST');
    if (room.status !== 'finished') throw fail('BAD_STATE');
    room.status = 'lobby'; room.race = null; room.results = null;
    for (const p of room.players.values()) p.ready = false;
    this.touch(room); this.emit('changed', room);
    return { room };
  }

  // ------------------------------------------------------------------ views
  snapshot(room) {
    return {
      code: room.code, hostId: room.hostId, status: room.status, settings: room.settings, maxPlayers: this.config.maxPlayers,
      players: [...room.players.values()].map((p) => publicPlayer(p, room.hostId)),
      canStart: this.canStart(room),
    };
  }

  // ------------------------------------------------------------------ cleanup
  /** Delete rooms that have been idle too long or hold only disconnected players. Returns the deleted codes. */
  sweep() {
    const t = this.now(), gone = [];
    for (const room of [...this.rooms.values()]) {
      const idle = t - room.lastActivity > this.config.roomIdleMs;
      const allGone = room.players.size > 0 && [...room.players.values()].every((p) => !p.connected && t - p.disconnectedAt > this.config.reconnectGraceMs);
      if (idle || allGone) {
        for (const p of room.players.values()) if (p.socketId) this.bySocket.delete(p.socketId);
        this.#delete(room); gone.push(room.code);
      }
    }
    return gone;
  }
}
