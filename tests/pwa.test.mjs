// PWA configuration + service worker behaviour (the real sw-template.js is executed against a mocked Cache Storage).
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { check, finish } from './helpers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

// ---------- manifest + icons + index.html
const m = JSON.parse(read('public/manifest.webmanifest'));
check('manifest: name and short_name', m.name === 'Ultimate Street Racing' && m.short_name && m.short_name.length <= 12);
check('manifest: start_url, scope and id are relative (work on any host/path)', !/^https?:|^\//.test(m.start_url) && m.scope === './' && !/^https?:/.test(m.id));
check('manifest: app-like display and landscape', ['fullscreen', 'standalone'].includes(m.display) && m.orientation === 'landscape');
check('manifest: theme and background colours', /^#[0-9a-f]{6}$/i.test(m.theme_color) && /^#[0-9a-f]{6}$/i.test(m.background_color));
const png = (p) => { const b = readFileSync(join(root, 'public', p)); return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); };
const sizes = m.icons.filter((i) => i.type === 'image/png').map((i) => `${i.purpose}:${i.sizes}`);
check('manifest: 192 and 512 icons, any + maskable', ['any:192x192', 'any:512x512', 'maskable:192x192', 'maskable:512x512'].every((s) => sizes.includes(s)), sizes.join(' '));
check('every manifest icon exists and has its declared size', m.icons.every((i) => existsSync(join(root, 'public', i.src)) && (i.type !== 'image/png' || png(i.src) === i.sizes)));
const html = read('index.html');
check('index.html links the manifest, apple-touch-icon and theme colour', /rel="manifest" href="\.\/manifest\.webmanifest"/.test(html) && /apple-touch-icon/.test(html) && /name="theme-color"/.test(html));
check('index.html viewport: device width, viewport-fit=cover', /width=device-width/.test(html) && /viewport-fit=cover/.test(html));
check('apple web-app meta present (iOS home screen)', /apple-mobile-web-app-capable/.test(html) && png('icons/apple-touch-icon.png') === '180x180');
check('main.js registers the service worker', /registerServiceWorker/.test(read('src/main.js')));
check('registration is production-only and https/localhost-only', /import\.meta\.env\.PROD/.test(read('src/pwa/register.js')) && /isSecureContext/.test(read('src/pwa/register.js')));

// ---------- service worker behaviour with mocks
function makeEnv(version, files, { origin = 'https://game.test', net = {} } = {}) {
  const stores = env0.stores;
  const mkCache = (name) => {
    const map = stores.get(name) || new Map(); stores.set(name, map);
    return {
      async addAll(reqs) { for (const r of reqs) { const url = typeof r === 'string' ? r : r.url; if (!(url in net) && !net.__all) throw new Error('404 ' + url); map.set(url, { url, ok: true, body: net[url] ?? 'x', clone() { return this; } }); } },
      async put(req, res) { map.set(typeof req === 'string' ? req : req.url, res); },
      async keys() { return [...map.keys()].map((url) => ({ url })); },
      async delete(k) { return map.delete(typeof k === 'string' ? k : k.url); },
    };
  };
  const handlers = {};
  const self = {
    registration: { scope: origin + '/' }, location: { origin },
    clients: { claimed: false, async claim() { this.claimed = true; } },
    skipped: false, skipWaiting() { this.skipped = true; },
    addEventListener: (n, f) => { handlers[n] = f; },
  };
  const ctx = {
    self, URL, Request: class { constructor(u, o) { this.url = u; Object.assign(this, o); this.headers = { has: () => false }; this.method = 'GET'; } },
    Response: { error: () => ({ error: true }) },
    caches: {
      open: async (n) => mkCache(n), keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n),
      match: async (req) => { const u = typeof req === 'string' ? req : req.url; for (const m2 of stores.values()) if (m2.has(u)) return m2.get(u); return undefined; },
    },
    fetch: async (req) => { const u = req.url; ctx.fetched.push(u); if (ctx.offline) throw new TypeError('offline'); return { url: u, ok: true, status: 200, type: 'basic', body: 'net:' + u, clone() { return this; } }; },
    fetched: [], offline: false, console,
  };
  const src = read('src/pwa/sw-template.js').replace("'__BUILD_VERSION__'", JSON.stringify(version)).replace("'__PRECACHE__'", JSON.stringify(files));
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const run = async (name, ev) => { let p; ev.waitUntil = (x) => { p = x; }; ev.respondWith = (x) => { ev._resp = x; }; handlers[name]?.(ev); await p; return ev._resp ? await ev._resp : undefined; };
  return { ctx, self, handlers, run, stores };
}
const env0 = { stores: new Map() };
const FILES = ['./', 'index.html', 'assets/index-AAA.js', 'assets/index-AAA.css', 'manifest.webmanifest', 'icons/icon-192.png'];
const all = Object.fromEntries(FILES.map((f) => [new URL(f, 'https://game.test/').href, 'x'])); all.__all = true;

