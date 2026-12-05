// Deployment readiness (Vercel + GitHub). Static checks; dist/ checks run only when a build exists.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, finish } from './helpers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const walk = (d, out = []) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p, out) : out.push(p); } return out; };

const v = JSON.parse(read('vercel.json'));
check('vercel.json: build command, output dir and install command', v.buildCommand === 'npm run build' && v.outputDirectory === 'dist' && v.installCommand === 'npm ci');
const hdr = (src) => (v.headers.find((h) => h.source === src) || { headers: [] }).headers.map((x) => x.key + ':' + x.value).join('|');
check('service worker is never cached by the CDN/browser', /Cache-Control:no-cache/.test(hdr('/sw.js')));
check('hashed /assets are immutable, index.html is revalidated', /immutable/.test(hdr('/assets/(.*)')) && /must-revalidate/.test(hdr('/index.html')));
check('manifest served with the manifest content type', /application\/manifest\+json/.test(hdr('/manifest.webmanifest')));
const pkg = JSON.parse(read('package.json'));
check('package.json: build script, engines, lockfile present', pkg.scripts.build === 'vite build' && !!pkg.engines.node && existsSync(join(root, 'package-lock.json')));
check('vite base is relative ("./"), so the game works at any URL/path', /base: '\.\/'/.test(read('vite.config.js')));
check('.gitignore excludes node_modules and dist', /node_modules/.test(read('.gitignore')) && /^dist$/m.test(read('.gitignore')));
check('GitHub Actions workflow present', existsSync(join(root, '.github/workflows/ci.yml')));

const src = walk(join(root, 'src')).concat([join(root, 'index.html'), join(root, 'public/manifest.webmanifest'), join(root, 'vercel.json')]);
const bad = src.filter((p) => /localhost|127\.0\.0\.1|ws:\/\/|http:\/\/(?!www\.w3\.org)/.test(readFileSync(p, 'utf8')));
check('no localhost / insecure URLs hard-coded in the source', bad.length === 0, bad.map((p) => relative(root, p)).join(', '));

const dist = join(root, 'dist');
if (existsSync(join(dist, 'index.html'))) {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('data:') && !u.startsWith('#'));
  check('dist/index.html: no absolute-root asset paths (/assets/...)', refs.every((u) => !u.startsWith('/')), refs.filter((u) => u.startsWith('/')).join(', '));
  check('dist/index.html: every referenced local file exists', refs.filter((u) => !/^https?:/.test(u)).every((u) => existsSync(join(dist, u.split('?')[0]))));
  // URL-shaped matches only: the bare word "localhost" legitimately appears inside socket.io-client/engine.io-client (default hostname when there is no `location`).
  const LOCAL_URL = /(?:https?|wss?):\/\/(?:localhost|127\.0\.0\.1|\[::1\])|localhost:\d+|127\.0\.0\.1/;
  const leaks = walk(dist).filter((p) => /\.(js|html|css|webmanifest)$/.test(p) && LOCAL_URL.test(readFileSync(p, 'utf8')));
  check('dist/: no localhost URLs in the production build', leaks.length === 0, leaks.map((p) => relative(dist, p)).join(', '));
  check('dist/: production build has no testing tools', !walk(dist).some((p) => /\.js$/.test(p) && readFileSync(p, 'utf8').includes('window.__game')));
} else console.log('SKIP  dist checks (run npm run build first)');
finish('deploy.test');
