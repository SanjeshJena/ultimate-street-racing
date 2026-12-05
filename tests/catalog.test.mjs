// Data integrity of the vehicle catalogue and the customization / upgrade tables.
import { VEHICLES, CARS, BIKES } from '../src/game/vehicles.js';
import { ARCHETYPES } from '../src/game/CarModel.js';
import {
  PAINTS, FINISHES, RIM_STYLES, RIM_COLORS, TINTS, SPOILERS, UNDERGLOWS, STRIPES, DECALS, LIVERY_COLORS, UPGRADES, MAX_UPGRADE,
  effectiveStats, noUpgrades, upgradeCost, statBars, performanceIndex, CUSTOM_CATEGORIES, optionsFor, DEFAULT_CONFIG, isValidOption,
} from '../src/game/parts.js';
import { check, finish } from './helpers.mjs';

check('15 cars', CARS.length === 15, String(CARS.length));
check('10 motorcycles', BIKES.length === 10, String(BIKES.length));
check('25 vehicles in total', VEHICLES.length === 25);
check('all ids unique', new Set(VEHICLES.map((v) => v.id)).size === VEHICLES.length);
check('all names unique', new Set(VEHICLES.map((v) => v.name)).size === VEHICLES.length);
check('exactly one free starter vehicle (vega)', VEHICLES.filter((v) => v.price === 0).map((v) => v.id).join() === 'vega');

// Stage 1 compatibility: the three original cars keep their exact stats.
const orig = { vega: [1250, 8.4, 78, 24, 16], rook: [1500, 9.6, 80, 22, 13.5], kestrel: [1050, 8.0, 74, 27, 19.5] };
for (const [id, [mass, accel, vmax, brake, grip]] of Object.entries(orig)) {
  const v = VEHICLES.find((x) => x.id === id);
  check(`Stage 1 stats preserved: ${id}`, v.mass === mass && v.accel === accel && v.vmax === vmax && v.brake === brake && v.grip === grip);
}
check('Stage 1 prices preserved (rook 4000, kestrel 7500)', VEHICLES.find((v) => v.id === 'rook').price === 4000 && VEHICLES.find((v) => v.id === 'kestrel').price === 7500);

for (const v of VEHICLES) {
  const ok = v.mass > 0 && v.accel > 0 && v.vmax > 0 && v.brake > 0 && v.grip > 0 && v.price >= 0 && /^#[0-9a-f]{6}$/i.test(v.defaultPaint)
    && v.collider.hx > 0 && v.wheelbase > 0 && v.name && v.cls && v.blurb;
  check(`valid data: ${v.id}`, ok);
}
const archUsed = new Set(CARS.map((c) => c.style.body));
check('every car body archetype exists', [...archUsed].every((a) => ARCHETYPES[a]), [...archUsed].join(','));
check('11 different car body styles used', archUsed.size >= 11, String(archUsed.size));
const kinds = new Set(BIKES.map((b) => b.style.kind));
check('8 different motorcycle kinds used', kinds.size === 8, [...kinds].join(','));

// customization tables
check('14 paint colours with valid hex', PAINTS.length === 14 && PAINTS.every((p) => /^#[0-9a-f]{6}$/i.test(p.hex)));
check('5 finishes, 4 wheel styles, 6 rim colours, 4 tints, 6 spoilers, 7 underglow options',
  FINISHES.length === 5 && RIM_STYLES.length === 4 && RIM_COLORS.length === 6 && TINTS.length === 4 && SPOILERS.length === 6 && UNDERGLOWS.length === 7);
check('each paid/free option list has a free default', [FINISHES, RIM_STYLES, RIM_COLORS, TINTS, SPOILERS, UNDERGLOWS].every((l) => l.some((o) => !o.price)));
check('car-only categories are not offered for bikes', CUSTOM_CATEGORIES.filter((c) => !c.types.includes('bike')).map((c) => c.id).sort().join() === 'spoiler,tint');
check('4 stripe options (side stripe is car-only), 4 decal options, 6 livery colours',
  STRIPES.length === 4 && DECALS.length === 4 && LIVERY_COLORS.length === 6 && optionsFor('stripe', 'car').length === 4 && optionsFor('stripe', 'bike').map((o) => o.id).join() === 'none,twin,wide');
check('livery defaults are free and valid', DEFAULT_CONFIG.stripe === 'none' && DEFAULT_CONFIG.decal === 'none' && DEFAULT_CONFIG.liveryColor === 'white'
  && ['stripe', 'decal', 'liveryColor'].every((c) => isValidOption(c, DEFAULT_CONFIG[c])));
check('paid livery options all have a price', [...STRIPES, ...DECALS].filter((o) => o.id !== 'none').every((o) => o.price > 0) && LIVERY_COLORS.every((o) => o.price === 0));

// upgrades
check('7 upgrade categories (engine, gearbox, tyres, brakes, weight, handling, nitro), max level 5', UPGRADES.length === 7 && MAX_UPGRADE === 5 && UPGRADES.map((u) => u.id).join() === 'engine,gearbox,tires,brakes,weight,handling,nitro');
for (const v of VEHICLES) {
  const maxed = Object.fromEntries(UPGRADES.map((u) => [u.id, MAX_UPGRADE]));
  const e = effectiveStats(v, maxed), b = effectiveStats(v, noUpgrades());
  check(`upgrades improve ${v.id} and base is unchanged`, e.accel > v.accel && e.vmax > v.vmax && e.grip > v.grip && e.brake > v.brake && e.mass < v.mass && b.accel === v.accel && b.mass === v.mass);
  check(`handling + nitro stats for ${v.id}: stock = steerResp 1, no kit; maxed = steerResp 1.3, nitro level 5`,
    b.steerResp === 1 && b.nitroLevel === 0 && Math.abs(e.steerResp - 1.3) < 1e-9 && e.nitroLevel === 5);
}
check('effectiveStats never mutates the catalogue', VEHICLES[0].accel === 8.4 && VEHICLES[0].mass === 1250);
const c0 = upgradeCost('vega', 'engine', 0), c4 = upgradeCost('vega', 'engine', 4);
check('upgrade cost rises with level and is null at max', c4 > c0 && upgradeCost('vega', 'engine', 5) === null, `${c0} -> ${c4}`);
check('upgrades cost more on more expensive vehicles', upgradeCost('zenith', 'engine', 0) > upgradeCost('vega', 'engine', 0));
for (const v of VEHICLES) {
  const bars = statBars(v);
  check(`stat bars within 0..1: ${v.id}`, bars.every(([, x]) => x >= 0 && x <= 1));
}
const pis = VEHICLES.map((v) => performanceIndex(v).pi);
check('performance index spans a useful range', Math.min(...pis) < 25 && Math.max(...pis) > 85, `${Math.min(...pis)}..${Math.max(...pis)}`);
const carPIs = CARS.map((v) => performanceIndex(v).pi);
check('performance index rises along the shop price ladder (cars)', Math.max(...carPIs.slice(-3)) > Math.max(...carPIs.slice(0, 3)));
finish('catalog.test');
