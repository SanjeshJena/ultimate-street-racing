// Part 2: map configuration, path geometry, time presets, map building/loading/switching/disposal and physics on every map.
import './canvasStub.mjs';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { MAPS, MAP_IDS, getMap, getPath, checkpointS, isValidMap, isValidTime, DEFAULT_MAP } from '../src/maps/mapData.js';
import { TIMES, TIME_IDS, resolveLighting } from '../src/maps/lighting.js';
import { crossedForward, LapTracker } from '../src/maps/trackPath.js';
import { MapWorld } from '../src/maps/MapWorld.js';
import { createMapColliders, removeMapColliders } from '../src/maps/mapPhysics.js';
import { Vehicle, FIXED_DT } from '../src/game/Vehicle.js';
import { getVehicle, VEHICLES } from '../src/game/vehicles.js';
import { TRACK } from '../src/game/track.js';
import { check, finish } from './helpers.mjs';

await RAPIER.init();

// ------------------------------------------------------------ configuration
check('8 maps', MAPS.length === 8);
check('map ids unique', new Set(MAP_IDS).size === 8);
check('expected map ids', ['city', 'desert', 'mountain', 'coastal', 'snow', 'forest', 'industrial', 'neon'].every((id) => MAP_IDS.includes(id)));
check('map names unique', new Set(MAPS.map((m) => m.name)).size === 8);
check('map descriptions unique and non-empty', new Set(MAPS.map((m) => m.description)).size === 8 && MAPS.every((m) => m.description.length > 30 && m.tagline.length > 5));
check('themes unique (no re-skinned duplicates)', new Set(MAPS.map((m) => m.theme)).size === 8);
check('road layouts unique', new Set(MAPS.map((m) => getPath(m).length.toFixed(0))).size === 8);
check('4 time presets', TIMES.length === 4 && TIME_IDS.join() === 'sunrise,day,sunset,night');
check('every map has a valid default time', MAPS.every((m) => isValidTime(m.defaultTime)));
check('validators', isValidMap('city') && !isValidMap('moon') && isValidTime('night') && !isValidTime('noon') && getMap('nope').id === DEFAULT_MAP);
check('map features requested: tunnels (city, coastal)', getMap('city').tunnels.length > 0 && getMap('coastal').tunnels.length > 0);
check('map features requested: bridges (mountain, coastal)', getMap('mountain').bridges.length > 0 && getMap('coastal').bridges.length > 0);

// ------------------------------------------------------------ road geometry
for (const m of MAPS) {
  const p = getPath(m), cps = checkpointS(m, p), sp = p.startPose(22);
  check(`${m.id}: circuit length 1.5-3.2 km`, p.length > 1500 && p.length < 3200, p.length.toFixed(0));
  check(`${m.id}: tightest corner radius >= 30 m`, p.minRadius() >= 30, p.minRadius().toFixed(1));
  check(`${m.id}: road never comes within 100 m of itself`, p.minSeparation(150) >= 100, p.minSeparation(150).toFixed(0));
  check(`${m.id}: ${m.checkpoints} checkpoints, increasing, inside the lap`, cps.length === m.checkpoints && cps.every((s, i) => s > 0 && s < p.length && (i === 0 || s > cps[i - 1])));
  const n = p.nearest(sp.x, sp.z, 10);
  check(`${m.id}: spawn point is on the road centre line`, n && n.d < 0.5, n && n.d.toFixed(2));
  const fx = -Math.sin(sp.yaw), fz = -Math.cos(sp.yaw);
  check(`${m.id}: spawn heading follows the road`, fx * p.tx[sp.i] + fz * p.tz[sp.i] > 0.999);
}

