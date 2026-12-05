// AUTO-GENERATED COPY of the frontend file. Do not edit here: change the original and run "npm run sync:shared".
// Pure map configuration (no three.js): the eight circuits, their layout and dressing parameters.
import { buildPath } from './trackPath.js';
import { TIME_IDS } from './lighting.js';

/** Closed star-shaped loop: superellipse (a, b, exponent p) modulated by harmonics [k, amplitude, phase]. */
function loopPoints({ a, b, p = 2, rot = 0, harmonics = [], count = 44, sx = 1, sz = 1 }) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    let r = Math.pow(Math.pow(Math.abs(Math.cos(t) / a), p) + Math.pow(Math.abs(Math.sin(t) / b), p), -1 / p);
    let m = 1;
    for (const [k, amp, ph] of harmonics) m += amp * Math.cos(k * t + ph);
    r *= m;
    const x = Math.cos(t + rot) * r * sx, z = Math.sin(t + rot) * r * sz;
    pts.push([x, z]);
  }
  return pts;
}

export const MAPS = [
  {
    id: 'city', name: 'Modern City', theme: 'city', seed: 101,
    tagline: 'Neon-lit towers, tunnels and traffic lights',
    description: 'A downtown circuit between glass skyscrapers: signalised junctions, sodium streetlights and an underpass beneath a tower block.',
    shape: { a: 330, b: 250, p: 3.4, harmonics: [[3, 0.05, 0.6]] },
    tunnels: [[0.34, 0.41]], bridges: [], lamps: { spacing: 36, style: 'sodium' }, checkpoints: 4, laps: 3, defaultTime: 'sunset',
    preview: { sky: 'city' },
  },
  {
    id: 'desert', name: 'Desert Highway', theme: 'desert', seed: 202,
    tagline: 'Dunes, mesas and a heat-haze horizon',
    description: 'A long, fast highway through rolling sand dunes and red rock formations. Dust drifts across the road.',
    shape: { a: 520, b: 190, p: 2.3, harmonics: [[3, 0.07, 1.2], [2, 0.04, 0.3]] },
    tunnels: [], bridges: [], lamps: { spacing: 0 }, checkpoints: 4, laps: 3, defaultTime: 'day',
    preview: { sky: 'desert' },
  },
  {
    id: 'mountain', name: 'Mountain Pass', theme: 'mountain', seed: 303,
    tagline: 'Cliff roads, gorge bridges and big drops',
    description: 'A winding alpine road cut into a rock face, crossing a deep gorge on a long viaduct. Mist hangs in the valley.',
    shape: { a: 330, b: 300, p: 2, harmonics: [[3, 0.2, 0.2], [5, 0.1, 1.0], [7, 0.04, 2.1]] },
    tunnels: [], bridges: [[0.58, 0.67]], lamps: { spacing: 0 }, checkpoints: 5, laps: 3, defaultTime: 'sunrise',
    preview: { sky: 'mountain' },
  },
  {
    id: 'coastal', name: 'Coastal Highway', theme: 'coastal', seed: 404,
    tagline: 'Ocean views, palms and a headland tunnel',
    description: 'A sweeping seaside road with beaches, palm trees, a causeway bridge across an inlet and a tunnel through the headland.',
    shape: { a: 200, b: 440, p: 2.4, harmonics: [[3, 0.1, 0.4], [2, 0.05, 1.7]] },
    tunnels: [[0.2, 0.27]], bridges: [[0.62, 0.7]], lamps: { spacing: 48, style: 'white' }, checkpoints: 4, laps: 3, defaultTime: 'day',
    preview: { sky: 'coastal' },
  },
  {
    id: 'snow', name: 'Snow Mountains', theme: 'snow', seed: 505,
    tagline: 'Pine forests under glacial peaks',
    description: 'A packed-snow road through frozen pine forest below jagged white peaks. Snow falls constantly.',
    shape: { a: 330, b: 270, p: 2, harmonics: [[2, 0.18, 0.5], [3, 0.1, 2.0], [5, 0.04, 0.8]] },
    tunnels: [], bridges: [], lamps: { spacing: 0 }, checkpoints: 4, laps: 3, defaultTime: 'day',
    preview: { sky: 'snow' },
  },
  {
    id: 'forest', name: 'Forest Road', theme: 'forest', seed: 606,
    tagline: 'Tight bends through a dense woodland',
    description: 'A narrow twisting road under a thick canopy of conifers and broadleaf trees, with ferns, logs and drifting pollen.',
    shape: { a: 320, b: 280, p: 2, harmonics: [[4, 0.14, 0.3], [3, 0.1, 1.4], [6, 0.05, 0.4]] },
    tunnels: [], bridges: [], lamps: { spacing: 0 }, checkpoints: 5, laps: 3, defaultTime: 'sunrise',
    preview: { sky: 'forest' },
  },
  {
    id: 'industrial', name: 'Industrial Zone', theme: 'industrial', seed: 707,
    tagline: 'Cranes, containers and smoking stacks',
    description: 'A harbour-side industrial estate: warehouses, stacked shipping containers, gantry cranes and chimneys under floodlights.',
    shape: { a: 400, b: 240, p: 3, harmonics: [[2, 0.08, 1.0], [5, 0.03, 0.2]] },
    tunnels: [], bridges: [], lamps: { spacing: 44, style: 'flood' }, checkpoints: 4, laps: 3, defaultTime: 'sunset',
    preview: { sky: 'industrial' },
  },
  {
    id: 'neon', name: 'Neon Night City', theme: 'neon', seed: 808,
    tagline: 'A futuristic city that never sleeps',
    description: 'Holographic billboards, glowing roads, light gantries and towers edged in neon. Looks best after dark.',
    shape: { a: 300, b: 260, p: 2.2, harmonics: [[2, 0.14, 2.0], [5, 0.09, 0.4], [3, 0.06, 1.0]] },
    tunnels: [[0.78, 0.84]], bridges: [], lamps: { spacing: 40, style: 'neon' }, checkpoints: 5, laps: 3, defaultTime: 'night',
    preview: { sky: 'neon' },
  },
];

export const MAP_IDS = MAPS.map((m) => m.id);
export const DEFAULT_MAP = 'city';
export function getMap(id) { return MAPS.find((m) => m.id === id) || MAPS[0]; }
export const isValidMap = (id) => MAP_IDS.includes(id);
export const isValidTime = (id) => TIME_IDS.includes(id);

const pathCache = new Map();
/** Road centreline of a map (cached; pure maths). */
export function getPath(mapOrId) {
  const m = typeof mapOrId === 'string' ? getMap(mapOrId) : mapOrId;
  let p = pathCache.get(m.id);
  if (!p) { p = buildPath(loopPoints(m.shape)); pathCache.set(m.id, p); }
  return p;
}
/** Evenly spaced checkpoints (arc lengths), excluding the start line at s = 0. */
export function checkpointS(map, path = getPath(map)) {
  const out = [];
  for (let i = 1; i <= map.checkpoints; i++) out.push((i / (map.checkpoints + 1)) * path.length);
  return out;
}
/** Tunnel / bridge ranges as arc-length pairs. */
export const rangesS = (list, path) => list.map(([a, b]) => [a * path.length, b * path.length]);
export const inRanges = (ranges, s) => ranges.some(([a, b]) => s >= a && s <= b);
