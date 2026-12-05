import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { RoomManager } from '../src/roomManager.js';
import { ROOM_CODE_ALPHABET } from '../src/validation.js';

const V = { id: 'vega', config: {} };
const mk = (env = {}, extra = {}) => new RoomManager({ config: loadConfig({ NODE_ENV: 'test', ...env }), ...extra });
const join = (m, code, id, name = id) => m.joinRoom({ code, socketId: id, name, vehicle: V });
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

test('create room: unique 6 character code from the safe alphabet, creator is host', () => {
  const m = mk({ MAX_ROOMS: '1000' });
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const { room } = m.createRoom({ socketId: 'c' + i, name: 'A', vehicle: V });
    assert.match(room.code, /^[A-HJ-NP-Z2-9]{6}$/);
    for (const ch of room.code) assert.ok(ROOM_CODE_ALPHABET.includes(ch));
    seen.add(room.code);
  }
  assert.equal(seen.size, 200);
  const { room, player } = m.createRoom({ socketId: 'x', name: 'Host', vehicle: V });
  assert.equal(room.hostId, player.id); assert.equal(room.status, 'lobby'); assert.equal(room.players.size, 1);
});

test('code generation retries on collision and gives up cleanly', () => {
  let n = 0; const seq = 'AAAAAA' + 'AAAAAA' + 'BBBBBB';
  const m = mk({}, { randomChar: () => seq[n++ % seq.length] });
  assert.equal(m.createRoom({ socketId: '1', name: 'a', vehicle: V }).room.code, 'AAAAAA');
  // next attempt generates AAAAAA again (collision) then BBBBBB
  assert.equal(m.createRoom({ socketId: '2', name: 'a', vehicle: V }).room.code, 'BBBBBB');
  const stuck = mk({}, { randomChar: () => 'A' });
  stuck.createRoom({ socketId: '1', name: 'a', vehicle: V });
  assert.equal(code(() => stuck.createRoom({ socketId: '2', name: 'a', vehicle: V })), 'SERVER_BUSY');
});

test('join: works with lower-case / spaced codes; invalid, unknown and double joins are errors', () => {
  const m = mk(); const { room } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  const lower = ' ' + room.code.toLowerCase().slice(0, 3) + '-' + room.code.slice(3).toLowerCase();
  assert.equal(join(m, lower, 'g1').room.code, room.code);
  assert.equal(code(() => join(m, 'ABC', 'g2')), 'INVALID_CODE');
  assert.equal(code(() => join(m, 'O0O0O0', 'g2')), 'INVALID_CODE');
  assert.equal(code(() => join(m, 'ZZZZZZ', 'g2')), 'ROOM_NOT_FOUND');
  assert.equal(code(() => join(m, room.code, 'g1')), 'ALREADY_IN_ROOM');
  assert.equal(code(() => m.createRoom({ socketId: 'h', name: 'H', vehicle: V })), 'ALREADY_IN_ROOM');
  assert.equal(room.players.size, 2);
});

test('room holds 8 players; the 9th gets ROOM_FULL', () => {
  const m = mk(); const { room } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  for (let i = 1; i < 8; i++) join(m, room.code, 'g' + i);
  assert.equal(room.players.size, 8);
  assert.equal(code(() => join(m, room.code, 'late')), 'ROOM_FULL');
  m.leave('g3');
  assert.equal(join(m, room.code, 'late').room.players.size, 8);
});

test('leaving: removes the player; last player leaving deletes the room', () => {
  const m = mk(); const deleted = []; m.on('deleted', (c) => deleted.push(c));
  const { room } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  join(m, room.code, 'g');
  assert.equal(m.leave('g').deleted, false); assert.equal(room.players.size, 1);
  assert.equal(m.leave('h').deleted, true);
  assert.equal(m.roomCount, 0); assert.deepEqual(deleted, [room.code]);
  assert.equal(m.leave('nobody'), null);
});

test('host leaving hands the host role to the longest-present player', () => {
  const m = mk(); const { room, player: host } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  const a = join(m, room.code, 'a').player, b = join(m, room.code, 'b').player;
  m.leave('h');
  assert.equal(room.hostId, a.id); assert.notEqual(room.hostId, host.id);
  m.leave('a'); assert.equal(room.hostId, b.id);
});

test('host disconnect reassigns host at once; the old host keeps a slot and can come back as a normal player', () => {
  const m = mk(); const { room, player: host } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  const a = join(m, room.code, 'a').player;
  m.markDisconnected('h');
  assert.equal(room.hostId, a.id); assert.equal(room.players.get(host.id).connected, false);
  m.rejoin({ code: room.code, token: host.token, socketId: 'h2' });
  assert.equal(room.hostId, a.id); assert.equal(room.players.get(host.id).connected, true);
  clearTimeout(host.graceTimer);
});

test('ready system: toggles, resets when settings change, host is counted as ready automatically', () => {
  const m = mk(); const { room } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  const g = join(m, room.code, 'g').player;
  assert.equal(m.canStart(room).code, 'NOT_READY');
  m.setReady('g', true); assert.equal(g.ready, true);
  assert.equal(m.canStart(room).ok, true);
  m.setReady('g', false); assert.equal(g.ready, false);
  m.setReady('g', true);
  m.setSettings('h', { map: 'snow', time: 'night', laps: 2 });
  assert.equal(g.ready, false, 'changing the settings clears everyone\'s ready flag');
  assert.deepEqual(room.settings, { map: 'snow', time: 'night', laps: 2 });
});

