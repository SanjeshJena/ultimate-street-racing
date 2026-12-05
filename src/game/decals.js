import * as THREE from 'three';
import { LIVERY_COLORS } from './parts.js';

/**
 * Racing stripes and decals. Everything is procedural: stripes are thin ribbons that follow the
 * body's outline (cars) or slices of the tank mesh (motorcycles); decals are canvas textures on
 * flat planes just outside the body side. All meshes are named `livery-stripe` / `livery-decal`.
 *
 * Textures created here are flagged `userData.owned` so modelUtils.disposeObject() frees them.
 */

const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };

/** Livery colour from a customization config, plus a readable contrast colour. */
export function liveryOf(cfg) {
  const hex = (LIVERY_COLORS.find((c) => c.id === cfg.liveryColor) || LIVERY_COLORS[0]).hex;
  return { hex, contrast: lum(hex) > 0.45 ? '#101216' : '#f4f6fa' };
}

/** Stable 1..99 race number derived from the vehicle id. */
export function raceNumber(id) {
  let h = 7;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return (h % 99) + 1;
}

// ------------------------------------------------------------------ materials / textures
function stripeMaterial(hex) {
  return new THREE.MeshStandardMaterial({
    color: hex, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}
function decalMaterial(map) {
  return new THREE.MeshStandardMaterial({
    map, transparent: true, roughness: 0.45, metalness: 0, side: THREE.DoubleSide, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData.owned = true;
  return t;
}

function roundelTexture(hex, contrast, number) {
  return canvasTexture(256, 256, (g) => {
    g.beginPath(); g.arc(128, 128, 122, 0, Math.PI * 2); g.fillStyle = hex; g.fill();
    g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.lineWidth = 7; g.strokeStyle = contrast; g.stroke();
    g.fillStyle = contrast; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 120px "Arial Black", Arial, sans-serif';
    g.fillText(String(number), 128, 136);
  });
}
function checkerTexture(hex, contrast) {
  return canvasTexture(512, 64, (g) => {
    const s = 16;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 32; x++) { g.fillStyle = (x + y) % 2 ? contrast : hex; g.fillRect(x * s, y * s, s, s); }
  });
}
/** Flames whose tips point to the LEFT of the texture (the plane is mirrored on the vehicle's left side). */
function flamesTexture(hex) {
  const inner = `#${new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), 0.55).getHexString()}`;
  return canvasTexture(512, 128, (g) => {
    const tongue = (bx, bw, tipX, tipY, col) => {
      g.beginPath();
      g.moveTo(bx + bw, 128);
      g.quadraticCurveTo(bx + bw * 0.75, 50, tipX, tipY);
      g.quadraticCurveTo(bx + bw * 0.25, 95, bx, 128);
      g.closePath(); g.fillStyle = col; g.fill();
    };
    const tongues = [[400, 100, 170, 14], [320, 90, 120, 32], [240, 84, 80, 48], [160, 76, 40, 64], [90, 70, 10, 84]];
    for (const [bx, bw, tipX, tipY] of tongues) tongue(bx, bw, tipX, tipY, hex);
    for (const [bx, bw, tipX, tipY] of tongues) tongue(bx + bw * 0.28, bw * 0.5, tipX + (bx - tipX) * 0.4, tipY + (128 - tipY) * 0.42, inner);
  });
}
function decalTexture(id, lv, vehicleId) {
  if (id === 'roundel') return roundelTexture(lv.hex, lv.contrast, raceNumber(vehicleId));
  if (id === 'checker') return checkerTexture(lv.hex, lv.contrast);
  if (id === 'flames') return flamesTexture(lv.hex);
  return null;
}

/** One plane per vehicle side, facing outwards, readable from outside on both sides. */
function addSidePlanes(parent, map, w, h, x, y, z, mirrorLeft) {
  const mat = decalMaterial(map);
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(sx * x, y, z);
    m.rotation.y = sx * Math.PI / 2;
    if (mirrorLeft && sx < 0) m.scale.x = -1;
    m.name = 'livery-decal';
    m.renderOrder = 2;
    parent.add(m);
  }
}

// ------------------------------------------------------------------ cars
/** Ribbon following a 2D outline (profile space: x forward, y up). Built in the unscaled shell space. */
function ribbon(points, lateral, width, off, mat) {
  const n = points.length;
  const pos = new Float32Array(n * 2 * 3);
  const index = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[Math.min(n - 1, i + 1)];
    let tx = p1.x - p0.x, ty = p1.y - p0.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    const nx = -ty, ny = tx;                         // outward normal of a rear -> front outline
    const px = points[i].x + nx * off, py = points[i].y + ny * off;
    for (let k = 0; k < 2; k++) {
      const o = (i * 2 + k) * 3;
      pos[o] = lateral + (k ? 0.5 : -0.5) * width; pos[o + 1] = py; pos[o + 2] = -px;
    }
    if (i < n - 1) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.name = 'livery-stripe';
  return m;
}

/** Top outline (tail -> nose) of the body shape as profile-space points, split into runs outside [cut0, cut1]. */
function topRuns(shape, cut0, cut1, minX = -Infinity) {
  const pts = [];
  for (const i of [1, 2, 3]) {
    const cv = shape.curves[i];
    if (!cv) continue;
    const p = cv.getPoints(14);
    for (let k = i === 1 ? 0 : 1; k < p.length; k++) pts.push({ x: p[k].x, y: p[k].y });
  }
  const runs = [];
  let cur = [];
  for (const p of pts) {
    const inside = (p.x > cut0 && p.x < cut1) || p.x < minX;
    if (inside) { if (cur.length > 1) runs.push(cur); cur = []; } else cur.push(p);
  }
  if (cur.length > 1) runs.push(cur);
  return runs;
}

/**
 * Adds stripes and decals to a car body group.
 * ctx: { body, shape, arch, st, def, cfg, W, H, L, roof: {y, z, len, w} | null }
 */
export function addCarLivery(ctx) {
  const { body, shape, arch, st, def, cfg, W, H, L, roof } = ctx;
  const lv = liveryOf(cfg);
  const c = arch.c;
  const bevelOut = 0.08 + 0.012;               // shell walls sit one bevel outside the outline; float just above
  const widths = cfg.stripe === 'twin' ? { lat: [-0.16, 0.16], w: 0.13 } : cfg.stripe === 'wide' ? { lat: [0], w: 0.46 } : null;

  if (widths) {
    const mat = stripeMaterial(lv.hex);
    const cut = arch.open ? [-1.2, c.x1] : [c.x0 - 0.05, c.x1];
    const runs = topRuns(shape, cut[0], cut[1], st.body === 'pickup' ? c.x0 : -Infinity);
    for (const run of runs) {
      for (const lat of widths.lat) {
        const m = ribbon(run, lat, widths.w, bevelOut, mat);
        m.scale.set(W, H, L);
        body.add(m);
      }
    }
    if (roof) {
      for (const lat of widths.lat) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(widths.w * W, 0.008, roof.len), mat);
        m.position.set(lat * W, roof.y, roof.z);
        m.name = 'livery-stripe';
        body.add(m);
      }
    }
  } else if (cfg.stripe === 'side') {
    const mat = stripeMaterial(lv.hex);
    const x = 0.95 * W + 0.006;
    for (const [yy, hh] of [[0.6, 0.05], [0.535, 0.016]]) {
      for (const sx of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7 * L, hh * H), mat);
        m.position.set(sx * x, yy * H, 0);
        m.rotation.y = sx * Math.PI / 2;
        m.name = 'livery-stripe';
        body.add(m);
      }
    }
  }

  const map = decalTexture(cfg.decal, lv, def.id);
  if (map) {
    const x = 0.95 * W + 0.012;
    if (cfg.decal === 'roundel') addSidePlanes(body, map, 0.28, 0.28, x, 0.44 * H, -0.1 * L, false);
    else if (cfg.decal === 'checker') addSidePlanes(body, map, 1.7 * L, 0.1, x, 0.43 * H, 0, false);
    else if (cfg.decal === 'flames') addSidePlanes(body, map, 1.5 * L, 0.3, x, 0.3 * H + 0.15, -0.25 * L, true);
  }
}