const v1 = makeEnv('v1', FILES, { net: all });
await v1.run('install', {});
check('install precaches the whole app shell in a versioned cache', v1.stores.has('usr-v1') && v1.stores.get('usr-v1').size === FILES.length);
check('install does NOT skipWaiting by itself (a running race is never swapped under the player)', v1.self.skipped === false);
await v1.handlers.message({ data: { type: 'SKIP_WAITING' } });
check('SKIP_WAITING message activates the new worker', v1.self.skipped === true);

// old versions are removed on activate
env0.stores.set('usr-v0', new Map([['old', 1]])); env0.stores.set('other-app', new Map());
const v2 = makeEnv('v2', FILES, { net: all });
await v2.run('install', {}); await v2.run('activate', {});
check('activate deletes older game caches (no old versions kept)', !v2.stores.has('usr-v0') && !v2.stores.has('usr-v1') && v2.stores.has('usr-v2'));
check('activate leaves other apps\' caches alone and claims clients', v2.stores.has('other-app') && v2.self.clients.claimed);

// fetch strategies
const get = (url, extra = {}) => ({ request: { url, method: 'GET', mode: 'cors', headers: { has: () => false }, ...extra } });
v2.ctx.fetched.length = 0;
let r = await v2.run('fetch', get('https://game.test/assets/index-AAA.js'));
check('app-shell asset is served from the cache without touching the network', r && r.body === 'x' && v2.ctx.fetched.length === 0);
v2.ctx.offline = true;
r = await v2.run('fetch', get('https://game.test/', { mode: 'navigate' }));
check('OFFLINE page load: navigation falls back to the cached index.html', r && r.url === 'https://game.test/index.html');
r = await v2.run('fetch', get('https://game.test/assets/index-AAA.css'));
check('OFFLINE: cached assets still load', r && r.body === 'x');
r = await v2.run('fetch', get('https://game.test/api/unknown'));
check('OFFLINE: an uncached request fails cleanly (no fake data)', r && r.error === true);
v2.ctx.offline = false;
r = await v2.run('fetch', get('https://game.test/', { mode: 'navigate' }));
check('ONLINE navigation is network-first (fresh page)', r.body && r.body.startsWith('net:'));
const calls = [];
v2.handlers.fetch({ request: { url: 'https://other.example/x.js', method: 'GET', mode: 'cors', headers: { has: () => false } }, respondWith: () => calls.push('x') });
v2.handlers.fetch({ request: { url: 'https://game.test/save', method: 'POST', mode: 'cors', headers: { has: () => false } }, respondWith: () => calls.push('y') });
v2.handlers.fetch({ request: { url: 'https://game.test/sw.js', method: 'GET', mode: 'cors', headers: { has: () => false } }, respondWith: () => calls.push('z') });
v2.handlers.fetch({ request: { url: 'https://game.test/a.bin', method: 'GET', mode: 'cors', headers: { has: () => true } }, respondWith: () => calls.push('w') });
check('cross-origin, POST, sw.js and Range requests are never intercepted (multiplayer traffic is never cached)', calls.length === 0);
// bounded runtime cache
for (let i = 0; i < 60; i++) await v2.run('fetch', get(`https://game.test/extra/${i}.json`));
await new Promise((r) => setTimeout(r, 30));
const extra = [...v2.stores.get('usr-v2').keys()].filter((k) => k.includes('/extra/')).length;
check('runtime cache is bounded (no unlimited growth)', extra <= 40, `${extra} extra entries`);

// ---------- built output (only if dist/ exists)
const dist = join(root, 'dist');
if (existsSync(join(dist, 'sw.js'))) {
  const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
  const ver = /const VERSION = "([0-9a-f]{12})"/.exec(sw);
  const list = JSON.parse(/const PRECACHE = (\[.*\]);/.exec(sw)[1]);
  const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p.slice(dist.length + 1).replaceAll('\\', '/')); } }; walk(dist);
  check('dist/sw.js: placeholders replaced, 12-hex build version', !!ver && !sw.includes("'__BUILD_VERSION__'") && !sw.includes("'__PRECACHE__'"), ver?.[1]);
  check('dist/sw.js precaches every built file (and ./) except itself', files.filter((f) => f !== 'sw.js').every((f) => list.includes(f)) && list.includes('./'));
  check('dist contains manifest, icons and index.html', ['manifest.webmanifest', 'index.html', 'icons/icon-512.png', 'icons/icon-maskable-512.png'].every((f) => files.includes(f)));
} else console.log('SKIP  built-output checks (run npm run build first)');
finish('pwa.test');
