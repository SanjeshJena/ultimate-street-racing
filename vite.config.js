import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// __TEST_TOOLS__ switches the development-only hooks (window.__game, the Settings "Testing tools").
//   vite (dev server)            -> true
//   vite build --mode testing    -> true   (npm run build:test, used by the browser smoke test)
//   vite build  (npm run build)  -> false  (release: the code is removed, see scripts/verify-release.mjs)

/** After the build: write dist/sw.js with a content-hash version and the list of built files to precache. */
function pwaPlugin() {
  let outDir = 'dist', root = process.cwd();
  return {
    name: 'usr-pwa-sw',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; root = c.root; },
    closeBundle() {
      const dir = join(root, outDir);
      const files = [];
      const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
      walk(dir);
      const rel = (p) => relative(dir, p).split(sep).join('/');
      const list = files.map(rel).filter((f) => f !== 'sw.js' && !f.endsWith('.map')).sort();
      const hash = createHash('sha256');
      for (const f of list) { hash.update(f); hash.update(readFileSync(join(dir, f))); }
      const version = hash.digest('hex').slice(0, 12);
      const shell = ['./', ...list].map((f) => (f === 'index.html' ? 'index.html' : f));
      const tpl = readFileSync(join(root, 'src/pwa/sw-template.js'), 'utf8');
      const out = tpl.replace("'__BUILD_VERSION__'", JSON.stringify(version)).replace("'__PRECACHE__'", JSON.stringify(shell));
      writeFileSync(join(dir, 'sw.js'), out);
      console.log(`[pwa] sw.js written: version ${version}, ${shell.length} precached files`);
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  define: { __TEST_TOOLS__: JSON.stringify(mode !== 'production') },
  plugins: [pwaPlugin()],
  server: { port: 5173, host: 'localhost' },
  // The physics engine (rapier3d-compat, WebAssembly embedded as text) is ~4.3 MB by itself and is loaded as a separate chunk
  // (see Game.init). The limit is set just above it so the warning still fires if the GAME's own chunk ever grows too big.
  build: { chunkSizeWarningLimit: 4600 },
}));
