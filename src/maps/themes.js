// Per-map look (road, barrier, verge colours) and the procedural scenery for each of the eight maps.
import * as THREE from 'three';
import { facadeTextures, metalTexture, bannerTexture } from './mapTextures.js';
import { FACADE } from '../game/textures.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, lerp } from './util.js';

const RAD = 7.2;
const asph = (o) => ({ base: '#2a2d33', ...o });
export const STYLE = {
  city: { road: asph({}), barrier: ['#a3a8b0', '#ffae42', false], verge: { base: '#6f727a', fleck: '#b4b7be', height: 0.16, width: 5, lines: true }, tunnel: { inner: 0x6a6f78, outer: 0x4d5058, light: 0xfff0c8 }, bridge: { deck: 0x80858d, pillar: 0x9aa0a8 } },
  desert: { road: asph({ base: '#34333a', overlay: 'rgba(214,176,112,0.55)', overlayCount: 70, line: '#f1e9c8', edge: '#f1e9c8', wear: 0.18 }), barrier: ['#c9b48a', '#c0392b', false], verge: { base: '#c9a766', fleck: '#f0d8a0', height: 0.03, width: 5 }, tunnel: { inner: 0x8a7a60, outer: 0x9b6b3c, light: 0xffe6b0 }, bridge: { deck: 0xb0a089, pillar: 0xc9b48a }, groundRough: 1 },
  mountain: { road: asph({ base: '#2c2e33', overlay: 'rgba(110,105,98,0.5)', overlayCount: 40, line: '#f2e2a0', edge: '#e9ecef' }), barrier: ['#8d9299', '#ffffff', false], verge: { base: '#5f5a50', fleck: '#9a948a', height: 0.03, width: 5 }, tunnel: { inner: 0x555a60, outer: 0x6d675f, light: 0xffe0a0 }, bridge: { deck: 0x9aa0a8, pillar: 0xb4b9c0 } },
  coastal: { road: asph({ base: '#3a3c42', overlay: 'rgba(233,217,170,0.45)', overlayCount: 40, line: '#ffffff' }), barrier: ['#e8e6df', '#2e9bd6', false], verge: { base: '#d9c999', fleck: '#f3e8c0', height: 0.03, width: 5 }, tunnel: { inner: 0x8a8f96, outer: 0x6d675f, light: 0xfff0d0 }, bridge: { deck: 0xdfe3e8, pillar: 0xf0f3f6, cables: true } },
  snow: { road: asph({ base: '#4a4e57', overlay: 'rgba(245,250,255,0.75)', overlayCount: 150, line: '#f6e7a0', edge: '#e9ecef', wear: 0.3 }), barrier: ['#e8eef7', '#d63a3a', false], verge: { base: '#eef3fb', fleck: '#b8c6de', height: 0.35, width: 5 }, tunnel: { inner: 0x6a7078, outer: 0xdfe8f5, light: 0xffffff }, bridge: { deck: 0xb8c0cc, pillar: 0xdfe5ee } },
  forest: { road: asph({ base: '#2d2f30', overlay: 'rgba(90,70,40,0.55)', overlayCount: 120, line: '#f0e6b0', edge: '#e0e0d0' }), barrier: ['#6b5436', '#e8e0c8', false], verge: { base: '#3d4a2a', fleck: '#6b7a3a', height: 0.04, width: 5 }, tunnel: { inner: 0x4a4a40, outer: 0x3d4a2a, light: 0xffe0a0 }, bridge: { deck: 0x7a6a50, pillar: 0x6b5436 } },
  industrial: { road: asph({ base: '#3a3b3e', overlay: 'rgba(15,15,15,0.55)', overlayCount: 90, line: '#f5d400', edge: '#f5d400', wear: 0.28, cracks: 22 }), barrier: ['#f5c400', '#15171b', true], verge: { base: '#6d7075', fleck: '#a4a7ac', height: 0.1, width: 5, lines: true }, tunnel: { inner: 0x5a5d62, outer: 0x4a4d52, light: 0xfff0c8 }, bridge: { deck: 0x8a8d92, pillar: 0x9a9da2 }, groundRough: 0.9 },
  neon: { road: asph({ base: '#262344', line: '#c8f6ff', edge: '#ff2bd6', glowLine: '#2bf0ff', glowEdge: '#ff2bd6', rough: 0.5, metal: 0.05, wear: 0.1, cracks: 3, glowStrength: 1.5 }), barrier: ['#1a1530', '#2bf0ff', false], verge: { base: '#15122a', fleck: '#6a4aff', height: 0.16, width: 5, lines: true }, tunnel: { inner: 0x1b1738, outer: 0x120f26, light: 0xff2bd6 }, bridge: { deck: 0x1b1738, pillar: 0x2a2450 }, groundRough: 0.3, groundMetal: 0.25 },
};

