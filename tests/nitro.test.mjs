// Nitro logic (pure, no Rapier needed): kit levels, tank drain, delay, recharge, lock-out, envelope.
import { Nitro, nitroSpec, rechargeSeconds, RELIGHT_AT, RECHARGE_DELAY, NITRO_MAX_LEVEL } from '../src/game/nitro.js';
import { check, finish } from './helpers.mjs';

const DT = 1 / 60;
const run = (n, seconds, want, can = true) => { let fired = false; for (let i = 0; i < Math.round(seconds / DT); i++) fired = n.update(DT, want, can); return fired; };

check('level 0 has no kit', nitroSpec(0) === null && nitroSpec(-3) === null && nitroSpec('x') === null && !new Nitro(0).installed);
check('levels clamp to 5', nitroSpec(99).level === 5 && NITRO_MAX_LEVEL === 5);
const s = [1, 2, 3, 4, 5].map(nitroSpec);
check('every stat improves with level', s.every((x, i) => i === 0 || (x.capacity > s[i - 1].capacity && x.accelMult > s[i - 1].accelMult && x.vmaxMult > s[i - 1].vmaxMult && x.rechargeRate > s[i - 1].rechargeRate)));
check('level 1: 3.0 s tank, x1.30 power, x1.06 top speed', Math.abs(s[0].capacity - 3.0) < 1e-9 && Math.abs(s[0].accelMult - 1.30) < 1e-9 && Math.abs(s[0].vmaxMult - 1.06) < 1e-9);
check('level 5: 6.2 s tank, x1.62 power, x1.12 top speed', Math.abs(s[4].capacity - 6.2) < 1e-9 && Math.abs(s[4].accelMult - 1.62) < 1e-9 && Math.abs(s[4].vmaxMult - 1.12) < 1e-9);
check('full recharge takes 4..9 s at every level', [1, 2, 3, 4, 5].every((l) => rechargeSeconds(l) > 3.9 && rechargeSeconds(l) < 8.5), [1, 5].map((l) => rechargeSeconds(l).toFixed(1)).join('/'));

// without a kit nothing ever happens
let n = new Nitro(0);
check('no kit: pressing the key does nothing', !run(n, 1, true) && n.tank === 0 && n.boost === 0 && n.accelMult === 1 && n.vmaxMult === 1);

// drain
n = new Nitro(1);
check('a new kit starts with a full tank', n.installed && n.tank === 1);
run(n, 1.5, true);
check('holding the key drains the tank at 1/capacity per second (1.5 s of 3.0 s -> ~50%)', Math.abs(n.tank - 0.5) < 0.02 && n.active, n.tank.toFixed(3));
check('boost multipliers are applied while firing', n.accelMult > 1.25 && n.vmaxMult > 1.05);
run(n, 3, true);
check('tank empties and the boost stops (key still held: locked out, only a little recharged)', n.tank < 0.1 && !n.active && n.locked, n.tank.toFixed(3));
run(n, 0.5, false);
check('after the boost ends the envelope decays back to 1x', n.boost < 0.05 && n.accelMult < 1.02);

// lock-out: holding the key on an empty tank must not stutter
n = new Nitro(1);
run(n, 4, true);
let edges = 0, burst = 0, shortest = Infinity, was = false;
for (let i = 0; i < 60 * 12; i++) {
  const f = n.update(DT, true, true);
  if (f) burst++;
  if (f && !was) edges++;
  if (!f && was) { shortest = Math.min(shortest, burst); burst = 0; }
  was = f;
}
check('holding the key on an empty tank does not stutter (a few clean bursts, none shorter than 0.3 s)', edges >= 1 && edges <= 5 && shortest >= 0.3 * 60 - 1, `bursts=${edges} shortest=${shortest} frames`);
const firstFireTank = (() => { const m = new Nitro(1); run(m, 4, true); let t = null; for (let i = 0; i < 60 * 20 && t === null; i++) if (m.update(DT, true, true)) t = m.tank; return t; })();
check('it only re-fires once the tank has recharged past RELIGHT_AT', firstFireTank !== null && firstFireTank >= RELIGHT_AT - 0.01, String(firstFireTank));

// recharge delay and rate
n = new Nitro(1); run(n, 1.5, true);
const before = n.tank;
run(n, RECHARGE_DELAY * 0.8, false);
check('no recharge during the delay after firing', Math.abs(n.tank - before) < 1e-9);
run(n, RECHARGE_DELAY * 0.2 + 1, false);
check('then it recharges at the level rate', Math.abs(n.tank - (before + nitroSpec(1).rechargeRate * 1)) < 0.03, `${before.toFixed(3)} -> ${n.tank.toFixed(3)}`);
run(n, 20, false);
check('recharges back to exactly full and no further', n.tank === 1);

// can=false (braking / reversing) behaves like not pressing
n = new Nitro(2);
run(n, 1, true, false);
check('cannot fire while not allowed (e.g. braking)', n.tank === 1 && !n.active && n.boost === 0);

// envelope ramps (no instant jumps)
n = new Nitro(3);
n.update(DT, true, true);
check('boost envelope ramps up smoothly', n.boost > 0 && n.boost < 0.3);
run(n, 0.3, true);
check('...and reaches full strength', Math.abs(n.boost - 1) < 1e-9);

// configure/reset keep things consistent
n = new Nitro(1); run(n, 2, true); n.configure(4);
check('upgrading the kit keeps the current tank and swaps the spec', n.level === 4 && n.spec.capacity > 5 && n.tank < 0.5);
n.reset();
check('reset refills the tank', n.tank === 1 && n.boost === 0 && !n.active && !n.locked);
n.configure(0);
check('removing the kit zeroes everything', !n.installed && n.tank === 0 && n.boost === 0);
finish('nitro.test');
