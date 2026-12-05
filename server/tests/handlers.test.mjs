import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, lobby, car } from './helpers.mjs';
import { getPath, getMap } from '../src/shared/mapData.js';
import { roadPose, gridPose } from '../src/shared/raceMath.js';

const withTimers = (t) => { t.mock.timers.reset(); t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] }); };
const state = (path, s, v = 60, seq = 0, ep = 0) => { const p = roadPose(path, s); return { x: p.x, y: 0, z: p.z, yaw: p.yaw, vx: 0, vz: -v, st: 0, f: 0, seq, ep }; };

test('two players connect: create + join, both receive the room, usernames are sanitised', async () => {
  const c = setup();
  const a = c.io.connect(), b = c.io.connect();
  const created = await a.request('room:create', { name: '<b>Alice</b>', vehicle: car('vega') });
  assert.equal(created.ok, true); assert.match(created.code, /^[A-HJ-NP-Z2-9]{6}$/); assert.ok(created.token && created.playerId);
  assert.equal(created.room.players[0].name, 'bAliceb'); assert.equal(created.room.players[0].host, true);
  const joined = await b.request('room:join', { code: created.code.toLowerCase(), name: 'Bob', vehicle: car('blitz') });
  assert.equal(joined.ok, true); assert.equal(joined.room.players.length, 2);
  assert.equal(joined.room.players[1].vehicle.id, 'blitz');
  assert.equal(a.last('room:update').players.length, 2, 'host is told about the new player');
  assert.equal(joined.room.players.length, 2, 'the joiner gets the member list in the acknowledgement');
  for (const u of a.events('room:update')) assert.ok(!JSON.stringify(u).includes(created.token));
});

test('errors are clear: invalid code, unknown room, bad vehicle falls back to the default', async () => {
  const c = setup();
  const x = c.io.connect();
  assert.equal((await x.request('room:join', { code: '12', name: 'X' })).error.code, 'INVALID_CODE');
  assert.equal((await x.request('room:join', { code: 'ZZZZZZ', name: 'X' })).error.code, 'ROOM_NOT_FOUND');
  assert.equal((await x.request('room:join', null)).error.code, 'INVALID_CODE');
  assert.equal((await x.request('room:join', 'garbage')).error.code, 'INVALID_CODE');
  assert.equal((await x.request('room:ready', { ready: true })).error.code, 'NOT_IN_ROOM');
  const made = await x.request('room:create', { name: 'X', vehicle: { id: 'tank' } });
  assert.equal(made.room.players[0].vehicle.id, 'vega');
});

test('multiple players (up to 8): the 9th gets "room full"', async () => {
  const c = setup();
  const { code, sockets } = await lobby(c, 8);
  assert.equal(sockets.length, 8);
  assert.equal(sockets[0].last('room:update').players.length, 8);
  const late = c.io.connect();
  const res = await late.request('room:join', { code, name: 'Late' });
  assert.equal(res.ok, false); assert.equal(res.error.code, 'ROOM_FULL'); assert.match(res.error.message, /full/i);
});

test('lobby: settings (host only), ready flags and start validation', async () => {
  const c = setup();
  const host = c.io.connect(), g = c.io.connect();
  const { code } = await host.request('room:create', { name: 'H' });
  assert.equal((await host.request('race:start')).error.code, 'NEED_PLAYERS');
  await g.request('room:join', { code, name: 'G' });
  assert.equal((await host.request('race:start')).error.code, 'NOT_READY');
  assert.equal((await g.request('race:start')).error.code, 'NOT_HOST');
  assert.equal((await g.request('room:settings', { map: 'snow' })).error.code, 'NOT_HOST');
  assert.equal((await host.request('room:settings', { map: 'atlantis' })).error.code, 'BAD_REQUEST');
  assert.equal((await host.request('room:settings', { map: 'neon', time: 'night', laps: 2 })).ok, true);
  assert.deepEqual(g.last('room:update').settings, { map: 'neon', time: 'night', laps: 2 });
  await g.request('room:ready', { ready: true });
  assert.equal(host.last('room:update').canStart.ok, true);
  await g.request('room:ready', { ready: false });
  assert.equal(host.last('room:update').canStart.ok, false);
  assert.equal((await g.request('room:vehicle', { vehicle: { id: 'comet', config: { paint: '#fff' } } })).ok, true);
  assert.equal(host.last('room:update').players[1].vehicle.id, 'comet');
  assert.equal((await g.request('room:vehicle', { vehicle: { id: 'nope' } })).error.code, 'BAD_REQUEST');
});

