import { profile } from '../core/Profile.js';
import { getVehicle, VEHICLES, CARS, BIKES, isBike } from '../game/vehicles.js';
import {
  PAINTS, FINISHES, RIM_STYLES, RIM_COLORS, TINTS, SPOILERS, UNDERGLOWS, STRIPES, DECALS, LIVERY_COLORS,
  UPGRADES, MAX_UPGRADE, statBars, performanceIndex,
} from '../game/parts.js';
import { nitroSpec, rechargeSeconds } from '../game/nitro.js';
import { $, el, fmt, statBarRow } from './uiHelpers.js';
import { renderComparison } from './CompareView.js';

const TABS = [
  { id: 'paint', label: 'Paint' },
  { id: 'wheels', label: 'Wheels' },
  { id: 'body', label: 'Body', carsOnly: true },
  { id: 'livery', label: 'Livery' },
  { id: 'lights', label: 'Lights' },
  { id: 'upgrades', label: 'Upgrades' },
  { id: 'compare', label: 'Compare' },
];
const GROUPS = [
  { id: 'car', label: 'Cars', list: CARS, empty: 'You do not own any cars yet.' },
  { id: 'bike', label: 'Motorcycles', list: BIKES, empty: 'You do not own any motorcycles yet. Buy one in Vehicle selection.' },
];

/** Garage: Cars / Motorcycles tabs, switch between owned vehicles, customise, upgrade and compare them. */
export class GarageScreen {
  constructor(ui) {
    this.ui = ui;
    this.tab = 'paint';
    this.group = 'car';
    this.lastIn = {};          // last viewed vehicle id per group
    this.compareId = null;
    $('g-prev').addEventListener('click', () => this.#cycle(-1));
    $('g-next').addEventListener('click', () => this.#cycle(1));
    profile.onChange(() => { if ($('screen-garage').classList.contains('active')) this.refresh(); });
  }

  get id() { return profile.selected; }

  /** Called when the Garage screen is shown: start in the group of the selected vehicle. */
  open() {
    this.group = getVehicle(this.id).type;
    this.refresh();
  }

  #owned(group) { return GROUPS.find((g) => g.id === group).list.filter((v) => profile.owns(v.id)); }

  #setGroup(group) {
    if (group === this.group) return;
    this.group = group;
    const owned = this.#owned(group);
    const target = owned.find((v) => v.id === this.lastIn[group]) || owned[0];
    if (target && target.id !== this.id) {
      profile.select(target.id);
      this.ui.emit('model-refresh');
    }
    this.refresh();
  }

  #cycle(dir) {
    const owned = this.#owned(this.group);
    if (owned.length < 2) return;
    const i = owned.findIndex((v) => v.id === this.id);
    const next = owned[(i + dir + owned.length) % owned.length];
    profile.select(next.id);
    this.ui.emit('model-refresh');
    this.refresh();
  }

