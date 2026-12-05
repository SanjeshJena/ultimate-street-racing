// Runs every *.test.mjs file in this folder with the built-in Node test runner (cross-platform, no globbing needed).
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
import { createRequire } from 'node:module';
const req = createRequire(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'));
const missing = ['express', 'socket.io', 'socket.io-client'].filter((m) => { try { req.resolve(m); return false; } catch { return true; } });
if (missing.length) console.error(`\n!!! WARNING: ${missing.join(', ')} not installed in server/. The REAL Socket.IO test will be SKIPPED (online multiplayer stays unverified). Run: npm --prefix server ci\n`);
const files = readdirSync(dir).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => join(dir, f));
const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(r.status ?? 1);
