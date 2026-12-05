import { MAPS } from '../maps/mapData.js';
import { TIMES } from '../maps/lighting.js';
import { getVehicle } from '../game/vehicles.js';

/** Pure helper (unit-tested): race time in ms -> m:ss.mmm */
export function formatTime(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '--:--.---';
  const m = Math.floor(ms / 60000), s = (ms % 60000) / 1000;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
export const ordinal = (n) => { const v = n % 100; return n + (['th', 'st', 'nd', 'rd'][(v - 20) % 10] || ['th', 'st', 'nd', 'rd'][v] || 'th'); };
export const STATUS_TEXT = { idle: 'Offline', connecting: 'Connecting…', connected: 'Connected', reconnecting: 'Reconnecting…', error: 'Connection failed' };

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
}

/** All multiplayer menus (home, join, lobby, results). Uses textContent only, so player names can never inject HTML. */
export class MultiplayerScreen {
  constructor(root, a) {
    this.root = root; this.a = a; this.view = 'home'; this.status = 'idle'; this.rtt = 0; this.error = ''; this.busy = false; this.joinOpen = false;
    this.data = {}; this.nameValue = ''; this.codeValue = '';
  }

  // ---- state setters (each re-renders; inputs keep their text)
  setStatus(status, rtt = this.rtt) { this.status = status; this.rtt = rtt; this.#pill(); }
  setError(msg) { this.error = msg || ''; const e = this.root.querySelector('.mp-error'); if (e) { e.textContent = this.error; e.hidden = !this.error; } }
  setBusy(b) { this.busy = b; this.root.querySelectorAll('button[data-busy]').forEach((x) => { x.disabled = b; }); }
  #pill() {
    const p = this.root.querySelector('.mp-pill'); if (!p) return;
    p.dataset.state = this.status;
    p.textContent = STATUS_TEXT[this.status] + (this.status === 'connected' && this.rtt ? ` · ${this.rtt} ms` : '');
  }
  #frame(title, ...body) {
    this.root.replaceChildren(
      el('div', { class: 'panel-head mp-head' }, el('h2', { text: title }), el('span', { class: 'mp-pill', role: 'status', 'aria-live': 'polite' })),
      el('p', { class: 'mp-error', role: 'alert', hidden: true }),
      ...body.filter(Boolean),
    );
    this.#pill(); this.setError(this.error);
  }
  #btn(label, onclick, cls = '', extra = {}) { return el('button', { class: `btn ${cls}`.trim(), type: 'button', onclick, 'data-busy': true, ...extra, text: label }); }

  // ---------------------------------------------------------------- HOME
  showHome({ name, vehicleId, paint, configured }) {
    this.view = 'home'; this.data = { name, vehicleId, paint };
    const def = getVehicle(vehicleId);
    const nameInput = el('input', { type: 'text', id: 'mp-name', maxlength: 16, autocomplete: 'nickname', spellcheck: 'false', value: this.nameValue || name, 'aria-label': 'Username' });
    nameInput.addEventListener('input', () => { this.nameValue = nameInput.value; });
    const codeInput = el('input', { type: 'text', id: 'mp-code', maxlength: 7, autocapitalize: 'characters', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: 'ROOM CODE', value: this.codeValue, 'aria-label': 'Room code' });
    codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.toUpperCase(); this.codeValue = codeInput.value; });
    codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.a.join(codeInput.value, nameInput.value); });
    this.#frame('Play online',
      el('div', { class: 'mp-card' },
        el('label', { class: 'mp-label', for: 'mp-name', text: 'Username' }), nameInput,
        el('div', { class: 'mp-vehicle' },
          el('span', { class: 'mp-swatch', style: `background:${/^#[0-9a-f]{6}$/i.test(paint) ? paint : '#888'}` }),
          el('div', {}, el('b', { text: def.name }), el('div', { class: 'muted', text: def.cls })),
          this.#btn('Change vehicle', () => this.a.vehicles(), 'small')),
      ),
      el('div', { class: 'mp-actions' },
        this.#btn('Create room', () => this.a.create(nameInput.value), 'primary', { disabled: !configured }),
        this.#btn(this.joinOpen ? 'Hide code entry' : 'Join room', () => { this.joinOpen = !this.joinOpen; this.showHome({ name, vehicleId, paint, configured }); }, '', { disabled: !configured }),
      ),
      this.joinOpen ? el('div', { class: 'mp-join' }, codeInput, this.#btn('Join', () => this.a.join(codeInput.value, nameInput.value), 'primary')) : null,
      !configured ? el('p', { class: 'muted mp-note', text: 'The multiplayer server address is not configured in this copy of the game.' }) : null,
      el('div', { class: 'row' }, this.#btn('Back', () => this.a.back())),
    );
    if (this.joinOpen) setTimeout(() => codeInput.focus(), 0);
  }

  // ---------------------------------------------------------------- LOBBY
  showRoom(room, myId, paintOf = () => '#888') {
    this.view = 'room'; this.data = { room, myId };
    const me = room.players.find((p) => p.id === myId), isHost = room.hostId === myId;
    const players = el('ul', { class: 'mp-players', 'aria-label': 'Players' });
    for (const p of room.players) {
      const v = getVehicle(p.vehicle?.id), paint = paintOf(p);
      players.append(el('li', { class: `mp-player${p.connected ? '' : ' off'}` },
        el('span', { class: 'mp-avatar', style: `border-color:${paint}`, text: (p.name || '?').charAt(0).toUpperCase() }),
        el('div', { class: 'mp-pname' },
          el('b', { text: p.name }), p.id === myId ? el('span', { class: 'muted', text: ' (you)' }) : null,
          p.host ? el('span', { class: 'mp-host', title: 'Host', text: ' ★ Host' }) : null,
          el('div', { class: 'muted', text: p.connected ? `${v.name} · ${v.cls}` : 'Reconnecting…' })),
        el('span', { class: `mp-ready ${p.host || p.ready ? 'yes' : 'no'}`, text: p.host ? 'Host' : p.ready ? 'Ready' : 'Not ready' }),
        isHost && p.id !== myId ? el('button', { class: 'btn small mp-kick', type: 'button', 'aria-label': `Remove ${p.name}`, onclick: () => this.a.kick(p.id), text: 'Remove' }) : null));
    }
    const mkSelect = (id, label, options, value, key, parse = (v) => v) => {
      const s = el('select', { id, 'aria-label': label, disabled: !isHost }, options.map(([v, t]) => el('option', { value: v, text: t, selected: String(v) === String(value) })));
      s.addEventListener('change', () => this.a.settings({ [key]: parse(s.value) }));
      return el('label', { class: 'mp-set' }, el('span', { class: 'muted', text: label }), s);
    };
    const st = room.settings, check = room.canStart || {};
    const code = el('div', { class: 'mp-codebox' },
      el('div', {}, el('span', { class: 'muted', text: 'Room code' }), el('b', { class: 'mp-code', text: room.code })),
      this.#btn('Copy', () => this.a.copy(room.code), 'small'),
      navigator.share ? this.#btn('Share', () => this.a.share(room.code), 'small') : null);
    this.#frame(`Room · ${room.players.length}/${room.maxPlayers} players`,
      code,
      el('div', { class: 'mp-grid' },
        el('div', {}, el('h3', { text: 'Drivers' }), players),
        el('div', {}, el('h3', { text: isHost ? 'Race settings' : 'Race settings (host chooses)' }),
          mkSelect('mp-map', 'Map', MAPS.map((m) => [m.id, m.name]), st.map, 'map'),
          mkSelect('mp-time', 'Time of day', TIMES.map((t) => [t.id, `${t.icon} ${t.name}`]), st.time, 'time'),
          mkSelect('mp-laps', 'Laps', [1, 2, 3, 4, 5].map((n) => [n, String(n)]), st.laps, 'laps', Number))),
      el('p', { class: 'muted mp-hint', text: isHost ? (check.ok ? 'Everyone is ready. Start when you like!' : check.reason || '') : (me?.ready ? 'You are ready. Waiting for the host to start…' : 'Press Ready when you are set.') }),
      el('div', { class: 'mp-actions' },
        isHost ? this.#btn('Start race', () => this.a.start(), 'primary', { disabled: !check.ok }) : this.#btn(me?.ready ? 'Not ready' : 'Ready', () => this.a.ready(!me?.ready), 'primary'),
        this.#btn('Vehicle', () => this.a.vehicles()), this.#btn('Garage', () => this.a.garage()),
        this.#btn('Leave room', () => this.a.leave())),
    );
  }

  // ---------------------------------------------------------------- RESULTS
  showResults({ results, reason }, room, myId) {
    this.view = 'results';
    const isHost = room?.hostId === myId;
    const body = el('ol', { class: 'mp-results' });
    for (const r of results) {
      const label = r.status === 'finished' ? formatTime(r.time) : r.status === 'dq' ? 'Disqualified' : r.status === 'left' ? 'Left' : 'DNF';
      body.append(el('li', { class: r.id === myId ? 'me' : '' },
        el('span', { class: 'mp-pos', text: r.status === 'finished' ? ordinal(r.pos) : '–' }),
        el('b', { text: r.name }), el('span', { class: 'mp-time', text: label })));
    }
    const mine = results.find((r) => r.id === myId);
    this.#frame('Race complete',
      el('p', { class: 'mp-hint', text: mine?.status === 'finished' ? `You finished ${ordinal(mine.pos)} in ${formatTime(mine.time)}.` : 'Final results' }),
      body,
      reason && reason !== 'complete' ? el('p', { class: 'muted', text: 'The race was closed by the server (time limit).' }) : null,
      el('div', { class: 'mp-actions' },
        isHost ? this.#btn('Back to lobby', () => this.a.lobby(), 'primary') : el('p', { class: 'muted mp-hint', text: 'Waiting for the host to return to the lobby…' }),
        this.#btn('Leave room', () => this.a.leave())),
    );
  }

  /** Waiting screen shown when a connection is being restored. */
  showMessage(title, text) { this.view = 'msg'; this.#frame(title, el('p', { class: 'mp-hint', text }), el('div', { class: 'row' }, this.#btn('Back', () => this.a.back()))); }
}
