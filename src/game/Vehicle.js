import * as THREE from 'three';
import { TRACK } from './track.js';

import { FIXED_DT } from './constants.js';
import { Nitro } from './nitro.js';
export { FIXED_DT };
const DEFAULT_HALF = { x: 0.95, y: 0.4, z: 2.2 };   // car collider half extents (def.collider overrides)
export const BODY_CENTER_Y = DEFAULT_HALF.y;        // kept for compatibility; use vehicle.centerY
const DEFAULT_WHEELBASE = 2.7;
export const halfOf = (def) => (def.collider ? { x: def.collider.hx, y: def.collider.hy, z: def.collider.hz } : DEFAULT_HALF);
const GEAR_TOP = [16, 30, 44, 58, 999];       // upper speed (m/s) of gears 1..5

const _q = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();

/**
 * Arcade vehicle dynamics driving a Rapier dynamic body (yaw-only rotation).
 * Call preStep() -> world.step() -> postStep() once per fixed timestep.
 * Render code reads interpolated state via getRenderState().
 */
export class Vehicle {
  constructor(RAPIER, world, def) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.def = def;
    this.half = halfOf(def);
    this.centerY = this.half.y;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(0, this.centerY + 0.02, 0)
      .enabledRotations(false, true, false)
      .setCanSleep(false)
      .setCcdEnabled(true)
      .setLinearDamping(0)
      .setAngularDamping(0.5);
    this.body = world.createRigidBody(desc);
    this.collider = this.#makeCollider(def);
    this.nitro = new Nitro(def.nitroLevel || 0);
    this.pos = new THREE.Vector3(0, this.centerY, 0);
    this.prevPos = this.pos.clone();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.prevYaw = 0;
    this.loop = true;   // Part 1 endless straight road wraps around; Part 2 circuits set this to false
    this.reset();
  }

  #makeCollider(def) {
    const h = halfOf(def);
    return this.world.createCollider(
      this.RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setFriction(0).setRestitution(0.1).setMass(def.mass),
      this.body,
    );
  }

  /** Switch to another vehicle's stats. A different body size (car <-> motorcycle) rebuilds the collider; call reset() afterwards. */
  setDef(def) {
    const h = halfOf(def);
    if (h.x !== this.half.x || h.y !== this.half.y || h.z !== this.half.z) {
      this.world.removeCollider(this.collider, true);
      this.half = h;
      this.centerY = h.y;
      this.def = def;
      this.collider = this.#makeCollider(def);
    } else {
      this.def = def;
      this.collider.setMass(def.mass);
    }
    this.nitro.configure(def.nitroLevel || 0);
  }

  reset(x = 0, z = 0, yaw = 0) {
    const b = this.body;
    b.setTranslation({ x, y: this.centerY + 0.02, z }, true);
    b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.pos.set(x, this.centerY, z);
    this.prevPos.copy(this.pos);
    this.yaw = this.prevYaw = yaw;
    this.vel.set(0, 0, 0);
    this.vf = 0; this.vl = 0; this.speed = 0;
    this.steerAngle = 0;
    this.wheelAngle = 0;
    this.rpm = 0.12; this.gear = 0;
    this.braking = false; this.slip = 0; this.throttle = 0;
    this.accLong = 0; this.accLat = 0; this.yawRate = 0;
    this.distance = 0; this.topSpeed = 0;
    this.impact = 0;
    this.nitro?.reset();
    this._vPre = new THREE.Vector3();
    this._lastVf = 0; this._lastVl = 0;
  }

  /** Apply driving forces for this step. input: {throttle, brake, steer, handbrake}. */
  preStep(dt, input) {
    const def = this.def, body = this.body;
    const q = body.rotation();
    _q.set(q.x, q.y, q.z, q.w);
    _fwd.set(0, 0, -1).applyQuaternion(_q);
    _right.set(1, 0, 0).applyQuaternion(_q);
    const lv = body.linvel();
    const vf = lv.x * _fwd.x + lv.z * _fwd.z;
    const vl = lv.x * _right.x + lv.z * _right.z;
    const speed = Math.hypot(lv.x, lv.z);

    // ---- longitudinal ----
    let engine = 0, brake = 0;
    const absVf = Math.abs(vf);
    // nitro: needs a kit, a key press and must not be braking or reversing
    const nitroOn = this.nitro.update(dt, !!input.nitro, !input.brake && vf > -0.6);
    const nb = this.nitro.boost > 0;
    if (input.brake && vf > 0.6) brake = def.brake;
    else if (input.throttle && vf < -0.6) brake = def.brake;
    else if ((input.throttle || nitroOn) && !input.brake) {
      const vmax = nb ? def.vmax * this.nitro.vmaxMult : def.vmax;
      const r = Math.min(1, Math.max(0, vf) / vmax);
      engine = (nb ? def.accel * this.nitro.accelMult : def.accel) * (1 - r * r);
    } else if (input.brake && !input.throttle) {
      engine = vf > -def.reverseMax ? -def.accel * 0.45 : 0;
    }
    if (input.handbrake) brake = Math.max(brake, def.brake * 0.55);
    // resistances
    const drag = 0.25 + 0.00055 * absVf * absVf + (engine === 0 && brake === 0 ? 1.6 : 0);
    let dv = engine * dt;
    const resist = Math.min(absVf, (drag + brake) * dt);
    dv -= Math.sign(vf) * resist;
    if (dv !== 0) body.applyImpulse({ x: _fwd.x * def.mass * dv, y: 0, z: _fwd.z * def.mass * dv }, true);

    // ---- steering (bicycle model, limited by grip) ----
    const speedRatio = Math.min(1, speed / 55);
    const sr = def.steerResp || 1;                    // handling upgrade: 1 = stock
    const maxAngle = 0.58 - (0.58 - 0.085 * sr) * Math.pow(speedRatio, 0.8);
    const target = input.steer * maxAngle;
    const rate = Math.abs(target) > Math.abs(this.steerAngle) ? 2.6 : 4.2;
    const diff = target - this.steerAngle;
    this.steerAngle += Math.sign(diff) * Math.min(Math.abs(diff), rate * dt * (maxAngle / 0.3) * sr);
    const grip = def.grip * (input.handbrake ? 0.38 : 1);
    let yawRate = (vf / (this.def.wheelbase || DEFAULT_WHEELBASE)) * Math.tan(this.steerAngle);
    const cap = ((input.handbrake ? 1.9 : 1.0) * def.grip) / Math.max(speed, 5);
    yawRate = Math.max(-cap, Math.min(cap, yawRate));
    const av = body.angvel();
    const nav = av.y + (yawRate - av.y) * Math.min(1, 10 * dt);
    body.setAngvel({ x: 0, y: nav, z: 0 }, true);

    // ---- lateral grip (tyre friction limit) ----
    const maxDv = grip * dt;
    const cdv = Math.max(-maxDv, Math.min(maxDv, -vl));
    body.applyImpulse({ x: _right.x * def.mass * cdv, y: 0, z: _right.z * def.mass * cdv }, true);

    const lv2 = body.linvel();
    this._vPre.set(lv2.x, 0, lv2.z);
    this.braking = brake > 0 && absVf > 0.6;
    this.throttle = engine > 0 ? 1 : 0;
    this.slip = Math.min(1, Math.abs(vl) / 6 + (input.handbrake && speed > 8 ? 0.4 : 0) + (this.braking && absVf > 25 ? 0.15 : 0));
  }

  postStep(dt) {
    const body = this.body;
    const t = body.translation();
    this.prevPos.copy(this.pos);
    this.prevYaw = this.yaw;
    this.pos.set(t.x, t.y, t.z);
    const q = body.rotation();
    let yaw = 2 * Math.atan2(q.y, q.w);
    // keep yaw continuous (unwrapped) so render interpolation never spins the long way
    while (yaw - this.prevYaw > Math.PI) yaw -= 2 * Math.PI;
    while (yaw - this.prevYaw < -Math.PI) yaw += 2 * Math.PI;
    this.yaw = yaw;

    const lv = body.linvel();
    this.vel.set(lv.x, lv.y, lv.z);
    this.yawRate = body.angvel().y;
    // impact detection = unexpected velocity change from the physics step
    const dvx = lv.x - this._vPre.x, dvz = lv.z - this._vPre.z;
    this.impact = Math.hypot(dvx, dvz);

    _q.set(q.x, q.y, q.z, q.w);
    _fwd.set(0, 0, -1).applyQuaternion(_q);
    _right.set(1, 0, 0).applyQuaternion(_q);
    this.vf = lv.x * _fwd.x + lv.z * _fwd.z;
    this.vl = lv.x * _right.x + lv.z * _right.z;
    this.speed = Math.hypot(lv.x, lv.z);
    this.topSpeed = Math.max(this.topSpeed, this.speed);
    this.distance += this.speed * dt;
    this.wheelAngle += (this.vf * dt) / 0.34;
    const k = Math.min(1, 6 * dt);
    this.accLong += (((this.vf - this._lastVf) / dt) - this.accLong) * k;
    this.accLat += (((this.vl - this._lastVl) / dt) - this.accLat) * k;
    this._lastVf = this.vf; this._lastVl = this.vl;
    this.#updateRpm(dt);

    // endless loop wrap-around
    if (this.loop) {
      if (this.pos.z < -TRACK.halfLength) this.#shiftZ(TRACK.length);
      else if (this.pos.z > TRACK.halfLength) this.#shiftZ(-TRACK.length);
    }
  }

  #shiftZ(dz) {
    const t = this.body.translation();
    this.body.setTranslation({ x: t.x, y: t.y, z: t.z + dz }, true);
    this.pos.z += dz;
    this.prevPos.z += dz;
    this.wrapped = (this.wrapped || 0) + 1;
  }

  #updateRpm(dt) {
    const v = Math.max(0, this.vf);
    const gs = this.def.vmax / 78;                    // scale the gear ladder to this vehicle's top speed
    const top = (i) => (GEAR_TOP[i] > 900 ? 999 : GEAR_TOP[i] * gs);
    let gear = 1;
    while (gear < 5 && v > top(gear - 1)) gear++;
    const lo = gear === 1 ? 0 : top(gear - 2) * 0.62;
    const hi = top(gear - 1) > 900 ? this.def.vmax : top(gear - 1);
    let target = gear === 1 ? 0.14 + (v / hi) * 0.86 : 0.45 + ((v - lo) / (hi - lo)) * 0.55;
    if (this.vf < -0.6) { gear = -1; target = 0.2 + Math.min(1, -this.vf / 12) * 0.5; }
    else if (v < 0.4 && !this.throttle) { gear = 0; target = 0.14; }
    if (this.throttle && v < 3) target = Math.max(target, 0.5);
    target = Math.min(1, target);
    if (gear !== this.gear && gear > this.gear && this.gear > 0) this.rpm *= 0.72; // upshift drop
    this.gear = gear;
    this.rpm += (target - this.rpm) * Math.min(1, 9 * dt);
  }

  /** Interpolated transform for rendering (alpha 0..1 between the last two physics states). */
  getRenderState(alpha, outPos) {
    outPos.lerpVectors(this.prevPos, this.pos, alpha);
    return this.prevYaw + (this.yaw - this.prevYaw) * alpha;
  }
}
