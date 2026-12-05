/**
 * Customization options, performance upgrades, pricing and derived stats.
 * Pure data + functions (no DOM, no three.js) so they can be unit-tested in Node.
 */
import { getVehicle, isBike } from './vehicles.js';

// ---------------------------------------------------------------- customization
export const PAINTS = [
  { name: 'Signal red', hex: '#d7261e' }, { name: 'Sodium orange', hex: '#ff9d1c' },
  { name: 'Solar yellow', hex: '#f2c230' }, { name: 'Lime', hex: '#8fe000' },
  { name: 'Forest', hex: '#5d7a4e' }, { name: 'Pacific teal', hex: '#12a6a0' },
  { name: 'Cobalt', hex: '#1f6fd1' }, { name: 'Navy', hex: '#2a3f8f' },
  { name: 'Violet', hex: '#6a3fd1' }, { name: 'Hot pink', hex: '#e0408f' },
  { name: 'Pearl white', hex: '#e9edf2' }, { name: 'Silver', hex: '#a9afb8' },
  { name: 'Graphite', hex: '#2b2f38' }, { name: 'Gloss black', hex: '#101216' },
];

/** price 0 = included for free. Material params feed MeshPhysicalMaterial. */
export const FINISHES = [
  { id: 'gloss', name: 'Gloss', price: 0, m: { metalness: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 } },
  { id: 'metallic', name: 'Metallic', price: 400, m: { metalness: 0.95, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 } },
  { id: 'satin', name: 'Satin', price: 600, m: { metalness: 0.4, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35 } },
  { id: 'matte', name: 'Matte', price: 500, m: { metalness: 0.1, roughness: 0.85, clearcoat: 0, clearcoatRoughness: 0.5 } },
  { id: 'pearl', name: 'Pearl', price: 900, m: { metalness: 0.7, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.02, sheen: 1 } },
];

export const RIM_STYLES = [
  { id: 'classic', name: 'Classic 5-spoke', price: 0 }, { id: 'mesh', name: 'Mesh', price: 300 },
  { id: 'blade', name: 'Blade', price: 500 }, { id: 'disc', name: 'Aero disc', price: 250 },
];
export const RIM_COLORS = [
  { id: 'silver', name: 'Silver', hex: '#c9ced6', metal: 0.9 }, { id: 'black', name: 'Black', hex: '#15171b', metal: 0.5 },
  { id: 'gold', name: 'Gold', hex: '#d4a82a', metal: 1 }, { id: 'bronze', name: 'Bronze', hex: '#8a5a2b', metal: 0.9 },
  { id: 'red', name: 'Red', hex: '#c8231b', metal: 0.6 }, { id: 'blue', name: 'Blue', hex: '#2563d6', metal: 0.7 },
];
export const TINTS = [
  { id: 'none', name: 'Factory', price: 0, color: '#0a0d14' }, { id: 'light', name: 'Light tint', price: 150, color: '#1d2a3d' },
  { id: 'dark', name: 'Dark tint', price: 250, color: '#05070b' }, { id: 'limo', name: 'Blackout', price: 350, color: '#000000' },
];
export const SPOILERS = [
  { id: 'stock', name: 'Stock', price: 0 }, { id: 'none', name: 'Delete', price: 0 }, { id: 'lip', name: 'Lip', price: 300 },
  { id: 'ducktail', name: 'Ducktail', price: 500 }, { id: 'wing', name: 'Wing', price: 900 }, { id: 'gtwing', name: 'GT wing', price: 1400 },
];
export const UNDERGLOWS = [
  { id: 'off', name: 'Off', price: 0, hex: null }, { id: 'cyan', name: 'Cyan', price: 600, hex: '#19e0ff' },
  { id: 'magenta', name: 'Magenta', price: 600, hex: '#ff2bd1' }, { id: 'green', name: 'Green', price: 600, hex: '#3dff6a' },
  { id: 'orange', name: 'Orange', price: 600, hex: '#ff8a1f' }, { id: 'red', name: 'Red', price: 600, hex: '#ff2b2b' },
  { id: 'white', name: 'White', price: 600, hex: '#f2f6ff' },
];

/** Racing stripes. `only` limits an option to some vehicle types (side stripes need a car body). */
export const STRIPES = [
  { id: 'none', name: 'None', price: 0 },
  { id: 'twin', name: 'Twin racing stripes', price: 450 },
  { id: 'wide', name: 'Wide centre stripe', price: 450 },
  { id: 'side', name: 'Side stripe', price: 400, only: ['car'] },
];
/** Livery colour used by stripes and decals. */
export const LIVERY_COLORS = [
  { price: 0, id: 'white', name: 'White', hex: '#f4f6fa' }, { price: 0, id: 'black', name: 'Black', hex: '#0b0c10' },
  { price: 0, id: 'red', name: 'Red', hex: '#d7261e' }, { price: 0, id: 'yellow', name: 'Yellow', hex: '#f2c230' },
  { price: 0, id: 'cyan', name: 'Cyan', hex: '#19c8e6' }, { price: 0, id: 'orange', name: 'Orange', hex: '#ff8a1f' },
];
export const DECALS = [
  { id: 'none', name: 'None', price: 0 },
  { id: 'roundel', name: 'Race number roundel', price: 350 },
  { id: 'checker', name: 'Chequered band', price: 500 },
  { id: 'flames', name: 'Flames', price: 700 },
];