// ------------------------------------------------------------ lap / checkpoint logic
check('crossedForward: normal crossing', crossedForward(90, 95, 92, 1000));
check('crossedForward: wraps around the lap end', crossedForward(998, 3, 1, 1000) && crossedForward(995, 4, 0, 1000));
check('crossedForward: backwards does not count', !crossedForward(95, 90, 92, 1000));
check('crossedForward: teleport (reset) does not count', !crossedForward(10, 500, 300, 1000));
{
  const t = new LapTracker(1000, [250, 500, 750], 2); t.reset(980);
  const ev = [];
  for (let s = 980; s < 980 + 2200; s += 5) ev.push(...t.update(((s % 1000) + 1000) % 1000));
  check('lap tracker: checkpoints in order, lap then finish', ev.filter((e) => e.type === 'checkpoint').length === 6 && ev.filter((e) => e.type === 'lap').length === 1 && ev.filter((e) => e.type === 'finish').length === 1, ev.map((e) => e.type[0]).join(''));
  const t2 = new LapTracker(1000, [250, 500, 750], 2); t2.reset(0); const e2 = [];
  for (const s of [10, 300, 800, 995, 5, 20]) e2.push(...t2.update(s));      // skipping checkpoints must not complete a lap
  check('lap tracker: cannot skip checkpoints', !e2.some((e) => e.type === 'lap'));
}

// ------------------------------------------------------------ time presets
const sig = (id, t) => JSON.stringify(resolveLighting(id, t));
for (const id of MAP_IDS) {
  const L = Object.fromEntries(TIME_IDS.map((t) => [t, resolveLighting(id, t)]));
  const fields = ['skyHorizon', 'skyMid', 'skyZenith', 'sunColor', 'sunDir', 'sunIntensity', 'hemiSky', 'hemiGround', 'hemiIntensity', 'fogColor', 'fogNear', 'fogFar', 'exposure', 'envIntensity', 'lamp', 'windows', 'headlight', 'stars'];
  check(`${id}: all four presets define every lighting field`, TIME_IDS.every((t) => fields.every((f) => L[t][f] !== undefined && !(typeof L[t][f] === 'number' && Number.isNaN(L[t][f])))));
  check(`${id}: the four presets differ`, new Set(TIME_IDS.map((t) => sig(id, t))).size === 4);
  check(`${id}: night is darker than day (sky, ambient, sun)`, L.night.skyZenith < L.day.skyZenith && L.night.hemiIntensity < L.day.hemiIntensity && L.night.sunIntensity < L.day.sunIntensity);
  check(`${id}: lights and headlights are brighter at night than by day`, L.night.lamp >= L.day.lamp && L.night.headlight > L.day.headlight && L.night.windows >= L.day.windows);
  check(`${id}: night keeps the road readable (ambient >= 0.4)`, L.night.hemiIntensity >= 0.4 && L.night.fogFar >= 250);
}
check('unknown time falls back to sunset', resolveLighting('city', 'bogus').timeId === 'sunset');
check('neon map keeps its signs lit by day', resolveLighting('neon', 'day').lamp >= 1);
check('sunset equals the Part 1 look (fog 0xb2704f)', resolveLighting('city', 'sunset').fogColor === 0xb2704f);

