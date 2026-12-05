// Builds one complete, playable map (procedural three.js scene graph) and owns everything it creates.
import * as THREE from 'three';
import { TRACK } from '../game/track.js';
import { getMap, getPath, checkpointS, rangesS, inRanges } from './mapData.js';
import { Batch, strip, ribbon, rangeIdx, disposeTree, mulberry32, clamp, smoothstep } from './util.js';
import { roadTextures, barrierTexture, surfaceTexture, bannerTexture, waterNormalish } from './mapTextures.js';
import { makeHeightField, buildTerrainMesh, BARRIER_OUTER } from './terrain.js';
import { STYLE, DRESS } from './themes.js';
import { AmbientFX } from './AmbientFX.js';

const PAVE_HALF = TRACK.paveWidth / 2;
const GROUND = { city: 0x2c2e35, industrial: 0x5d6066, neon: 0x0b0a16, desert: 0xc9a766, mountain: 0x3d5236, coastal: 0x3d7f8d, snow: 0xe6ecf7, forest: 0x2f4a2a };

export class MapWorld {
  /** @param {{aniso?:number}} opts */
  constructor(mapId, { aniso = 8 } = {}) {
    this.map = getMap(mapId);
    this.id = this.map.id;
    this.path = getPath(this.map);
    this.aniso = aniso;
    this.group = new THREE.Group();
    this.group.name = `map:${this.id}`;
    this.placed = [];            // {kind,x,z,r}: every scenery object (used by tests: nothing may block the road)
    this.own = [];               // extra geometries to dispose
    this.fx = null; this.animated = [];
    this.tunnels = rangesS(this.map.tunnels, this.path);
    this.bridges = rangesS(this.map.bridges, this.path);
    this.checkpoints = checkpointS(this.map, this.path);
    this.startPose = this.path.startPose(22);
    this.stats = { draws: 0, triangles: 0 };
    this.#build();
  }

