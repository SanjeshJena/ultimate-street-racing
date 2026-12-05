import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadConfig } from '../src/config.js';
import { RoomManager } from '../src/roomManager.js';
import { healthPayload } from '../src/server.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('server/src/shared is an exact copy of the frontend files (run "npm run sync:shared" if this fails)', async () => {
  const { outOfDate } = await import(join(root, 'scripts', 'sync-shared.mjs').replace(/\\/g, '/').replace(/^([A-Za-z]):/, 'file:///$1:'));
  assert.deepEqual(outOfDate(), []);
});

test('health payload reports rooms, players and uptime', () => {
  const config = loadConfig({ NODE_ENV: 'test' }); const rooms = new RoomManager({ config });
  rooms.createRoom({ socketId: 'a', name: 'A', vehicle: { id: 'vega', config: {} } });
  const h = healthPayload({ config, rooms, startedAt: 1000, now: () => 11000 });
  assert.deepEqual({ ok: h.ok, status: h.status, uptimeSeconds: h.uptimeSeconds, rooms: h.rooms, players: h.players }, { ok: true, status: 'healthy', uptimeSeconds: 10, rooms: 1, players: 1 });
});

test('deployment files are present and consistent', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'server', 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.start, 'node index.js');
  assert.ok(pkg.dependencies.express && pkg.dependencies['socket.io']);
  const rw = JSON.parse(readFileSync(join(root, 'server', 'railway.json'), 'utf8'));
  assert.equal(rw.deploy.healthcheckPath, '/health'); assert.equal(rw.deploy.startCommand, 'node index.js');
  const env = readFileSync(join(root, 'server', '.env.example'), 'utf8');
  assert.ok(env.includes('CORS_ORIGINS') && env.includes('PORT'));
  assert.ok(!/(password|secret|key)\s*=\s*\S+/i.test(env), 'no secrets in .env.example');
});

test('no hard-coded localhost URL in server source', () => {
  for (const f of ['config.js', 'server.js', 'socketHandlers.js', 'roomManager.js', 'raceManager.js']) {
    const text = readFileSync(join(root, 'server', 'src', f), 'utf8').replace(/\/\/.*$/gm, '');
    if (f === 'config.js') continue; // the dev-origin regular expression legitimately mentions localhost
    assert.ok(!/https?:\/\/localhost/.test(text), f);
  }
});
