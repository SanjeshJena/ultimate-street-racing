import { profile } from '../core/Profile.js';
import { getVehicle } from '../game/vehicles.js';
import { effectiveStats } from '../game/parts.js';
import { describeVehicle, compareRows } from '../game/compare.js';
import { el } from './uiHelpers.js';

/** Summary of any catalogue vehicle: your upgraded stats if you own it, stock stats otherwise. */
export function sheetFor(id) {
  const def = getVehicle(id);
  const owned = profile.owns(id);
  return describeVehicle(def, owned ? profile.effectiveStats(id) : effectiveStats(def), owned);
}

/** Side-by-side comparison table. The better value in each row is highlighted. */
export function renderComparison(container, idA, idB) {
  container.replaceChildren();
  const a = sheetFor(idA), b = sheetFor(idB);
  const table = el('table', 'cmp');
  const head = el('tr');
  head.appendChild(el('th', '', ''));
  for (const s of [a, b]) {
    const th = el('th', '', s.name);
    th.appendChild(el('small', 'muted', s.owned ? 'yours, with upgrades' : 'stock'));
    head.appendChild(th);
  }
  table.appendChild(head);
  for (const r of compareRows(a, b)) {
    const tr = el('tr');
    tr.dataset.row = r.key;
    tr.appendChild(el('td', 'rowlabel', r.label));
    tr.appendChild(el('td', r.winner === 'a' ? 'win' : '', r.a));
    tr.appendChild(el('td', r.winner === 'b' ? 'win' : '', r.b));
    table.appendChild(tr);
  }
  container.appendChild(table);
}
