import { profile } from '../core/Profile.js';
import { CARS, BIKES, getVehicle } from '../game/vehicles.js';
import { statBars, performanceIndex } from '../game/parts.js';
import { $, el, fmt, statBarRow } from './uiHelpers.js';
import { renderComparison } from './CompareView.js';

/** Vehicle selection / shop: browse 15 cars and 10 motorcycles, preview in 3D, buy or select. */
export class VehicleScreen {
  constructor(ui) {
    this.ui = ui;
    this.previewId = profile.selected;
    this.group = 'car';
    this.ownedOnly = false;
    this.compare = false;
    $('v-owned').addEventListener('change', (e) => { this.ownedOnly = e.target.checked; this.refresh(); });
    $('v-compare').addEventListener('change', (e) => { this.compare = e.target.checked; this.refresh(); });
  }

  open() {
    this.previewId = profile.selected;
    this.group = getVehicle(this.previewId).type;
    this.refresh();
  }

  refresh() {
    $('v-coins').textContent = fmt.format(profile.coins);
    const tabs = $('v-tabs');
    tabs.replaceChildren();
    for (const [id, label, list] of [['car', 'Cars', CARS], ['bike', 'Motorcycles', BIKES]]) {
      const own = list.filter((v) => profile.owns(v.id)).length;
      const b = el('button', 'tab' + (id === this.group ? ' active' : ''), `${label} (${own}/${list.length})`);
      b.dataset.group = id; b.setAttribute('role', 'tab');
      b.addEventListener('click', () => {
        this.group = id;
        const first = this.#visible()[0];
        if (first && getVehicle(this.previewId).type !== id) { this.previewId = first.id; this.ui.emit('vehicle-preview', first.id); }
        this.refresh();
      });
      tabs.appendChild(b);
    }
    const list = $('vehicle-list');
    list.replaceChildren();
    const shown = this.#visible();
    if (!shown.length) list.appendChild(el('p', 'muted', 'You do not own any vehicles in this category yet.'));
    for (const def of shown) list.appendChild(this.#card(def));
    list.querySelector('.vcard.selected')?.scrollIntoView?.({ block: 'nearest' });
    this.#updateAction();
    this.#updateCompare();
  }

  /** Optional side-by-side table: the previewed vehicle against the one currently selected. */
  #updateCompare() {
    const box = $('v-compare-view');
    box.hidden = !this.compare;
    if (!this.compare) return;
    if (this.previewId === profile.selected) {
      box.replaceChildren(el('p', 'muted small', 'Pick a different vehicle in the list to compare it with your selected one.'));
      return;
    }
    renderComparison(box, profile.selected, this.previewId);
  }

  #visible() {
    const base = this.group === 'car' ? CARS : BIKES;
    return [...base].filter((v) => !this.ownedOnly || profile.owns(v.id)).sort((a, b) => a.price - b.price);
  }

  #card(def) {
    const owned = profile.owns(def.id);
    const eff = profile.effectiveStats(def.id);
    const pi = performanceIndex(eff);
    const card = el('button', 'vcard' + (def.id === this.previewId ? ' selected' : ''));
    card.dataset.id = def.id;
    const head = el('div', 'vhead');
    const left = el('span', 'vname', def.name);
    const badge = el('span', 'pi-badge small', `${pi.cls} ${pi.pi}`); badge.dataset.cls = pi.cls;
    left.appendChild(badge);
    const tag = def.id === profile.selected ? 'Selected' : owned ? 'Owned' : `${fmt.format(def.price)} coins`;
    head.append(left, el('span', 'vtag' + (owned ? ' owned' : ''), tag));
    card.appendChild(head);
    card.appendChild(el('div', 'vtag vblurb', `${def.cls} · ${def.blurb}`));
    if (def.id === this.previewId) {
      const stats = el('div', 'stats');
      const base = statBars(def), up = statBars(eff);
      base.forEach(([l, b], i) => stats.appendChild(statBarRow(l, b, up[i][1])));
      card.appendChild(stats);
    }
    card.addEventListener('click', () => {
      this.previewId = def.id;
      this.ui.emit('vehicle-preview', def.id);
      this.refresh();
    });
    return card;
  }

  #updateAction() {
    const def = getVehicle(this.previewId), btn = $('vehicle-action');
    if (profile.owns(def.id)) {
      btn.textContent = def.id === profile.selected ? 'Selected' : 'Select this vehicle';
      btn.disabled = def.id === profile.selected;
      btn.title = '';
    } else {
      btn.textContent = `Buy ${def.name} — ${fmt.format(def.price)} coins`;
      btn.disabled = profile.coins < def.price;
      btn.title = btn.disabled ? `You need ${fmt.format(def.price - profile.coins)} more coins` : '';
    }
  }
}
