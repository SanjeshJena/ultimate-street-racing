// Terrain height field + mesh. The road surface itself is flat (physics is a flat plane between the barriers);
// the surrounding terrain provides the elevation: cliffs, dunes, mountains, gorges (bridges) and sea.
import * as THREE from 'three';
import { fbm, smoothstep, lerp, clamp } from './util.js';
import { rangesS } from './mapData.js';

const FAR = 140;          // nearest-road queries are limited to this distance (speed)
export const BARRIER_OUTER = 7.2;

/** Per theme: clear = flat strip beside the road, ramp = distance over which the terrain rises, cell = mesh resolution. */
const T = {
  city: { clear: 16, ramp: 4, cell: 90, edge: 0, base: () => 0 },
  industrial: { clear: 16, ramp: 4, cell: 90, edge: 0, base: () => 0 },
  neon: { clear: 16, ramp: 4, cell: 90, edge: 0, base: () => 0 },
  desert: {
    clear: 13, ramp: 55, cell: 12, edge: 0,
    base: (x, z, s) => { const n = fbm(x / 150, z / 150, s, 4), r = 1 - Math.abs(2 * fbm(x / 85 + 40, z / 85, s + 3, 3) - 1); return (n - 0.45) * 36 + r * r * 14; },
  },
  mountain: {
    clear: 12, ramp: 24, cell: 12, edge: 20,
    base: (x, z, s, d, side) => {
      const m = fbm(x / 260, z / 260, s, 5), r = 1 - Math.abs(2 * fbm(x / 170, z / 170, s + 9, 4) - 1);
      const mount = 16 + m * 120 + r * r * 50;
      // left of the direction of travel: rock wall. right: guard-rail and a drop into the valley.
      return side < 0 ? mount : lerp(mount * 0.5, -26 + m * 18, smoothstep(14, 38, d));
    },
  },
  coastal: {
    clear: 13, ramp: 32, cell: 12, edge: -3,
    base: (x, z, s, d, side, ctx) => {
      const coastX = ctx.bounds.minX - 55 + 26 * Math.sin(z / 120) + 18 * Math.sin(z / 47);
      const u = x - coastX;
      if (u < 0) return -2.6 - Math.min(16, -u * 0.09);
      if (u < 45) return -2.6 + 3.4 * smoothstep(0, 45, u);
      const hills = fbm(x / 120, z / 120, s, 3) * 9 + smoothstep(ctx.bounds.maxX + 30, ctx.bounds.maxX + 320, x) * 60;
      return 0.8 + hills * smoothstep(45, 120, u);
    },
    waterY: -2.2,
  },
  snow: {
    clear: 12, ramp: 30, cell: 12, edge: 0,
    base: (x, z, s, d) => {
      const hills = fbm(x / 120, z / 120, s, 3) * 12;
      const rid = 1 - Math.abs(2 * fbm(x / 210, z / 210, s + 5, 5) - 1);
      const mask = smoothstep(0.35, 0.65, fbm(x / 600, z / 600, s + 1, 2));
      return hills + smoothstep(55, FAR, d) * (30 + rid * rid * 190 * (0.4 + mask));
    },
  },
  forest: {
    clear: 10, ramp: 16, cell: 12, edge: 0,
    base: (x, z, s, d) => fbm(x / 95, z / 95, s, 4) * 22 + fbm(x / 28, z / 28, s + 4, 2) * 3 - 6 + smoothstep(60, FAR, d) * fbm(x / 300, z / 300, s + 8, 3) * 70,
  },
};

