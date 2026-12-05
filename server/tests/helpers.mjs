// In-memory stand-in for the parts of Socket.IO the server uses (io.on, io.to().emit, socket.on/emit/join/leave, acks).
// It lets the REAL handlers run in plain Node without installing socket.io. It is NOT Socket.IO itself:
// the real-network test is integration.socketio.test.mjs (needs "npm ci" in the server folder).
import { EventEmitter } from 'node:events';
import { loadConfig } from '../src/config.js';
import { RoomManager } from '../src/roomManager.js';
import { registerSocketHandlers } from '../src/socketHandlers.js';

export class FakeSocket {
  constructor(io, id) {
    this.io = io; this.id = id; this.rooms = new Set([id]);
    this.handlers = new Map(); this.received = [];           // what the server sent to this client: [event, payload]
    this.handshake = { headers: {}, address: '10.0.0.' + (id.length % 250) };
  }
  on(ev, fn) { this.handlers.set(ev, fn); }
  emit(ev, payload) { this.received.push([ev, payload]); }  // server -> this client
  join(r) { this.rooms.add(r); }
  leave(r) { this.rooms.delete(r); }
  // ---- client side helpers
  request(ev, payload) {                                    // client -> server with acknowledgement
    return new Promise((resolve) => { const h = this.handlers.get(ev); if (!h) return resolve({ ok: false, error: { code: 'NO_HANDLER' } }); h(payload, resolve); });
  }
  send(ev, payload) { this.handlers.get(ev)?.(payload); }   // client -> server, no ack (position updates)
  disconnect() { this.handlers.get('disconnect')?.(); this.io.sockets.sockets.delete(this.id); }
  events(name) { return this.received.filter(([e]) => e === name).map(([, p]) => p); }
  last(name) { const a = this.events(name); return a[a.length - 1]; }
  clear() { this.received.length = 0; }
}

export class FakeIO extends EventEmitter {
  constructor() { super(); this.sockets = { sockets: new Map() }; this.n = 0; }
  to(room) {
    const targets = () => [...this.sockets.sockets.values()].filter((s) => s.rooms.has(room));
    return { emit: (ev, p) => targets().forEach((s) => s.emit(ev, p)), volatile: { emit: (ev, p) => targets().forEach((s) => s.emit(ev, p)) } };
  }
  connect(address) { const s = new FakeSocket(this, 's' + ++this.n); if (address) s.handshake.address = address; this.sockets.sockets.set(s.id, s); this.emit('connection', s); return s; }
}

/** `clock` = { t } is a fake clock shared by all server parts; tick(ms) advances it together with the (mocked) timers. */
export function setup(env = {}, t = null) {
  const config = loadConfig({ NODE_ENV: 'test', ...env });
  const clock = { t: 5_000_000 };
  const now = () => clock.t;
  const rooms = new RoomManager({ config, now });
  const io = new FakeIO();
  const api = registerSocketHandlers(io, { config, rooms, now, log: () => {} });
  const tick = (ms) => { clock.t += ms; t?.mock.timers.tick(ms); };
  return { config, rooms, io, clock, tick, ...api };
}

export const car = (id = 'vega') => ({ id, config: { paint: '#d7261e' } });

/** Create a room with `n` players; everyone except the host is ready. Returns { host, guests, code, sockets }. */
export async function lobby(ctx, n = 2, ready = true) {
  const host = ctx.io.connect();
  const created = await host.request('room:create', { name: 'Host', vehicle: car() });
  const guests = [];
  for (let i = 1; i < n; i++) {
    const g = ctx.io.connect();
    const j = await g.request('room:join', { code: created.code, name: 'P' + i, vehicle: car('rook') });
    if (!j.ok) throw new Error('join failed: ' + JSON.stringify(j));
    if (ready) await g.request('room:ready', { ready: true });
    guests.push(g);
  }
  return { host, guests, code: created.code, sockets: [host, ...guests], created };
}
