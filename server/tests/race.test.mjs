import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { Race } from '../src/raceManager.js';
import { getPath, getMap, checkpointS } from '../src/shared/mapData.js';
import { roadPose, gridPose } from '../src/shared/raceMath.js';

/** A race with fake time: advance(ms) moves the clock and fires the (mocked) timers. */
function makeRace(t, n = 2, settings = { map: 'city', time: 'day', laps: 1 }, env = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let clock = 1_000_000;
  const now = () => clock;
  const advance = (ms) => { clock += ms; t.mock.timers.tick(ms); };
  const players = new Map();
  for (let i = 0; i < n; i++) players.set('p' + i, { id: 'p' + i, name: 'Player' + i, vehicle: { id: 'vega', config: {} }, connected: true });
  const room = { code: 'TEST22', players, settings, status: 'lobby' };
  const events = [];
  const config = loadConfig({ NODE_ENV: 'test', ...env });
  const race = new Race({ room, config, now, emit: (ev, payload) => events.push([ev, payload]) });
  const of = (name) => events.filter(([e]) => e === name).map(([, p]) => p);
  const path = getPath(getMap(settings.map)), cpS = checkpointS(getMap(settings.map), path);
  const seqs = {};
  /** send one state: the car is at arc length s (centre of the road), moving at v m/s */
  const at = (id, s, v = 60, extra = {}) => {
    const p = roadPose(path, s);
    seqs[id] = (seqs[id] ?? -1) + 1;
    return race.handleState(id, { x: p.x, y: 0, z: p.z, yaw: p.yaw, vx: 0, vz: -v, st: 0, f: 0, seq: seqs[id], ep: 0, ...extra });
  };
  /** drive `id` from arc length s0 for `meters` at speed v, sending 15 updates per second (the clock runs on) */
  const drive = (id, s0, meters, v = 65) => {
    const dtMs = 66, step = (v * dtMs) / 1000;
    let s = s0;
    for (let d = 0; d < meters; d += step) { s += step; at(id, s, v); advance(dtMs); }
    return s;
  };
  return { race, room, events, of, advance, path, cpS, at, drive, now, players, config };
}

test('countdown: race:start announces map, laps and unique grid slots; GO comes after the countdown', (t) => {
  const r = makeRace(t, 8);
  r.race.start();
  const start = r.of('race:start')[0];
  assert.equal(start.map, 'city'); assert.equal(start.laps, 1); assert.equal(start.startsIn, 3000); assert.equal(start.checkpoints, 4);
  assert.deepEqual(Object.values(start.grid).sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(r.room.status, 'countdown'); assert.equal(r.of('race:go').length, 0);
  r.advance(2900); assert.equal(r.of('race:go').length, 0);
  r.advance(200);
  assert.equal(r.of('race:go').length, 1); assert.equal(r.room.status, 'racing'); assert.equal(r.race.phase, 'racing');
  r.race.stop();
});

test('grid slots are on the road and do not overlap', () => {
  const path = getPath(getMap('city'));
  const poses = Array.from({ length: 8 }, (_, i) => gridPose(path, i));
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) assert.ok(Math.hypot(poses[i].x - poses[j].x, poses[i].z - poses[j].z) > 3, `${i} vs ${j}`);
  for (const p of poses) assert.ok(path.nearest(p.x, p.z, 50).d <= 2.5, 'on the road');
});

test('positions during the countdown are accepted but give no race progress', (t) => {
  const r = makeRace(t, 2); r.race.start();
  const g = gridPose(r.path, 0);
  assert.equal(r.race.handleState('p0', { x: g.x, y: 0, z: g.z, yaw: g.yaw, vx: 0, vz: 0, st: 0, f: 0, seq: 0, ep: 0 }), true);
  assert.equal(r.race.standings().find((x) => x.id === 'p0').lap, 1);
  r.race.stop();
});