test('race start: everybody gets race:start with the same settings; late joiners are refused', async (t) => {
  withTimers(t);
  const c = setup({}, t);
  const { host, guests, code, sockets } = await lobby(c, 3);
  await host.request('room:settings', { map: 'forest', time: 'sunrise', laps: 1 });
  for (const g of guests) await g.request('room:ready', { ready: true });
  const res = await host.request('race:start');
  assert.equal(res.ok, true);
  for (const s of sockets) {
    const st = s.last('race:start');
    assert.equal(st.map, 'forest'); assert.equal(st.time, 'sunrise'); assert.equal(st.laps, 1); assert.equal(st.startsIn, 3000);
    assert.equal(Object.keys(st.grid).length, 3);
    assert.equal(s.last('room:update').status, 'countdown');
  }
  const late = c.io.connect();
  assert.equal((await late.request('room:join', { code, name: 'Late' })).error.code, 'RACE_IN_PROGRESS');
  assert.equal((await host.request('race:start')).error.code, 'BAD_STATE');
  c.tick(3000);
  for (const s of sockets) { assert.equal(s.events('race:go').length, 1); assert.equal(s.last('room:update').status, 'racing'); }
  assert.equal((await guests[0].request('room:ready', { ready: true })).error.code, 'BAD_STATE');
  c.races.get(code).stop();
});

test('position sync: states from one player reach everybody as compact snapshots, rate limited', async (t) => {
  withTimers(t);
  const c = setup({}, t);
  const { host, guests, code, sockets } = await lobby(c, 2);
  await host.request('room:settings', { laps: 1 }); await guests[0].request('room:ready', { ready: true });
  await host.request('race:start'); c.tick(3000);
  const path = getPath(getMap('city')); const me = c.rooms.context(guests[0].id).player.id;
  const s0 = gridPose(path, 1).s;
  c.tick(40); guests[0].send('race:state', state(path, s0 + 3, 40, 1));
  c.tick(70);
  for (const s of sockets) {
    const snap = s.last('race:snap');
    assert.ok(snap, 'everybody gets the snapshot'); assert.equal(snap.p[0][0], me);
    const p = roadPose(path, s0 + 3); assert.ok(Math.abs(snap.p[0][1] - p.x) < 0.01); assert.ok(Math.abs(snap.p[0][3] - p.z) < 0.01);
  }
  // flood: 100 packets within the same millisecond: only the first counts
  const before = c.races.get(code).entries.get(me).lastSeq;
  for (let i = 0; i < 100; i++) guests[0].send('race:state', state(path, s0 + 4, 40, 10 + i));
  assert.ok(c.races.get(code).entries.get(me).lastSeq <= before + 10 + 1, 'flood was dropped');
  // garbage never throws
  for (const junk of [null, undefined, 5, 'x', [], {}, { x: 'a' }, { x: NaN, z: 0, yaw: 0, vx: 0, vz: 0 }]) { c.tick(40); host.send('race:state', junk); }
  c.races.get(code).stop();
});

test('full online race over the socket layer: countdown, live leaderboard, finish, results, back to lobby', async (t) => {
  withTimers(t);
  const c = setup({}, t);
  const { host, guests, code, sockets } = await lobby(c, 2);
  await host.request('room:settings', { map: 'city', time: 'day', laps: 1 }); await guests[0].request('room:ready', { ready: true });
  await host.request('race:start'); c.tick(3000);
  const path = getPath(getMap('city')), L = path.length;
  const hid = c.rooms.context(host.id).player.id, gid = c.rooms.context(guests[0].id).player.id;
  let sh = gridPose(path, 0).s, sg = gridPose(path, 1).s, seq = 0;
  for (let i = 0; i < 3000; i++) {
    sh += 4.9; sg += 4.2; seq++;
    host.send('race:state', state(path, sh % L, 74, seq)); guests[0].send('race:state', state(path, sg % L, 63, seq));
    c.tick(66);
    if (c.races.get(code).phase === 'finished') break;
  }
  const board = sockets[0].events('race:board');
  assert.ok(board.length > 50, 'leaderboard updates ~4 times per second');
  const mid = board[Math.floor(board.length / 2)];
  assert.equal(mid.rows[0].id, hid); assert.equal(mid.rows[1].id, gid);
  const results = sockets[1].last('race:finished');
  assert.ok(results, 'finish results were sent'); assert.equal(results.results[0].id, hid); assert.equal(results.results[0].status, 'finished');
  assert.equal(results.results[1].id, gid); assert.ok(results.results[1].time > results.results[0].time);
  assert.equal(sockets[0].last('room:update').status, 'finished');
  assert.equal((await guests[0].request('room:lobby')).error.code, 'NOT_HOST');
  assert.equal((await host.request('room:lobby')).ok, true);
  assert.equal(sockets[1].last('room:update').status, 'lobby');
  assert.ok(sockets[1].last('room:update').players.every((p) => !p.ready));
});

test('respawn request over the socket layer returns a server-chosen pose', async (t) => {
  withTimers(t);
  const c = setup({}, t);
  const { host, guests } = await lobby(c, 2);
  await host.request('room:settings', { laps: 1 }); await guests[0].request('room:ready', { ready: true });
  await host.request('race:start');
  assert.equal((await host.request('race:respawn')).ok, false, 'not during the countdown');
  c.tick(3000);
  const res = await host.request('race:respawn');
  assert.equal(res.ok, true); assert.equal(res.pose.epoch, 1); assert.ok(Number.isFinite(res.pose.x));
  assert.equal((await host.request('race:respawn')).ok, false, 'rate limited');
});

