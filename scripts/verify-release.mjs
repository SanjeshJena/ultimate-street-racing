// After `npm run build`: fails if development-only code or markup leaked into dist/.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!existsSync(dist)) { console.error('dist/ not found. Run "npm run build" first.'); process.exit(1); }

const FORBIDDEN = ['Testing tools', 'Unlock all vehicles', '+50,000 coins', 'data-test-tool', 'testing-tools', 'window.__game'];
const bad = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs|html|css|map)$/.test(f)) {
      const text = readFileSync(p, 'utf8');
      for (const w of FORBIDDEN) if (text.includes(w)) bad.push(`${p.replace(dist, 'dist')}: contains "${w}"`);
    }
  }
};
walk(dist);
if (bad.length) { console.error('Release check FAILED:\n - ' + bad.join('\n - ')); process.exit(1); }
console.log('Release check passed: no testing tools or debug hooks found in dist/.');
