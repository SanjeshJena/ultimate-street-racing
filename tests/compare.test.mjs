// Performance estimates and vehicle comparison (pure logic, no Rapier needed).
import { VEHICLES, getVehicle } from '../src/game/vehicles.js';
import { effectiveStats, noUpgrades, UPGRADES, MAX_UPGRADE } from '../src/game/parts.js';
import { topSpeedKmh, zeroTo100, brakingDistance100 } from '../src/game/performance.js';
import { describeVehicle, compareRows } from '../src/game/compare.js';
import { check, finish } from './helpers.mjs';

// The closed-form estimates reproduce the Stage 1 numbers that the Rapier simulation was measured at.
const STAGE1 = { vega: [3.65, 234], rook: [3.17, 243], kestrel: [3.87, 223] };
for (const [id, [t, top]] of Object.entries(STAGE1)) {
  const d = getVehicle(id);
  check(`estimate matches Stage 1 measurement: ${id} 0-100`, Math.abs(zeroTo100(d) - t) < 0.06, `${zeroTo100(d).toFixed(2)} vs ${t}`);
  check(`estimate matches Stage 1 measurement: ${id} top speed`, Math.abs(topSpeedKmh(d) - top) < 2, `${topSpeedKmh(d).toFixed(0)} vs ${top}`);
}
for (const v of VEHICLES) {
  const t = zeroTo100(v), top = topSpeedKmh(v), br = brakingDistance100(v);
  check(`sane estimates: ${v.id}`, t > 2 && t < 10 && top > 150 && top < 340 && br > 8 && br < 40, `${t.toFixed(2)} s, ${top.toFixed(0)} km/h, ${br.toFixed(1)} m`);
}

// upgrades and nitro change the estimates in the right direction
const maxed = Object.fromEntries(UPGRADES.map((u) => [u.id, MAX_UPGRADE]));
for (const id of ['vega', 'zip', 'zenith']) {
  const base = effectiveStats(getVehicle(id), noUpgrades()), up = effectiveStats(getVehicle(id), maxed);
  check(`${id}: maxed is quicker, faster and stops shorter`, zeroTo100(up) < zeroTo100(base) && topSpeedKmh(up) > topSpeedKmh(base) && brakingDistance100(up) < brakingDistance100(base));
  check(`${id}: nitro raises 0-100 and top speed versus no nitro`, zeroTo100(up, true) < zeroTo100(up) - 0.25 && topSpeedKmh(up, true) > topSpeedKmh(up) + 8, `${zeroTo100(up).toFixed(2)} -> ${zeroTo100(up, true).toFixed(2)} s; ${topSpeedKmh(up).toFixed(0)} -> ${topSpeedKmh(up, true).toFixed(0)}`);
  check(`${id}: nitro estimate is ignored without a kit`, zeroTo100(base, true) === zeroTo100(base) && topSpeedKmh(base, true) === topSpeedKmh(base));
}

// comparison table
const vega = getVehicle('vega'), zenith = getVehicle('zenith');
const a = describeVehicle(vega, effectiveStats(vega), true), b = describeVehicle(zenith, effectiveStats(zenith), false);
const rows = compareRows(a, b);
const row = (k) => rows.find((r) => r.key === k);
check('comparison has all 9 rows', rows.map((r) => r.key).join() === 'pi,topKmh,t100,brake100,gripG,steer,mass,nitroLevel,price');
check('faster car wins top speed and 0-100 (lower time is better)', row('topKmh').winner === 'b' && row('t100').winner === 'b');
check('lighter car wins weight (lower is better)', (a.mass < b.mass ? row('mass').winner === 'a' : row('mass').winner === 'b'));
check('price is informational (no winner)', row('price').winner === null);
check('identical vehicles tie everywhere that has a winner', compareRows(a, a).filter((r) => r.winner !== null).every((r) => r.winner === 'tie'));
check('nitro row: no kit shows "No kit"', row('nitroLevel').a === 'No kit' && row('nitroLevel').winner === 'tie');
const withKit = describeVehicle(vega, effectiveStats(vega, { ...noUpgrades(), nitro: 3 }), true);
const r2 = compareRows(withKit, a).find((r) => r.key === 'nitroLevel');
check('nitro row: a vehicle with a kit wins and shows tank size', r2.winner === 'a' && /Level 3/.test(r2.a), r2.a);
check('upgrades show up in the comparison (upgraded vega beats stock vega on 0-100)', compareRows(describeVehicle(vega, effectiveStats(vega, maxed), true), a).find((r) => r.key === 't100').winner === 'a');
check('rows are display strings with units', row('topKmh').a.endsWith('km/h') && row('t100').a.endsWith('s') && row('brake100').a.endsWith('m') && row('gripG').a.endsWith('g'));
finish('compare.test');
