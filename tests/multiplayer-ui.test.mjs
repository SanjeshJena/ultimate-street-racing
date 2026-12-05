// Lobby / results screens rendered into a minimal DOM stand-in (no browser available in CI-less Node), plus static wiring checks
// that the single-player game, garage, maps, PWA and touch controls are still connected after the multiplayer changes.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, finish } from './helpers.mjs';

// ---- minimal DOM
class Node_ { constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.listeners = {}; this.dataset = {}; this.className = ''; this._text = ''; this.hidden = false; this.disabled = false; this.nodeType = 1; }
  setAttribute(k, v) { this.attrs[k] = v; if (k === 'value') this.value = v; if (k === 'hidden') this.hidden = true; if (k === 'disabled') this.disabled = true; if (k.startsWith('data-')) this.dataset[k.slice(5)] = v; }
  addEventListener(e, f) { (this.listeners[e] ||= []).push(f); }
  click() { (this.listeners.click || []).forEach((f) => f({})); }
  append(...k) { for (const c of k) this.children.push(typeof c === 'string' ? { nodeType: 3, text: c } : c); }
  replaceChildren(...k) { this.children = []; this.append(...k); }
  set textContent(v) { this._text = String(v); this.children = []; } get textContent() { return this._text + this.children.map((c) => (c.nodeType === 3 ? c.text : c.textContent)).join(''); }
  focus() {}
  all(pred, out = []) { if (pred(this)) out.push(this); for (const c of this.children) if (c.all) c.all(pred, out); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  querySelectorAll(sel) { return this.all((n) => (sel.startsWith('.') ? n.className.split(' ').includes(sel.slice(1)) : sel === 'button[data-busy]' ? n.tag === 'button' && 'busy' in n.dataset : false)); }
}
globalThis.document = { createElement: (t) => new Node_(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
Object.defineProperty(globalThis, 'navigator', { value: { clipboard: {} }, configurable: true });
const { MultiplayerScreen, formatTime, ordinal } = await import('../src/ui/MultiplayerScreen.js');

check('formatTime', formatTime(83456) === '1:23.456' && formatTime(5000) === '0:05.000' && formatTime(0) === '--:--.---' && formatTime(NaN) === '--:--.---');
check('ordinal', [1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal).join() === '1st,2nd,3rd,4th,11th,12th,13th,21st,22nd');

const calls = [];
const act = new Proxy({}, { get: (_, k) => (...a) => calls.push([k, ...a]) });
const root = new Node_('div');
const scr = new MultiplayerScreen(root, act);
scr.setStatus('connected', 42);
scr.showHome({ name: 'Niku', vehicleId: 'vega', paint: '#d7261e', configured: true });
const buttons = () => root.all((n) => n.tag === 'button');
const byText = (t) => buttons().find((b) => b.textContent === t);
check('home: title, status pill, vehicle preview, create / join / back buttons', root.textContent.includes('Play online') && root.textContent.includes('Connected · 42 ms') && root.textContent.includes('Vega GT') && !!byText('Create room') && !!byText('Join room') && !!byText('Back'));
byText('Create room').click();
check('Create room triggers the create action with the typed username', calls.at(-1)[0] === 'create' && calls.at(-1)[1] === 'Niku');
byText('Join room').click();
check('Join room reveals the code field', root.all((n) => n.attrs.id === 'mp-code').length === 1);
const code = root.all((n) => n.attrs.id === 'mp-code')[0]; code.value = 'ab c234'; code.listeners.input[0]();
check('code input is upper-cased as you type', code.value === 'AB C234');
byText('Join').click();
check('Join sends the code and username', calls.at(-1)[0] === 'join' && calls.at(-1)[1] === 'AB C234');
scr.showHome({ name: 'Niku', vehicleId: 'vega', paint: '#d7261e', configured: false });
check('without a server address the buttons are disabled and a note explains why', byText('Create room').disabled && root.textContent.includes('not configured'));
scr.setError('Room full'); check('errors are shown', root.querySelector('.mp-error').textContent === 'Room full' && !root.querySelector('.mp-error').hidden);

const players = [
  { id: 'a', name: '<img src=x onerror=alert(1)>', vehicle: { id: 'vega', config: { paint: '#d7261e' } }, ready: false, connected: true, host: true },
  { id: 'b', name: 'Bob', vehicle: { id: 'blitz', config: {} }, ready: true, connected: true, host: false },
  { id: 'c', name: 'Cy', vehicle: { id: 'rook', config: {} }, ready: false, connected: false, host: false },
];
const room = { code: 'ABC234', hostId: 'a', status: 'lobby', maxPlayers: 8, settings: { map: 'snow', time: 'night', laps: 2 }, players, canStart: { ok: false, reason: 'Waiting for 1 player to be ready.' } };
scr.showRoom(room, 'a');
check('lobby (host): code, 3/8 players, usernames and vehicles', root.textContent.includes('ABC234') && root.textContent.includes('3/8') && root.textContent.includes('Bob') && root.textContent.includes('Blitz 1000'));
check('player names are inserted as text (no HTML injection)', root.textContent.includes('<img src=x onerror=alert(1)>') && root.all((n) => n.tag === 'img').length === 0);
check('lobby: host marker, ready flags, disconnected indicator', root.textContent.includes('★ Host') && root.textContent.includes('Ready') && root.textContent.includes('Reconnecting…'));
check('host sees Remove buttons for the others only', buttons().filter((b) => b.textContent === 'Remove').length === 2);
check('Start race is disabled until everyone is ready and shows why', byText('Start race').disabled === true && root.textContent.includes('Waiting for 1 player'));
buttons().find((b) => b.textContent === 'Remove').click();
check('Remove triggers kick with the player id', calls.at(-1)[0] === 'kick' && calls.at(-1)[1] === 'b');
const mapSel = root.all((n) => n.attrs.id === 'mp-map')[0];
check('host can change the map (all 8 maps listed)', !mapSel.disabled && mapSel.children.length === 8);
mapSel.value = 'forest'; mapSel.listeners.change[0]();
check('changing the map sends the setting', calls.at(-1)[0] === 'settings' && calls.at(-1)[1].map === 'forest');
check('time of day (4) and laps (5) options', root.all((n) => n.attrs.id === 'mp-time')[0].children.length === 4 && root.all((n) => n.attrs.id === 'mp-laps')[0].children.length === 5);
scr.showRoom({ ...room, canStart: { ok: true } }, 'a'); check('Start race enabled when everyone is ready', byText('Start race').disabled === false);
byText('Start race').click(); check('Start race triggers start', calls.at(-1)[0] === 'start');
scr.showRoom(room, 'b');
check('guest: Ready/Not ready button, no Start, no Remove, read-only settings', !!byText('Not ready') && !byText('Start race') && buttons().every((b) => b.textContent !== 'Remove') && root.all((n) => n.attrs.id === 'mp-map')[0].disabled);
byText('Not ready').click(); check('guest toggles ready', calls.at(-1)[0] === 'ready' && calls.at(-1)[1] === false);
byText('Leave room').click(); check('Leave room action', calls.at(-1)[0] === 'leave');
scr.showRoom({ ...room, players: Array.from({ length: 8 }, (_, i) => ({ ...players[1], id: 'p' + i, host: i === 0 })), hostId: 'p0' }, 'p3');
check('full room (8/8) renders', root.textContent.includes('8/8'));

scr.showResults({ reason: 'complete', results: [{ id: 'b', name: 'Bob', pos: 1, status: 'finished', time: 91234 }, { id: 'a', name: 'Host', pos: 2, status: 'finished', time: 95000 }, { id: 'c', name: 'Cy', pos: 3, status: 'dnf', time: 0 }, { id: 'd', name: 'Di', pos: 4, status: 'dq', time: 0 }] }, room, 'a');
check('results: ranks, times, DNF / disqualified, your own result', root.textContent.includes('1st') && root.textContent.includes('1:31.234') && root.textContent.includes('DNF') && root.textContent.includes('Disqualified') && root.textContent.includes('You finished 2nd in 1:35.000'));
check('results: host gets Back to lobby', !!byText('Back to lobby'));
scr.showResults({ reason: 'complete', results: [] }, room, 'b'); check('results: guest waits for the host', !byText('Back to lobby') && root.textContent.includes('Waiting for the host'));

// ---- static wiring checks: nothing from single-player was removed
const dir = dirname(fileURLToPath(import.meta.url)), rd = (f) => readFileSync(join(dir, '..', f), 'utf8');
const html = rd('index.html'), game = rd('src/game/Game.js'), ui = rd('src/ui/UI.js');
check('single-player: Play button, map select and Garage / Vehicle selection are still in the menu', ['data-action="play"', 'data-action="garage"', 'data-action="vehicles"', 'data-action="settings"', 'id="screen-maps"', 'id="screen-garage"'].every((s) => html.includes(s)));
check("single-player: 'play' -> maps -> startRace wiring untouched", game.includes(".on('play', () => this.setScreen('maps'))") && game.includes(".on('map-play', () => this.startRace())") && game.includes('async startRace()'));
check('multiplayer is an extra menu entry + screen + HUD box', html.includes('data-action="mp-open"') && html.includes('id="screen-mp"') && html.includes('id="mp-hud"') && html.includes('multiplayer.css'));
check('garage / vehicle screens return to the lobby only when in a room', game.includes('this.mp?.inRoom && !this.mpActive'));
check('single-player pause / reset / lap tracking are unchanged outside multiplayer', game.includes('if (this.state !== \'racing\' && this.state !== \'countdown\') return;') && game.includes("if (st === 'racing' && !this.mpActive) this.#trackProgress();"));
check('UI knows the new screen', ui.includes("mp: $('screen-mp')") && ui.includes("'maps', 'mp'"));
check('keyboard + touch control code untouched (Input.js / TouchControls.js still drive the same input)', rd('src/core/Input.js').includes('GAME_KEYS') && rd('src/ui/TouchControls.js').includes("addEventListener('touchmove', (e) => e.preventDefault()"));
check('service worker never caches the multiplayer server (cross-origin) or POSTs', rd('src/pwa/sw-template.js').includes('if (url.origin !== self.location.origin) return;'));
check('multiplayer code is loaded lazily (socket.io-client only on demand)', rd('src/net/NetClient.js').includes("import('socket.io-client')") && !/^import .*socket\.io-client/m.test(rd('src/net/NetClient.js')));
check('no hard-coded localhost / fake server URL in the frontend net code', !/https?:\/\/(localhost|127\.0\.0\.1)/.test(rd('src/net/config.js').replace(/\/\/.*$/gm, '')) && !/railway\.app|vercel\.app/.test(rd('src/net/NetClient.js') + rd('src/net/MultiplayerController.js')));
check('package.json: socket.io-client dependency, server scripts, build commands unchanged', (() => { const p = JSON.parse(rd('package.json')); return p.dependencies['socket.io-client'] && p.scripts.build === 'vite build' && p.scripts.test === 'node tests/run-all.mjs' && !!p.scripts.server; })());
check('.env.example holds placeholders only; real env files are ignored by git', rd('.env.example').includes('your-multiplayer-server') && rd('.gitignore').split('\n').includes('.env'));
finish('multiplayer-ui.test');
