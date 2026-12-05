// Smooth remote cars from ~15 snapshots per second. Pure maths (no three.js, no DOM) so it can be unit-tested in Node.
//
// Idea ("entity interpolation"): every snapshot carries the SERVER's race clock. The browser keeps a running estimate of
// the difference between its own clock and the server clock (ClockSync) and draws every remote car a little in the PAST
// (renderDelay, ~110 ms). That way there are almost always two snapshots to blend between, so motion is smooth even when
// packets arrive unevenly. If packets stop, the car is extrapolated with its last velocity for a short time, then held.

export const TWO_PI = Math.PI * 2;
export const normAngle = (a) => { a %= TWO_PI; if (a > Math.PI) a -= TWO_PI; else if (a < -Math.PI) a += TWO_PI; return a; };
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerpAngle = (a, b, t) => a + normAngle(b - a) * t;

/** Cubic Hermite: position p0->p1 over dt seconds with end velocities v0, v1 (m/s), t in 0..1. */
export function hermite(p0, p1, v0, v1, dt, t) {
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * v0 * dt + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * v1 * dt;
}

/**
 * Estimates (local clock - server clock) and how unevenly snapshots arrive.
 * Network delay only ever makes the raw difference too LARGE, so the estimate follows the minimum - but it moves toward a
 * faster packet by only 10 % and away by 1 %, so it glides instead of jumping (the old "min or +4 %" rule made the render
 * clock lurch every time one lucky packet arrived, which showed up as periodic hitches on remote cars).
 * `jitter` = how late a typical packet is compared with the best case; `interval` = time between snapshots (server clock).
 */
export class ClockSync {
  constructor() { this.offset = null; this.jitter = 0; this.interval = 50; this.lastServer = null; this.spikes = 0; }
  update(serverMs, localMs) {
    const o = localMs - serverMs;
    if (this.offset === null) { this.offset = o; this.jitter = 0; this.lastServer = serverMs; this.spikes = 0; return; }
    let d = o - this.offset;
    if (d < -1000) { this.offset = o; this.jitter = 0; this.lastServer = serverMs; this.spikes = 0; return; }   // a much SMALLER delay: the first guess was far off or a clock restarted
    if (d > 1500) {                                                  // one packet that was held up for seconds (connection hiccup): ignore it, unless it keeps happening
      if (++this.spikes < 20) { this.lastServer = serverMs; return; }
      this.offset = o; this.jitter = 0; this.spikes = 0; this.lastServer = serverMs; return;
    }
    this.spikes = 0;
    this.offset += d * (d < 0 ? 0.1 : 0.01);
    this.jitter += (Math.max(0, d) - this.jitter) * 0.05;
    if (this.lastServer !== null && serverMs > this.lastServer) {
      const dt = serverMs - this.lastServer;
      if (dt < 1000) this.interval += (dt - this.interval) * 0.05;
    }
    this.lastServer = serverMs;
  }
  /** Server time that corresponds to local time `localMs` (null until the first snapshot). */
  serverTime(localMs) { return this.offset === null ? null : localMs - this.offset; }
  /** How far in the past remote cars should be drawn so that two snapshots almost always bracket the render time. */
  recommendedDelay(min = 80, max = 400) { return Math.min(max, Math.max(min, this.interval * 1.5 + this.jitter * 2.5)); }
}

/**
 * Hides small sudden corrections (for example the moment the car switches from "extrapolating" back to "interpolating"
 * after a late packet). A jump in the target that its own velocity does not explain is absorbed into an offset that fades
 * out over ~120 ms, so the car glides instead of snapping. Steady motion adds no lag at all. Big jumps (respawn) snap.
 */
export class ErrorSmoother {
  constructor({ tau = 0.12, snapDistance = 6, minJump = 0.03 } = {}) { this.tau = tau; this.snapDistance = snapDistance; this.minJump = minJump; this.reset(); }
  reset() { this.px = this.pz = null; this.ex = this.ez = 0; this.out = { x: 0, z: 0 }; }
  /** target position + velocity in, smoothed position out (same object every call). */
  apply(x, z, vx, vz, dt) {
    if (this.px !== null && dt > 0) {
      const jx = x - (this.px + vx * dt), jz = z - (this.pz + vz * dt), jump = Math.hypot(jx, jz);
      if (jump > this.snapDistance) { this.ex = this.ez = 0; }
      else if (jump > this.minJump) { this.ex -= jx; this.ez -= jz; }
      const k = Math.exp(-dt / this.tau); this.ex *= k; this.ez *= k;
    }
    this.px = x; this.pz = z;
    this.out.x = x + this.ex; this.out.z = z + this.ez;
    return this.out;
  }
}