/** Which categories exist for which vehicle type. */
export const CUSTOM_CATEGORIES = [
  { id: 'paint', label: 'Paint', types: ['car', 'bike'] },
  { id: 'finish', label: 'Finish', types: ['car', 'bike'], list: FINISHES },
  { id: 'rimStyle', label: 'Wheels', types: ['car', 'bike'], list: RIM_STYLES },
  { id: 'rimColor', label: 'Rim colour', types: ['car', 'bike'], list: RIM_COLORS },
  { id: 'tint', label: 'Windows', types: ['car'], list: TINTS },
  { id: 'spoiler', label: 'Spoiler', types: ['car'], list: SPOILERS },
  { id: 'underglow', label: 'Underglow', types: ['car', 'bike'], list: UNDERGLOWS },
  { id: 'stripe', label: 'Racing stripes', types: ['car', 'bike'], list: STRIPES },
  { id: 'decal', label: 'Decals', types: ['car', 'bike'], list: DECALS },
  { id: 'liveryColor', label: 'Livery colour', types: ['car', 'bike'], list: LIVERY_COLORS },
];
export const DEFAULT_CONFIG = Object.freeze({
  paint: null, finish: 'gloss', rimStyle: 'classic', rimColor: 'silver', tint: 'none', spoiler: 'stock', underglow: 'off',
  stripe: 'none', decal: 'none', liveryColor: 'white',
});
export const optionList = (cat) => CUSTOM_CATEGORIES.find((c) => c.id === cat)?.list || [];
/** Options of a category that a given vehicle type ('car' | 'bike') may use. */
export const optionsFor = (cat, type) => optionList(cat).filter((o) => !o.only || o.only.includes(type));
export const findOption = (cat, id) => optionList(cat).find((o) => o.id === id);
/** key stored in the profile's "parts" list when a paid option has been bought */
export const partKey = (cat, id) => `${cat}:${id}`;
export const isValidOption = (cat, id) => (cat === 'paint' ? /^#[0-9a-f]{6}$/i.test(id) : !!findOption(cat, id));
export const optionPrice = (cat, id) => (cat === 'paint' ? 0 : findOption(cat, id)?.price ?? 0);

// ---------------------------------------------------------------- upgrades
export const MAX_UPGRADE = 5;
/** Per-level effect on the base stats. */
export const UPGRADES = [
  { id: 'engine', name: 'Engine', desc: 'More power: stronger acceleration and a little top speed.', costF: 1.0, fx: { accel: 0.04, vmax: 0.010 } },
  { id: 'gearbox', name: 'Gearbox', desc: 'Longer gearing: higher top speed.', costF: 0.9, fx: { vmax: 0.015, accel: 0.005 } },
  { id: 'tires', name: 'Tyres', desc: 'Stickier rubber: more cornering grip.', costF: 0.8, fx: { grip: 0.04 } },
  { id: 'brakes', name: 'Brakes', desc: 'Stronger stopping power.', costF: 0.7, fx: { brake: 0.05 } },
  { id: 'weight', name: 'Weight reduction', desc: 'Lighter body: livelier acceleration.', costF: 1.1, fx: { mass: -0.025, accel: 0.01 } },
  { id: 'handling', name: 'Handling', desc: 'Sharper steering response, less high-speed understeer and a little more grip.', costF: 0.85, fx: { steerResp: 0.06, grip: 0.015 } },
  { id: 'nitro', name: 'Nitro', desc: 'Level 1 installs a nitro kit (Shift to fire). Higher levels: bigger tank, stronger boost, faster recharge.', costF: 1.2, fx: {}, special: true },
];
export const noUpgrades = () => Object.fromEntries(UPGRADES.map((u) => [u.id, 0]));
export const clampLevel = (n) => Math.max(0, Math.min(MAX_UPGRADE, Math.floor(Number(n) || 0)));

/** Price of the next level (level -> level+1). Scales with the vehicle's value. */
export function upgradeCost(vehicleId, upgradeId, currentLevel) {
  const def = getVehicle(vehicleId);
  const u = UPGRADES.find((x) => x.id === upgradeId);
  if (!u || currentLevel >= MAX_UPGRADE) return null;
  const base = Math.max(1500, def.price * 0.08);
  return Math.round((base * u.costF * (currentLevel + 1)) / 10) * 10;
}

/** Stats after upgrades. Returns a new object; the catalogue entry is never mutated. */
export function effectiveStats(def, levels = noUpgrades()) {
  const out = { ...def };
  out.steerResp = def.steerResp ?? 1;                // steering response multiplier (1 = Stage 1 behaviour)
  out.nitroLevel = clampLevel(levels.nitro);         // 0 = no nitro kit installed
  for (const u of UPGRADES) {
    const L = clampLevel(levels[u.id]);
    for (const [k, per] of Object.entries(u.fx)) out[k] = out[k] * (1 + per * L);
  }
  return out;
}

// ---------------------------------------------------------------- ratings
const RANGE = { vmax: [56, 104], accel: [6, 14.5], grip: [11, 25], brake: [19, 33] };
const norm = (k, v) => Math.max(0, Math.min(1, (v - RANGE[k][0]) / (RANGE[k][1] - RANGE[k][0])));
/** 0..1 values for the four stat bars. */
export function statBars(stats) {
  return [
    ['Top speed', norm('vmax', stats.vmax)], ['Acceleration', norm('accel', stats.accel)],
    ['Grip', norm('grip', stats.grip)], ['Braking', norm('brake', stats.brake)],
  ];
}
/** Performance index 0..100 and class letter. */
export function performanceIndex(stats) {
  const pi = Math.round(100 * (0.3 * norm('vmax', stats.vmax) + 0.3 * norm('accel', stats.accel) + 0.25 * norm('grip', stats.grip) + 0.15 * norm('brake', stats.brake)));
  const cls = pi >= 85 ? 'S' : pi >= 68 ? 'A' : pi >= 50 ? 'B' : pi >= 32 ? 'C' : 'D';
  return { pi, cls };
}
export { isBike };