test('start validation: needs 2+ players, everyone ready and connected', () => {
  const m = mk(); const { room } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  assert.equal(m.canStart(room).code, 'NEED_PLAYERS');
  join(m, room.code, 'a'); join(m, room.code, 'b');
  m.setReady('a', true);
  assert.equal(m.canStart(room).code, 'NOT_READY'); assert.match(m.canStart(room).reason, /1 player/);
  m.setReady('b', true); assert.equal(m.canStart(room).ok, true);
  m.markDisconnected('b'); assert.equal(m.canStart(room).ok, false);
  room.players.forEach((p) => clearTimeout(p.graceTimer));
});

test('only the host can change settings, kick or go back to the lobby', () => {
  const m = mk(); const { room } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  const g = join(m, room.code, 'g').player;
  assert.equal(code(() => m.setSettings('g', { map: 'snow', time: 'day', laps: 3 })), 'NOT_HOST');
  assert.equal(code(() => m.kick('g', room.hostId)), 'NOT_HOST');
  assert.equal(code(() => m.kick('h', 'h-self')), 'BAD_REQUEST');
  assert.equal(code(() => m.kick('h', 'unknown')), 'BAD_REQUEST');
  const res = m.kick('h', g.id);
  assert.equal(res.player.id, g.id); assert.equal(room.players.size, 1);
  assert.equal(m.isInRoom('g'), false);
  room.status = 'finished'; assert.equal(code(() => m.backToLobby('x')), 'NOT_IN_ROOM');
});

test('joining a room whose race has started is refused; actions outside a room fail', () => {
  const m = mk(); const { room } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  room.status = 'racing';
  assert.equal(code(() => join(m, room.code, 'late')), 'RACE_IN_PROGRESS');
  room.status = 'countdown'; assert.equal(code(() => join(m, room.code, 'late')), 'RACE_IN_PROGRESS');
  room.status = 'finished'; assert.equal(code(() => join(m, room.code, 'late')), 'RACE_IN_PROGRESS');
  assert.equal(code(() => m.setReady('stranger', true)), 'NOT_IN_ROOM');
  room.status = 'racing'; assert.equal(code(() => m.setReady('h', true)), 'BAD_STATE');
});

test('reconnect: right token works (also during a race), wrong token / room does not', () => {
  const m = mk(); const { room, player } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  join(m, room.code, 'g');
  room.status = 'racing';
  m.markDisconnected('h');
  assert.equal(code(() => m.rejoin({ code: room.code, token: 'nope', socketId: 'h2' })), 'BAD_SESSION');
  assert.equal(code(() => m.rejoin({ code: 'ZZZZZZ', token: player.token, socketId: 'h2' })), 'ROOM_NOT_FOUND');
  assert.equal(code(() => m.rejoin({ code: 'bad', token: player.token, socketId: 'h2' })), 'INVALID_CODE');
  const r = m.rejoin({ code: room.code, token: player.token, socketId: 'h2' });
  assert.equal(r.player.id, player.id); assert.equal(r.player.connected, true);
  assert.equal(m.context('h2').player.id, player.id);
});

test('disconnected players are removed after the grace period (lobby), and rooms with nobody left disappear', async () => {
  const m = mk({ RECONNECT_GRACE_MS: '1000' });
  const removed = []; m.on('removed', (e) => removed.push(e.reason));
  const { room } = m.createRoom({ socketId: 'h', name: 'H', vehicle: V });
  join(m, room.code, 'g');
  m.markDisconnected('g');
  assert.equal(room.players.size, 2);
  await new Promise((r) => setTimeout(r, 1150));
  assert.equal(room.players.size, 1); assert.deepEqual(removed, ['timeout']);
  m.markDisconnected('h');
  await new Promise((r) => setTimeout(r, 1150));
  assert.equal(m.roomCount, 0);
});

test('sweep deletes idle rooms and rooms whose players are all gone', () => {
  let t = 1_000_000; const m = mk({ ROOM_IDLE_MS: '60000', RECONNECT_GRACE_MS: '5000' }, { now: () => t });
  const a = m.createRoom({ socketId: 'a', name: 'A', vehicle: V }).room;
  const b = m.createRoom({ socketId: 'b', name: 'B', vehicle: V }).room;
  t += 30_000; m.touch(b);
  t += 40_000;                       // a idle 70 s, b idle 40 s
  assert.deepEqual(m.sweep(), [a.code]);
  assert.ok(m.getRoom(b.code));
  m.markDisconnected('b'); clearTimeout(b.players.values().next().value.graceTimer);
  t += 6_000;
  assert.deepEqual(m.sweep(), [b.code]); assert.equal(m.roomCount, 0);
});

test('room limit', () => {
  const m = mk({ MAX_ROOMS: '2' });
  m.createRoom({ socketId: '1', name: 'a', vehicle: V }); m.createRoom({ socketId: '2', name: 'a', vehicle: V });
  assert.equal(code(() => m.createRoom({ socketId: '3', name: 'a', vehicle: V })), 'SERVER_BUSY');
});

test('snapshots never contain tokens or socket ids', () => {
  const m = mk(); const { room } = m.createRoom({ socketId: 'secret-socket', name: 'H', vehicle: V });
  join(m, room.code, 'g');
  const text = JSON.stringify(m.snapshot(room));
  assert.ok(!text.includes('token')); assert.ok(!text.includes('secret-socket')); assert.ok(!text.includes('socketId'));
  assert.equal(m.snapshot(room).players.filter((p) => p.host).length, 1);
});
