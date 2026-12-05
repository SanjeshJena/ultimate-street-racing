export const $ = (id) => document.getElementById(id);
export const fmt = new Intl.NumberFormat('en-US');

/** Create an element with optional class and text (text is always set with textContent, never as HTML). */
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** A stat bar: solid = base value, lighter extension = bonus from upgrades. */
export function statBarRow(label, base, effective) {
  const row = el('div', 'stat');
  row.appendChild(el('span', '', label));
  const bar = el('div', 'bar');
  const bonus = el('i', 'bonus'); bonus.style.width = `${Math.round(effective * 100)}%`;
  const solid = el('i', 'base'); solid.style.width = `${Math.round(base * 100)}%`;
  bar.append(bonus, solid);
  row.appendChild(bar);
  return row;
}
