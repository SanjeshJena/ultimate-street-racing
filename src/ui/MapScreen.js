import { $, el } from './uiHelpers.js';
import { MAPS, getMap } from '../maps/mapData.js';
import { TIMES } from '../maps/lighting.js';
import { drawMapPreview } from './mapPreview.js';

/** Map selection: 8 map cards with previews, 4 time-of-day buttons and a Play button. */
export class MapScreen {
  constructor(ui) {
    this.ui = ui;
    this.map = 'city'; this.time = 'sunset';
    this.grid = $('map-grid'); this.timeRow = $('map-times');
    this.cards = new Map(); this.timeBtns = new Map();
    for (const m of MAPS) {
      const card = el('button', 'map-card'); card.type = 'button'; card.dataset.map = m.id; card.setAttribute('aria-pressed', 'false');
      const cv = el('canvas'); cv.width = 320; cv.height = 180;
      const meta = el('div', 'map-meta');
      meta.append(el('b', 'map-name', m.name), el('span', 'map-tag muted', m.tagline));
      card.append(cv, meta, el('span', 'map-badge', 'Selected'));
      card.addEventListener('click', () => this.select(m.id));
      card.addEventListener('dblclick', () => { this.select(m.id); ui.emit('map-play'); });
      this.grid.appendChild(card); this.cards.set(m.id, { card, cv });
    }
    for (const t of TIMES) {
      const b = el('button', 'time-btn'); b.type = 'button'; b.dataset.time = t.id; b.setAttribute('aria-pressed', 'false');
      b.append(el('span', 'time-icon', t.icon), el('span', '', t.name));
      b.addEventListener('click', () => this.setTime(t.id));
      this.timeRow.appendChild(b); this.timeBtns.set(t.id, b);
    }
  }
  /** Set initial/remembered selection without emitting events. */
  set(map, time) { this.map = map; this.time = time; this.#paint(true); }
  open() { this.#paint(true); }
  select(id) { if (id === this.map) return; this.map = id; this.#paint(false); this.ui.emit('map-changed', this.map, this.time); }
  setTime(id) { if (id === this.time) return; this.time = id; this.#paint(true); this.ui.emit('map-changed', this.map, this.time); }
  #paint(redraw) {
    for (const [id, { card, cv }] of this.cards) {
      const sel = id === this.map; card.classList.toggle('selected', sel); card.setAttribute('aria-pressed', String(sel));
      if (redraw) drawMapPreview(cv, id, this.time);
    }
    for (const [id, b] of this.timeBtns) { const sel = id === this.time; b.classList.toggle('selected', sel); b.setAttribute('aria-pressed', String(sel)); }
    const m = getMap(this.map);
    $('map-detail-name').textContent = m.name;
    $('map-detail-desc').textContent = m.description;
    $('map-detail-info').textContent = `${m.laps} laps · ${m.checkpoints} checkpoints${m.tunnels.length ? ' · tunnel' : ''}${m.bridges.length ? ' · bridge' : ''} · ${TIMES.find((t) => t.id === this.time).name}`;
  }
}
