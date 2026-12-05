// Stage 1: four simulated clients play one whole online race through the REAL server handlers (in-memory socket layer, fake clock).
// Each client has its own clock, its own random network delay (5-60 ms), packet loss, and one of them drops out and reconnects.
// This is NOT real network traffic (see integration.socketio.test.mjs for that); it checks the server's synchronisation logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, lobby } from './helpers.mjs';
import { getPath, getMap } from '../src/shared/mapData.js';
import { roadPose, gridPose } from '../src/shared/raceMath.js';

const withTimers = (t) => { t.mock.timers.reset(); t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] }); };
const rng = (seed) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

test('4 clients: full race with jittery delay, packet loss, a reconnect and a cheater', async (t) => {
  withTimers(t);
  const c = setup({}, t);
  const { host, guests, code, sockets, created } = await lobby(c, 4);
  await host.request('room:settings', { map: 'city', time: 'day', laps: 1 });
  for (const g of guests) await g.request('room:ready', { ready: true });
  assert.equal((await host.request('race:start')).ok, true);
  c.tick(3000);

  // a fifth player cannot join a running race
  const late = c.io.connect();
  assert.equal((await late.request('room:join', { code, name: 'Late', vehicle: { id: 'vega', config: {} } })).error.code, 'RACE_IN_PROGRESS');

  const path = getPath(getMap('city')), L = path.length;
  const ids = sockets.map((s) => c.rooms.context(s.id).player.id);
  const speeds = [74, 68, 62, 56], clientClock = [12345.6, 99999.1, 5.5, 777777.7];
  const pos = ids.map((_, i) => gridPose(path, i).s), seq = ids.map(() => 0);
  const rand = rng(42);
  const queue = [];                                   // packets in flight: { at, i, payload }
  let cheated = false, dropped = false, rejoined = false, dropAtStep = 0;
  const tokens = new Map(sockets.map((s, i) => [i, c.rooms.context(s.id).player.token]));
  let sock = [...sockets];

  for (let step = 0; step < 4000; step++) {
    const now = c.clock.t;
    // clients sample their state every 50 ms
    for (let i = 0; i < 4; i++) {
      if (i === 3 && sock[3] === null) continue;
      pos[i] += speeds[i] * 0.05;
      const p = roadPose(path, pos[i] % L);
      if (rand() < 0.1) continue;                     // 10 % packet loss
      queue.push({ at: now + 5 + rand() * 55, i, payload: { x: p.x, y: 0, z: p.z, yaw: p.yaw, vx: 0, vz: -speeds[i], st: 0, f: 0, seq: ++seq[i], ep: 0, ct: now - 1000 + clientClock[i] } });
    }
    if (!cheated && step === 200) { cheated = true; const far = roadPose(path, (pos[1] + 3000) % L); queue.push({ at: now + 10, i: 1, payload: { x: far.x, y: 0, z: far.z, yaw: 0, vx: 0, vz: -60, st: 0, f: 0, seq: ++seq[1], ep: 0 } }); }
    if (step === 300 && !dropped) { dropped = true; dropAtStep = step; sock[3].disconnect(); sock[3] = null; }
    if (dropped && !rejoined && step === dropAtStep + 100) {          // 5 s later it comes back with its token
      const back = c.io.connect(); sock[3] = back; rejoined = true;
      const r = await back.request('room:rejoin', { code, token: tokens.get(3) });
      assert.equal(r.ok, true, 'rejoin during the race works'); assert.equal(r.race.phase, 'racing');
    }
    // advance 50 ms in 10 ms slices, delivering packets whose arrival time has come
    for (let k = 0; k < 5; k++) {
      c.tick(10);
      queue.sort((a, b) => a.at - b.at);
      while (queue.length && queue[0].at <= c.clock.t) { const q = queue.shift(); if (sock[q.i]) sock[q.i].send('race:state', q.payload); }
    }
    if (c.races.get(code).phase === 'finished') break;
  }

  const race = c.races.get(code);
  assert.equal(race.phase, 'finished', 'race ended');
  const res = sockets[0].last('race:finished');
  assert.ok(res, 'host got the results');
  assert.equal(res.results.length, 4);
  assert.deepEqual(res.results.map((r) => r.id).slice(0, 1), [ids[0]], 'fastest car wins');
  assert.ok(res.results.filter((r) => r.status === 'finished').length >= 3, 'cars finished');
  // the cheater's teleport was ignored, not accepted (it never skipped ahead of the genuinely faster cars)
  const cheat = res.results.find((r) => r.id === ids[1]);
  assert.ok(cheat.pos > 1, 'the teleporting car did not win');

  // synchronisation quality as seen by client 0: every car's timeline strictly increases and the packets are evenly spaced
  const per = new Map();
  for (const m of sockets[0].events('race:snap')) for (const row of m.p) { const a = per.get(row[0]) || []; a.push(m.t - row[9]); per.set(row[0], a); }
  assert.equal(per.size, 4, 'snapshots contain all four cars');
  for (const [id, a] of per) {
    for (let i = 1; i < a.length; i++) assert.ok(a[i] > a[i - 1], `timeline of ${id} strictly increases`);
    const gaps = a.slice(1).map((v, i) => v - a[i]).filter((g) => g < 200);          // ignore the lost-packet / disconnect holes
    const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
    assert.ok(mean > 45 && mean < 75, `mean spacing ${mean.toFixed(1)} ms for ${id}`);
  }
  assert.ok(rejoined);
});

test('server never trusts client timestamps blindly: absurd ct values cannot break snapshots', async (t) => {
  withTimers(t);
  const c = setup({}, t);
  const { host, guests, code } = await lobby(c, 2);
  await host.request('room:settings', { laps: 1 }); await guests[0].request('room:ready', { ready: true });
  await host.request('race:start'); c.tick(3000);
  const path = getPath(getMap('city')); const s0 = gridPose(path, 0).s;
  let seq = 0;
  for (const ct of [1e15, -5, NaN, 'x', null, 5, 5, 4, 1e9, 0, 3]) {
    c.tick(60);
    const p = roadPose(path, s0 + 3 + seq * 0.3);
    host.send('race:state', { x: p.x, y: 0, z: p.z, yaw: p.yaw, vx: 0, vz: -10, st: 0, f: 0, seq: ++seq, ep: 0, ct });
  }
  const rows = guests[0].events('race:snap').flatMap((m) => m.p.map((r) => m.t - r[9]));
  assert.ok(rows.length >= 5);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i] > rows[i - 1], 'still strictly increasing');
  assert.ok(rows.every((v) => Number.isFinite(v)));
  c.races.get(code).stop();
});
