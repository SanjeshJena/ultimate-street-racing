// Headless physics checks (no browser needed): part of `npm test`.
import RAPIER from '@dimforge/rapier3d-compat';
import { Vehicle, FIXED_DT } from '../src/game/Vehicle.js';
import { createTrackColliders, TRACK } from '../src/game/track.js';
import { VEHICLES, getVehicle } from '../src/game/vehicles.js';
import { effectiveStats, noUpgrades, UPGRADES, MAX_UPGRADE } from '../src/game/parts.js';
import { zeroTo100, topSpeedKmh } from '../src/game/performance.js';
import { check, finish } from './helpers.mjs';

await RAPIER.init();

function makeSim(def) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = FIXED_DT;
  createTrackColliders(RAPIER, world);
  const car = new Vehicle(RAPIER, world, def);
  const step = (input, seconds) => {
    const n = Math.round(seconds / FIXED_DT);
    for (let i = 0; i < n; i++) {
      car.preStep(FIXED_DT, { throttle: 0, brake: 0, steer: 0, handbrake: false, ...input });
      world.step();
      car.postStep(FIXED_DT);
      car.maxImpact = Math.max(car.maxImpact || 0, car.impact);
    }
  };
  return { world, car, step };
}
const kmh = (v) => v * 3.6;

// ---------------------------------------------------------------- every vehicle drives sensibly
const perf = {};
for (const def of VEHICLES) {
  const s = makeSim(def);
  s.step({}, 0.6);
  const restY = def.collider.hy;
  check(`${def.id}: rests on the ground at the right height`, Math.abs(s.car.pos.y - restY) < 0.06, `y=${s.car.pos.y.toFixed(3)} expected ${restY}`);
  let t100 = null, t = 0;
  while (t < 15) { s.step({ throttle: 1 }, FIXED_DT); t += FIXED_DT; if (t100 === null && kmh(s.car.vf) >= 100) t100 = t; }
  s.step({ throttle: 1 }, 30);
  const top = kmh(s.car.vf);
  perf[def.id] = { t100, top };
  check(`${def.id}: reaches 100 km/h in 2..10 s`, t100 !== null && t100 > 2 && t100 < 10, `${t100?.toFixed(2)} s`);
  check(`${def.id}: top speed 150..340 km/h`, top > 150 && top < 340, `${top.toFixed(0)} km/h`);
  check(`${def.id}: runs straight (no drift, centred)`, Math.abs(s.car.vl) < 0.05 && Math.abs(s.car.pos.x) < 0.3, `vl=${s.car.vl.toFixed(3)} x=${s.car.pos.x.toFixed(2)}`);
  const v0 = s.car.vf;
  s.step({ brake: 1 }, 1);
  check(`${def.id}: brakes hard`, s.car.vf < v0 - 15, `${kmh(v0).toFixed(0)} -> ${kmh(s.car.vf).toFixed(0)} km/h`);
  s.step({ brake: 1 }, 14);
  check(`${def.id}: then reverses, limited to its reverse speed`, s.car.vf < -2 && s.car.vf > -(def.reverseMax + 2) && s.car.gear === -1, `vf=${s.car.vf.toFixed(1)}`);
  const s2 = makeSim(def);
  s2.step({}, 0.3); s2.step({ throttle: 1 }, 3);
  const x0 = s2.car.pos.x;
  s2.step({ throttle: 1, steer: 1 }, 1.2);
  check(`${def.id}: steers left (-X) and right (+X)`, s2.car.pos.x < x0 - 0.4, `dx=${(s2.car.pos.x - x0).toFixed(2)}`);
  s2.step({ throttle: 1, steer: -1 }, 3);
  check(`${def.id}: steers right`, s2.car.pos.x > x0, `x=${s2.car.pos.x.toFixed(2)}`);
}

// ---------------------------------------------------------------- the three Stage 1 cars behave exactly as before
const STAGE1 = { vega: [3.65, 234], rook: [3.17, 243], kestrel: [3.87, 223] }; // 0-100 s, top km/h measured in Stage 1
for (const [id, [t, top]] of Object.entries(STAGE1)) {
  check(`Stage 1 behaviour preserved: ${id} 0-100 within 0.05 s of Stage 1`, Math.abs(perf[id].t100 - t) < 0.05, `${perf[id].t100.toFixed(2)} vs ${t}`);
  check(`Stage 1 behaviour preserved: ${id} top speed within 2 km/h of Stage 1`, Math.abs(perf[id].top - top) < 2, `${perf[id].top.toFixed(0)} vs ${top}`);
}