// ------------------------------------------------------------ building, loading, switching, disposal
const disposed = new Set(); const origDispose = THREE.BufferGeometry.prototype.dispose;
THREE.BufferGeometry.prototype.dispose = function () { disposed.add(this); return origDispose.call(this); };
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = FIXED_DT;
const baseline = world.colliders.len();
const scene = new THREE.Scene();
const stats = {};
for (const id of MAP_IDS) {
  const t0 = performance.now();
  const m = new MapWorld(id);
  const ms = performance.now() - t0;
  scene.add(m.group);
  check(`${id}: builds`, m.group.children.length > 5, `${m.group.children.length} children, ${ms.toFixed(0)} ms`);
  check(`${id}: draw calls <= 140`, m.stats.draws <= 140, String(m.stats.draws));
  check(`${id}: triangles <= 400k`, m.stats.triangles <= 400000, String(m.stats.triangles));
  stats[id] = m.stats;
  // scenery clearance: nothing on the road, nothing at the spawn
  const sp = m.startPose; let worst = Infinity, spawnWorst = Infinity;
  for (const o of m.placed) {
    if (o.kind === 'tunnel' || o.kind === 'lamp' || o.kind === 'pole') continue;
    const n = m.path.nearest(o.x, o.z, 200); if (n) worst = Math.min(worst, n.d - o.r);
    spawnWorst = Math.min(spawnWorst, Math.hypot(o.x - sp.x, o.z - sp.z) - o.r);
  }
  check(`${id}: no scenery inside or on the barrier (>= 7.2 m from the centre line)`, worst >= 7.2, worst.toFixed(1));
  check(`${id}: nothing spawns around the start grid (20 m)`, spawnWorst >= 20, spawnWorst.toFixed(1));
  check(`${id}: has start/finish + ${m.checkpoints.length} checkpoint gates`, m.M.bannerStart && m.M.bannerCheck && m.checkpoints.length === m.map.checkpoints);
  for (const t of TIME_IDS) m.setTime(resolveLighting(id, t));
  m.setTime(resolveLighting(id, 'night')); const nightRoad = m.M.road.emissiveIntensity, nightNeon = m.M.neon.color.r;
  m.setTime(resolveLighting(id, 'day')); check(`${id}: time preset changes materials (neon trim/road glow)`, m.M.neon.color.r < nightNeon || m.M.road.emissiveIntensity !== nightRoad || id === 'neon');
  // physics: colliders created / removed exactly
  const handles = createMapColliders(RAPIER, world, m.path);
  check(`${id}: colliders = ground + 2 walls per 2 samples`, handles.length === 1 + 2 * Math.ceil(m.path.count / 2), String(handles.length));
  world.step();
  removeMapColliders(world, handles);
  check(`${id}: colliders fully removed`, world.colliders.len() === baseline);
  const geos = []; m.group.traverse((o) => { if (o.geometry) geos.push(o.geometry); });
  m.dispose(); scene.remove(m.group);
  check(`${id}: dispose frees every geometry`, geos.every((g) => disposed.has(g)), `${geos.length} geometries`);
  check(`${id}: group emptied after dispose`, m.group.children.length === 0 && scene.children.length === 0);
}
check('maps differ in build statistics (not re-skins)', new Set(Object.values(stats).map((s) => `${s.draws}/${s.triangles}`)).size === 8);
// switching repeatedly leaves no leftovers
{
  let hs = [], cur = null;
  for (let k = 0; k < 24; k++) {
    if (cur) { removeMapColliders(world, hs); scene.remove(cur.group); cur.dispose(); }
    cur = new MapWorld(MAP_IDS[(k * 3) % 8]); scene.add(cur.group); hs = createMapColliders(RAPIER, world, cur.path);
  }
  check('24 map switches: exactly one map in the scene', scene.children.length === 1);
  check('24 map switches: only the current map colliders remain', world.colliders.len() === baseline + hs.length);
  removeMapColliders(world, hs); scene.remove(cur.group); cur.dispose();
  check('after switching: physics world is back to baseline', world.colliders.len() === baseline && scene.children.length === 0);
}

