import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeName, sanitizeRoomCode, validateState, validateVehicle, validateSettings, defaultSettings, createLimiter, ROOM_CODE_ALPHABET } from '../src/validation.js';
import { loadConfig, makeOriginChecker } from '../src/config.js';

test('names are stripped of markup/control characters and limited to 16 characters', () => {
  assert.equal(sanitizeName('  Niku  '), 'Niku');
  assert.equal(sanitizeName('<script>alert(1)</script>'), 'scriptalert1scri');   // tags removed, then cut to 16 characters
  assert.equal(sanitizeName('a'.repeat(40)).length, 16);
  assert.equal(sanitizeName('Ana\u0000\u202Emaria'), 'Anamaria');
  assert.equal(sanitizeName('   '), 'Driver');
  assert.equal(sanitizeName(12345), 'Driver');
  assert.equal(sanitizeName(null), 'Driver');
  assert.equal(sanitizeName('A   B'), 'A B');
  assert.equal(sanitizeName('Zoë 速度'), 'Zoë 速度');
});

test('room codes: normalised, exactly 6 characters, no ambiguous letters', () => {
  assert.equal(sanitizeRoomCode('abc234'), 'ABC234');
  assert.equal(sanitizeRoomCode(' ab-c2 34 '), 'ABC234');
  assert.equal(sanitizeRoomCode('ABC23'), null);
  assert.equal(sanitizeRoomCode('ABC2345'), null);
  assert.equal(sanitizeRoomCode('ABCO23'), null);   // letter O
  assert.equal(sanitizeRoomCode('ABC023'), null);   // zero
  assert.equal(sanitizeRoomCode('ABCI23'), null);
  assert.equal(sanitizeRoomCode('ABC123'), null);   // digit one
  assert.equal(sanitizeRoomCode({}), null);
  assert.equal(sanitizeRoomCode('x'.repeat(500)), null);
  assert.ok(!/[01OI]/.test(ROOM_CODE_ALPHABET));
});

test('vehicle: only catalogue ids, config limited to short plain strings', () => {
  assert.deepEqual(validateVehicle({ id: 'vega', config: { paint: '#d7261e' } }), { id: 'vega', config: { paint: '#d7261e' } });
  assert.equal(validateVehicle({ id: 'not-a-car' }), null);
  assert.equal(validateVehicle('vega'), null);
  const v = validateVehicle({ id: 'rook', config: { paint: '#fff', evil: '<img onerror=x>', 'bad key!': 'x', num: 5, long: 'x'.repeat(100) } });
  assert.deepEqual(v.config, { paint: '#fff' });
  assert.ok(validateVehicle({ id: 'blitz' }));    // motorcycles are accepted too
});

test('settings: valid map / time / laps only', () => {
  const cur = defaultSettings();
  assert.deepEqual(validateSettings({ map: 'snow', time: 'night', laps: 2 }, cur), { map: 'snow', time: 'night', laps: 2 });
  assert.equal(validateSettings({ map: 'mars' }, cur), null);
  assert.equal(validateSettings({ time: 'noon' }, cur), null);
  assert.equal(validateSettings({ laps: 0 }, cur), null);
  assert.equal(validateSettings({ laps: 99 }, cur), null);
  assert.equal(validateSettings({ laps: 2.5 }, cur), null);
  assert.equal(validateSettings('x', cur), null);
  assert.deepEqual(validateSettings({}, cur), cur);
});

test('all 8 maps and all 4 time presets are accepted', () => {
  for (const map of ['city', 'desert', 'mountain', 'coastal', 'snow', 'forest', 'industrial', 'neon']) assert.ok(validateSettings({ map }, defaultSettings()), map);
  for (const time of ['sunrise', 'day', 'sunset', 'night']) assert.ok(validateSettings({ time }, defaultSettings()), time);
});

test('state packets: malformed ones are rejected, numbers are clamped and rounded', () => {
  assert.equal(validateState(null), null);
  assert.equal(validateState({ x: 'a', z: 1, yaw: 0, vx: 0, vz: 0 }), null);
  assert.equal(validateState({ x: NaN, z: 1, yaw: 0, vx: 0, vz: 0 }), null);
  assert.equal(validateState({ x: Infinity, z: 1, yaw: 0, vx: 0, vz: 0 }), null);
  assert.equal(validateState({ x: 1e9, z: 1, yaw: 0, vx: 0, vz: 0 }), null);
  assert.equal(validateState([1, 2, 3]), null);
  const s = validateState({ x: 1.23456, z: -2, yaw: 1, vx: 9999, vz: 1, st: 7, f: 255, seq: 3, ep: 1 });
  assert.equal(s.x, 1.23); assert.equal(s.vx, 300); assert.equal(s.st, 1); assert.equal(s.f, 7); assert.equal(s.seq, 3); assert.equal(s.ep, 1);
});

test('token bucket limiter', () => {
  let t = 0; const ok = createLimiter({ rate: 2, burst: 3 }, () => t);
  assert.deepEqual([ok(), ok(), ok(), ok()], [true, true, true, false]);
  t += 1000; assert.deepEqual([ok(), ok(), ok()], [true, true, false]);
});

test('config: defaults, bounds and CORS origin matching', () => {
  const c = loadConfig({});
  assert.equal(c.port, 3001); assert.equal(c.maxPlayers, 8); assert.equal(c.production, false);
  assert.equal(loadConfig({ PORT: '8080' }).port, 8080);
  assert.equal(loadConfig({ PORT: 'abc' }).port, 3001);
  assert.equal(loadConfig({ PORT: '0' }).port, 0);          // regression: PORT=0 used to be clamped to 1
  assert.equal(loadConfig({ PORT: '70000' }).port, 65535);
  assert.equal(loadConfig({ PORT: '-5' }).port, 0);
  assert.equal(loadConfig({ RECONNECT_GRACE_MS: '5' }).reconnectGraceMs, 1000);
  const prod = makeOriginChecker(loadConfig({ NODE_ENV: 'production', CORS_ORIGINS: 'https://game.example.com, https://*.vercel.app' }));
  assert.ok(prod('https://game.example.com')); assert.ok(prod('https://my-game-git-x.vercel.app'));
  assert.ok(!prod('https://evil.example.com')); assert.ok(!prod('https://game.example.com.evil.com')); assert.ok(!prod('http://localhost:5173'));
  assert.ok(prod(undefined));
  const none = makeOriginChecker(loadConfig({ NODE_ENV: 'production' }));
  assert.ok(!none('https://anything.com'));
  const dev = makeOriginChecker(loadConfig({}));
  assert.ok(dev('http://localhost:5173')); assert.ok(dev('http://192.168.1.20:5173')); assert.ok(!dev('https://evil.com'));
  assert.ok(makeOriginChecker(loadConfig({ NODE_ENV: 'production', CORS_ORIGINS: '*' }))('https://x.com'));
});