  #apply(cat, value) {
    const r = profile.applyOption(this.id, cat, value);
    if (!r.ok) { this.ui.toast(r.reason); return; }
    if (r.spent) this.ui.toast(`Purchased for ${fmt.format(r.spent)} coins.`);
    this.ui.emit('model-refresh');
    this.refresh();
  }

  #buyUpgrade(upId) {
    const r = profile.buyUpgrade(this.id, upId);
    if (!r.ok) { this.ui.toast(r.reason); return; }
    this.ui.toast(`Upgraded for ${fmt.format(r.spent)} coins.`);
    this.ui.emit('model-refresh');
    this.refresh();
  }

  refresh() {
    $('g-coins').textContent = fmt.format(profile.coins);
    this.#groupTabs();
    const inGroup = getVehicle(this.id).type === this.group;
    $('g-main').hidden = !inGroup;
    $('g-empty').hidden = inGroup;
    if (!inGroup) {
      $('g-empty-text').textContent = GROUPS.find((g) => g.id === this.group).empty;
      return;
    }
    this.lastIn[this.group] = this.id;

    const def = getVehicle(this.id);
    const bike = isBike(def);
    $('g-name').textContent = def.name;
    $('g-sub').textContent = `${def.cls} · ${bike ? 'Motorcycle' : 'Car'}`;
    const ownedHere = this.#owned(this.group).length;
    $('g-owned').textContent = `${ownedHere} of ${GROUPS.find((g) => g.id === this.group).list.length} ${bike ? 'motorcycles' : 'cars'} owned`;
    const eff = profile.effectiveStats(this.id);
    const pi = performanceIndex(eff);
    $('g-pi').textContent = `${pi.cls}  ${pi.pi}`;
    $('g-pi').dataset.cls = pi.cls;
    const multi = ownedHere > 1;
    $('g-prev').disabled = $('g-next').disabled = !multi;

    const stats = $('garage-stats');
    stats.replaceChildren();
    const base = statBars(def), up = statBars(eff);
    base.forEach(([label, b], i) => stats.appendChild(statBarRow(label, b, up[i][1])));

    const tabs = TABS.filter((t) => !(t.carsOnly && bike));
    if (!tabs.some((t) => t.id === this.tab)) this.tab = 'paint';
    const tabBox = $('g-tabs');
    tabBox.replaceChildren();
    for (const t of tabs) {
      const b = el('button', 'tab' + (t.id === this.tab ? ' active' : ''), t.label);
      b.setAttribute('role', 'tab'); b.dataset.tab = t.id;
      b.addEventListener('click', () => { this.tab = t.id; this.refresh(); });
      tabBox.appendChild(b);
    }
    const body = $('g-body');
    body.replaceChildren();
    const cfg = profile.config(this.id);
    if (this.tab === 'paint') this.#paintTab(body, cfg);
    else if (this.tab === 'wheels') { this.#section(body, 'Wheel style'); this.#options(body, 'rimStyle', RIM_STYLES, cfg); this.#section(body, 'Rim colour'); this.#rimSwatches(body, cfg); }
    else if (this.tab === 'body') { this.#section(body, 'Window tint'); this.#options(body, 'tint', TINTS, cfg); this.#section(body, 'Spoiler'); this.#options(body, 'spoiler', SPOILERS, cfg); }
    else if (this.tab === 'livery') this.#liveryTab(body, cfg, bike);
    else if (this.tab === 'lights') { this.#section(body, 'Underglow'); this.#options(body, 'underglow', UNDERGLOWS, cfg); }
    else if (this.tab === 'compare') this.#compareTab(body);
    else this.#upgradesTab(body, eff);
  }

  #groupTabs() {
    const box = $('g-groups');
    box.replaceChildren();
    for (const g of GROUPS) {
      const own = this.#owned(g.id).length;
      const b = el('button', 'tab' + (g.id === this.group ? ' active' : ''), `${g.label} (${own}/${g.list.length})`);
      b.setAttribute('role', 'tab'); b.dataset.group = g.id;
      b.addEventListener('click', () => this.#setGroup(g.id));
      box.appendChild(b);
    }
  }

  #section(parent, text) { parent.appendChild(el('h3', '', text)); }

  #paintTab(body, cfg) {
    this.#section(body, 'Colour (free)');
    const sw = el('div', 'swatches');
    for (const p of PAINTS) {
      const b = el('button', 'swatch' + (p.hex.toLowerCase() === cfg.paint.toLowerCase() ? ' selected' : ''));
      b.style.background = p.hex; b.title = p.name; b.setAttribute('aria-label', p.name); b.dataset.hex = p.hex;
      b.addEventListener('click', () => this.#apply('paint', p.hex));
      sw.appendChild(b);
    }
    const custom = el('label', 'swatch custom'); custom.title = 'Custom colour';
    const input = el('input'); input.type = 'color'; input.value = cfg.paint; input.id = 'g-custom-color';
    input.addEventListener('change', () => this.#apply('paint', input.value.toLowerCase()));
    custom.appendChild(input); sw.appendChild(custom);
    body.appendChild(sw);
    const named = PAINTS.find((p) => p.hex.toLowerCase() === cfg.paint.toLowerCase());
    body.appendChild(el('p', 'muted small', named ? named.name : `Custom ${cfg.paint}`));
    this.#section(body, 'Finish');
    this.#options(body, 'finish', FINISHES, cfg);
  }

  #liveryTab(body, cfg, bike) {
    this.#section(body, 'Racing stripes');
    this.#options(body, 'stripe', STRIPES, cfg);
    this.#section(body, 'Decals');
    this.#options(body, 'decal', DECALS, cfg);
    this.#section(body, 'Livery colour (free)');
    const sw = el('div', 'swatches');
    for (const c of LIVERY_COLORS) {
      const b = el('button', 'swatch' + (c.id === cfg.liveryColor ? ' selected' : ''));
      b.style.background = c.hex; b.title = c.name; b.setAttribute('aria-label', c.name + ' livery'); b.dataset.livery = c.id;
      b.addEventListener('click', () => this.#apply('liveryColor', c.id));
      sw.appendChild(b);
    }
    body.appendChild(sw);
    body.appendChild(el('p', 'muted small', bike
      ? 'Motorcycle stripes run over the tank (the front shield and floor on scooters); decals sit on the tank sides.'
      : 'Stripes run over the hood, roof and boot; side stripes and decals sit on the doors.'));
  }

  #compareTab(body) {
    const others = VEHICLES.filter((v) => v.id !== this.id);
    if (!this.compareId || this.compareId === this.id || !others.some((v) => v.id === this.compareId)) {
      const mine = getVehicle(this.id).type;
      this.compareId = (others.find((v) => profile.owns(v.id) && v.type === mine) || others.find((v) => v.type === mine) || others[0]).id;
    }
    this.#section(body, 'Compare with');
    const sel = el('select', 'cmp-select'); sel.id = 'g-compare-select';
    for (const v of others) {
      const o = el('option', '', `${v.name} — ${v.cls} (${isBike(v) ? 'motorcycle' : 'car'}, ${profile.owns(v.id) ? 'owned' : fmt.format(v.price) + ' coins'})`);
      o.value = v.id; o.selected = v.id === this.compareId;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => { this.compareId = sel.value; this.refresh(); });
    body.appendChild(sel);
    const box = el('div', 'compare-box'); box.id = 'g-compare-view';
    renderComparison(box, this.id, this.compareId);
    body.appendChild(box);
    body.appendChild(el('p', 'muted small', 'Figures are calculated from the same physics values the game uses. Your own vehicles include their upgrades; others are shown stock.'));
  }

  #rimSwatches(body, cfg) {
    const sw = el('div', 'swatches');
    for (const c of RIM_COLORS) {
      const b = el('button', 'swatch' + (c.id === cfg.rimColor ? ' selected' : ''));
      b.style.background = c.hex; b.title = c.name; b.setAttribute('aria-label', c.name + ' rims'); b.dataset.rim = c.id;
      b.addEventListener('click', () => this.#apply('rimColor', c.id));
      sw.appendChild(b);
    }
    body.appendChild(sw);
  }

  #options(body, cat, list, cfg) {
    const type = getVehicle(this.id).type;
    const box = el('div', 'options');
    for (const o of list.filter((x) => !x.only || x.only.includes(type))) {
      const owned = profile.hasPart(this.id, cat, o.id);
      const row = el('button', 'option' + (cfg[cat] === o.id ? ' selected' : ''));
      row.dataset.opt = `${cat}:${o.id}`;
      row.appendChild(el('span', 'oname', o.name));
      const tag = cfg[cat] === o.id ? 'Equipped' : owned ? (o.price ? 'Owned' : 'Included') : `${fmt.format(o.price)} coins`;
      row.appendChild(el('span', 'otag' + (owned ? '' : ' price'), tag));
      row.addEventListener('click', () => this.#apply(cat, o.id));
      box.appendChild(row);
    }
    body.appendChild(box);
  }

  /** One-line summary of what an upgrade does at its current level (only for the new gameplay upgrades). */
  #upgradeDetail(u, lvl, eff) {
    if (u.id === 'handling') return `Steering response ×${eff.steerResp.toFixed(2)} · grip ${eff.grip.toFixed(1)} m/s²`;
    if (u.id === 'nitro') {
      const s = nitroSpec(lvl);
      if (!s) return 'Not installed. Level 1 adds the kit; fire it with Shift while driving.';
      return `Tank ${s.capacity.toFixed(1)} s · +${Math.round((s.accelMult - 1) * 100)}% power · +${Math.round((s.vmaxMult - 1) * 100)}% top speed · refills in ${rechargeSeconds(lvl).toFixed(1)} s`;
    }
    return '';
  }

  #upgradesTab(body, eff) {
    const levels = profile.upgrades(this.id);
    body.appendChild(el('p', 'muted small', 'Upgrades change real handling and performance. Each level costs more.'));
    for (const u of UPGRADES) {
      const lvl = levels[u.id];
      const row = el('div', 'upgrade');
      row.dataset.upgradeRow = u.id;
      const top = el('div', 'upgrade-top');
      top.appendChild(el('span', 'oname', u.name));
      const pips = el('span', 'pips'); pips.setAttribute('aria-label', `Level ${lvl} of ${MAX_UPGRADE}`);
      for (let i = 0; i < MAX_UPGRADE; i++) pips.appendChild(el('i', i < lvl ? 'on' : ''));
      top.appendChild(pips);
      row.appendChild(top);
      row.appendChild(el('div', 'muted small', u.desc));
      const detail = this.#upgradeDetail(u, lvl, eff);
      if (detail) row.appendChild(el('div', 'small detail', detail));
      const cost = profile.nextUpgradeCost(this.id, u.id);
      const verb = u.id === 'nitro' && lvl === 0 ? 'Install nitro kit' : `Upgrade to level ${lvl + 1}`;
      const btn = el('button', 'btn small', cost === null ? 'Maxed out' : `${verb} — ${fmt.format(cost)} coins`);
      btn.dataset.upgrade = u.id;
      btn.disabled = cost === null || profile.coins < cost;
      if (cost !== null && profile.coins < cost) btn.title = `Need ${fmt.format(cost - profile.coins)} more coins`;
      btn.addEventListener('click', () => this.#buyUpgrade(u.id));
      row.appendChild(btn);
      body.appendChild(row);
    }
  }
}