test('full race: server times the finish, ranks by time, sends results once, room goes to "finished"', (t) => {
  const r = makeRace(t, 2); r.race.start(); r.advance(3000);
  const L = r.path.length, grid = gridPose(r.path, 0).s;
  // p0 is faster (75 m/s) than p1 (60 m/s); drive p0 first, then p1 (the clock keeps running in this simulation, so use separate timelines)
  let s0 = grid; const start = r.now();
  const t0 = start;
  const dt = 66;
  let s1 = gridPose(r.path, 1).s, finished = false;
  for (let i = 0; i < 4000 && r.race.phase === 'racing'; i++) {
    s0 += (75 * dt) / 1000; s1 += (60 * dt) / 1000;
    r.at('p0', s0 % L, 75); r.at('p1', s1 % L, 60);
    r.advance(dt);
  }
  const fin = r.of('race:finished');
  assert.equal(fin.length, 1, 'results sent exactly once');
  assert.equal(r.room.status, 'finished');
  const [first, second] = fin[0].results;
  assert.equal(first.id, 'p0'); assert.equal(first.pos, 1); assert.equal(first.status, 'finished');
  assert.equal(second.id, 'p1'); assert.equal(second.pos, 2); assert.equal(second.status, 'finished');
  assert.ok(first.time < second.time);
  // finish time is measured by the server clock: ~ (distance from the grid to the line) / speed
  const expected0 = ((L - (L - 22 - 0)) + L) / 75;      // laps=1: grid is 22 m before the line -> 22 m + 1 lap
  assert.ok(Math.abs(first.time / 1000 - (L + 22) / 75) < 1.5, `p0 time ${first.time}`);
  assert.ok(Math.abs(second.time / 1000 - (L + 22 + 2.4 * 0 + 9 * 0) / 60) < 3, `p1 time ${second.time}`);
  const evs = r.of('race:event');
  assert.equal(evs.filter((e) => e.type === 'finish').length, 2);
  assert.equal(evs.filter((e) => e.type === 'checkpoint' && e.id === 'p0').length, 4);
});

test('leaderboard order follows real progress and updates while racing', (t) => {
  const r = makeRace(t, 3, { map: 'city', time: 'day', laps: 2 }); r.race.start(); r.advance(3000);
  const s = [gridPose(r.path, 0).s, gridPose(r.path, 1).s, gridPose(r.path, 2).s];
  // p2 is the fastest, then p0, then p1
  for (let i = 0; i < 150; i++) {
    s[0] += 60 * 0.066; s[1] += 50 * 0.066; s[2] += 70 * 0.066;
    r.at('p0', s[0] % r.path.length, 60); r.at('p1', s[1] % r.path.length, 50); r.at('p2', s[2] % r.path.length, 70);
    r.advance(66);
  }
  assert.deepEqual(r.race.standings().map((x) => x.id), ['p2', 'p0', 'p1']);
  const board = r.of('race:board').pop();
  assert.deepEqual(board.rows.map((x) => x.id), ['p2', 'p0', 'p1']);
  assert.deepEqual(board.rows.map((x) => x.pos), [1, 2, 3]);
  assert.ok(board.elapsed > 9000 && board.elapsed < 11000);
  r.race.stop();
});

test('position snapshots are broadcast 20 times per second and only for players that sent something', (t) => {
  const r = makeRace(t, 2); r.race.start(); r.advance(3000);
  r.at('p0', gridPose(r.path, 0).s + 5, 40);
  r.advance(70);
  const snaps = r.of('race:snap');
  assert.equal(snaps.length, 1);
  assert.equal(snaps[0].p.length, 1); assert.equal(snaps[0].p[0][0], 'p0'); assert.equal(snaps[0].p[0].length, 10, 'row = id, x, y, z, yaw, vx, vz, steer, flags, age');
  assert.ok(snaps[0].p[0][9] > -200 && snaps[0].p[0][9] < 200, 'age is a small number of ms');
  r.advance(70); assert.equal(r.of('race:snap').length, 1, 'no new data -> no new snapshot');
  r.race.stop();
});

test('cheating: teleporting to the finish line is rejected and repeated attempts disqualify', (t) => {
  const r = makeRace(t, 2); r.race.start(); r.advance(3000);
  r.at('p0', gridPose(r.path, 0).s + 3, 30); r.advance(66);
  for (let i = 0; i < 14; i++) { assert.equal(r.at('p0', 1000 + i * 10, 60), false); r.advance(66); }
  assert.equal(r.race.entries.get('p0').status, 'dq');
  assert.equal(r.of('race:event').filter((e) => e.type === 'dq' && e.id === 'p0').length, 1);
  assert.equal(r.of('race:event').filter((e) => e.type === 'finish').length, 0);
  r.race.stop();
});

test('cheating: speed hack (300 m/s) is ignored', (t) => {
  const r = makeRace(t, 2); r.race.start(); r.advance(3000);
  let s = gridPose(r.path, 0).s;
  assert.equal(r.at('p0', s += 2), true); r.advance(66);
  assert.equal(r.at('p0', s += 60), false);   // 60 m in 66 ms = 900 m/s
  r.race.stop();
});

