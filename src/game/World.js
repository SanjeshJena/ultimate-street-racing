import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK, mulberry32 } from './track.js';
import {
  makeRoadTexture, makeBarrierTexture, makeSidewalkTexture, makeGroundTexture,
  makeFacadeTextures, makeGlowTexture, FACADE,
} from './textures.js';

const L = TRACK.length;
const HALF = L / 2;

/** Builds one seamless road segment (road, barriers, sidewalks, buildings, trees, streetlights). */
function buildTile(ctx) {
  const { aniso, rand } = ctx;
  const tile = new THREE.Group();
  const own = ctx.own; // things to dispose

  // ---------- ground, road, barriers, sidewalks ----------
  const groundTex = makeGroundTexture(aniso); own.push(groundTex);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(700, L).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, color: 0xb5b5b5 }),
  );
  ground.position.y = -0.04; ground.receiveShadow = false;
  tile.add(ground);

  const roadTex = makeRoadTexture(aniso); own.push(roadTex);
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK.paveWidth, L).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.82, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  road.position.y = 0.005; road.receiveShadow = true;
  tile.add(road);

  const barTex = makeBarrierTexture(aniso); own.push(barTex);
  const barMat = new THREE.MeshStandardMaterial({ map: barTex, roughness: 0.9 });
  const swTex = makeSidewalkTexture(aniso); own.push(swTex);
  const swMat = new THREE.MeshStandardMaterial({ map: swTex, roughness: 0.95 });
  for (const s of [-1, 1]) {
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(TRACK.barrierThickness, TRACK.barrierHeight, L), barMat);
    barrier.position.set(s * TRACK.barrierX, TRACK.barrierHeight / 2, 0);
    barrier.receiveShadow = true;
    tile.add(barrier);
    const sw = new THREE.Mesh(new THREE.BoxGeometry(TRACK.sidewalkWidth, 0.16, L), swMat);
    sw.position.set(s * (TRACK.sidewalkInner + TRACK.sidewalkWidth / 2), 0.08, 0);
    tile.add(sw);
  }

  // ---------- buildings ----------
  const fac = makeFacadeTextures(aniso); own.push(fac.map, fac.emissive);
  const bMat = new THREE.MeshStandardMaterial({
    map: fac.map, emissiveMap: fac.emissive, emissive: 0xffffff, emissiveIntensity: 1.5, vertexColors: true, roughness: 0.85, metalness: 0.05,
  });
  const parks = { '-1': [], '1': [] };

  function boxWithFacadeUV(d, h, w, cx, cz, tint) {
    const g = new THREE.BoxGeometry(d, h, w);
    const uv = g.attributes.uv;
    const ou = Math.floor(rand() * FACADE.cols) / FACADE.cols, ov = Math.floor(rand() * FACADE.rows) / FACADE.rows;
    const tileW = FACADE.cols * FACADE.cellW, tileH = FACADE.rows * FACADE.cellH;
    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < 4; i++) {
        const idx = f * 4 + i;
        if (f === 2 || f === 3) { uv.setXY(idx, 0.004, 0.004); continue; }
        const hd = f < 2 ? w : d;
        uv.setXY(idx, uv.getX(idx) * (hd / tileW) + ou, uv.getY(idx) * (h / tileH) + ov);
      }
    }
    g.translate(cx, h / 2, cz);
    const col = new Float32Array(24 * 3);
    for (let i = 0; i < 24; i++) { col[i * 3] = tint.r; col[i * 3 + 1] = tint.g; col[i * 3 + 2] = tint.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }

  function city(list, side, { setback, depth, width, height, gap, parkChance, tintLo, tintHi }) {
    let z = -HALF + rand() * 6;
    while (z < HALF - 8) {
      if (parkChance && rand() < parkChance) {
        const len = 35 + rand() * 40; parks[side].push([z, Math.min(HALF, z + len)]); z += len; continue;
      }
      let w = width[0] + rand() * (width[1] - width[0]);
      if (z + w > HALF) w = HALF - z;
      if (w < 6) break;
      const d = depth[0] + rand() * (depth[1] - depth[0]);
      const h = height[0] + Math.pow(rand(), 1.6) * (height[1] - height[0]);
      const near = setback[0] + rand() * (setback[1] - setback[0]);
      const t = tintLo + rand() * (tintHi - tintLo);
      const tint = new THREE.Color(t * (0.95 + rand() * 0.1), t, t * (1 + rand() * 0.12));
      list.push(boxWithFacadeUV(d, h, w, side * (near + d / 2), z + w / 2 - 0 , tint));
      z += w + gap[0] + rand() * (gap[1] - gap[0]);
    }
  }
  const geos = [];
  for (const side of [-1, 1]) {
    city(geos, side, { setback: [TRACK.sidewalkOuter + 1.5, TRACK.sidewalkOuter + 6], depth: [14, 24], width: [14, 30], height: [10, 58], gap: [2, 7], parkChance: 0.14, tintLo: 0.8, tintHi: 1.15 });
    city(geos, side, { setback: [95, 150], depth: [30, 60], width: [28, 60], height: [50, 150], gap: [10, 50], parkChance: 0, tintLo: 0.5, tintHi: 0.75 });
  }
  const cityGeo = mergeGeometries(geos); own.push(cityGeo);
  geos.forEach((g) => g.dispose());
  const buildings = new THREE.Mesh(cityGeo, bMat);
  tile.add(buildings);

  // ---------- trees ----------
  const trunkG = new THREE.CylinderGeometry(0.14, 0.24, 2.2, 6).translate(0, 1.1, 0);
  const coneG = new THREE.ConeGeometry(1.55, 3.4, 8).translate(0, 3.5, 0);
  const cone2G = new THREE.ConeGeometry(1.1, 2.6, 8).translate(0, 5.3, 0);
  const blobG = new THREE.IcosahedronGeometry(1.9, 1).scale(1, 0.85, 1).translate(0, 3.7, 0);
  own.push(trunkG, coneG, cone2G, blobG);
  const trunkM = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 1, flatShading: true });
  const leafM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const conifers = [], broad = [];
  for (const s of [-1, 1]) {
    for (let z = -HALF + 10; z < HALF; z += 20) broad.push([s * (TRACK.sidewalkInner + 3.2), z + (rand() - 0.5) * 3, 0.8 + rand() * 0.3]);
    for (const [z0, z1] of parks[s]) {
      const n = Math.floor(((z1 - z0) * 36) / 70);
      for (let i = 0; i < n; i++) {
        const p = [s * (TRACK.sidewalkOuter + 2 + rand() * 38), z0 + rand() * (z1 - z0), 0.7 + rand() * 0.8];
        (rand() < 0.55 ? conifers : broad).push(p);
      }
    }
  }
  const total = conifers.length + broad.length;
  const trunks = new THREE.InstancedMesh(trunkG, trunkM, total);
  const cones = new THREE.InstancedMesh(coneG, leafM, conifers.length);
  const cones2 = new THREE.InstancedMesh(cone2G, leafM, conifers.length);
  const blobs = new THREE.InstancedMesh(blobG, leafM, broad.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const place = (mesh, i, p) => {
    pos.set(p[0], 0, p[1]); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6.28); sc.setScalar(p[2]);
    m.compose(pos, q, sc); mesh.setMatrixAt(i, m);
  };
  let ti = 0;
  conifers.forEach((p, i) => {
    place(trunks, ti++, p); place(cones, i, p); cones2.setMatrixAt(i, m);
    col.setHSL(0.36 + rand() * 0.05, 0.4, 0.1 + rand() * 0.05); cones.setColorAt(i, col); cones2.setColorAt(i, col);
  });
  broad.forEach((p, i) => {
    place(trunks, ti++, p); place(blobs, i, p);
    col.setHSL(0.22 + rand() * 0.1, 0.42, 0.13 + rand() * 0.07); blobs.setColorAt(i, col);
  });
  for (const mesh of [trunks, cones, cones2, blobs]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; tile.add(mesh); }

  // ---------- streetlights ----------
  const lampZs = [];
  for (let z = -HALF; z < HALF; z += TRACK.lampSpacing) lampZs.push(z);
  const n = lampZs.length * 2;
  const poleG = new THREE.CylinderGeometry(0.09, 0.14, 8.4, 8).translate(0, 4.2, 0);
  const armG = new THREE.BoxGeometry(3.7, 0.11, 0.11);
  const headG = new THREE.BoxGeometry(1.25, 0.12, 0.46);
  own.push(poleG, armG, headG);
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.7, roughness: 0.5 });
  const headM = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const poles = new THREE.InstancedMesh(poleG, metal, n);
  const arms = new THREE.InstancedMesh(armG, metal, n);
  const heads = new THREE.InstancedMesh(headG, headM, n);
  const glowTex = makeGlowTexture(); own.push(glowTex);
  const poolG = new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2); own.push(poolG);
  const poolM = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffa94d, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const pools = new THREE.InstancedMesh(poolG, poolM, n);
  const haloPos = new Float32Array(n * 3);
  const poleX = 8.0, headX = poleX - 3.7, ident = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  let li = 0;
  for (const s of [-1, 1]) {
    for (const z of lampZs) {
      m.compose(pos.set(s * poleX, 0, z), ident, one); poles.setMatrixAt(li, m);
      m.compose(pos.set(s * (poleX - 1.85), 8.38, z), ident, one); arms.setMatrixAt(li, m);
      m.compose(pos.set(s * headX, 8.28, z), ident, one); heads.setMatrixAt(li, m);
      m.compose(pos.set(s * headX, 0.045, z), ident, one); pools.setMatrixAt(li, m);
      haloPos.set([s * headX, 8.15, z], li * 3);
      li++;
    }
  }
  pools.renderOrder = 2;
  for (const mesh of [poles, arms, heads, pools]) { mesh.instanceMatrix.needsUpdate = true; tile.add(mesh); }
  const haloG = new THREE.BufferGeometry(); haloG.setAttribute('position', new THREE.BufferAttribute(haloPos, 3)); own.push(haloG);
  const haloM = new THREE.PointsMaterial({ map: glowTex, color: 0xffb866, size: 6.5, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9 });
  const halos = new THREE.Points(haloG, haloM);
  halos.frustumCulled = false;
  tile.add(halos);
  own.push(trunkM, leafM, metal, headM, poolM, haloM, bMat, barMat, swMat);

  return tile;
}

/** Whole environment: the tile repeated at -L, 0, +L so the loop seam is never visible. */
export function buildWorld({ maxAnisotropy = 8 } = {}) {
  const own = [];
  const rand = mulberry32(1337);
  const main = buildTile({ aniso: maxAnisotropy, rand, own });
  const group = new THREE.Group();
  group.add(main);
  for (const dz of [-L, L]) {
    const c = main.clone(true);
    c.position.z = dz;
    group.add(c);
  }
  return {
    group,
    dispose() { for (const o of own) o.dispose?.(); },
  };
}
