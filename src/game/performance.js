/**
 * Closed-form / fixed-step estimates of a vehicle's real performance, using the SAME longitudinal
 * equations as Vehicle.preStep (engine force, quadratic drag, brake). Pure functions (no three.js,
 * no Rapier) so the Garage can show real numbers and Node tests can check them.
 *
 * The estimates ignore wall contacts and lateral dynamics. They are checked against the full
 * Rapier simulation by tests/physics.test.mjs (when dependencies are installed).
 */
import { FIXED_DT } from './constants.js';
import { nitroSpec } from './nitro.js';

const DRAG0 = 0.25, DRAG2 = 0.00055, COAST = 1.6;

/** Longitudinal acceleration (m/s^2) at forward speed v for full throttle. */
function thrustAccel(def, v, accelMult = 1, vmaxMult = 1) {
  const r = Math.min(1, Math.max(0, v) / (def.vmax * vmaxMult));
  return def.accel * accelMult * (1 - r * r);
}

/** Steady-state top speed in m/s for full throttle (optionally with the nitro boost at full strength). */
export function topSpeed(def, withNitro = false) {
  const spec = withNitro ? nitroSpec(def.nitroLevel || 0) : null;
  const am = spec ? spec.accelMult : 1, vm = spec ? spec.vmaxMult : 1;
  const f = (v) => thrustAccel(def, v, am, vm) - (DRAG0 + DRAG2 * v * v);
  let lo = 0, hi = def.vmax * vm;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
export const topSpeedKmh = (def, withNitro = false) => topSpeed(def, withNitro) * 3.6;

/** Seconds from a standing start to 100 km/h at full throttle (null if it never gets there). */
export function zeroTo100(def, withNitro = false) {
  const spec = withNitro ? nitroSpec(def.nitroLevel || 0) : null;
  const am = spec ? spec.accelMult : 1, vm = spec ? spec.vmaxMult : 1;
  const target = 100 / 3.6;
  let v = 0, t = 0;
  while (t < 30) {
    const dv = thrustAccel(def, v, am, vm) * FIXED_DT - Math.min(v, (DRAG0 + DRAG2 * v * v) * FIXED_DT);
    v += dv; t += FIXED_DT;
    if (v >= target) return t;
  }
  return null;
}

/** Distance in metres to stop from 100 km/h with full braking. */
export function brakingDistance100(def) {
  let v = 100 / 3.6, x = 0;
  for (let i = 0; i < 60 * 30 && v > 0.05; i++) {
    const dec = Math.min(v, (DRAG0 + DRAG2 * v * v + def.brake) * FIXED_DT);
    x += (v - dec / 2) * FIXED_DT; v -= dec;
  }
  return x;
}