const hex = (c) => new THREE.Color(c);
const C = {
  sand: [hex(0xc99b5a), hex(0xf1dca4)], rock: hex(0x6d675f), grass: hex(0x44663a), snow: hex(0xf3f7ff), dark: hex(0x3d5236),
  beach: hex(0xe9d9aa), wet: hex(0xa8946a), under: hex(0x3d7f8d), dry: hex(0x7d8f4c), pave: hex(0x2c2e35), conc: hex(0x5d6066), neon: hex(0x0b0a16),
  snowShade: hex(0xbccbe6), forestA: hex(0x2f4a2a), forestB: hex(0x4d5a2e), mud: hex(0x4a3a28), iceRock: hex(0x8a93a6),
};
const _t = new THREE.Color();
function colorFor(theme, h, slope, n, out) {
  switch (theme) {
    case 'desert': out.copy(C.sand[0]).lerp(C.sand[1], clamp((h + 10) / 26, 0, 1)); if (slope > 0.9) out.lerp(hex(0x9b6b3c), 0.5); break;
    case 'mountain': out.copy(h < -8 ? C.dark : C.rock).lerp(C.grass, h < 28 ? clamp(0.8 - slope * 0.8 - Math.max(0, h) / 50, 0, 0.8) : 0); if (h > 95) out.lerp(C.snow, clamp((h - 95) / 30, 0, 1) * (1 - slope * 0.5)); break;
    case 'coastal':
      if (h < -2.2) out.copy(C.under).lerp(hex(0x14485c), clamp((-2.2 - h) / 8, 0, 1));
      else if (h < -1.2) out.copy(C.wet); else if (h < 1.8) out.copy(C.beach); else out.copy(C.dry).lerp(C.grass, clamp((h - 1.8) / 10, 0, 1)); if (h > 25) out.lerp(C.rock, clamp((h - 25) / 20, 0, 1)); break;
    case 'snow': out.copy(C.snow).lerp(C.snowShade, clamp(slope * 0.9, 0, 1)); if (slope > 1.1 || h > 70) out.lerp(C.iceRock, clamp((slope - 1.0) * 0.8, 0, 0.9)); break;
    case 'forest': out.copy(C.forestA).lerp(C.forestB, n).lerp(C.mud, clamp(slope * 0.6, 0, 0.5)); break;
    case 'industrial': out.copy(C.conc).multiplyScalar(0.8 + n * 0.4); break;
    case 'neon': out.copy(C.neon).multiplyScalar(0.7 + n * 0.6); break;
    default: out.copy(C.pave).multiplyScalar(0.85 + n * 0.3);
  }
  out.multiplyScalar(0.92 + n * 0.16);
  return out;
}

export function makeHeightField(map, path) {
  const cfg = T[map.theme] || T.city;
  const bridges = rangesS(map.bridges, path);
  const ctx = { bounds: path.bounds };
  const bridgeW = (s) => { let w = 0; for (const [a, b] of bridges) w = Math.max(w, smoothstep(a - 25, a + 5, s) * (1 - smoothstep(b - 5, b + 25, s))); return w; };
  const valley = map.theme === 'coastal' ? -7 : -40;
  const size = { x0: path.bounds.minX - 430, x1: path.bounds.maxX + 430, z0: path.bounds.minZ - 430, z1: path.bounds.maxZ + 430 };
  return {
    cfg, size, bridges, waterY: cfg.waterY ?? null, edge: cfg.edge,
    heightAt(x, z) {
      const n = path.nearest(x, z, FAR);
      const d = n ? n.d : 999, side = n ? n.side : 1;
      let h0 = cfg.base(x, z, map.seed, d, side, ctx);
      let h = lerp(0, h0, smoothstep(cfg.clear, cfg.clear + cfg.ramp, d));
      if (n && bridges.length) { const bw = bridgeW(n.s); if (bw > 0) h = lerp(h, valley * (1 - smoothstep(10, 75, d)) + Math.min(0, h), bw); }
      // fade to the edge level so the border of the mesh is seamless with the surrounding plane
      const ex = Math.min(x - size.x0, size.x1 - x, z - size.z0, size.z1 - z);
      return lerp(cfg.edge, h, smoothstep(0, 130, ex));
    },
  };
}

export function buildTerrainMesh(map, path, field, material) {
  const { size, cfg } = field, cell = cfg.cell;
  const nx = Math.ceil((size.x1 - size.x0) / cell) + 1, nz = Math.ceil((size.z1 - size.z0) / cell) + 1;
  const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2), hs = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = size.x0 + i * cell, z = size.z0 + j * cell, k = j * nx + i;
    const h = field.heightAt(x, z); hs[k] = h;
    pos.set([x, Math.max(h, -60) - (h > -0.01 && h < 0.01 ? 0.04 : 0), z], k * 3);
    uv.set([x / 18, z / 18], k * 2);
  }
  const idx = new (nx * nz > 65535 ? Uint32Array : Uint16Array)((nx - 1) * (nz - 1) * 6);
  let p = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d;
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, hE = hs[j * nx + Math.min(nx - 1, i + 1)], hW = hs[j * nx + Math.max(0, i - 1)], hN = hs[Math.min(nz - 1, j + 1) * nx + i], hS = hs[Math.max(0, j - 1) * nx + i];
    const slope = (Math.abs(hE - hW) + Math.abs(hN - hS)) / (2 * cell);
    const n = fbm(pos[k * 3] / 23, pos[k * 3 + 2] / 23, map.seed + 77, 3);
    colorFor(map.theme, hs[k], slope, n, _t);
    col.set([_t.r, _t.g, _t.b], k * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = false;
  return mesh;
}