/** Snapshots of one remote car. Entries: { t (server ms), x, y, z, yaw, vx, vz, st, f }. */
export class RemoteTrack {
  constructor({ renderDelay = 110, maxExtrapolate = 250, teleportDistance = 30, keep = 40 } = {}) {
    this.renderDelay = renderDelay; this.maxExtrapolate = maxExtrapolate; this.teleportDistance = teleportDistance; this.keep = keep;
    this.snaps = [];
    this.out = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, st: 0, f: 0, speed: 0, valid: false };
  }
  get length() { return this.snaps.length; }
  clear() { this.snaps.length = 0; this.out.valid = false; }

  push(snap) {
    const last = this.snaps[this.snaps.length - 1];
    if (last && snap.t <= last.t) return false;                         // old or duplicate
    if (last && Math.hypot(snap.x - last.x, snap.z - last.z) > this.teleportDistance + 0.2 * Math.hypot(last.vx, last.vz)) {
      this.snaps.length = 0;                                            // respawn / jump: never glide across the map
    }
    this.snaps.push(snap);
    if (this.snaps.length > this.keep) this.snaps.splice(0, this.snaps.length - this.keep);
    return true;
  }

  /** The car's state at server time `serverMs` (already includes no delay: pass clock.serverTime(now) - renderDelay). */
  sample(serverMs) {
    const s = this.snaps, o = this.out;
    if (!s.length) { o.valid = false; return o; }
    const t = serverMs;
    o.valid = true;
    if (t <= s[0].t) { this.#fill(o, s[0]); o.vx = o.vz = o.speed = 0; return o; }   // before the first snapshot: standing at its position
    const last = s[s.length - 1];
    if (t >= last.t) {                                                  // ahead of the newest snapshot: extrapolate briefly
      const over = t - last.t > this.maxExtrapolate, dt = Math.min(t - last.t, this.maxExtrapolate) / 1000;
      this.#fill(o, last);
      o.x = last.x + last.vx * dt; o.z = last.z + last.vz * dt;
      if (over) { o.vx = o.vz = o.speed = 0; }                       // no packets for a while: the car is held in place, not "driving" on the spot
      return o;
    }
    let i = s.length - 2;
    while (i > 0 && s[i].t > t) i--;
    const a = s[i], b = s[i + 1], span = b.t - a.t || 1, u = (t - a.t) / span;
    o.x = hermite(a.x, b.x, a.vx, b.vx, span / 1000, u);
    o.z = hermite(a.z, b.z, a.vz, b.vz, span / 1000, u);
    o.y = lerp(a.y, b.y, u); o.yaw = lerpAngle(a.yaw, b.yaw, u);
    o.vx = lerp(a.vx, b.vx, u); o.vz = lerp(a.vz, b.vz, u); o.st = lerp(a.st, b.st, u);
    o.f = u < 0.5 ? a.f : b.f; o.speed = Math.hypot(o.vx, o.vz);
    // drop snapshots that can never be needed again
    if (i > 2) s.splice(0, i - 2);
    return o;
  }
  #fill(o, a) { o.x = a.x; o.y = a.y; o.z = a.z; o.yaw = a.yaw; o.vx = a.vx; o.vz = a.vz; o.st = a.st; o.f = a.f; o.speed = Math.hypot(a.vx, a.vz); return o; }
}

/**
 * Convert the server's compact snapshot row [id, x, y, z, yaw, vx, vz, st, f, age] to an object.
 * `age` (ms, optional) = how long before the snapshot was sent this car's state was SAMPLED, so each car gets its own steady timeline.
 */
export function rowToSnap(t, row) {
  return { id: row[0], t: t - (Number(row[9]) || 0), x: row[1], y: row[2], z: row[3], yaw: row[4], vx: row[5], vz: row[6], st: row[7], f: row[8] | 0 };
}
