// Browser-side multiplayer logic that can run in plain Node: server URL resolution, snapshot interpolation, NetClient behaviour
// (with a scripted fake socket - this is NOT a test of real Socket.IO), grid maths and shared-file sync.
import { check, finish } from './helpers.mjs';
import { resolveServerUrl, cleanUrl } from '../src/net/config.js';
import { RemoteTrack, ClockSync, lerpAngle, normAngle, rowToSnap } from '../src/net/interpolation.js';
import { NetClient, NetError } from '../src/net/NetClient.js';
import { getPath, getMap } from '../src/maps/mapData.js';
import { gridPose } from '../src/maps/raceMath.js';
import { outOfDate } from '../scripts/sync-shared.mjs';

// ---------- server URL
check('env URL is used, trailing slash removed', resolveServerUrl({ envUrl: 'https://game.up.railway.app/' }) === 'https://game.up.railway.app');
check('junk env URL is ignored', cleanUrl('javascript:alert(1)') === null && cleanUrl('ftp://x') === null && cleanUrl('') === null && cleanUrl(5) === null);
check('production without env URL = not configured (no fake default)', resolveServerUrl({ dev: false, location: { hostname: 'x.vercel.app', protocol: 'https:' } }) === null);
check('dev fallback uses the page host + port 3001 (phones on the LAN)', resolveServerUrl({ dev: true, location: { hostname: '192.168.1.5', protocol: 'http:' } }) === 'http://192.168.1.5:3001');

// ---------- interpolation
const arc = (t) => { const a = t / 3000; return { x: 100 * Math.cos(a), z: 100 * Math.sin(a), vx: -100 * Math.sin(a) / 3, vz: 100 * Math.cos(a) / 3, yaw: normAngle(-a + Math.PI / 2 + 3) }; };
{
  const tr = new RemoteTrack(); let maxJump = 0, prev = null, n = 0;
  const arrivals = [];
  for (let t = 0; t <= 6000; t += 66) arrivals.push({ t, jitter: ((t * 7919) % 40) - 20 });
  let k = 0;
  for (let now = 0; now <= 6300; now += 16) {
    while (k < arrivals.length && arrivals[k].t + 30 + arrivals[k].jitter <= now) { const a = arrivals[k++]; const c = arc(a.t); tr.push({ t: a.t, y: 0, st: 0, f: 0, ...c }); }
    const o = tr.sample(now - 30 - 110);
    if (o.valid && now > 600) { if (prev) maxJump = Math.max(maxJump, Math.hypot(o.x - prev.x, o.z - prev.z)); prev = { x: o.x, z: o.z }; n++; }
  }
  check('interpolation with jittery arrival: no jumps (max 0.6 m per 16 ms frame at ~33 m/s)', maxJump < 0.9 && n > 300, `max ${maxJump.toFixed(3)} m`);
  const mid = tr.sample(5850), truth = arc(5850);
  check('interpolated position stays on the true path (< 0.1 m)', Math.hypot(mid.x - truth.x, mid.z - truth.z) < 0.1);
}
{
  const tr = new RemoteTrack();
  tr.push({ t: 0, x: 0, y: 0, z: 0, yaw: 3.1, vx: 0, vz: -30, st: 0, f: 0 });
  tr.push({ t: 100, x: 0, y: 0, z: -3, yaw: -3.1, vx: 0, vz: -30, st: 0, f: 0 });
  const y = tr.sample(50).yaw;
  check('yaw takes the short way round +-PI', Math.abs(Math.abs(y) - Math.PI) < 0.05, String(y));
  check('lerpAngle / normAngle', Math.abs(lerpAngle(3.1, -3.1, 0.5) - 3.1416) < 0.02 && Math.abs(normAngle(7) - (7 - 2 * Math.PI)) < 1e-9);
  check('extrapolates at most 250 ms then holds', Math.abs(tr.sample(10000).z - (-3 - 30 * 0.25)) < 1e-6);
  check('old / duplicate snapshots are ignored', tr.push({ t: 100, x: 9, y: 0, z: 9, yaw: 0, vx: 0, vz: 0, st: 0, f: 0 }) === false && tr.length === 2);
  tr.push({ t: 200, x: 500, y: 0, z: 500, yaw: 0, vx: 0, vz: 0, st: 0, f: 0 });
  check('a respawn jump snaps instead of gliding across the map', tr.length === 1 && Math.abs(tr.sample(150).x - 500) < 1e-9);
  check('empty track is invalid', new RemoteTrack().sample(5).valid === false);
  const s = rowToSnap(12, ['id1', 1, 2, 3, 0.5, 4, 5, 0.1, 5]);
  check('compact row -> snapshot', s.id === 'id1' && s.t === 12 && s.z === 3 && s.f === 5 && s.vz === 5);
  const c = new ClockSync(); c.update(1000, 5000); c.update(2000, 6100); c.update(3000, 7050);
  check('clock sync follows the lowest delay', Math.abs(c.offset - 4000) < 60 && c.serverTime(8000) !== null);
}

// ---------- grid maths used by the client
{
  const path = getPath(getMap('desert'));
  const g = [...Array(8).keys()].map((i) => gridPose(path, i));
  check('8 distinct grid positions on the road', new Set(g.map((p) => p.x.toFixed(1) + p.z.toFixed(1))).size === 8 && g.every((p) => path.nearest(p.x, p.z, 50).d < 3));
}

