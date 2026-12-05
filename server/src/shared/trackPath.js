// AUTO-GENERATED COPY of the frontend file. Do not edit here: change the original and run "npm run sync:shared".
// Pure maths (no three.js): closed racing-circuit centreline, spatial queries and checkpoint logic.
// Conventions match the vehicle physics: yaw 0 faces -Z, forward = (-sin yaw, -cos yaw), right = (-tz, tx).

export const PATH_STEP = 3; // metres between centreline samples

/** Closed uniform Catmull-Rom through control points, resampled to equal arc length. */
export function buildPath(points, step = PATH_STEP) {
  const n = points.length, dense = [];
  const SUB = 24;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i + n - 1) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
    for (let k = 0; k < SUB; k++) {
      const t = k / SUB, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  const m = dense.length, cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = dense[i], b = dense[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length0 = cum[m];
  const count = Math.max(8, Math.round(length0 / step));
  const x = new Float32Array(count), z = new Float32Array(count);
  let j = 0;
  for (let i = 0; i < count; i++) {
    const target = (i / count) * length0;
    while (j < m - 1 && cum[j + 1] < target) j++;
    const a = dense[j], b = dense[(j + 1) % m];
    const seg = cum[j + 1] - cum[j] || 1, u = (target - cum[j]) / seg;
    x[i] = a[0] + (b[0] - a[0]) * u; z[i] = a[1] + (b[1] - a[1]) * u;
  }
  const tx = new Float32Array(count), tz = new Float32Array(count), s = new Float32Array(count);
  const ds = length0 / count;
  for (let i = 0; i < count; i++) {
    const a = (i + count - 1) % count, b = (i + 1) % count;
    const dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz) || 1;
    tx[i] = dx / l; tz[i] = dz / l; s[i] = i * ds;
  }
  return new TrackPath({ x, z, tx, tz, s, count, length: length0, ds });
}

