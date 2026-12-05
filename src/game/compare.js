/**
 * Vehicle comparison (pure data, no DOM / three.js). Numbers are derived from the same stats the
 * physics uses (including purchased upgrades), via performance.js.
 */
import { performanceIndex } from './parts.js';
import { topSpeedKmh, zeroTo100, brakingDistance100 } from './performance.js';
import { nitroSpec } from './nitro.js';

/** Summary of one vehicle. `stats` = catalogue entry with upgrades applied (parts.effectiveStats). */
export function describeVehicle(def, stats, owned = false) {
  const pi = performanceIndex(stats);
  const nitro = nitroSpec(stats.nitroLevel || 0);
  return {
    id: def.id, name: def.name, type: def.type, cls: def.cls, price: def.price, owned,
    pi: pi.pi, piClass: pi.cls,
    topKmh: topSpeedKmh(stats),
    topNitroKmh: nitro ? topSpeedKmh(stats, true) : null,
    t100: zeroTo100(stats),
    brake100: brakingDistance100(stats),
    gripG: stats.grip / 9.81,
    steer: stats.steerResp ?? 1,
    mass: stats.mass,
    nitroLevel: stats.nitroLevel || 0,
    nitroSeconds: nitro ? nitro.capacity : 0,
  };
}

const ROWS = [
  { key: 'pi', label: 'Performance index', higher: true, round: 0, fmt: (d) => `${d.piClass} ${d.pi}` },
  { key: 'topKmh', label: 'Top speed', higher: true, round: 0, fmt: (d) => `${Math.round(d.topKmh)} km/h` },
  { key: 't100', label: '0–100 km/h', higher: false, round: 2, fmt: (d) => (d.t100 === null ? 'n/a' : `${d.t100.toFixed(2)} s`) },
  { key: 'brake100', label: 'Braking 100–0 km/h', higher: false, round: 0, fmt: (d) => `${Math.round(d.brake100)} m` },
  { key: 'gripG', label: 'Cornering grip', higher: true, round: 2, fmt: (d) => `${d.gripG.toFixed(2)} g` },
  { key: 'steer', label: 'Steering response', higher: true, round: 2, fmt: (d) => `×${d.steer.toFixed(2)}` },
  { key: 'mass', label: 'Weight', higher: false, round: 0, fmt: (d) => `${Math.round(d.mass)} kg` },
  { key: 'nitroLevel', label: 'Nitro', higher: true, round: 0, fmt: (d) => (d.nitroLevel ? `Level ${d.nitroLevel} · ${d.nitroSeconds.toFixed(1)} s tank` : 'No kit') },
  { key: 'price', label: 'Price', higher: null, round: 0, fmt: (d) => (d.price ? `${d.price.toLocaleString('en-US')} coins` : 'Free') },
];

const rnd = (v, p) => (v === null ? null : Number(v.toFixed(p)));

/** Rows for a side-by-side table. winner: 'a' | 'b' | 'tie' | null (informational row). */
export function compareRows(a, b) {
  return ROWS.map((r) => {
    const va = rnd(a[r.key], r.round), vb = rnd(b[r.key], r.round);
    let winner = null;
    if (r.higher !== null) {
      if (va === vb) winner = 'tie';
      else if (va === null) winner = 'b';
      else if (vb === null) winner = 'a';
      else winner = (va > vb) === r.higher ? 'a' : 'b';
    }
    return { key: r.key, label: r.label, a: r.fmt(a), b: r.fmt(b), winner };
  });
}