// ------------------------------------------------------------ driving on every map with several vehicles
const kmh = (v) => v * 3.6;
function botLap(def, id, { straight = false } = {}) {
  const m = new MapWorld(id), path = m.path, w = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); w.timestep = FIXED_DT;
  createMapColliders(RAPIER, w, path);
  const car = new Vehicle(RAPIER, w, def); car.loop = false;
  const sp = m.startPose; car.reset(sp.x, sp.z, sp.yaw); w.step(); car.reset(sp.x, sp.z, sp.yaw);
  const tr = new LapTracker(path.length, m.checkpoints, 1); tr.reset(sp.s);
  let idx = sp.i, maxDev = 0, minY = 9, maxY = 0, ev = [], steps = 0, stuck = 0, maxImpact = 0;
  const limit = Math.ceil((path.length + 80) / 20 / FIXED_DT);
  while (steps++ < limit * 1.6 && !ev.some((e) => e.type === 'finish')) {
    const near = path.nearestLocal(car.pos.x, car.pos.z, idx, 30); idx = near.i;
    maxDev = Math.max(maxDev, near.d); minY = Math.min(minY, car.pos.y); maxY = Math.max(maxY, car.pos.y);
    let steer = 0, throttle = 1, brake = 0;
    if (!straight) {
      const tgt = path.idx(idx + Math.round(14 / path.ds)), dx = path.x[tgt] - car.pos.x, dz = path.z[tgt] - car.pos.z;
      let err = Math.atan2(-dx, -dz) - car.yaw; err = Math.atan2(Math.sin(err), Math.cos(err));
      steer = Math.max(-1, Math.min(1, err * 2.2)); if (car.speed > 20) { throttle = 0; if (car.speed > 26) brake = 1; }
    }
    car.preStep(FIXED_DT, { throttle, brake, steer, handbrake: false, nitro: false }); w.step(); car.postStep(FIXED_DT);
    maxImpact = Math.max(maxImpact, car.impact);
    for (const e of tr.update(near.s)) ev.push(e);
    if (car.speed < 0.5 && steps > 200) { if (++stuck > 240) break; } else stuck = 0;
  }
  const out = { maxDev, minY, maxY, ev, steps, finished: ev.some((e) => e.type === 'finish'), cps: ev.filter((e) => e.type === 'checkpoint').length, pos: car.pos.clone(), maxImpact };
  m.dispose(); return out;
}
for (const id of MAP_IDS) {
  const r = botLap(getVehicle('vega'), id);
  check(`${id}: Vega drives a full lap inside the barriers`, r.finished && r.maxDev < 6.9, `dev ${r.maxDev.toFixed(2)} m, steps ${r.steps}`);
  check(`${id}: all ${getMap(id).checkpoints} checkpoints registered`, r.cps === getMap(id).checkpoints, String(r.cps));
  check(`${id}: car stays on the ground plane`, r.minY > 0.2 && r.maxY < 1.0, `y ${r.minY.toFixed(2)}..${r.maxY.toFixed(2)}`);
}
// boundary test: full throttle with no steering must be stopped by the walls (never leaves the road corridor)
for (const id of MAP_IDS) for (const vid of ['vega', VEHICLES.find((v) => v.type === 'bike').id]) {
  const r = botLap(getVehicle(vid), id, { straight: true });
  check(`${id}/${vid}: wall collision keeps the vehicle on the road when not steering`, r.maxDev < 7.6, `max ${r.maxDev.toFixed(2)} m from the centre line`);
}
// every vehicle can spawn on a map (valid spawn, rests on the ground)
{
  const m = new MapWorld('industrial'), w = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); w.timestep = FIXED_DT; createMapColliders(RAPIER, w, m.path);
  let ok = true;
  for (const def of VEHICLES) {
    const car = new Vehicle(RAPIER, w, def); car.loop = false; const sp = m.startPose; car.reset(sp.x, sp.z, sp.yaw);
    for (let i = 0; i < 40; i++) { car.preStep(FIXED_DT, { throttle: 0, brake: 0, steer: 0 }); w.step(); car.postStep(FIXED_DT); }
    const n = m.path.nearest(car.pos.x, car.pos.z, 20); if (!(n.d < 0.6 && Math.abs(car.pos.y - def.collider.hy) < 0.08)) ok = false;
    w.removeRigidBody(car.body);
  }
  check('all 25 vehicles spawn correctly on a map', ok);
  m.dispose();
}
check('Vehicle keeps Part 1 endless loop by default (loop = true)', new Vehicle(RAPIER, world, getVehicle('vega')).loop === true && TRACK.length === 1200);
finish('maps.test');