// ----------------------------------------------------------------------------- shared geometry
const jitter = (g, amt, seed) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = fbm(p.getX(i) * 1.7 + seed, p.getZ(i) * 1.7 + p.getY(i), seed, 2) - 0.5; p.setXYZ(i, p.getX(i) * (1 + k * amt), p.getY(i) * (1 + k * amt * 0.5), p.getZ(i) * (1 + k * amt)); } g.computeVertexNormals(); return g; };
const rockG = (c, d = 1) => c.geo('rock' + d, () => jitter(new THREE.IcosahedronGeometry(1, d).scale(1, 0.7, 1), 0.7, 5));
const facadeBox = (c, w, h, d, cx, cz, rot, rand) => { // box with window-facade UVs (same mapping as the Part 1 city)
  const g = new THREE.BoxGeometry(d, h, w), uv = g.attributes.uv, ou = Math.floor(rand() * FACADE.cols) / FACADE.cols, ov = Math.floor(rand() * FACADE.rows) / FACADE.rows, tw = FACADE.cols * FACADE.cellW, th = FACADE.rows * FACADE.cellH;
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const idx = f * 4 + i; if (f === 2 || f === 3) { uv.setXY(idx, 0.004, 0.004); continue; } uv.setXY(idx, uv.getX(idx) * ((f < 2 ? w : d) / tw) + ou, uv.getY(idx) * (h / th) + ov); }
  g.rotateY(rot).translate(cx, h / 2, cz);
  return g;
};
function facadeMaterial(c, opts, tint = 1) {
  const f = facadeTextures({ ...opts, aniso: c.aniso });
  const m = new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 1.5, vertexColors: true, roughness: 0.85, metalness: 0.05 });
  c.M.facade = m; void tint; return m;
}
function tintColor(rand, lo, hi) { const t = lo + rand() * (hi - lo); return new THREE.Color(t * (0.95 + rand() * 0.1), t, t * (1 + rand() * 0.12)); }
/** Buildings along both sides of the road: tiers = [{setback,depth,width,height,gap,tint}] */
function buildingRows(c, mat, tiers, { neon = false } = {}) {
  const geos = [], { path, rand } = c, billboards = [];
  for (const tier of tiers) for (const side of [-1, 1]) {
    let s = rand() * 8;
    while (s < path.length - 10) {
      const w = tier.width[0] + rand() * (tier.width[1] - tier.width[0]), d = tier.depth[0] + rand() * (tier.depth[1] - tier.depth[0]);
      const h = tier.height[0] + Math.pow(rand(), 1.6) * (tier.height[1] - tier.height[0]), near = tier.setback[0] + rand() * (tier.setback[1] - tier.setback[0]);
      const p = c.at(s + w / 2, side * (near + d / 2)), rad = Math.hypot(w, d) / 2;
      if (c.free(p.x, p.z, rad, 2) && c.roadDist(p.x, p.z, 400) > near + d / 2 - 6) {
        const g = facadeBox(c, w, h, d, 0, 0, 0, rand);
        g.rotateY(Math.atan2(path.tx[p.i], path.tz[p.i])); // box z axis runs along the road
        g.translate(p.x, 0, p.z);
        const col = tier.tint ? tintColor(rand, tier.tint[0], tier.tint[1]) : new THREE.Color(1, 1, 1);
        const n = g.attributes.position.count, arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) arr.set([col.r, col.g, col.b], i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); geos.push(g);
        c.record('building', p.x, p.z, rad);
        if (tier.beacon && h > 70) c.B.add(c.M.neon, c.geo('beacon', () => new THREE.BoxGeometry(0.8, 0.8, 0.8)), p.x, h + 1.5, p.z, 0, 1, 1, 1, 0xff2a2a);
        if (neon) {
          const trim = [0xff2bd6, 0x2bf0ff, 0xa35bff, 0xffd22b, 0x3cff9a][Math.floor(rand() * 5)], dirx = path.tx[p.i], dirz = path.tz[p.i], rx = path.rightX(p.i), rz = path.rightZ(p.i);
          // vertical neon edge strips on the road-facing corners + a roof ring
          const sx = -side * rx * (d / 2), sz = -side * rz * (d / 2);
          for (const k of [-1, 1]) c.B.add(c.M.neon, c.geo('edge', () => new THREE.BoxGeometry(0.5, 1, 0.5)), p.x + sx + dirx * k * (w / 2), 0, p.z + sz + dirz * k * (w / 2), 0, 1, h, 1, trim);
          c.B.add(c.M.neon, c.geo('roofbar', () => new THREE.BoxGeometry(1, 0.6, 1)), p.x + sx, h, p.z + sz, Math.atan2(-dirx, -dirz), w, 1, 0.6, trim);
          if (tier.billboard && rand() < 0.35 && h > 30) billboards.push({ x: p.x + sx * 1.02, z: p.z + sz * 1.02, y: Math.min(h * 0.6, 28), yaw: Math.atan2(side * rx, side * rz) });
        }
      }
      s += w + tier.gap[0] + rand() * (tier.gap[1] - tier.gap[0]);
    }
  }
  if (geos.length) { const merged = mergeGeometries(geos); geos.forEach((g) => g.dispose()); const mesh = new THREE.Mesh(merged, mat); c.group.add(mesh); }
  return billboards;
}
function treeGeos(c) {
  return {
    trunk: c.geo('trunk', () => new THREE.CylinderGeometry(0.16, 0.26, 2.4, 6).translate(0, 1.2, 0)),
    cone: c.geo('cone', () => mergeGeometries([new THREE.ConeGeometry(1.7, 3.4, 8).translate(0, 3.2, 0), new THREE.ConeGeometry(1.25, 3, 8).translate(0, 5.0, 0), new THREE.ConeGeometry(0.8, 2.4, 8).translate(0, 6.6, 0)])),
    blob: c.geo('blob', () => new THREE.IcosahedronGeometry(2, 1).scale(1, 0.85, 1).translate(0, 4.2, 0)),
    palmTrunk: c.geo('palmTrunk', () => new THREE.CylinderGeometry(0.22, 0.36, 8, 6).translate(0, 4, 0)),
    palmCrown: c.geo('palmCrown', () => { const parts = []; for (let i = 0; i < 8; i++) { const g = new THREE.BoxGeometry(0.5, 0.08, 4.4).translate(0, 0, 2.2); g.rotateX(0.5); g.rotateY((i / 8) * Math.PI * 2); g.translate(0, 8.1, 0); parts.push(g); } return mergeGeometries(parts); }),
  };
}
const trunkMat = (c) => c.M.trunk || (c.M.trunk = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1, flatShading: true }));
const leafMat = (c, rough = 0.95) => c.M.leaf || (c.M.leaf = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, flatShading: true }));
/** Instanced trees: kind 'cone' | 'blob' | 'palm'. */
function trees(c, kind, count, dMin, dMax, hsl, scale = [0.8, 1.4]) {
  const G = treeGeos(c), tr = [], fo = [], { rand } = c, col = new THREE.Color();
  c.scatter(count, dMin, dMax, (x, z) => {
    const y = c.heightAt(x, z); if (y < (kind === 'palm' ? -0.5 : -4)) return false;
    const sc = scale[0] + rand() * (scale[1] - scale[0]), rot = rand() * 6.28;
    col.setHSL(hsl[0] + rand() * hsl[1], hsl[2], hsl[3] + rand() * hsl[4]);
    if (kind === 'palm') { tr.push({ x, y, z, rot, sx: sc, sy: sc, sz: sc, color: 0x6b5236 }); fo.push({ x, y, z, rot, sx: sc, sy: sc, sz: sc, color: col.getHex() }); }
    else { tr.push({ x, y, z, rot, sx: sc, sy: sc, sz: sc }); fo.push({ x, y, z, rot, sx: sc, sy: sc * (0.9 + rand() * 0.4), sz: sc, color: col.getHex() }); }
    return 1.6 * sc;
  });
  c.instanced(kind === 'palm' ? G.palmTrunk : G.trunk, trunkMat(c), tr);
  c.instanced(kind === 'cone' ? G.cone : kind === 'blob' ? G.blob : G.palmCrown, leafMat(c), fo);
}
function rocks(c, count, dMin, dMax, size, color, mul = 1) {
  const items = [], { rand } = c, col = new THREE.Color();
  c.scatter(count, dMin, dMax, (x, z) => {
    const y = c.heightAt(x, z), s = size[0] + rand() * (size[1] - size[0]);
    col.set(color).multiplyScalar(0.75 + rand() * 0.5);
    items.push({ x, y: y + s * 0.15, z, rot: rand() * 6.28, sx: s * (1 + rand() * 0.6) * mul, sy: s * (0.7 + rand() * 0.8), sz: s * (1 + rand() * 0.6) * mul, color: col.getHex() });
    return s * 1.4;
  });
  c.instanced(rockG(c), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), items);
}
const poleSet = (c, every, h, color, side = 1) => { // utility poles with cross-arm
  const pg = c.geo('upole', () => new THREE.CylinderGeometry(0.12, 0.17, h, 6).translate(0, h / 2, 0)), ag = c.geo('uarm', () => new THREE.BoxGeometry(3, 0.14, 0.14));
  for (let s = every / 2; s < c.L; s += every) {
    const p = c.at(s, side * 14.5); if (!c.free(p.x, p.z, 1, 2)) continue; const y = c.heightAt(p.x, p.z);
    c.B.add(c.M.solid, pg, p.x, y, p.z, 0, 1, 1, 1, color); c.B.add(c.M.solid, ag, p.x, y + h - 0.6, p.z, Math.atan2(-c.path.tx[p.i], -c.path.tz[p.i]), 1, 1, 1, color); c.record('pole', p.x, p.z, 0.3);
  }
};

