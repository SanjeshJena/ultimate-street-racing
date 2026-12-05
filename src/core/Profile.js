import { storage } from './Storage.js';
import { VEHICLES, getVehicle } from '../game/vehicles.js';
import {
  DEFAULT_CONFIG, MAX_UPGRADE, UPGRADES, noUpgrades, clampLevel, upgradeCost, effectiveStats,
  isValidOption, optionPrice, partKey, CUSTOM_CATEGORIES,
} from '../game/parts.js';

export const KEY_V2 = 'usr.profile.v2';
export const KEY_V1 = 'usr.profile.v1'; // Stage 1 save: read-only for migration, never deleted

// XP needed to *reach* a level: level 1 = 0, level 2 = 150, level 3 = 600, ...
export const levelStartXp = (level) => 150 * (level - 1) ** 2;
export const levelFromXp = (xp) => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 150));

const validId = (id) => VEHICLES.some((v) => v.id === id);
const num = (v, d) => (Number.isFinite(v) ? v : d);

function emptyVehicle() { return { config: {}, upgrades: noUpgrades(), parts: [] }; }

/** Normalise any loaded data so a damaged or old save can never crash the game. */
function sanitize(raw) {
  const d = { version: 2, name: 'Driver', xp: 0, coins: 6000, owned: ['vega'], selected: 'vega', vehicles: {} };
  if (typeof raw.name === 'string' && raw.name.trim()) d.name = raw.name.trim().slice(0, 16);
  d.xp = Math.max(0, num(raw.xp, 0));
  d.coins = Math.max(0, num(raw.coins, 6000));
  if (Array.isArray(raw.owned)) d.owned = [...new Set(['vega', ...raw.owned.filter(validId)])];
  if (validId(raw.selected) && d.owned.includes(raw.selected)) d.selected = raw.selected;
  for (const id of d.owned) {
    const src = (raw.vehicles && raw.vehicles[id]) || {};
    const v = emptyVehicle();
    for (const cat of CUSTOM_CATEGORIES) {
      const val = src.config && src.config[cat.id];
      if (typeof val === 'string' && isValidOption(cat.id, val)) v.config[cat.id] = val;
    }
    for (const u of UPGRADES) v.upgrades[u.id] = clampLevel(src.upgrades && src.upgrades[u.id]);
    if (Array.isArray(src.parts)) v.parts = [...new Set(src.parts.filter((p) => typeof p === 'string'))];
    d.vehicles[id] = v;
  }
  return d;
}