test('cheating: a long pause followed by a big jump cannot skip checkpoints or the line', (t) => {
  const r = makeRace(t, 2, { map: 'city', time: 'day', laps: 1 }); r.race.start(); r.advance(3000);
  let s = r.cpS[0] - 20; r.at('p0', s, 50); r.advance(66);
  r.advance(4000);                                      // 4 s of silence allows 600 m of "legal" movement ...
  r.at('p0', s + 500, 50);                              // ... but progress logic ignores jumps over 60 m
  const e = r.race.entries.get('p0');
  assert.equal(e.tracker.next, 0, 'checkpoint 1 was not credited');
  assert.equal(e.status, 'racing');
  r.race.stop();
});

test('driving backwards earns nothing', (t) => {
  const r = makeRace(t, 2); r.race.start(); r.advance(3000);
  let s = r.cpS[0] + 30; r.at('p0', s, 30); r.advance(66);
  for (let i = 0; i < 60; i++) { s -= 3; r.at('p0', s, 30); r.advance(66); }
  assert.equal(r.race.entries.get('p0').tracker.next, 0);
  assert.equal(r.race.entries.get('p0').status, 'racing');
  r.race.stop();
});

test('malformed or stale packets are ignored; unknown players cannot send state', (t) => {
  const r = makeRace(t, 2); r.race.start(); r.advance(3000);
  const s = gridPose(r.path, 0).s + 3;
  assert.equal(r.at('p0', s, 30), true);
  assert.equal(r.race.handleState('p0', { ...(r.race.entries.get('p0').state), seq: 0 }), false, 'duplicate sequence number');
  assert.equal(r.race.handleState('intruder', { x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, st: 0, f: 0, seq: 1, ep: 0 }), false);
  r.race.stop();
});

test('respawn: server puts you back on the last checkpoint, rate limited, old packets ignored', (t) => {
  const r = makeRace(t, 2, { map: 'city', time: 'day', laps: 1 }); r.race.start(); r.advance(3000);
  r.drive('p0', gridPose(r.path, 0).s, 22 + r.cpS[0] + 60, 65);                       // pass checkpoint 1
  assert.equal(r.race.entries.get('p0').tracker.next, 1);
  const pose = r.race.respawn('p0');
  const cp = roadPose(r.path, r.cpS[0]);
  assert.ok(Math.hypot(pose.x - cp.x, pose.z - cp.z) < 0.1); assert.equal(pose.epoch, 1);
  assert.equal(r.race.respawn('p0'), null, 'cooldown');
  assert.equal(r.at('p0', r.cpS[0] + 100, 50, { ep: 0 }), false, 'a packet from before the respawn is dropped');
  assert.equal(r.at('p0', r.cpS[0] + 2, 10, { ep: 1 }), true);
  r.advance(3000);
  assert.ok(r.race.respawn('p0'));
  r.race.stop();
  // before any checkpoint you return to your grid slot
  const fresh = makeRace(t, 2); fresh.race.start(); fresh.advance(3000);
  const g = gridPose(fresh.path, 1); const p = fresh.race.respawn('p1');
  assert.ok(Math.hypot(p.x - g.x, p.z - g.z) < 0.1);
  fresh.race.stop();
});

test('a player who leaves or is gone is DNF; the race goes on and ends when the others are done', (t) => {
  const r = makeRace(t, 3, { map: 'city', time: 'day', laps: 1 }); r.race.start(); r.advance(3000);
  r.race.playerGone('p2', 'left');
  assert.equal(r.race.phase, 'racing');
  r.race.playerGone('p1', 'dnf');
  assert.equal(r.race.phase, 'racing', 'p0 is still racing');
  let s = gridPose(r.path, 0).s;
  while (r.race.phase === 'racing') { s += 4.5; r.at('p0', s % r.path.length, 68); r.advance(66); }
  const res = r.of('race:finished')[0];
  assert.equal(res.reason, 'complete');
  assert.equal(res.results[0].id, 'p0'); assert.equal(res.results[0].status, 'finished');
  assert.deepEqual(res.results.slice(1).map((x) => x.status).sort(), ['dnf', 'left']);
});

test('after the first finisher the others get a limited time, then they are DNF', (t) => {
  const r = makeRace(t, 2, { map: 'city', time: 'day', laps: 1 }, { FINISH_TIMEOUT_MS: '5000' }); r.race.start(); r.advance(3000);
  let s = gridPose(r.path, 0).s;
  while (r.race.entries.get('p0').status === 'racing') { s += 4.8; r.at('p0', s % r.path.length, 72); r.advance(66); }
  assert.equal(r.race.phase, 'racing');
  r.advance(5100);
  const res = r.of('race:finished')[0];
  assert.equal(res.reason, 'timeout-after-first');
  assert.equal(res.results.find((x) => x.id === 'p1').status, 'dnf');
});

