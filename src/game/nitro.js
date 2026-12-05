/**
 * Nitro boost: pure logic (no three.js, no Rapier) so it can be unit-tested in Node.
 *
 * A vehicle has a nitro kit once its "nitro" upgrade is level 1 or higher. Higher levels give a
 * bigger tank, a stronger boost and faster recharging.
 *
 * Tank is a fraction 0..1. While boosting it drains at 1 / capacitySeconds per second.
 * After the boost key is released (or the tank empties) it waits `rechargeDelay` seconds and then
 * refills at `rechargeRate` (fraction per second). An emptied tank must refill to RELIGHT_AT
 * before it can fire again, so holding the key on an empty tank does not stutter.
 */
export const NITRO_MAX_LEVEL = 5;
export const RELIGHT_AT = 0.15;
export const RECHARGE_DELAY = 1.0;
const ATTACK = 0.12;   // seconds for the boost envelope to ramp up
const RELEASE = 0.45;  // seconds for the boost envelope to fall away

const clampLevel = (n) => Math.max(0, Math.min(NITRO_MAX_LEVEL, Math.floor(Number(n) || 0)));

/** Specification for a nitro level, or null when no kit is installed (level 0). */
export function nitroSpec(level) {
  const L = clampLevel(level);
  if (L === 0) return null;
  return {
    level: L,
    capacity: 2.2 + 0.8 * L,          // seconds of continuous boost from a full tank (3.0 .. 6.2)
    accelMult: 1.22 + 0.08 * L,       // engine force multiplier at full boost (1.30 .. 1.62)
    vmaxMult: 1.045 + 0.015 * L,      // top-speed parameter multiplier at full boost (1.06 .. 1.12)
    rechargeRate: 0.09 + 0.032 * L,   // tank fraction per second (0.122 .. 0.25)
    rechargeDelay: RECHARGE_DELAY,
  };
}

/** Time to refill an empty tank, in seconds (excluding the initial delay). */
export function rechargeSeconds(level) {
  const s = nitroSpec(level);
  return s ? 1 / s.rechargeRate : Infinity;
}

export class Nitro {
  constructor(level = 0) {
    this.configure(level);
    this.reset();
  }

  /** Change the installed kit (e.g. after buying an upgrade or switching vehicle). Keeps the current tank. */
  configure(level) {
    this.level = clampLevel(level);
    this.spec = nitroSpec(this.level);
    if (!this.spec) { this.tank = 0; this.boost = 0; this.active = false; }
  }

  /** Full tank, nothing firing. */
  reset() {
    this.tank = this.spec ? 1 : 0;
    this.boost = 0;
    this.active = false;
    this.locked = false;
    this.cooldown = 0;
  }

  get installed() { return !!this.spec; }

  /**
   * Advance by dt seconds.
   * @param want  boost key held
   * @param can   the vehicle is allowed to boost right now (e.g. not braking or reversing)
   * @returns true while the boost is firing this step
   */
  update(dt, want, can = true) {
    const s = this.spec;
    if (!s) { this.active = false; this.boost = 0; return false; }
    if (this.locked && this.tank >= RELIGHT_AT) this.locked = false;
    const fire = !!want && !!can && !this.locked && this.tank > 0;
    if (fire) {
      this.tank = Math.max(0, this.tank - dt / s.capacity);
      this.cooldown = s.rechargeDelay;
      if (this.tank <= 0) { this.locked = true; }
    } else {
      this.cooldown = Math.max(0, this.cooldown - dt);
      if (this.cooldown <= 0) this.tank = Math.min(1, this.tank + s.rechargeRate * dt);
    }
    this.active = fire;
    const target = fire ? 1 : 0;
    const rate = fire ? dt / ATTACK : dt / RELEASE;
    this.boost = target > this.boost ? Math.min(target, this.boost + rate) : Math.max(target, this.boost - rate);
    return fire;
  }

  /** Multiplier for the engine force right now (1 with no boost). */
  get accelMult() { return this.spec ? 1 + (this.spec.accelMult - 1) * this.boost : 1; }
  /** Multiplier for the top-speed parameter right now (1 with no boost). */
  get vmaxMult() { return this.spec ? 1 + (this.spec.vmaxMult - 1) * this.boost : 1; }
}