  #build() {
    const { path, map } = this, st = STYLE[map.theme], aniso = this.aniso, rand = mulberry32(map.seed);
    const group = this.group, B = new Batch();
    const M = this.M = {};
    // ---------- shared materials (all time-of-day dependent behaviour lives in setTime) ----------
    M.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05, flatShading: true });
    M.glow = new THREE.MeshBasicMaterial({ vertexColors: true });                // lamp heads: dull in daylight
    M.neon = new THREE.MeshBasicMaterial({ vertexColors: true });                // always visible emissive trim
    M.rail = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.6 });
    const loopV = path.length / Math.round(path.length / 24);

    // ---------- terrain + far ground (+ sea) ----------
    const field = this.field = makeHeightField(map, path);
    const detail = surfaceTexture('#d6d6d6', '#6a6a6a', map.seed, aniso, 128);
    M.terrain = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: st.groundRough ?? 1, metalness: st.groundMetal ?? 0 });
    group.add(buildTerrainMesh(map, path, field, M.terrain));
    const far = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: GROUND[map.theme], roughness: 1 }));
    far.position.set((path.bounds.minX + path.bounds.maxX) / 2, field.edge - 0.35, (path.bounds.minZ + path.bounds.maxZ) / 2);
    group.add(far);
    if (field.waterY != null) {
      const wn = waterNormalish(aniso); wn.repeat.set(260, 260);
      M.water = new THREE.MeshStandardMaterial({ color: 0x137aa6, roughness: 0.14, metalness: 0.25, normalMap: wn, normalScale: new THREE.Vector2(0.35, 0.35) });
      const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), M.water);
      water.position.set(far.position.x, field.waterY, far.position.z);
      group.add(water);
      this.animated.push((dt) => { wn.offset.x += dt * 0.004; wn.offset.y += dt * 0.0025; });
    }

    // ---------- road surface ----------
    const rt = roadTextures(st.road, aniso);
    M.road = new THREE.MeshStandardMaterial({
      map: rt.map, roughness: st.road.rough ?? 0.82, metalness: st.road.metal ?? 0.02, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      emissive: 0x6f86c8, emissiveIntensity: 0,
    });
    if (rt.emissive) { M.road.emissiveMap = rt.emissive; M.road.emissive.set(0xffffff); }
    this.roadGlowBase = rt.emissive ? st.road.glowStrength ?? 1.4 : 0;
    const road = new THREE.Mesh(strip(path, 0, path.count, [-PAVE_HALF, 0.005], [PAVE_HALF, 0.005], { vTile: loopV }), M.road);
    road.receiveShadow = true; group.add(road);

    // ---------- barriers + verge ----------
    const bt = barrierTexture(st.barrier[0], st.barrier[1], st.barrier[2], aniso);
    M.barrier = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.9, metalness: 0.05, emissive: 0x000000 });
    const bi = TRACK.barrierInner, bo = BARRIER_OUTER, bh = TRACK.barrierHeight;
    const bgeo = [];
    for (const sgn of [-1, 1]) bgeo.push(ribbon(path, 0, path.count, [[sgn * bi, 0], [sgn * bi, bh], [sgn * bo, bh], [sgn * bo, 0]], { vTile: 8 }));
    const barrier = new THREE.Mesh(mergeG(bgeo), M.barrier); group.add(barrier);
    const vt = surfaceTexture(st.verge.base, st.verge.fleck, map.seed + 3, aniso, 256, st.verge.lines);
    vt.repeat.set(1, 1);
    M.verge = new THREE.MeshStandardMaterial({ map: vt, roughness: 0.95 });
    const vg = [], vy = st.verge.height;
    for (const sgn of [-1, 1]) {
      vg.push(ribbon(path, 0, path.count, [[sgn * bo, vy], [sgn * (bo + st.verge.width), vy]], { vTile: 6, uRep: 1 }));
      if (vy > 0.05) vg.push(ribbon(path, 0, path.count, [[sgn * bo, 0], [sgn * bo, vy]], { vTile: 6 }));
    }
    group.add(new THREE.Mesh(mergeG(vg), M.verge));

    // ---------- tunnels, bridges, start line, checkpoints ----------
    for (const [a, b] of this.tunnels) this.#tunnel(B, a, b, st);
    for (const [a, b] of this.bridges) this.#bridge(B, a, b, st, field);
    this.#gates(B);

    // ---------- street lights ----------
    if (map.lamps.spacing) this.#lamps(rand);

    // ---------- theme dressing (buildings, trees, rocks, cranes, ...) ----------
    const ctx = this.#context(B, rand);
    DRESS[map.theme](ctx);
    this.fxCfg = ctx.fxCfg;
    for (const mesh of B.build()) { group.add(mesh); }
    if (ctx.fxCfg) { this.fx = new AmbientFX(ctx.fxCfg); group.add(this.fx.points); }
    this.#measure();
    group.traverse((o) => { if (o.isMesh && o.userData.noMatrixUpdate) o.matrixAutoUpdate = false; });
  }

  // ------------------------------------------------------------------ helpers handed to the theme code
  #context(B, rand) {
    const { path, map } = this, self = this;
    const geoCache = new Map();
    const c = {
      THREE, B, M: this.M, path, map, rand, group: this.group, aniso: this.aniso, field: this.field, L: path.length,
      tunnels: this.tunnels, bridges: this.bridges,
      geo(name, make) { let g = geoCache.get(name); if (!g) { g = make(); geoCache.set(name, g); self.own.push(g); } return g; },
      /** world position at arc length s, lateral offset lat (+ right). */
      at(s, lat) { const i = path.indexAt(s); return { x: path.x[i] + path.rightX(i) * lat, z: path.z[i] + path.rightZ(i) * lat, yaw: Math.atan2(-path.tx[i], -path.tz[i]), i }; },
      yawOf(i) { return Math.atan2(-path.tx[i], -path.tz[i]); },
      /** distance to the nearest part of the road (Infinity if > maxD). */
      roadDist(x, z, maxD = 120) { const n = path.nearest(x, z, maxD); return n ? n.d : Infinity; },
      /** true if (x,z) is a legal place for scenery with the given radius (never on or near the road, tunnels or bridges). */
      free(x, z, r, margin = 4) {
        const n = path.nearest(x, z, r + margin + 90); if (!n) return true;
        if (n.d < BARRIER_OUTER + 5 + r + margin) return false;
        if (inRanges(self.tunnels, n.s) && n.d < 45 + r) return false;
        if (inRanges(self.bridges, n.s) && n.d < 90) return false;
        const sp = self.startPose; if (Math.hypot(x - sp.x, z - sp.z) < 20 + r) return false;
        return true;
      },
      record(kind, x, z, r) { self.placed.push({ kind, x, z, r }); },
      heightAt: (x, z) => this.field.heightAt(x, z),
      /** Random scatter alongside the road. fn(x,z,y,i,yaw) returns the object radius (or false to skip). */
      scatter(count, dMin, dMax, fn, { margin = 3 } = {}) {
        let placed = 0, tries = 0;
        while (placed < count && tries < count * 6) {
          tries++;
          const s = rand() * path.length, lat = (dMin + rand() * (dMax - dMin)) * (rand() < 0.5 ? -1 : 1), p = c.at(s, lat);
          const r = fn(p.x, p.z, p.i, p.yaw, lat);
          if (r === false) continue;
          const rad = typeof r === 'number' ? r : 2;
          if (!c.free(p.x, p.z, rad, margin)) continue;
          c.record('scatter', p.x, p.z, rad); placed++;
        }
        return placed;
      },
      /** Instanced mesh helper. items = [{x,y,z,rot,sx,sy,sz,color}] */
      instanced(geo, mat, items, { shadow = false } = {}) {
        if (!items.length) return null;
        const m = new THREE.InstancedMesh(geo, mat, items.length), mt = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
        items.forEach((it, k) => {
          q.setFromAxisAngle(Y, it.rot || 0); mt.compose(P.set(it.x, it.y, it.z), q, S.set(it.sx ?? 1, it.sy ?? it.sx ?? 1, it.sz ?? it.sx ?? 1)); m.setMatrixAt(k, mt);
          if (it.color != null) m.setColorAt(k, col.set(it.color));
        });
        m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.castShadow = shadow;
        self.group.add(m); return m;
      },
      fxCfg: null,
    };
    return c;
  }

  // ------------------------------------------------------------------ tunnels
  #tunnel(B, s0, s1, st) {
    const { path } = this, { i0, count } = rangeIdx(path, s0, s1);
    const inner = [[-8.4, 0], [-8.4, 4], [-6.2, 7], [-3.2, 8.4], [0, 8.8], [3.2, 8.4], [6.2, 7], [8.4, 4], [8.4, 0]];
    const outer = [[-12, 0], [-18, 3], [-22, 10], [-15, 22], [0, 27], [15, 22], [22, 10], [18, 3], [12, 0]];
    this.M.tunnel = this.M.tunnel || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    const parts = [ribbon(path, i0, count, inner, { color: st.tunnel.inner, vTile: 12 }), ribbon(path, i0, count, outer, { color: st.tunnel.outer, vTile: 12 })];
    // portal faces at both ends: ring between inner and outer profile
    for (const k of [0, count]) {
      const i = path.idx(i0 + k);
      for (let p = 0; p < inner.length - 1; p++) {
        const g = new THREE.BufferGeometry(), pts = [inner[p], inner[p + 1], outer[p], outer[p + 1]], pos = [];
        for (const [lat, y] of pts) pos.push(path.x[i] + path.rightX(i) * lat, y, path.z[i] + path.rightZ(i) * lat);
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(8).fill(0), 2));
        g.setIndex([0, 1, 2, 1, 3, 2]); g.computeVertexNormals();
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(0.5), 3));
        parts.push(g);
      }
    }
    const mesh = new THREE.Mesh(mergeG(parts), this.M.tunnel); this.group.add(mesh);
    // ceiling light strips (emissive) + wall reflectors
    const step = 9, gl = new THREE.BoxGeometry(0.5, 0.12, 4.2); this.own.push(gl);
    for (let s = s0 + 4; s < s1 - 3; s += step) {
      const i = path.indexAt(s), yaw = Math.atan2(path.tx[i], path.tz[i]);
      for (const lat of [-4, 4]) B.add(this.M.neon, gl, path.x[i] + path.rightX(i) * lat, 8.35 - Math.abs(lat) * 0.08, path.z[i] + path.rightZ(i) * lat, yaw, 1, 1, 1, st.tunnel.light);
    }
    // keep the tunnel in the "ranges" so scenery is never placed on top of it
    this.placed.push({ kind: 'tunnel', x: path.x[path.indexAt((s0 + s1) / 2)], z: path.z[path.indexAt((s0 + s1) / 2)], r: 0 });
  }

  // ------------------------------------------------------------------ bridges
  #bridge(B, s0, s1, st, field) {
    const { path } = this, { i0, count } = rangeIdx(path, s0, s1);
    const deck = ribbon(path, i0, count, [[-7.8, 0.02], [-7.8, -1.7], [7.8, -1.7], [7.8, 0.02]], { color: st.bridge.deck, vTile: 6 });
    this.M.bridge = this.M.bridge || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, flatShading: true });
    this.group.add(new THREE.Mesh(deck, this.M.bridge));
    const depth = field.waterY != null ? 8 : 44, pil = new THREE.CylinderGeometry(0.9, 1.3, 1, 8).translate(0, -0.5, 0); this.own.push(pil);
    for (let s = s0 + 6; s < s1; s += 28) {
      const i = path.indexAt(s), yaw = Math.atan2(path.tx[i], path.tz[i]), yawX = Math.atan2(-path.tx[i], -path.tz[i]);
      for (const lat of [-4.8, 4.8]) B.add(this.M.bridge, pil, path.x[i] + path.rightX(i) * lat, -1.7, path.z[i] + path.rightZ(i) * lat, yaw, 1, depth, 1, st.bridge.pillar);
      B.add(this.M.bridge, UNIT, path.x[i], -2.6, path.z[i], yawX, 11, 1.2, 1.6, st.bridge.deck); // cross beam
    }
    if (st.bridge.cables) { // cable-stayed span: two pylons with fans of cables
      const mid = (s0 + s1) / 2;
      for (const lat of [-8.6, 8.6]) {
        const i = path.indexAt(mid), px = path.x[i] + path.rightX(i) * lat, pz = path.z[i] + path.rightZ(i) * lat;
        B.add(this.M.bridge, UNIT, px, 17, pz, 0, 1.6, 34, 1.6, st.bridge.pillar);
        for (let k = -4; k <= 4; k++) { if (!k) continue; const j = path.indexAt(mid + k * 7.5), ex = path.x[j] + path.rightX(j) * lat, ez = path.z[j] + path.rightZ(j) * lat; B.beam(this.M.rail, px, 31 - Math.abs(k) * 1.2, pz, ex, 0.9, ez, 0.12, 0xdde3ea); }
      }
    }
  }

  // ------------------------------------------------------------------ start line + checkpoint gates
  #gates(B) {
    const { path } = this, post = new THREE.BoxGeometry(0.7, 8, 0.7), beam = new THREE.BoxGeometry(17.6, 0.7, 0.7); this.own.push(post, beam);
    const startTex = bannerTexture('start'), chkTex = bannerTexture('check');
    const bMat = (t) => new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
    this.M.bannerStart = bMat(startTex); this.M.bannerCheck = bMat(chkTex);
    const gate = (s, mat, color, banner) => {
      const i = path.indexAt(s), yaw = Math.atan2(-path.tx[i], -path.tz[i]);
      for (const lat of [-8.6, 8.6]) B.add(this.M.solid, post, path.x[i] + path.rightX(i) * lat, 4, path.z[i] + path.rightZ(i) * lat, yaw, 1, 1, 1, 0x30343c);
      B.add(mat, beam, path.x[i], 8.1, path.z[i], yaw, 1, 1, 1, color);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), banner); m.position.set(path.x[i], 6.3, path.z[i]); m.rotation.y = yaw; m.matrixAutoUpdate = true; this.group.add(m);
    };
    gate(0, this.M.neon, 0xffae42, this.M.bannerStart);
    this.checkpoints.forEach((s) => gate(s, this.M.neon, 0x37e2ff, this.M.bannerCheck));
    // chequered line + start grid on the road
    const i = path.indexAt(0), cc = document.createElement('canvas'); cc.width = 64; cc.height = 16; const x = cc.getContext('2d');
    for (let a = 0; a < 16; a++) for (let b = 0; b < 4; b++) { x.fillStyle = (a + b) % 2 ? '#f4f4f4' : '#15171b'; x.fillRect(a * 4, b * 4, 4, 4); }
    const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace; ct.magFilter = THREE.NearestFilter;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(TRACK.roadWidth, 1.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ct, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    line.position.set(path.x[i], 0.012, path.z[i]); line.rotation.y = Math.atan2(-path.tx[i], -path.tz[i]);
    this.group.add(line);
    this.M.lineTex = ct;
  }

  // ------------------------------------------------------------------ street lights
  #lamps(rand) {
    const { path, map } = this, sp = map.lamps.spacing, style = map.lamps.style;
    const cfg = { sodium: [0xffd9a0, 0xffa94d, 8.4, 3.7], white: [0xf2f6ff, 0xcfe2ff, 8.0, 3.2], flood: [0xfff2d0, 0xffe0a0, 12, 2.4], neon: [0xff4fd8, 0xff2bd6, 9.5, 2.8] }[style];
    const spots = [];
    for (let s = sp / 2; s < path.length; s += sp) {
      if (inRanges(this.tunnels, s)) continue;
      for (const side of [-1, 1]) { if (style === 'neon' && ((s / sp) | 0) % 2 !== (side > 0 ? 0 : 1)) continue; spots.push([s, side]); }
    }
    const n = spots.length, H = cfg[2];
    const poleG = new THREE.CylinderGeometry(0.09, 0.15, H, 8).translate(0, H / 2, 0), armG = new THREE.BoxGeometry(cfg[3], 0.12, 0.12).translate(cfg[3] / 2, 0, 0), headG = new THREE.BoxGeometry(1.2, 0.12, 0.46).translate(cfg[3], 0, 0);
    this.own.push(poleG, armG, headG);
    const metal = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.7, roughness: 0.5 });
    this.M.lampMetal = metal; this.M.lampHead = new THREE.MeshBasicMaterial({ color: 0xffffff }); this.M.lampHead.userData.base = cfg[0];
    const poles = new THREE.InstancedMesh(poleG, metal, n), arms = new THREE.InstancedMesh(armG, metal, n), heads = new THREE.InstancedMesh(headG, this.M.lampHead, n);
    const glowTex = glowTexture(); this.own.push(glowTex);
    const poolG = new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2); this.own.push(poolG);
    this.M.pool = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    const pools = new THREE.InstancedMesh(poolG, this.M.pool, n); pools.renderOrder = 2;
    const halo = new Float32Array(n * 3), hcol = new Float32Array(n * 3);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    const lampColors = style === 'neon' ? [0xff2bd6, 0x2bf0ff, 0xa35bff, 0x3cff9a] : [cfg[1]];
    spots.forEach(([s, side], k) => {
      const lat = side * 8.0, i = path.indexAt(s), x = path.x[i] + path.rightX(i) * lat, z = path.z[i] + path.rightZ(i) * lat;
      const dx = -side * path.rightX(i), dz = -side * path.rightZ(i);
      q.setFromAxisAngle(Y, Math.atan2(-dz, dx)); m.compose(P.set(x, 0, z), q, S);
      poles.setMatrixAt(k, m); arms.setMatrixAt(k, m.clone().setPosition(x, H - 0.03, z)); heads.setMatrixAt(k, m.clone().setPosition(x, H - 0.1, z));
      const hx = x + dx * cfg[3], hz = z + dz * cfg[3];
      pools.setMatrixAt(k, m.clone().identity().setPosition(hx, 0.045, hz));
      halo.set([hx, H - 0.25, hz], k * 3);
      col.set(lampColors[k % lampColors.length]); hcol.set([col.r, col.g, col.b], k * 3); pools.setColorAt(k, col);
      this.placed.push({ kind: 'lamp', x, z, r: 0.3 });
    });
    for (const mesh of [poles, arms, heads, pools]) { mesh.instanceMatrix.needsUpdate = true; this.group.add(mesh); }
    const haloG = new THREE.BufferGeometry(); haloG.setAttribute('position', new THREE.BufferAttribute(halo, 3)); haloG.setAttribute('color', new THREE.BufferAttribute(hcol, 3));
    this.M.halo = new THREE.PointsMaterial({ map: glowTex, vertexColors: true, size: style === 'flood' ? 9 : 6.5, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9 });
    const halos = new THREE.Points(haloG, this.M.halo); halos.frustumCulled = false; this.group.add(halos);
    this.lampStyle = style;
  }

  #measure() {
    let draws = 0, tris = 0;
    this.group.traverse((o) => { if (o.isMesh || o.isPoints) { draws++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
    this.stats = { draws, triangles: Math.round(tris), batched: 0 };
  }

  // ------------------------------------------------------------------ per-frame + time of day
  /** Apply a resolved lighting preset to every material of this map. */
  setTime(L) {
    this.light = L;
    const M = this.M, lamp = clamp(L.lamp, 0, 1.3);
    if (M.facade) M.facade.emissiveIntensity = 1.5 * L.windows;
    M.road.emissiveIntensity = this.roadGlowBase ? this.roadGlowBase * Math.max(0.25, L.lamp) : L.roadGlow;
    M.glow.color.setScalar(0.25 + 0.75 * Math.min(1, lamp));
    M.neon.color.setScalar(0.55 + 0.45 * Math.min(1, lamp + (L.timeId === 'night' || L.timeId === 'sunset' ? 0.3 : 0)));
    if (M.lampHead) { M.lampHead.color.set(M.lampHead.userData.base).multiplyScalar(0.3 + 0.7 * Math.min(1, lamp)); }
    if (M.pool) { M.pool.opacity = 0.6 * Math.min(1.2, lamp); M.pool.visible = lamp > 0.03; }
    if (M.halo) { M.halo.opacity = 0.9 * Math.min(1, lamp); this.group.traverse((o) => { if (o.material === M.halo) o.visible = lamp > 0.03; }); }
    if (M.tunnel) M.tunnel.color.setScalar(0.35 + 0.35 * (L.timeId === 'night' ? 0.4 : 1));
    if (M.billboard) M.billboard.forEach((b) => b.color.setScalar(0.6 + 0.4 * Math.min(1, lamp + 0.3)));
    this.fx?.setLight(clamp(0.25 + L.hemiIntensity * 0.6 * (L.timeId === 'night' ? 0.5 : 1), 0.2, 1));
    if (M.water) M.water.color.setHex(0x137aa6).multiplyScalar(L.timeId === 'night' ? 0.25 : L.timeId === 'day' ? 1 : 0.7);
  }
  update(dt, carPos, camera, viewH) {
    for (const f of this.animated) f(dt);
    this.fx?.update(dt, carPos, camera.fov, viewH);
  }
  dispose() {
    disposeTree(this.group);
    for (const g of this.own) g.dispose();
    this.own.length = 0;
    this.group.removeFromParent();
    this.group.clear();
    this.disposed = true;
  }
}

const UNIT = new THREE.BoxGeometry(1, 1, 1);
function mergeG(list) { return list.length === 1 ? list[0] : (() => { const g = mergeGeometries(list); list.forEach((x) => x.dispose()); return g; })(); }
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
