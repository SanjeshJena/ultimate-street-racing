// Runs every Node test suite and fails if any suite fails. Usage: npm test
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
const suites = ['catalog.test.mjs', 'profile.test.mjs', 'nitro.test.mjs', 'compare.test.mjs', 'release.test.mjs', 'physics.test.mjs', 'maps.test.mjs', 'touch.test.mjs', 'mobile.test.mjs', 'pwa.test.mjs', 'deploy.test.mjs', 'multiplayer.test.mjs', 'multiplayer-ui.test.mjs', 'stage1.test.mjs'];
let failed = 0;
for (const s of suites) {
  console.log(`\n########## ${s}`);
  const r = spawnSync(process.execPath, [join(dir, s)], { stdio: 'inherit' });
  if (r.status !== 0) { failed++; console.log(`>>> SUITE FAILED: ${s} (exit ${r.status})`); }
}
// Multiplayer server tests (server/tests): logic, in-memory socket layer, and - when its packages are installed - real Socket.IO
console.log('\n########## server/tests (multiplayer backend)');
const srv = spawnSync(process.execPath, [join(dir, '..', 'server', 'tests', 'run.mjs')], { stdio: 'inherit' });
if (srv.status !== 0) { failed++; console.log('>>> SUITE FAILED: server/tests'); }
console.log(failed ? `\n${failed} suite(s) FAILED` : '\nAll test suites passed');
process.exit(failed ? 1 : 0);
