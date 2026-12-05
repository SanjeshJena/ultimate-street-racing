// Static release-safety checks (no build needed): testing tools must live only in src/dev and be flag-gated.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, finish } from './helpers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
walk(join(root, 'src')); files.push(join(root, 'index.html'));
const rel = (p) => relative(root, p).replaceAll('\\', '/');
const text = (p) => readFileSync(p, 'utf8');

const TOKENS = ['testAddCoins', 'testUnlockAll', 'test-coins', 'test-unlock', 'Unlock all vehicles', '+50,000'];
const leaks = files.filter((p) => !rel(p).startsWith('src/dev/')).flatMap((p) => TOKENS.filter((t) => text(p).includes(t)).map((t) => `${rel(p)}:${t}`));
check('no testing-tool code or markup outside src/dev/', leaks.length === 0, leaks.join(', '));

const main = text(join(root, 'src/main.js'));
check('window.__game and the test tools import are guarded by __TEST_TOOLS__',
  /if \(typeof __TEST_TOOLS__ !== 'undefined' && __TEST_TOOLS__\) \{[\s\S]*?window\.__game[\s\S]*?import\('\.\/dev\/testTools\.js'\)/s.test(main));
const importers = files.filter((p) => /testTools\.js/.test(text(p)) && !rel(p).startsWith('src/dev/')).map(rel);
check('only main.js (dynamically) references testTools.js', importers.join() === 'src/main.js' && !/^import .*testTools/m.test(main));
const vite = text(join(root, 'vite.config.js'));
check("vite.config.js turns the flag off for the production mode", /__TEST_TOOLS__: JSON\.stringify\(mode !== 'production'\)/.test(vite));
const pkg = JSON.parse(text(join(root, 'package.json')));
check('npm run build uses production mode; build:test uses a separate output folder', pkg.scripts.build === 'vite build' && /--mode testing --outDir dist-test/.test(pkg.scripts['build:test']));
finish('release.test');
