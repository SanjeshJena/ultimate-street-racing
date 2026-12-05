// Pre-flight check run automatically before `npm run dev`, `npm run build` and `npm test`.
// 1) Node.js version must satisfy what Vite 8 needs (20.19+ or 22.12+).
// 2) Key dependency files must be complete. A download that was interrupted (timeout, antivirus,
//    sync folder, flaky network) leaves truncated files that otherwise fail with unreadable errors.
import { existsSync, statSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wantVite = process.argv.includes('vite');
const problems = [];

const [maj, min] = process.versions.node.split('.').map(Number);
if (!((maj === 20 && min >= 19) || (maj === 22 && min >= 12) || maj > 22)) {
  problems.push(`Node.js ${process.versions.node} is too old. This project needs Node.js 20.19+ or 22.12+ (you can check with "node -v").`);
}

// Exact byte sizes for the pinned versions; for any other version only "not tiny" is enforced.
const EXPECT = {
  '@dimforge/rapier3d-compat': { version: '0.21.0', files: { 'dist/rapier.mjs': 4340292, 'dist/rapier.cjs': 4343409 }, min: 1_000_000 },
  three: { version: '0.187.0', files: { 'build/three.module.js': 658900, 'build/three.core.js': 1474799 }, min: 100_000 },
};
for (const [pkg, spec] of Object.entries(EXPECT)) {
  const dir = join(root, 'node_modules', pkg);
  const pj = join(dir, 'package.json');
  if (!existsSync(pj)) { problems.push(`Package "${pkg}" is not installed.`); continue; }
  let version;
  try { version = JSON.parse(readFileSync(pj, 'utf8')).version; } catch { problems.push(`Package "${pkg}" has an unreadable package.json (incomplete install).`); continue; }
  for (const [file, size] of Object.entries(spec.files)) {
    const f = join(dir, file);
    if (!existsSync(f)) { problems.push(`${pkg}/${file} is missing (incomplete install).`); continue; }
    const actual = statSync(f).size;
    const bad = version === spec.version ? actual !== size : actual < spec.min;
    if (bad) problems.push(`${pkg}/${file} is ${actual} bytes${version === spec.version ? `, expected ${size}` : ''} (incomplete or corrupted download).`);
  }
}
if (wantVite) {
  try {
    const require = createRequire(join(root, 'package.json'));
    require.resolve('vite/package.json');
    await import('rolldown'); // loads Vite's native bundler binary for this OS/CPU
  } catch (e) {
    problems.push(`Vite's bundler could not be loaded (${String(e.message).split('\n')[0]}). The install is probably incomplete.`);
  }
}

if (problems.length) {
  console.error('\n=== Ultimate Street Racing: environment problem ===');
  for (const p of problems) console.error(' - ' + p);
  console.error(`
How to fix:
  1. Close any running dev server, then delete the "node_modules" folder.
  2. Run:  npm cache verify
  3. Run:  npm install
  If npm ci keeps timing out, see "Slow or failing installs" in README.md.
`);
  process.exit(1);
}
