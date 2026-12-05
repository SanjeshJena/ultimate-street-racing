import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export { mulberry32 } from '../game/track.js';
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- cheap deterministic value noise ----
function hash2(ix, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise2(x, z, seed = 1) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, seed = 1, oct = 4) {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += amp * noise2(x * f, z * f, seed + i * 17); n += amp; amp *= 0.5; f *= 2; }
  return s / n;
}

const _c = new THREE.Color();
export function colorAttr(count, hex) {
  _c.set(hex);
  const a = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  return new THREE.BufferAttribute(a, 3);
}

/** Quad strip along the road between two cross-section points a=[lateral,y] and b=[lateral,y] (lateral > 0 = right). */
export function strip(path, i0, count, a, b, { vTile = 24, color = 0xffffff, uRep = 1 } = {}) {
  const n = count + 1;
  const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
  for (let k = 0; k < n; k++) {
    const i = path.idx(i0 + k), rx = path.rightX(i), rz = path.rightZ(i), v = ((i0 + k) * path.ds) / vTile;
    pos.set([path.x[i] + rx * a[0], a[1], path.z[i] + rz * a[0], path.x[i] + rx * b[0], b[1], path.z[i] + rz * b[0]], k * 6);
    uv.set([0, v, uRep, v], k * 4);
    if (k < n - 1) { const q = k * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.setAttribute('color', colorAttr(n * 2, color));
  return g;
}
/** Merged strips for a polyline cross-section [[lat,y],...]. */
export function ribbon(path, i0, count, pts, opts) {
  const parts = [];
  for (let k = 0; k < pts.length - 1; k++) parts.push(strip(path, i0, count, pts[k], pts[k + 1], opts));
  const g = parts.length === 1 ? parts[0] : mergeGeometries(parts);
  if (parts.length > 1) parts.forEach((p) => p.dispose());
  return g;
}
export const rangeIdx = (path, s0, s1) => ({ i0: path.indexAt(s0), count: Math.max(2, Math.ceil((s1 - s0) / path.ds)) });

/** Collects many small meshes into few merged meshes (per material and 250 m chunk) to keep draw calls low. */
export class Batch {
  constructor() { this.groups = new Map(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._y = new THREE.Vector3(0, 1, 0); this.count = 0; }
  add(mat, geo, x, y, z, rotY = 0, sx = 1, sy = sx, sz = sx, color = 0xffffff) {
    this._q.setFromAxisAngle(this._y, rotY);
    this._m.compose(this._p.set(x, y, z), this._q, this._s.set(sx, sy, sz));
    this.addMatrix(mat, geo, this._m, color, x, z);
  }
  addMatrix(mat, geo, matrix, color = 0xffffff, cx = matrix.elements[12], cz = matrix.elements[14]) {
    const g = geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(matrix);
    g.setAttribute('color', colorAttr(g.attributes.position.count, color));
    let m = this.groups.get(mat); if (!m) this.groups.set(mat, (m = new Map()));
    const key = `${Math.floor(cx / 250)},${Math.floor(cz / 250)}`;
    let arr = m.get(key); if (!arr) m.set(key, (arr = []));
    arr.push(g); this.count++;
  }
  /** Box from point A to point B with a square cross-section (cables, beams, pipes). */
  beam(mat, ax, ay, az, bx, by, bz, thick, color) {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    this._p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    this._m.lookAt(new THREE.Vector3(ax, ay, az), new THREE.Vector3(bx, by, bz), this._y);
    this._q.setFromRotationMatrix(this._m);
    this._m.compose(this._p, this._q, this._s.set(thick, thick, len));
    this.addMatrix(mat, UNIT_BOX, this._m, color, this._p.x, this._p.z);
  }
  build() {
    const meshes = [];
    for (const [mat, chunks] of this.groups) {
      for (const arr of chunks.values()) {
        const merged = arr.length === 1 ? arr[0] : mergeGeometries(arr);
        if (arr.length > 1) arr.forEach((g) => g.dispose());
        const mesh = new THREE.Mesh(merged, mat);
        mesh.matrixAutoUpdate = false;
        meshes.push(mesh);
      }
    }
    this.groups.clear();
    return meshes;
  }
}
export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

/** Dispose every geometry, material and texture below a node. */
export function disposeTree(root) {
  const seen = new Set();
  root.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (seen.has(m)) continue; seen.add(m);
      for (const v of Object.values(m)) if (v && v.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); }
      m.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
  });
}