test('maximum race duration ends the race', (t) => {
  const r = makeRace(t, 2, undefined, { MAX_RACE_MS: '20000' }); r.race.start(); r.advance(3000);
  r.advance(20100);
  assert.equal(r.of('race:finished')[0].reason, 'timeout');
  assert.ok(r.of('race:finished')[0].results.every((x) => x.status === 'dnf'));
});

test('all 8 maps produce a valid race (path, checkpoints, 8 grid slots)', (t) => {
  for (const id of ['city', 'desert', 'mountain', 'coastal', 'snow', 'forest', 'industrial', 'neon']) {
    const r = makeRace(t, 8, { map: id, time: 'night', laps: 1 }); r.race.start();
    assert.equal(r.of('race:start')[0].map, id);
    assert.ok(r.path.length > 1000, id);
    for (let i = 0; i < 8; i++) assert.ok(r.path.nearest(...(({ x, z }) => [x, z])(gridPose(r.path, i)), 60).d < 3, id + ' slot ' + i);
    r.race.stop();
  }
});

test('stopping a race clears its timers and never emits again', (t) => {
  const r = makeRace(t, 2); r.race.start(); r.advance(3000); r.race.stop();
  const n = r.events.length; r.advance(100000); assert.equal(r.events.length, n);
});

/** Drives p0 with a perfectly even 50 ms sampling clock but jittery network arrival; returns the per-car timeline the clients would see. */
function jitteredTimeline(t, withCt) {
  const r = makeRace(t, 2); r.race.start(); r.advance(3000);
  const base = r.now(), clientOffset = 777_123.4;                 // the client's performance.now() is unrelated to the server clock
  const rows = [];
  const s0 = gridPose(r.path, 0).s;
  let sent = 0;
  for (let k = 0; k < 120; k++) {
    const sampleAt = base + k * 50, delay = 8 + ((k * 7919) % 31);   // 8..38 ms of network delay, different every packet
    const arrive = sampleAt + delay;
    while (r.now() < arrive) r.advance(Math.min(5, arrive - r.now()));
    const p = roadPose(r.path, s0 + 3 + k * 0.8);
    r.race.handleState('p0', { x: p.x, y: 0, z: p.z, yaw: p.yaw, vx: 0, vz: -16, st: 0, f: 0, seq: ++sent, ep: 0, ct: withCt ? sampleAt - clientOffset : null });
  }
  r.advance(100);
  for (const m of r.of('race:snap')) for (const row of m.p) if (row[0] === 'p0') rows.push(m.t - row[9]);
  r.race.stop();
  return rows;
}
const gaps = (a) => a.slice(10).map((v, i) => v - a.slice(10)[i - 1]).slice(1);

test('smooth remote cars: with the client timestamp, samples are evenly spaced even when the network delay jitters 8-38 ms', (t) => {
  const rows = jitteredTimeline(t, true);
  assert.ok(rows.length > 80, `got ${rows.length} rows`);
  const g = gaps(rows), spread = Math.max(...g) - Math.min(...g);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i] > rows[i - 1], 'timeline strictly increases');
  assert.ok(spread < 3, `gap spread ${spread.toFixed(1)} ms (jitter without ct would be ~30 ms)`);
});

test('older clients (no ct) still work: arrival time is used', (t) => {
  const rows = jitteredTimeline(t, false);
  assert.ok(rows.length > 60);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i] > rows[i - 1]);
});

test('a client whose clock restarts (page reload) gets a correct timeline again', (t) => {
  const r = makeRace(t, 2); r.race.start(); r.advance(3000);
  const s0 = gridPose(r.path, 0).s;
  for (let k = 0; k < 30; k++) { const p = roadPose(r.path, s0 + 3 + k * 0.5); r.race.handleState('p0', { x: p.x, y: 0, z: p.z, yaw: p.yaw, vx: 0, vz: -10, st: 0, f: 0, seq: k, ep: 0, ct: 900000 + k * 50 }); r.advance(50); }
  for (let k = 0; k < 30; k++) { const p = roadPose(r.path, s0 + 20 + k * 0.5); r.race.handleState('p0', { x: p.x, y: 0, z: p.z, yaw: p.yaw, vx: 0, vz: -10, st: 0, f: 0, seq: 100 + k, ep: 0, ct: 500 + k * 50 }); r.advance(50); }
  const rows = []; for (const m of r.of('race:snap')) for (const row of m.p) rows.push([m.t, row[9]]);
  const last = rows[rows.length - 1];
  assert.ok(last[1] < 300, `age after the reset is ${last[1]} ms (must not be stuck in the past)`);
  r.race.stop();
});