// ------------------------------------------------------------------ motorcycles
/** A band of the tank's own triangles (re-tessellated finely), floated slightly above the paint. */
function tankBand(tr, tl, lateral, width, mat) {
  const g0 = new THREE.CapsuleGeometry(tr * 1.012, tl, 8, 64);
  const pos = g0.attributes.position, idx = g0.index.array;
  const keep = [];
  const lo = lateral - width / 2, hi = lateral + width / 2;
  const ok = (i) => pos.getX(i) >= lo && pos.getX(i) <= hi && pos.getZ(i) < 0;   // local -Z is the top after the tank's x-rotation
  for (let t = 0; t < idx.length; t += 3) if (ok(idx[t]) && ok(idx[t + 1]) && ok(idx[t + 2])) keep.push(idx[t], idx[t + 1], idx[t + 2]);
  g0.setIndex(keep);
  const m = new THREE.Mesh(g0, mat);
  m.name = 'livery-stripe';
  return m;
}

/**
 * Adds stripes and decals to a motorcycle.
 * ctx: { lean, K, def, cfg, wb, tank: {r, l, y, z} | null, shield, floor, scooterBody }
 * Bikes with a tank get stripes over the tank; scooters get them on the front shield and floorboard.
 */
export function addBikeLivery(ctx) {
  const { lean, def, cfg, wb, tank, shield, floor } = ctx;
  const lv = liveryOf(cfg);
  const lats = cfg.stripe === 'twin' ? [-0.045, 0.045] : cfg.stripe === 'wide' ? [0] : [];
  const sw = cfg.stripe === 'twin' ? 0.035 : 0.1;
  if (lats.length) {
    const mat = stripeMaterial(lv.hex);
    if (tank) {
      for (const lat of lats) {
        const m = tankBand(tank.r, tank.l, lat, sw, mat);
        m.rotation.x = Math.PI / 2; m.scale.set(1, 1, 1.15); m.position.set(0, tank.y, tank.z);
        lean.add(m);
      }
    } else {
      for (const lat of lats) {
        if (shield) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.704, 0.094), mat);
          m.position.set(lat, 0, 0); m.name = 'livery-stripe'; shield.add(m);
        }
        if (floor) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.064, 0.624), mat);
          m.position.set(lat, 0, 0); m.name = 'livery-stripe'; floor.add(m);
        }
      }
    }
  }
  const map = decalTexture(cfg.decal, lv, def.id);
  if (map) {
    // tank side (or the scooter's rear body) is the only flat-enough surface
    const at = tank
      ? { x: tank.r + 0.006, y: tank.y, z: tank.z, size: tank.r * 1.15 }
      : { x: 0.3 * 0.62 + 0.006, y: 0.42, z: wb / 2 - 0.2, size: 0.18 };
    if (cfg.decal === 'roundel') addSidePlanes(lean, map, at.size, at.size, at.x, at.y, at.z, false);
    else if (cfg.decal === 'checker') addSidePlanes(lean, map, at.size * 1.6, at.size * 0.22, at.x, at.y, at.z, false);
    else if (cfg.decal === 'flames') addSidePlanes(lean, map, at.size * 1.7, at.size * 0.5, at.x, at.y - at.size * 0.15, at.z, true);
  }
}