// ----------------------------------------------------------------------------- the eight maps
export const DRESS = {
  city(c) {
    const mat = facadeMaterial(c, {});
    buildingRows(c, mat, [
      { setback: [15, 24], depth: [16, 26], width: [16, 30], height: [14, 70], gap: [2, 8], tint: [0.8, 1.15], beacon: true },
      { setback: [90, 150], depth: [30, 60], width: [28, 60], height: [60, 170], gap: [10, 50], tint: [0.5, 0.75], beacon: true },
    ]);
    // a tower block straddling the tunnel entrance
    for (const [a, b] of c.tunnels) {
      const p = c.at((a + b) / 2, 0), g = facadeBox(c, b - a, 70, 34, 0, 0, 0, c.rand);
      g.rotateY(Math.atan2(c.path.tx[p.i], c.path.tz[p.i])); g.translate(p.x, 27, p.z);
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.9), 3));
      c.group.add(new THREE.Mesh(g, mat));
    }
    trees(c, 'blob', 90, 9.6, 12, [0.22, 0.1, 0.42, 0.13, 0.07], [0.8, 1.1]);
    // traffic lights every ~170 m
    const pole = c.geo('tlpole', () => new THREE.CylinderGeometry(0.1, 0.13, 6.4, 8).translate(0, 3.2, 0)), arm = c.geo('tlarm', () => new THREE.BoxGeometry(5.6, 0.14, 0.14)), box = c.geo('tlbox', () => new THREE.BoxGeometry(0.46, 1.3, 0.4)), lens = c.geo('tllens', () => new THREE.BoxGeometry(0.26, 0.26, 0.1));
    for (let s = 70; s < c.L; s += 170) {
      if (c.tunnels.some(([a, b]) => s > a - 20 && s < b + 20)) continue;
      for (const side of [1, -1]) {
        const p = c.at(s, side * 8.6), yaw = Math.atan2(-c.path.tx[p.i], -c.path.tz[p.i]) + (side < 0 ? Math.PI : 0), rx = c.path.rightX(p.i) * -side, rz = c.path.rightZ(p.i) * -side;
        c.B.add(c.M.solid, pole, p.x, 0, p.z, 0, 1, 1, 1, 0x2a2d33); c.B.add(c.M.solid, arm, p.x + rx * 2.8, 6.3, p.z + rz * 2.8, yaw, 1, 1, 1, 0x2a2d33);
        const bx = p.x + rx * 5, bz = p.z + rz * 5, fx = c.path.tx[p.i], fz = c.path.tz[p.i];
        c.B.add(c.M.solid, box, bx, 5.55, bz, yaw, 1, 1, 1, 0x15171b);
        const state = Math.floor(s / 170) % 3, cols = [0xff2a2a, 0xffb020, 0x30ff70];
        cols.forEach((col, k) => c.B.add(c.M.neon, lens, bx - fx * 0.24, 5.95 - k * 0.4, bz - fz * 0.24, yaw, 1, 1, 1, k === state ? col : 0x202020));
        c.record('signal', p.x, p.z, 0.4);
      }
    }
  },

  desert(c) {
    const { rand } = c;
    // red mesas: stacked tapered cylinders with banded colour
    const mesa = c.geo('mesa', () => mergeGeometries([new THREE.CylinderGeometry(1, 1.15, 0.55, 9).translate(0, 0.275, 0), new THREE.CylinderGeometry(0.82, 1, 0.3, 9).translate(0, 0.7, 0), new THREE.CylinderGeometry(0.78, 0.8, 0.12, 9).translate(0, 0.91, 0)]));
    const mi = []; const cols = [0xb4532f, 0xc4663a, 0x9c4528];
    c.scatter(26, 150, 380, (x, z) => { const h = 28 + rand() * 50, w = 22 + rand() * 38, y = c.heightAt(x, z) - 3; mi.push({ x, y, z, rot: rand() * 6, sx: w, sy: h * 1.1, sz: w * (0.7 + rand() * 0.5), color: cols[Math.floor(rand() * 3)] }); return w * 1.3; });
    c.instanced(mesa, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), mi);
    rocks(c, 260, 14, 90, [0.8, 3.4], 0x9c6b46);
    rocks(c, 80, 14, 60, [0.4, 1.0], 0xc9a070);
    // saguaro cacti
    const cact = c.geo('cactus', () => mergeGeometries([new THREE.CylinderGeometry(0.3, 0.34, 4.6, 8).translate(0, 2.3, 0), new THREE.CylinderGeometry(0.2, 0.2, 1.4, 6).rotateZ(Math.PI / 2).translate(0.7, 2.4, 0), new THREE.CylinderGeometry(0.18, 0.2, 1.5, 6).translate(1.4, 3.0, 0), new THREE.CylinderGeometry(0.2, 0.2, 1.2, 6).rotateZ(Math.PI / 2).translate(-0.6, 1.8, 0), new THREE.CylinderGeometry(0.17, 0.2, 1.3, 6).translate(-1.2, 2.4, 0), new THREE.SphereGeometry(0.3, 8, 6).translate(0, 4.6, 0)]));
    const ci = []; c.scatter(150, 14, 110, (x, z) => { const y = c.heightAt(x, z), s = 0.8 + rand() * 0.8; ci.push({ x, y, z, rot: rand() * 6, sx: s, sy: s, sz: s, color: 0x3f7d3c }); return 1.6; });
    c.instanced(cact, new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), ci);
    poleSet(c, 90, 9.5, 0x5a4630, 1);
    c.fxCfg = { count: 420, size: 0.55, color: 0xd9b57a, alpha: 0.28, box: [160, 18, 160], vel: [9, 0.1, 2], sway: 3 };
  },

  mountain(c) {
    const { rand } = c;
    rocks(c, 420, 12, 70, [1.4, 6.5], 0x77736b, 1.1);
    trees(c, 'cone', 220, 14, 120, [0.36, 0.05, 0.35, 0.09, 0.05], [1.0, 1.8]);
    // reflector posts on the drop-off side
    const post = c.geo('refpost', () => new THREE.BoxGeometry(0.12, 1.1, 0.12)), refl = c.geo('refl', () => new THREE.BoxGeometry(0.16, 0.2, 0.16));
    for (let s = 0; s < c.L; s += 15) { const p = c.at(s, 8.0); if (!c.free(p.x, p.z, 0.2, 0.5) && c.roadDist(p.x, p.z) < 6.9) continue; c.B.add(c.M.solid, post, p.x, 0.55, p.z, 0, 1, 1, 1, 0xdddddd); c.B.add(c.M.neon, refl, p.x, 0.95, p.z, 0, 1, 1, 1, 0xff9a20); }
    c.fxCfg = { count: 260, size: 3.2, color: 0xe6ecf2, alpha: 0.07, box: [220, 30, 220], vel: [1.5, 0, 0.5], sway: 6 };
  },

  coastal(c) {
    const { rand } = c;
    trees(c, 'palm', 170, 9.5, 70, [0.27, 0.05, 0.5, 0.25, 0.08], [0.75, 1.25]);
    rocks(c, 120, 12, 90, [0.8, 3.0], 0x8c8780);
    // lighthouse on the nearest headland, white/red banded
    const lh = c.at(c.L * 0.1, -70), ly = c.heightAt(lh.x, lh.z);
    if (c.free(lh.x, lh.z, 8)) {
      const tower = c.geo('lh', () => new THREE.CylinderGeometry(2.2, 3.4, 1, 12).translate(0, 0.5, 0));
      for (let k = 0; k < 6; k++) c.B.add(c.M.solid, tower, lh.x, ly + k * 5, lh.z, 0, 0.9 + (5 - k) * 0.02, 5, 0.9 + (5 - k) * 0.02, k % 2 ? 0xc0392b : 0xf2f2f2);
      c.B.add(c.M.neon, c.geo('lhlamp', () => new THREE.SphereGeometry(1.5, 10, 8)), lh.x, ly + 31.5, lh.z, 0, 1, 1, 1, 0xfff2a0); c.record('lighthouse', lh.x, lh.z, 8);
    }
    // sail boats on the sea
    const hull = c.geo('hull', () => new THREE.BoxGeometry(1.8, 0.9, 6)), sail = c.geo('sail', () => new THREE.BoxGeometry(0.1, 7, 3.2).translate(0, 4, -0.4));
    for (let i = 0; i < 12; i++) { const x = c.path.bounds.minX - 120 - rand() * 260, z = c.path.bounds.minZ + rand() * (c.path.bounds.maxZ - c.path.bounds.minZ), r = rand() * 6.28; c.B.add(c.M.solid, hull, x, -2, z, r, 1, 1, 1, 0xf4f4f4); c.B.add(c.M.solid, sail, x, -2, z, r, 1, 1, 1, [0xffffff, 0xf2d27a, 0xff7a5c][i % 3]); }
    // beach umbrellas
    const ucone = c.geo('umb', () => new THREE.ConeGeometry(1.5, 0.7, 8).translate(0, 2.2, 0)), upole = c.geo('umbp', () => new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5).translate(0, 1.1, 0));
    c.scatter(26, 20, 48, (x, z) => { const y = c.heightAt(x, z); if (y < -0.2 || y > 1.4) return false; c.B.add(c.M.solid, upole, x, y, z, 0, 1, 1, 1, 0xdddddd); c.B.add(c.M.solid, ucone, x, y, z, 0, 1, 1, 1, [0xe74c3c, 0x3498db, 0xf1c40f, 0xffffff][Math.floor(rand() * 4)]); return 1.6; });
    c.fxCfg = { count: 160, size: 0.3, color: 0xffffff, alpha: 0.12, box: [140, 14, 140], vel: [4, 0.2, 1], sway: 2 };
  },

  snow(c) {
    const { rand } = c;
    trees(c, 'cone', 900, 11, 130, [0.4, 0.04, 0.3, 0.22, 0.08], [0.9, 1.7]);
    // snow caps on the pines: white cone over the top
    rocks(c, 150, 12, 90, [0.9, 3.4], 0xdfe6f2);
    // mountain cabins with lit windows
    const cabin = c.geo('cabin', () => new THREE.BoxGeometry(6, 3.2, 5).translate(0, 1.6, 0)), roof = c.geo('croof', () => new THREE.ConeGeometry(4.6, 2.2, 4).rotateY(Math.PI / 4).translate(0, 4.2, 0)), win = c.geo('cwin', () => new THREE.BoxGeometry(1, 1, 0.1));
    let n = 0; c.scatter(6, 28, 70, (x, z) => { const y = c.heightAt(x, z), r = rand() * 6.28; c.B.add(c.M.solid, cabin, x, y, z, r, 1, 1, 1, 0x7a5636); c.B.add(c.M.solid, roof, x, y, z, r, 1, 1, 1, 0xf2f6fc); c.B.add(c.M.neon, win, x + Math.sin(r) * 2.5, y + 1.8, z + Math.cos(r) * 2.5, r, 1, 1, 1, 0xffc060); n++; return 6; });
    c.fxCfg = { count: 900, size: 0.17, color: 0xffffff, alpha: 0.85, box: [90, 40, 90], vel: [1.2, -3.2, 0.4], sway: 1.2 };
    // fence posts along the verge
    const fp = c.geo('fpost', () => new THREE.BoxGeometry(0.14, 1.3, 0.14));
    for (let s = 0; s < c.L; s += 10) { const p = c.at(s, 13.2); if (c.roadDist(p.x, p.z) < 12.5) continue; c.B.add(c.M.solid, fp, p.x, 0.65, p.z, 0, 1, 1, 1, 0x5a4630); }
  },

  forest(c) {
    const { rand } = c;
    trees(c, 'cone', 1100, 8.5, 150, [0.33, 0.07, 0.4, 0.09, 0.07], [0.9, 1.9]);
    trees(c, 'blob', 800, 8.5, 140, [0.2, 0.12, 0.45, 0.12, 0.08], [0.9, 1.6]);
    // bushes + fallen logs
    const bush = c.geo('bush', () => new THREE.IcosahedronGeometry(0.9, 1).scale(1.2, 0.8, 1.2).translate(0, 0.5, 0)), bi = [], col = new THREE.Color();
    c.scatter(520, 8.4, 45, (x, z) => { const s = 0.6 + rand() * 1.2; col.setHSL(0.24 + rand() * 0.1, 0.5, 0.18 + rand() * 0.1); bi.push({ x, y: c.heightAt(x, z), z, rot: rand() * 6, sx: s, sy: s, sz: s, color: col.getHex() }); return s; }, { margin: 1.5 });
    c.instanced(bush, leafMat(c), bi);
    const log = c.geo('log', () => new THREE.CylinderGeometry(0.35, 0.4, 5, 7).rotateZ(Math.PI / 2)), li = [];
    c.scatter(70, 9, 60, (x, z) => { li.push({ x, y: c.heightAt(x, z) + 0.3, z, rot: rand() * 6, sx: 0.7 + rand(), sy: 1, sz: 1, color: 0x5b4330 }); return 3; });
    c.instanced(log, trunkMat(c), li);
    rocks(c, 90, 10, 80, [0.6, 2.2], 0x6f6f66);
    c.fxCfg = { count: 220, size: 0.22, color: 0xf3e9a0, alpha: 0.55, box: [70, 14, 70], vel: [0.3, 0.15, 0.2], sway: 2, additive: true };
  },

  industrial(c) {
    const { rand } = c, ae = c.aniso;
    c.M.metals = [metalTexture('#8d9aa6', ae, 28, 1), metalTexture('#b4472f', ae, 20, 2), metalTexture('#3d6c8a', ae, 20, 3), metalTexture('#d4b13a', ae, 20, 4), metalTexture('#4d7a45', ae, 20, 5)];
    const wmat = new THREE.MeshStandardMaterial({ map: c.M.metals[0], roughness: 0.6, metalness: 0.5, vertexColors: true }); c.M.warehouse = wmat;
    // warehouses
    const wgeo = []; let placed = 0;
    for (let t = 0; t < 400 && placed < 46; t++) {
      const s = rand() * c.L, side = rand() < 0.5 ? -1 : 1, w = 24 + rand() * 40, d = 20 + rand() * 24, h = 8 + rand() * 9, lat = 22 + rand() * 40, p = c.at(s, side * (lat + d / 2));
      if (!c.free(p.x, p.z, Math.hypot(w, d) / 2, 3) || c.roadDist(p.x, p.z, 200) < lat + d / 2 - 8) continue;
      const g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 12), uv.getY(i));
      g.translate(0, h / 2, 0).rotateY(Math.atan2(c.path.tx[p.i], c.path.tz[p.i]) + Math.PI / 2).translate(p.x, 0, p.z);
      const k = 0.7 + rand() * 0.4; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(k), 3)); wgeo.push(g); c.record('warehouse', p.x, p.z, Math.hypot(w, d) / 2); placed++;
    }
    if (wgeo.length) c.group.add(new THREE.Mesh(mergeGeometries(wgeo), wmat));
    // shipping containers: stacks of 1-3, in 5 colours (one instanced mesh per colour)
    const cg = c.geo('container', () => new THREE.BoxGeometry(2.5, 2.6, 12.2).translate(0, 1.3, 0));
    const buckets = c.M.metals.map(() => []);
    c.scatter(190, 18, 90, (x, z, i) => {
      const stack = 1 + Math.floor(rand() * 3), rot = Math.atan2(c.path.tx[i], c.path.tz[i]) + (rand() < 0.5 ? 0 : Math.PI / 2), b = Math.floor(rand() * 5);
      for (let k = 0; k < stack; k++) buckets[b].push({ x, y: k * 2.6, z, rot, color: 0xffffff });
      return 7;
    }, { margin: 2 });
    buckets.forEach((items, k) => c.instanced(cg, new THREE.MeshStandardMaterial({ map: c.M.metals[k], roughness: 0.55, metalness: 0.4 }), items));
    // gantry cranes
    const steel = 0xd9a21b, leg = c.geo('cleg', () => new THREE.BoxGeometry(1.2, 1, 1.2)), bar = c.geo('cbar', () => new THREE.BoxGeometry(1, 1, 1));
    const crane = (p, yaw) => {
      const W = 26, H = 34, ux = Math.cos(yaw), uz = -Math.sin(yaw), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      for (const a of [-1, 1]) for (const b of [-1, 1]) c.B.add(c.M.solid, leg, p.x + ux * a * W / 2 + fx * b * 7, 0, p.z + uz * a * W / 2 + fz * b * 7, 0, 1, H, 1, steel);
      for (const b of [-1, 1]) c.B.beam(c.M.solid, p.x - ux * W / 2 + fx * b * 7, H, p.z - uz * W / 2 + fz * b * 7, p.x + ux * W / 2 + fx * b * 7, H, p.z + uz * W / 2 + fz * b * 7, 1.4, steel);
      for (const a of [-1, 1]) c.B.beam(c.M.solid, p.x + ux * a * W / 2 - fx * 7, H, p.z + uz * a * W / 2 - fz * 7, p.x + ux * a * W / 2 + fx * 7, H, p.z + uz * a * W / 2 + fz * 7, 1.4, steel);
      c.B.beam(c.M.solid, p.x + ux * W / 2 - fx * 7, H + 0.5, p.z + uz * W / 2 - fz * 7, p.x + ux * W / 2 + fx * 38, H + 4, p.z + uz * W / 2 + fz * 38, 1.1, 0x9aa3ad);
      c.B.add(c.M.neon, c.geo('cbeacon', () => new THREE.BoxGeometry(0.9, 0.9, 0.9)), p.x, H + 1.5, p.z, 0, 1, 1, 1, 0xff2a2a);
    };
    let cr = 0; for (let t = 0; t < 200 && cr < 6; t++) { const p = c.at(rand() * c.L, (rand() < 0.5 ? -1 : 1) * (60 + rand() * 40)); if (c.free(p.x, p.z, 30, 4) && c.roadDist(p.x, p.z, 120) > 58) { crane(p, rand() * 6.28); c.record('crane', p.x, p.z, 30); cr++; } }
    // tower cranes
    for (let t = 0, n = 0; t < 200 && n < 4; t++) { const p = c.at(rand() * c.L, (rand() < 0.5 ? -1 : 1) * (45 + rand() * 40)); if (!c.free(p.x, p.z, 25, 4) || c.roadDist(p.x, p.z, 120) < 40) continue; const y = rand() * 6.28, dx = Math.sin(y), dz = Math.cos(y);
      c.B.add(c.M.solid, bar, p.x, 24, p.z, 0, 2, 48, 2, 0xf0b020); c.B.beam(c.M.solid, p.x - dx * 12, 49, p.z - dz * 12, p.x + dx * 32, 49, p.z + dz * 32, 1.4, 0xf0b020); c.B.add(c.M.solid, bar, p.x - dx * 11, 46, p.z - dz * 11, 0, 3, 4, 3, 0x777777); c.B.add(c.M.neon, c.geo('cbeacon', () => new THREE.BoxGeometry(0.9, 0.9, 0.9)), p.x, 50.5, p.z, 0, 1, 1, 1, 0xff2a2a); c.record('crane', p.x, p.z, 25); n++; }
    // chimneys (red/white bands) and tanks
    const stack = c.geo('stack', () => new THREE.CylinderGeometry(0.8, 1, 1, 12).translate(0, 0.5, 0)), tank = c.geo('tank', () => new THREE.CylinderGeometry(1, 1, 1, 20).translate(0, 0.5, 0)), dome = c.geo('dome', () => new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2));
    for (let t = 0, n = 0; t < 200 && n < 7; t++) { const p = c.at(rand() * c.L, (rand() < 0.5 ? -1 : 1) * (50 + rand() * 60)); if (!c.free(p.x, p.z, 8, 4) || c.roadDist(p.x, p.z, 120) < 45) continue; for (let k = 0; k < 6; k++) c.B.add(c.M.solid, stack, p.x, k * 8, p.z, 0, 5 - k * 0.45, 8, 5 - k * 0.45, k % 2 ? 0xd8d8d8 : 0xc0392b); c.B.add(c.M.neon, c.geo('cbeacon', () => new THREE.BoxGeometry(0.9, 0.9, 0.9)), p.x, 50, p.z, 0, 1, 1, 1, 0xff2a2a); c.record('stack', p.x, p.z, 6); n++; }
    for (let t = 0, n = 0; t < 300 && n < 12; t++) { const p = c.at(rand() * c.L, (rand() < 0.5 ? -1 : 1) * (35 + rand() * 60)); const r = 6 + rand() * 4; if (!c.free(p.x, p.z, r, 4) || c.roadDist(p.x, p.z, 120) < 30) continue; c.B.add(c.M.solid, tank, p.x, 0, p.z, 0, r, 12, r, 0xc9ced4); c.B.add(c.M.solid, dome, p.x, 12, p.z, 0, r, r * 0.45, r, 0xb6bcc4); c.record('tank', p.x, p.z, r); n++; }
    // pipe runs beside the road
    const sup = c.geo('psup', () => new THREE.BoxGeometry(0.4, 1, 0.4));
    for (let s = 0; s < c.L - 30; s += 30) { const a = c.at(s, 13), b = c.at(s + 30, 13); if (c.roadDist(a.x, a.z) < 12.5 || c.roadDist(b.x, b.z) < 12.5) continue; for (const dy of [2.4, 3.3]) c.B.beam(c.M.solid, a.x, dy, a.z, b.x, dy, b.z, 0.5, 0x8d99a5); c.B.add(c.M.solid, sup, a.x, 0, a.z, 0, 1, 3, 1, 0x555a60); }
    c.fxCfg = { count: 260, size: 0.5, color: 0x9a9a98, alpha: 0.16, box: [150, 25, 150], vel: [2, 0.4, 1], sway: 3 };
  },

  neon(c) {
    const { rand } = c;
    const mat = facadeMaterial(c, { wall: '#14122a', lit: ['#2bf0ff', '#ff2bd6', '#a35bff', '#ffd22b'], litChance: 0.5, seed: 31 });
    const bills = buildingRows(c, mat, [
      { setback: [16, 26], depth: [16, 24], width: [16, 30], height: [25, 95], gap: [2, 9], tint: [0.7, 1.0], billboard: true },
      { setback: [90, 150], depth: [30, 60], width: [28, 60], height: [90, 230], gap: [10, 50], tint: [0.5, 0.8], beacon: true },
    ], { neon: true });
    // glowing billboards
    c.M.billboard = [];
    const planeG = c.geo('billboard', () => new THREE.PlaneGeometry(16, 4));
    bills.forEach((b, i) => { const bm = new THREE.MeshBasicMaterial({ map: bannerTexture('bill', String(i % 4)), side: THREE.DoubleSide }); c.M.billboard.push(bm); const m = new THREE.Mesh(planeG, bm); m.position.set(b.x, b.y + 4, b.z); m.rotation.y = b.yaw; c.group.add(m); c.record('billboard', b.x, b.z, 1); });
    // light gantries across the road every ~130 m
    const pcol = [0xff2bd6, 0x2bf0ff, 0xa35bff, 0x3cff9a], post = c.geo('npost', () => new THREE.BoxGeometry(0.6, 9, 0.6)), bar = c.geo('nbar', () => new THREE.BoxGeometry(17.6, 0.5, 0.5));
    let k = 0; for (let s = 90; s < c.L; s += 130, k++) {
      if (c.tunnels.some(([a, b]) => s > a - 12 && s < b + 12)) continue;
      const p = c.at(s, 0), yawX = Math.atan2(-c.path.tx[p.i], -c.path.tz[p.i]), col = pcol[k % 4];
      for (const lat of [-8.6, 8.6]) { const q = c.at(s, lat); c.B.add(c.M.solid, post, q.x, 4.5, q.z, 0, 1, 1, 1, 0x1b1738); }
      c.B.add(c.M.neon, bar, p.x, 9, p.z, yawX, 1, 1, 1, col); c.B.add(c.M.neon, bar, p.x, 8.2, p.z, yawX, 0.94, 0.5, 1, pcol[(k + 1) % 4]);
    }
    // vertical light beams in the distance
    const beam = c.geo('lbeam', () => new THREE.CylinderGeometry(0.8, 0.8, 1, 8).translate(0, 0.5, 0)); const bi = [];
    c.scatter(26, 120, 380, (x, z) => { bi.push({ x, y: 0, z, sx: 1, sy: 160 + rand() * 120, sz: 1, color: pcol[Math.floor(rand() * 4)] }); return 2; });
    c.instanced(beam, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }), bi);
    c.fxCfg = { count: 520, size: 0.1, color: 0x9fd8ff, alpha: 0.5, box: [60, 28, 60], vel: [0.6, -22, 0.2], sway: 0.3 }; // light rain
  },
};
void lerp; void RAD;