// ---------- NetClient with a scripted fake socket
function fakeIo() {
  const handlers = {}; const log = [];
  const sock = {
    connected: false, handlers,
    on(e, f) { handlers[e] = f; }, onAny(f) { handlers.any = f; },
    connect() { setTimeout(() => { sock.connected = true; handlers.connect?.(); }, 1); },
    close() { sock.connected = false; },
    volatile: { emit: (e, p) => log.push(['volatile', e, p]) },
    emit(e, p, cb) { log.push([e, p]); const r = sock.replies?.[e]; if (cb && r !== 'silent') setTimeout(() => cb(r ?? { ok: true }), 1); },
    drop(reason = 'transport close') { sock.connected = false; handlers.disconnect?.(reason); },
    back() { sock.connected = true; handlers.connect?.(); },
  };
  const io = () => { setTimeout(() => { sock.connected = true; handlers.connect?.(); }, 1); return sock; };
  return { io, sock, log };
}
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
{
  const f = fakeIo(); const c = new NetClient({ url: 'http://x', storage: store(), loadIo: async () => f.io, connectTimeoutMs: 200, requestTimeoutMs: 50 });
  const statuses = []; c.on('status', (s) => statuses.push(s.status));
  await c.connect();
  check('connect resolves and status goes connecting -> connected', c.connected && statuses.join() === 'connecting,connected', statuses.join());
  f.sock.replies = { 'room:create': { ok: true, code: 'ABC234', token: 'tok', playerId: 'p1', room: {} }, 'room:join': { ok: false, error: { code: 'ROOM_FULL', message: 'full' } }, 'room:ready': 'silent' };
  const r = await c.createRoom('A', { id: 'vega', config: {} });
  check('createRoom stores the session for reconnects', r.code === 'ABC234' && c.session.token === 'tok' && c.session.code === 'ABC234');
  let err; try { await c.joinRoom('ABC234', 'B', {}); } catch (e) { err = e; }
  check('server errors become NetError with code + message', err instanceof NetError && err.code === 'ROOM_FULL' && err.message === 'full');
  err = null; try { await c.setReady(true); } catch (e) { err = e; }
  check('unanswered request times out', err && err.code === 'TIMEOUT');
  const got = []; c.on('room:update', (p) => got.push(p)); f.sock.handlers.any('room:update', { code: 'ABC234' });
  check('server events are forwarded to listeners', got.length === 1 && got[0].code === 'ABC234');
  c.sendState({ x: 1 });
  check('position updates are sent as volatile race:state', f.log.some((l) => l[0] === 'volatile' && l[1] === 'race:state'));
  // drop + reconnect -> automatic rejoin with the saved token
  f.sock.replies['room:rejoin'] = { ok: true, code: 'ABC234', room: { status: 'racing' }, race: { phase: 'racing' } };
  const rejoined = []; c.on('rejoined', (x) => rejoined.push(x));
  f.sock.drop(); await wait(5);
  check('dropped connection shows "reconnecting"', c.status === 'reconnecting');
  f.sock.back(); await wait(20);
  check('after reconnecting the saved session is re-joined automatically', rejoined.length === 1 && f.log.some((l) => l[0] === 'room:rejoin' && l[1].token === 'tok'));
  f.sock.drop(); f.sock.replies['room:rejoin'] = { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'gone' } };
  const lost = []; c.on('session-lost', (e) => lost.push(e)); f.sock.back(); await wait(20);
  check('an expired session is cleared and reported', lost.length === 1 && c.session === null);
  c.disconnect(); check('disconnect -> idle', c.status === 'idle' && !c.connected);
}
{
  const c = new NetClient({ url: null, storage: store() });
  let e; try { await c.connect(); } catch (x) { e = x; }
  check('no server URL -> NO_SERVER error (nothing is faked)', e && e.code === 'NO_SERVER');
  const f = { io: () => ({ connected: false, on() {}, onAny() {}, connect() {}, close() {}, volatile: { emit() {} }, emit() {} }) };
  const c2 = new NetClient({ url: 'http://x', storage: store(), loadIo: async () => f.io, connectTimeoutMs: 60 });
  e = null; try { await c2.connect(); } catch (x) { e = x; }
  check('unreachable server -> CONNECT_FAILED after the timeout, status error', e && e.code === 'CONNECT_FAILED' && c2.status === 'error');
  e = null; try { await c2.request('x'); } catch (x) { e = x; }
  check('requests while offline fail fast', e && e.code === 'OFFLINE');
}

// ---------- the connection really uses the configured URL (nothing hard-coded)
{
  const seen = [];
  const fake = (url, opts) => { seen.push([url, opts]); return { connected: false, on() {}, onAny() {}, connect() {}, close() {}, volatile: { emit() {} }, emit() {} }; };
  const c = new NetClient({ url: 'https://my-server.up.railway.app', storage: store(), loadIo: async () => fake, connectTimeoutMs: 30 });
  try { await c.connect(); } catch { /* no server in this test: only the URL matters */ }
  check('NetClient passes the configured server URL, unchanged, to socket.io-client', seen.length === 1 && seen[0][0] === 'https://my-server.up.railway.app');
  check('socket options: websocket + polling fallback, automatic reconnection', seen[0][1].reconnection === true && seen[0][1].transports.join() === 'websocket,polling');
  const { getServerUrl } = await import('../src/net/config.js');
  check('getServerUrl() outside Vite (no env, no window) = null, never a made-up address', getServerUrl() === null);
}
check('server/src/shared is in sync with the frontend files', outOfDate().length === 0, outOfDate().join(','));
finish('multiplayer.test');
