// The multiplayer server is deployed on its own (Railway "Root Directory" = server), so it cannot import files from ../src.
// This script copies the few PURE game files the server needs (map layout, vehicle ids, race maths) into server/src/shared/.
//   node scripts/sync-shared.mjs          copy
//   node scripts/sync-shared.mjs --check  fail if the copies are out of date (used by the tests)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SHARED = [
  ['src/maps/mapData.js', 'server/src/shared/mapData.js'],
  ['src/maps/trackPath.js', 'server/src/shared/trackPath.js'],
  ['src/maps/lighting.js', 'server/src/shared/lighting.js'],
  ['src/maps/raceMath.js', 'server/src/shared/raceMath.js'],
  ['src/game/vehicles.js', 'server/src/shared/vehicles.js'],
];
const HEADER = '// AUTO-GENERATED COPY of the frontend file. Do not edit here: change the original and run "npm run sync:shared".\n';

export function expected(from) { return HEADER + readFileSync(join(root, from), 'utf8'); }
export function outOfDate() {
  return SHARED.filter(([from, to]) => !existsSync(join(root, to)) || readFileSync(join(root, to), 'utf8') !== expected(from)).map(([, to]) => to);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--check')) {
    const bad = outOfDate();
    if (bad.length) { console.error('Out of date: ' + bad.join(', ') + '\nRun: npm run sync:shared'); process.exit(1); }
    console.log('server/src/shared is in sync with the frontend.');
  } else {
    mkdirSync(join(root, 'server/src/shared'), { recursive: true });
    for (const [from, to] of SHARED) writeFileSync(join(root, to), expected(from));
    console.log(`Copied ${SHARED.length} files to server/src/shared/`);
  }
}