// ---------------------------------------------------------------- upgrades change real handling
for (const id of ['vega', 'zip', 'zenith']) {
  const base = getVehicle(id);
  const maxed = effectiveStats(base, Object.fromEntries(UPGRADES.map((u) => [u.id, MAX_UPGRADE])));
  const a = makeSim(base), b = makeSim(maxed);
  const timeTo100 = (s) => { s.step({}, 0.3); let t = 0; while (t < 15) { s.step({ throttle: 1 }, FIXED_DT); t += FIXED_DT; if (kmh(s.car.vf) >= 100) return t; } return 99; };
  const ta = timeTo100(a), tb = timeTo100(b);
  a.step({ throttle: 1 }, 30); b.step({ throttle: 1 }, 30);
  check(`${id}: fully upgraded accelerates faster`, tb < ta - 0.2, `${ta.toFixed(2)} -> ${tb.toFixed(2)} s`);
  check(`${id}: fully upgraded has a higher top speed`, b.car.vf > a.car.vf + 1, `${kmh(a.car.vf).toFixed(0)} -> ${kmh(b.car.vf).toFixed(0)} km/h`);
  const brk = (s) => { s.step({ throttle: 1 }, 6); const v = s.car.vf; s.step({ brake: 1 }, 1); return v - s.car.vf; };
  const ba = brk(makeSim(base)), bb = brk(makeSim(maxed));
  check(`${id}: fully upgraded brakes harder`, bb > ba, `${ba.toFixed(1)} -> ${bb.toFixed(1)} m/s lost in 1 s`);
}

// ---------------------------------------------------------------- nitro (key, tank, boost, recharge) in the real simulation
for (const id of ['vega', 'blitz']) {
  const noKit = effectiveStats(getVehicle(id), noUpgrades());
  const kit = effectiveStats(getVehicle(id), { ...noUpgrades(), nitro: 3 });
  const t100 = (def, nitro) => { const s = makeSim(def); s.step({}, 0.3); let t = 0; while (t < 15) { s.step({ throttle: 1, nitro }, FIXED_DT); t += FIXED_DT; if (kmh(s.car.vf) >= 100) return t; } return 99; };
  const a = t100(noKit, false), a2 = t100(noKit, true), b = t100(kit, false), c = t100(kit, true);
  check(`${id}: nitro key does nothing without a kit`, Math.abs(a - a2) < 1e-6 && !makeSim(noKit).car.nitro.installed, `${a.toFixed(3)} vs ${a2.toFixed(3)}`);
  check(`${id}: a nitro kit changes nothing until the key is held`, Math.abs(a - b) < 1e-6, `${a.toFixed(3)} vs ${b.toFixed(3)}`);
  check(`${id}: holding nitro reaches 100 km/h clearly sooner`, c < b - 0.2, `${b.toFixed(2)} -> ${c.toFixed(2)} s`);
  check(`${id}: simulation agrees with the closed-form estimate (0-100 without / with nitro, within 0.15 s)`,
    Math.abs(zeroTo100(kit) - b) < 0.15 && Math.abs(zeroTo100(kit, true) - c) < 0.15, `est ${zeroTo100(kit).toFixed(2)}/${zeroTo100(kit, true).toFixed(2)} vs sim ${b.toFixed(2)}/${c.toFixed(2)}`);
  const s = makeSim(kit);
  s.step({}, 0.3); s.step({ throttle: 1 }, 30);
  const vNo = s.car.vf;
  s.step({ throttle: 1, nitro: true }, 2.5);
  check(`${id}: nitro pushes past the normal top speed`, s.car.vf > vNo + 2 && s.car.nitro.tank < 0.6, `${kmh(vNo).toFixed(0)} -> ${kmh(s.car.vf).toFixed(0)} km/h, tank ${s.car.nitro.tank.toFixed(2)}`);
  s.step({ throttle: 1 }, 12);
  check(`${id}: after the boost the speed settles back to the normal top speed`, Math.abs(kmh(s.car.vf) - topSpeedKmh(kit)) < 3, `${kmh(s.car.vf).toFixed(0)} vs ${topSpeedKmh(kit).toFixed(0)}`);
  check(`${id}: the tank recharges`, s.car.nitro.tank > 0.9, s.car.nitro.tank.toFixed(2));
  const s2 = makeSim(kit);
  s2.step({}, 0.3); s2.step({ throttle: 1 }, 4);
  s2.step({ brake: 1, nitro: true }, 0.5);
  check(`${id}: nitro cannot fire while braking (tank untouched)`, s2.car.nitro.tank === 1);
  s2.car.reset(0, 0, 0); s2.step({ throttle: 1, nitro: true }, 1);
  const used = s2.car.nitro.tank;
  s2.car.reset(0, 0, 0);
  check(`${id}: reset (R) refills the tank`, used < 1 && s2.car.nitro.tank === 1);
}