/** Stage 1 -> V2: keeps name, xp, coins, owned cars, selected car and each car's paint colour. */
export function migrateV1(old) {
  const raw = { ...old, vehicles: {} };
  const owned = Array.isArray(old.owned) ? old.owned : ['vega'];
  for (const id of owned) {
    const paint = old.paint && old.paint[id];
    raw.vehicles[id] = { config: typeof paint === 'string' && /^#[0-9a-f]{6}$/i.test(paint) ? { paint } : {} };
  }
  const d = sanitize(raw);
  d.migratedFrom = 1;
  return d;
}

export function loadProfileData() {
  try {
    const v2 = storage.get(KEY_V2);
    if (v2) return sanitize(JSON.parse(v2));
  } catch { /* fall through to v1 / defaults */ }
  try {
    const v1 = storage.get(KEY_V1);
    if (v1) return migrateV1(JSON.parse(v1));
  } catch { /* fall through */ }
  return sanitize({});
}

class Profile {
  constructor() {
    this.listeners = new Set();
    this.data = loadProfileData();
  }
  get name() { return this.data.name; }
  get coins() { return this.data.coins; }
  get xp() { return this.data.xp; }
  get level() { return levelFromXp(this.data.xp); }
  get selected() { return this.data.selected; }
  get ownedIds() { return [...this.data.owned]; }
  get xpProgress() {
    const l = this.level, a = levelStartXp(l), b = levelStartXp(l + 1);
    return { level: l, into: this.data.xp - a, needed: b - a, ratio: (this.data.xp - a) / (b - a) };
  }
  owns(id) { return this.data.owned.includes(id); }

  // ---- customization ----
  /** Full configuration for a vehicle (defaults filled in). */
  config(id) {
    const def = getVehicle(id);
    const c = { ...DEFAULT_CONFIG, ...(this.data.vehicles[id]?.config || {}) };
    if (!c.paint) c.paint = def.defaultPaint;
    return c;
  }
  paintFor(id) { return this.config(id).paint; }
  hasPart(id, cat, value) {
    if (cat === 'paint' || optionPrice(cat, value) === 0) return true;
    return !!this.data.vehicles[id]?.parts.includes(partKey(cat, value));
  }
  /** Apply (and buy, if needed) one customization option. */
  applyOption(id, cat, value) {
    if (!this.owns(id)) return { ok: false, reason: 'You do not own this vehicle.' };
    if (!isValidOption(cat, value)) return { ok: false, reason: 'Unknown option.' };
    const v = this.data.vehicles[id] || (this.data.vehicles[id] = emptyVehicle());
    let spent = 0;
    if (!this.hasPart(id, cat, value)) {
      const price = optionPrice(cat, value);
      if (this.data.coins < price) return { ok: false, reason: `You need ${price - this.data.coins} more coins.` };
      this.data.coins -= price; spent = price;
      v.parts.push(partKey(cat, value));
    }
    v.config[cat] = value;
    this.save();
    return { ok: true, spent };
  }

  // ---- upgrades ----
  upgrades(id) { return { ...noUpgrades(), ...(this.data.vehicles[id]?.upgrades || {}) }; }
  nextUpgradeCost(id, upId) { return upgradeCost(id, upId, this.upgrades(id)[upId]); }
  buyUpgrade(id, upId) {
    if (!this.owns(id)) return { ok: false, reason: 'You do not own this vehicle.' };
    const lvl = this.upgrades(id)[upId];
    if (lvl === undefined) return { ok: false, reason: 'Unknown upgrade.' };
    if (lvl >= MAX_UPGRADE) return { ok: false, reason: 'Already at maximum level.' };
    const cost = upgradeCost(id, upId, lvl);
    if (this.data.coins < cost) return { ok: false, reason: `You need ${cost - this.data.coins} more coins.` };
    this.data.coins -= cost;
    const v = this.data.vehicles[id] || (this.data.vehicles[id] = emptyVehicle());
    v.upgrades[upId] = lvl + 1;
    this.save();
    return { ok: true, spent: cost, level: lvl + 1 };
  }
  /** Stats with this vehicle's purchased upgrades applied. */
  effectiveStats(id) { return effectiveStats(getVehicle(id), this.upgrades(id)); }

  // ---- ownership ----
  select(id) { if (this.owns(id)) { this.data.selected = id; this.save(); return true; } return false; }
  buy(id) {
    if (!validId(id)) return { ok: false, reason: 'Unknown vehicle.' };
    const v = getVehicle(id);
    if (this.owns(id)) return { ok: false, reason: 'You already own this vehicle.' };
    if (this.data.coins < v.price) return { ok: false, reason: `You need ${v.price - this.data.coins} more coins.` };
    this.data.coins -= v.price;
    this.data.owned.push(id);
    this.data.vehicles[id] = emptyVehicle();
    this.data.selected = id;
    this.save();
    return { ok: true };
  }

  rename(name) { const n = String(name).trim().slice(0, 16); if (n) { this.data.name = n; this.save(); } }
  addRewards({ coins = 0, xp = 0 }) {
    const before = this.level;
    this.data.coins += Math.max(0, Math.floor(coins));
    this.data.xp += Math.max(0, Math.floor(xp));
    this.save();
    return { leveledUp: this.level > before, level: this.level };
  }

  save() { storage.set(KEY_V2, JSON.stringify(this.data)); for (const fn of this.listeners) fn(); }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
}

export const profile = new Profile();
export { Profile };