export class TrackPath {
  constructor(d) {
    Object.assign(this, d);
    this.cell = 40;
    this.grid = new Map();
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < this.count; i++) {
      const key = this.#key(this.x[i], this.z[i]);
      let arr = this.grid.get(key); if (!arr) this.grid.set(key, (arr = []));
      arr.push(i);
      minX = Math.min(minX, this.x[i]); maxX = Math.max(maxX, this.x[i]);
      minZ = Math.min(minZ, this.z[i]); maxZ = Math.max(maxZ, this.z[i]);
    }
    this.bounds = { minX, maxX, minZ, maxZ };
  }
  #key(x, z) { return Math.floor(x / this.cell) * 100003 + Math.floor(z / this.cell); }
  idx(i) { return ((i % this.count) + this.count) % this.count; }
  wrapS(s) { return ((s % this.length) + this.length) % this.length; }
  /** Index of the sample at arc length s. */
  indexAt(s) { return this.idx(Math.round(this.wrapS(s) / this.ds)); }
  yawAt(i) { return Math.atan2(-this.tx[this.idx(i)], -this.tz[this.idx(i)]); }
  /** Right-hand unit normal. */
  rightX(i) { return -this.tz[this.idx(i)]; }
  rightZ(i) { return this.tx[this.idx(i)]; }
  /** Nearest centreline sample within maxD. Returns {d, i, side (+1 right / -1 left), s} or null. */
  nearest(x, z, maxD = 200) {
    const c = this.cell, r = Math.ceil(maxD / c);
    const cx = Math.floor(x / c), cz = Math.floor(z / c);
    let best = Infinity, bi = -1;
    for (let gx = cx - r; gx <= cx + r; gx++) for (let gz = cz - r; gz <= cz + r; gz++) {
      const arr = this.grid.get(gx * 100003 + gz); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const i = arr[k], dx = x - this.x[i], dz = z - this.z[i], dd = dx * dx + dz * dz;
        if (dd < best) { best = dd; bi = i; }
      }
    }
    if (bi < 0 || best > maxD * maxD) return null;
    const dx = x - this.x[bi], dz = z - this.z[bi];
    const side = dx * -this.tz[bi] + dz * this.tx[bi] >= 0 ? 1 : -1;
    return { d: Math.sqrt(best), i: bi, side, s: this.s[bi] };
  }
  /** Search near a previous index (cheap per-frame progress tracking). */
  nearestLocal(x, z, hint, window = 25) {
    let best = Infinity, bi = hint;
    for (let k = -window; k <= window; k++) {
      const i = this.idx(hint + k), dx = x - this.x[i], dz = z - this.z[i], dd = dx * dx + dz * dz;
      if (dd < best) { best = dd; bi = i; }
    }
    return { i: bi, d: Math.sqrt(best), s: this.s[bi] };
  }
  /** Spawn pose `behind` metres before the start line (s = 0), centred on the road. */
  startPose(behind = 22) {
    const i = this.indexAt(this.length - behind);
    return { x: this.x[i], z: this.z[i], yaw: this.yawAt(i), i, s: this.s[i] };
  }
  /** Smallest turn radius (m) along the centreline. */
  minRadius() {
    let min = Infinity;
    for (let i = 0; i < this.count; i++) {
      const a = this.idx(i - 1), b = this.idx(i + 1);
      const cross = this.tx[a] * this.tz[b] - this.tz[a] * this.tx[b];
      const dot = this.tx[a] * this.tx[b] + this.tz[a] * this.tz[b];
      const ang = Math.abs(Math.atan2(cross, dot));
      if (ang > 1e-5) min = Math.min(min, (2 * this.ds) / ang);
    }
    return min;
  }
  /** Smallest distance between two parts of the road that are more than minArc metres apart along it. */
  minSeparation(minArc = 150) {
    let min = Infinity;
    for (let i = 0; i < this.count; i += 2) for (let j = i + 1; j < this.count; j += 2) {
      let da = Math.abs(this.s[j] - this.s[i]); da = Math.min(da, this.length - da);
      if (da < minArc) continue;
      min = Math.min(min, Math.hypot(this.x[i] - this.x[j], this.z[i] - this.z[j]));
    }
    return min;
  }
}

/** Did a forward move from sOld to sNew (both wrapped arc lengths) cross the line at sTarget? */
export function crossedForward(sOld, sNew, sTarget, length) {
  let d = sNew - sOld;
  if (d < -length / 2) d += length; else if (d > length / 2) d -= length;
  if (d <= 0 || d > 60) return false;           // moving backwards, or a teleport (reset)
  let t = sTarget - sOld; if (t < 0) t += length;
  return t > 0 && t <= d + 1e-6;
}

/** Lap / checkpoint tracker. cpS = sorted arc lengths of the checkpoints (start line is s = 0). */
export class LapTracker {
  constructor(length, cpS, laps = 3) { this.length = length; this.cpS = cpS; this.laps = laps; this.reset(0); }
  reset(s) { this.s = s; this.next = 0; this.lap = 1; this.finished = false; this.events = []; }
  /** Feed the new arc length; returns events [{type:'checkpoint'|'lap'|'finish', ...}]. */
  update(sNew) {
    const ev = [];
    if (!this.finished) {
      if (this.next < this.cpS.length && crossedForward(this.s, sNew, this.cpS[this.next], this.length)) {
        ev.push({ type: 'checkpoint', index: this.next + 1, of: this.cpS.length }); this.next++;
      } else if (this.next >= this.cpS.length && crossedForward(this.s, sNew, 0, this.length)) {
        if (this.lap >= this.laps) { this.finished = true; ev.push({ type: 'finish', lap: this.lap }); }
        else { ev.push({ type: 'lap', lap: this.lap }); this.lap++; this.next = 0; }
      }
    }
    this.s = sNew;
    return ev;
  }
}