test('disconnect handling: indicator, host reassignment, reconnection with the token (lobby)', async () => {
  const c = setup({ RECONNECT_GRACE_MS: '60000' });
  const { host, guests, code, created } = await lobby(c, 3);
  const g1 = guests[0], g2 = guests[1];
  host.disconnect();
  const u = g1.last('room:update');
  assert.equal(u.players.find((p) => p.id === created.playerId).connected, false);
  assert.equal(u.hostId, u.players[1].id, 'the next player became host');
  assert.equal(u.players.length, 3, 'slot is kept during the grace period');
  const again = c.io.connect();
  const bad = await again.request('room:rejoin', { code, token: 'wrong' });
  assert.equal(bad.error.code, 'BAD_SESSION');
  const ok = await again.request('room:rejoin', { code, token: created.token });
  assert.equal(ok.ok, true); assert.equal(ok.playerId, created.playerId);
  assert.equal(g2.last('room:update').players.find((p) => p.id === created.playerId).connected, true);
});

test('disconnect during a race: other racers continue; reconnecting resumes with race info; a long absence = DNF', async (t) => {
  withTimers(t);
  const c = setup({ RECONNECT_GRACE_MS: '5000' }, t);
  const { host, guests, code, created } = await lobby(c, 3);
  await host.request('room:settings', { laps: 1 });
  for (const g of guests) await g.request('room:ready', { ready: true });
  await host.request('race:start'); c.tick(3000);
  guests[0].disconnect();
  const race = c.races.get(code);
  assert.equal(race.phase, 'racing');
  const gid = [...race.entries.values()].find((e) => e.slot === 1).id;
  assert.equal(race.entries.get(gid).connected, false);
  // comes back in time
  const tokenG = [...c.rooms.getRoom(code).players.values()].find((p) => p.id === gid).token;
  const back = c.io.connect();
  const r = await back.request('room:rejoin', { code, token: tokenG });
  assert.equal(r.ok, true); assert.equal(r.race.phase, 'racing'); assert.equal(r.race.map, 'city'); assert.equal(r.race.grid[gid], 1); assert.equal(race.entries.get(gid).connected, true);
  // the other guest drops and never returns
  guests[1].disconnect();
  c.tick(5100);
  const e2 = [...race.entries.values()].find((e) => e.slot === 2);
  assert.equal(e2.status, 'dnf'); assert.equal(race.phase, 'racing');
  race.stop();
});

test('leaving: leaving player is removed; host leaving mid-lobby transfers host; empty room is deleted', async () => {
  const c = setup();
  const { host, guests, code } = await lobby(c, 2);
  await host.request('room:leave');
  const u = guests[0].last('room:update');
  assert.equal(u.players.length, 1); assert.equal(u.hostId, u.players[0].id);
  await guests[0].request('room:leave');
  assert.equal(c.rooms.roomCount, 0);
  const x = c.io.connect();
  assert.equal((await x.request('room:join', { code, name: 'x' })).error.code, 'ROOM_NOT_FOUND');
});

test('kick: the host can remove a player, who is told and loses access', async () => {
  const c = setup();
  const { host, guests, code } = await lobby(c, 3);
  const victim = guests[0]; const vid = c.rooms.context(victim.id).player.id;
  assert.equal((await guests[1].request('room:kick', { playerId: vid })).error.code, 'NOT_HOST');
  assert.equal((await host.request('room:kick', { playerId: vid })).ok, true);
  assert.equal(victim.events('room:kicked').length, 1);
  assert.equal(host.last('room:update').players.length, 2);
  victim.clear();
  await host.request('room:settings', { laps: 2 });
  assert.equal(victim.events('room:update').length, 0, 'kicked player no longer receives room updates');
  assert.equal((await victim.request('room:ready', { ready: true })).error.code, 'NOT_IN_ROOM');
});

test('abuse: request flood is rate limited; room creation per IP is limited', async () => {
  const c = setup();
  const s = c.io.connect(); let limited = 0;
  for (let i = 0; i < 300; i++) { const r = await s.request('net:ping'); if (!r.ok && r.error.code === 'RATE_LIMITED') limited++; }
  assert.ok(limited > 100, 'flood was limited: ' + limited);
  const c2 = setup(); let refused = 0;
  for (let i = 0; i < 14; i++) { const x = c2.io.connect('9.9.9.9'); const r = await x.request('room:create', { name: 'A' }); if (!r.ok) refused++; }
  assert.equal(refused, 4);
});

test('server never trusts a client-supplied finish: there is no event that can submit a result', async () => {
  const c = setup(); const s = c.io.connect();
  for (const ev of ['race:finish', 'race:finished', 'race:result', 'race:time']) assert.equal((await s.request(ev, { time: 1 })).error.code, 'NO_HANDLER');
});