// ---------------------------------------------------------------- handling upgrade changes steering in the real simulation
for (const id of ['vega', 'zip']) {
  const stock = effectiveStats(getVehicle(id), noUpgrades());
  const sharp = effectiveStats(getVehicle(id), { ...noUpgrades(), handling: MAX_UPGRADE });
  // Measured over 0.6 s of full lock, i.e. BEFORE the car reaches the road barrier (about 0.8 s at this speed).
  // The old version used 1.0 s: by then every car had hit the wall, so the distance saturated (~5.65 m) and could not show any upgrade effect.
  const run = (def, secs) => { const s = makeSim(def); s.step({}, 0.3); s.step({ throttle: 1 }, 3); const x0 = s.car.pos.x; s.car.maxImpact = 0; s.step({ throttle: 1, steer: 1 }, secs); return { dx: Math.abs(s.car.pos.x - x0), impact: s.car.maxImpact }; };
  const a = run(stock, 0.6), b = run(sharp, 0.6);
  check(`${id}: fully upgraded handling turns in tighter at speed`, a.impact < 1 && b.impact < 1 && b.dx > a.dx * 1.05, `${a.dx.toFixed(2)} -> ${b.dx.toFixed(2)} m sideways in 0.6 s (wall impact ${a.impact.toFixed(1)} / ${b.impact.toFixed(1)}, needs >= +5% and no wall contact)`);
  check(`${id}: stock handling (steerResp 1) is unchanged from Stage 1 behaviour`, stock.steerResp === 1);
}

// ---------------------------------------------------------------- switching between a car and a motorcycle
{
  const s = makeSim(getVehicle('vega'));
  s.step({}, 0.5);
  s.car.setDef(getVehicle('blitz')); s.car.reset(0, 0, 0); s.step({}, 0.6);
  check('car -> motorcycle: collider is swapped and rests at motorcycle height', Math.abs(s.car.pos.y - 0.5) < 0.06 && s.car.centerY === 0.5, `y=${s.car.pos.y.toFixed(3)}`);
  s.step({ throttle: 1 }, 3);
  check('motorcycle accelerates after the swap', s.car.vf > 20);
  s.car.setDef(getVehicle('vega')); s.car.reset(0, 0, 0); s.step({}, 0.6);
  check('motorcycle -> car: collider swapped back', Math.abs(s.car.pos.y - 0.4) < 0.06 && s.car.centerY === 0.4, `y=${s.car.pos.y.toFixed(3)}`);
  const hz = s.world.colliders.len ? s.world.colliders.len() : null;
  check('swapping does not leak colliders (track 3 + vehicle 1)', s.world.colliders.len() === 4, String(hz));
}

// ---------------------------------------------------------------- walls: every vehicle stays on the road
for (const def of VEHICLES) {
  const s = makeSim(def);
  s.step({}, 0.3); s.step({ throttle: 1 }, 2.5); s.step({ throttle: 1, steer: -1 }, 1.0);
  let maxX = 0;
  for (let i = 0; i < 60 * 8; i++) { s.step({ throttle: 1 }, FIXED_DT); maxX = Math.max(maxX, Math.abs(s.car.pos.x) + def.collider.hx); }
  check(`${def.id}: the barrier keeps it on the road`, maxX < TRACK.barrierInner + 0.4 && s.car.pos.y > 0.2 && s.car.pos.y < 0.7, `edge=${maxX.toFixed(2)} limit=${TRACK.barrierInner.toFixed(2)}`);
}

// ---------------------------------------------------------------- wrap-around still works
{
  const s = makeSim(getVehicle('vega'));
  s.car.reset(0, -TRACK.halfLength + 5, 0);
  s.step({}, 0.2); s.step({ throttle: 1 }, 3);
  check('loop wraps the vehicle back to the +Z end', s.car.wrapped >= 1 && s.car.pos.z > 0, `z=${s.car.pos.z.toFixed(0)}`);
}
finish('physics.test');
