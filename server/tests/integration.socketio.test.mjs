// REAL network test: starts the actual Express + Socket.IO server on a random port (PORT=0) and connects two real socket.io-client instances.
// It needs the packages (run "npm ci" inside the server folder). Without them the test is skipped, not faked,
// UNLESS CI or REQUIRE_REAL_SOCKETIO=1 is set: then a missing dependency makes the run FAIL instead of skipping.
import test from 'node:test';
import assert from 'node:assert/strict';

let io, createGameServer, haveDeps = true;
try { ({ io } = await import('socket.io-client')); ({ createGameServer } = await import('../src/server.js')); await import('express'); }
catch { haveDeps = false; }

const strict = !!(process.env.CI || process.env.REQUIRE_REAL_SOCKETIO);
if (!haveDeps && strict) throw new Error('REQUIRE_REAL_SOCKETIO/CI is set but express, socket.io or socket.io-client is not installed in server/. Run "npm ci" inside the server folder.');
const skip = haveDeps ? false : 'socket.io / express / socket.io-client are not installed (run "npm ci" in the server folder) - THE REAL SOCKET.IO TEST DID NOT RUN';
const ask = (sock, ev, payload) => new Promise((res) => sock.emit(ev, payload, res));
const waitFor = (sock, ev, ms = 4000) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout waiting for ' + ev)), ms); sock.once(ev, (p) => { clearTimeout(t); res(p); }); });

test('real Socket.IO: rooms, race countdown, position sync, finish results and /health', { skip, timeout: 120000 }, async (t) => {
  const srv = await createGameServer({ NODE_ENV: 'test', PORT: '0', HOST: '127.0.0.1', COUNTDOWN_MS: '500', SNAPSHOT_MS: '40', BOARD_MS: '100', FINISH_TIMEOUT_MS: '3000' }, { log: { log() {}, error() {}, warn() {} } });
  const addr = await srv.listen();
  const url = `http://127.0.0.1:${addr.port}`;
  const clients = [];
  const connect = () => new Promise((res, rej) => { const s = io(url, { transports: ['websocket'], reconnection: false }); clients.push(s); s.on('connect', () => res(s)); s.on('connect_error', rej); });
  t.after(async () => { clients.forEach((c) => c.close()); await srv.close(); });

  const health = await (await fetch(url + '/health')).json();
  assert.equal(health.ok, true);

  const [a, b] = [await connect(), await connect()];
  const created = await ask(a, 'room:create', { name: 'Alice', vehicle: { id: 'vega', config: {} } });
  assert.equal(created.ok, true);
  assert.equal((await ask(b, 'room:join', { code: 'ZZZZZZ', name: 'Bob' })).error.code, 'ROOM_NOT_FOUND');
  const joined = await ask(b, 'room:join', { code: created.code, name: 'Bob', vehicle: { id: 'rook', config: {} } });
  assert.equal(joined.ok, true);
  await ask(a, 'room:settings', { map: 'city', time: 'day', laps: 1 });
  await ask(b, 'room:ready', { ready: true });

  const gotStart = Promise.all([waitFor(a, 'race:start'), waitFor(b, 'race:start')]);
  const gotGo = waitFor(b, 'race:go');
  assert.equal((await ask(a, 'race:start')).ok, true);
  const [startA] = await gotStart;
  assert.equal(startA.map, 'city'); assert.equal(startA.laps, 1);
  await gotGo;

  // drive both cars around the (1 lap) city circuit with positions computed from the shared map maths
  const { getPath, getMap } = await import('../src/shared/mapData.js');
  const { roadPose, gridPose } = await import('../src/shared/raceMath.js');
  const path = getPath(getMap('city')); const L = path.length;
  const snapSeen = waitFor(b, 'race:snap');
  const finished = waitFor(a, 'race:finished', 90000);
  let sa = gridPose(path, 0).s, sb = gridPose(path, 1).s, seq = 0, running = true;
  const sendAll = async () => {
    while (running && seq < 4000) {
      seq++; sa += 7; sb += 6.5;                                // 7 m per 60 ms = 117 m/s: fast, but below the server's 150 m/s limit
      for (const [sock, s] of [[a, sa], [b, sb]]) { const p = roadPose(path, s % L); sock.emit('race:state', { x: p.x, y: 0, z: p.z, yaw: p.yaw, vx: 0, vz: -60, st: 0, f: 0, seq, ep: 0 }); }
      await new Promise((r) => setTimeout(r, 60));
    }
  };
  const driver = sendAll();
  const snap = await snapSeen;
  assert.ok(Array.isArray(snap.p) && snap.p.length >= 1);
  const results = await finished;
  running = false;
  await driver.catch(() => {});
  assert.equal(results.results.length, 2);
  assert.equal(results.results[0].status, 'finished');
  assert.ok(results.results[0].time > 0);
});
