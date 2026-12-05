import * as THREE from 'three';
import { makeWheel, wheelMaterials } from './WheelBuilder.js';
import { createUnderglow, makePaintMaterial } from './modelUtils.js';
import { FINISHES, RIM_COLORS, findOption } from './parts.js';
import { addBikeLivery } from './decals.js';

/**
 * Per-kind proportions (metres). seatY = seat height, barY = handlebar height, tank = [radius, length, y, z],
 * lean = how far the rider tucks forward (0..1).
 */
const KINDS = {
  sport:     { fr: 0.31, rr: 0.31, fw: 0.12, rw: 0.19, seatY: 0.80, barY: 0.96, barW: 0.52, tank: [0.15, 0.38, 0.88, -0.14], fairing: 'full', engine: 'inline', exhaust: 'under', tail: 'long', lean: 0.95, fender: 'low' },
  naked:     { fr: 0.32, rr: 0.32, fw: 0.11, rw: 0.16, seatY: 0.78, barY: 1.03, barW: 0.7, tank: [0.14, 0.34, 0.88, -0.1], fairing: 'none', engine: 'inline', exhaust: 'side', tail: 'short', lean: 0.45, fender: 'low' },
  cruiser:   { fr: 0.33, rr: 0.34, fw: 0.12, rw: 0.24, seatY: 0.68, barY: 1.0, barW: 0.9, tank: [0.19, 0.3, 0.86, -0.2], fairing: 'none', engine: 'v', exhaust: 'twin', tail: 'fender', lean: 0.12, fender: 'full' },
  scooter:   { fr: 0.2, rr: 0.2, fw: 0.1, rw: 0.12, seatY: 0.74, barY: 1.0, barW: 0.55, tank: null, fairing: 'scooter', engine: 'none', exhaust: 'none', tail: 'none', lean: 0.1, fender: 'none' },
  dirt:      { fr: 0.4, rr: 0.37, fw: 0.09, rw: 0.12, seatY: 0.95, barY: 1.2, barW: 0.82, tank: [0.12, 0.3, 1.0, -0.15], fairing: 'none', engine: 'single', exhaust: 'high', tail: 'short', lean: 0.5, fender: 'high' },
  adv:       { fr: 0.37, rr: 0.35, fw: 0.11, rw: 0.15, seatY: 0.9, barY: 1.18, barW: 0.8, tank: [0.17, 0.34, 1.0, -0.1], fairing: 'half', engine: 'twin', exhaust: 'side', tail: 'long', lean: 0.35, fender: 'high', bags: true },
  supermoto: { fr: 0.32, rr: 0.32, fw: 0.12, rw: 0.18, seatY: 0.9, barY: 1.12, barW: 0.8, tank: [0.13, 0.3, 0.97, -0.15], fairing: 'none', engine: 'single', exhaust: 'under', tail: 'short', lean: 0.6, fender: 'high' },
  cafe:      { fr: 0.32, rr: 0.32, fw: 0.1, rw: 0.15, seatY: 0.78, barY: 0.9, barW: 0.5, tank: [0.14, 0.38, 0.87, -0.12], fairing: 'cowl', engine: 'inline', exhaust: 'side', tail: 'hump', lean: 0.85, fender: 'low' },
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

export function createMotorcycleModel(def, cfg) {
  const st = def.style;
  const K = KINDS[st.kind] || KINDS.naked;
  const big = st.big ? 1.06 : 1;
  const wb = def.wheelbase;
  const group = new THREE.Group();
  const lean = new THREE.Group();   // rolls with cornering; contains the whole bike + rider
  group.add(lean);

  const finish = FINISHES.find((f) => f.id === cfg.finish) || FINISHES[0];
  const paint = makePaintMaterial(cfg.paint, finish);
  const dark = new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.65, metalness: 0.35 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x6d737d, metalness: 0.9, roughness: 0.35 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xaab0ba, metalness: 1, roughness: 0.2 });
  const seatM = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.9 });
  const suit = new THREE.MeshStandardMaterial({ color: st.suit, roughness: 0.75 });
  const helmetM = new THREE.MeshPhysicalMaterial({ color: st.helmet, roughness: 0.25, clearcoat: 1 });
  const visor = new THREE.MeshPhysicalMaterial({ color: 0x07090d, roughness: 0.05, metalness: 0.4, clearcoat: 1 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x3a0000, emissive: 0xff1208, emissiveIntensity: 0.7 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xdfe9ff, emissive: 0xcfe0ff, emissiveIntensity: 1.8 });
  const glassM = new THREE.MeshPhysicalMaterial({ color: 0x1b2a3a, transparent: true, opacity: 0.45, roughness: 0.05 });

  const tube = (a, b, r, mat, parent = lean, seg = 8) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(UP, d.normalize());
    parent.add(m);
    return m;
  };
  const put = (mesh, x, y, z, parent = lean) => { mesh.position.set(x, y, z); parent.add(mesh); return mesh; };
  const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  const ball = (r, mat, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat); m.scale.set(sx, sy, sz); return m; };

  // ---------------- wheels ----------------
  const rim = RIM_COLORS.find((r) => r.id === cfg.rimColor) || RIM_COLORS[0];
  const wm = wheelMaterials(rim);
  const front = makeWheel(1, K.fr, K.fw * big, cfg.rimStyle, wm);   // .steer group = steering fork pivot at the wheel centre
  front.steer.position.set(0, K.fr, -wb / 2);
  lean.add(front.steer);
  const rear = makeWheel(1, K.rr, K.rw * big, cfg.rimStyle, wm);
  rear.steer.position.set(0, K.rr, wb / 2);
  lean.add(rear.steer);

  // ---------------- front fork, bars, fender, headlight (rotate with steering) ----------------
  const fork = front.steer;
  const barLocal = V(0, K.barY - K.fr, 0.3);
  for (const sx of [-1, 1]) tube(V(sx * (K.fw / 2 + 0.03), 0, 0), V(sx * 0.1, barLocal.y - 0.08, barLocal.z - 0.06), 0.022, chrome, fork);
  tube(V(-K.barW / 2, barLocal.y, barLocal.z), V(K.barW / 2, barLocal.y, barLocal.z), 0.017, dark, fork);
  for (const sx of [-1, 1]) put(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.11, 10), seatM), sx * K.barW / 2, barLocal.y, barLocal.z, fork).rotation.z = Math.PI / 2;
  if (K.fender !== 'none') {
    const high = K.fender === 'high', full = K.fender === 'full';
    const f = box(K.fw * big + 0.06, 0.03, full ? 0.6 : 0.46, paint);
    put(f, 0, K.fr + (high ? 0.2 : 0.07), high ? -0.1 : 0, fork).rotation.x = high ? 0.35 : 0;
  }
  const noFairingLight = K.fairing === 'none' || K.fairing === 'cowl';
  if (noFairingLight) {
    const hl = ball(0.1, headMat, 1, 1, 0.8);
    put(hl, 0, barLocal.y - 0.02, barLocal.z - 0.15, fork);
    put(ball(0.115, dark, 1, 1, 0.75), 0, barLocal.y - 0.02, barLocal.z - 0.08, fork);
  }

  // ---------------- frame, engine, swingarm ----------------
  const head = V(0, K.barY - 0.12, -wb / 2 + 0.3), seatZ = wb * 0.12;
  tube(head, V(0, K.seatY - 0.08, seatZ + 0.2), 0.03, metal);
  tube(head, V(0, 0.36, 0.05), 0.03, metal);
  tube(V(0, 0.36, 0.05), V(0, K.seatY - 0.08, seatZ + 0.25), 0.03, metal);
  for (const sx of [-1, 1]) tube(V(sx * 0.08, 0.38, 0.12), V(sx * 0.09, K.rr, wb / 2), 0.025, metal);   // swingarm
  if (K.engine !== 'none') {
    put(box(0.3, 0.3, 0.42, dark), 0, 0.42, 0.05);
    if (K.engine === 'v') for (const sz of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.26, 12), metal); c.rotation.x = sz * 0.6; put(c, 0, 0.62, 0.05 + sz * 0.1); }
    else if (K.engine === 'single' || K.engine === 'twin') { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.26, 12), metal); c.rotation.x = -0.35; put(c, 0, 0.62, -0.06); }
    else { const c = box(0.26, 0.2, 0.4, metal); put(c, 0, 0.58, -0.02); }
  }
  // exhaust
  if (K.exhaust === 'side' || K.exhaust === 'twin') for (const sx of [-1, 1]) { if (K.exhaust === 'side' && sx < 0) continue; tube(V(sx * 0.17, 0.3, -0.12), V(sx * 0.2, K.exhaust === 'twin' ? 0.34 : 0.5, wb / 2 + 0.2), K.exhaust === 'twin' ? 0.045 : 0.05, chrome, lean, 12); }
  else if (K.exhaust === 'under') tube(V(0.14, 0.3, -0.1), V(0.14, 0.42, wb / 2 + 0.1), 0.06, chrome, lean, 12);
  else if (K.exhaust === 'high') tube(V(0.16, 0.5, -0.05), V(0.18, 0.85, wb / 2 + 0.1), 0.045, chrome, lean, 12);

  // ---------------- tank, seat, tail ----------------
  if (K.tank) {
    const [tr, tl, ty, tz] = K.tank;
    const t = new THREE.Mesh(new THREE.CapsuleGeometry(tr, tl, 8, 16), paint);
    t.rotation.x = Math.PI / 2; t.scale.set(1.0, 1, 1.15);
    put(t, 0, ty, tz);
  }
  const seatLen = K.tail === 'long' ? 0.5 : 0.62;
  put(box(0.28, 0.09, seatLen, seatM), 0, K.seatY, seatZ + 0.08);
  if (K.tail === 'long' || K.tail === 'hump') {
    const t = box(0.24, 0.14, 0.5, paint); t.rotation.x = -0.12;
    put(t, 0, K.seatY + 0.07, seatZ + 0.5);
    if (K.tail === 'hump') put(ball(0.14, paint, 0.9, 0.7, 1.3), 0, K.seatY + 0.06, seatZ + 0.35);
  } else if (K.tail === 'short') { const t = box(0.18, 0.06, 0.4, dark); t.rotation.x = -0.2; put(t, 0, K.seatY + 0.1, seatZ + 0.6); }
  else if (K.tail === 'fender') put(box(0.34, 0.04, 0.7, paint), 0, K.rr + 0.2, wb / 2 + 0.05).rotation.x = 0;
  if (K.tail !== 'none') put(box(0.16, 0.05, 0.04, brakeMat), 0, K.seatY + (K.tail === 'fender' ? -0.2 : 0.07), wb / 2 + 0.55 + (K.tail === 'fender' ? 0.05 : 0));

  let scooterShield = null, scooterFloor = null;
  // ---------------- fairings / scooter bodywork ----------------
  if (K.fairing === 'full' || K.fairing === 'half') {
    const fx = -wb / 2 + 0.1;
    put(ball(0.22, paint, 1.0, 0.95, 1.7), 0, K.barY - 0.12, fx - 0.02);
    put(ball(0.075, headMat, 1.5, 0.8, 0.6), 0, K.barY - 0.16, fx - 0.34);
    const sc = box(0.34, 0.26, 0.015, glassM); sc.rotation.x = -0.6; put(sc, 0, K.barY + 0.12, fx + 0.1);
    for (const sx of [-1, 1]) {
      const side = box(0.04, K.fairing === 'full' ? 0.42 : 0.28, 0.6, paint); side.rotation.y = sx * 0.12;
      put(side, sx * 0.2, K.fairing === 'full' ? 0.58 : 0.72, K.fairing === 'full' ? fx + 0.45 : fx + 0.35);
    }
    if (st.wings) for (const sx of [-1, 1]) put(box(0.22, 0.02, 0.1, dark), sx * 0.3, 0.66, fx + 0.2);
  } else if (K.fairing === 'cowl') {
    put(ball(0.17, paint, 1, 0.95, 0.9), 0, K.barY - 0.1, -wb / 2 + 0.2);
  } else if (K.fairing === 'scooter') {
    const shield = box(0.46, 0.7, 0.09, paint); shield.rotation.x = 0.25;
    put(shield, 0, 0.58, -wb / 2 + 0.16);
    scooterShield = shield;
    scooterFloor = put(box(0.38, 0.06, 0.62, paint), 0, 0.2, -0.05);
    const body = ball(0.3, paint, 0.62, 0.62, 1.2); put(body, 0, 0.42, wb / 2 - 0.2);
    put(ball(0.09, headMat, 1.2, 0.8, 0.6), 0, 0.96, -wb / 2 + 0.05);
    put(box(0.42, 0.12, 0.2, paint), 0, K.barY + 0.04, -wb / 2 + 0.2);
  }
  if (K.bags) for (const sx of [-1, 1]) put(box(0.18, 0.3, 0.42, dark), sx * 0.27, 0.78, wb / 2 - 0.05);

  // ---------------- rider ----------------
  const th = K.lean * 0.95;                               // torso tilt from vertical (rad)
  const pelvis = V(0, K.seatY + 0.1, seatZ + 0.05);
  const shoulder = V(0, pelvis.y + 0.52 * Math.cos(th), pelvis.z - 0.52 * Math.sin(th));
  const torso = tube(pelvis, shoulder, 0.13, suit, lean, 12); torso.scale.x = 1.25;
  const headPos = V(0, shoulder.y + 0.2 * Math.cos(th * 0.6), shoulder.z - 0.1 - 0.12 * Math.sin(th));
  put(ball(0.14, helmetM, 1, 1.05, 1.15), headPos.x, headPos.y, headPos.z);
  put(ball(0.1, visor, 1.1, 0.5, 0.6), headPos.x, headPos.y - 0.01, headPos.z - 0.1);
  const grips = (sx) => V(sx * K.barW / 2, K.barY, -wb / 2 + 0.3 + 0.0);
  for (const sx of [-1, 1]) {
    const sh = V(sx * 0.19, shoulder.y - 0.02, shoulder.z);
    const el = V(sx * 0.3, (sh.y + K.barY) / 2 + 0.03, (sh.z + grips(sx).z) / 2);
    tube(sh, el, 0.05, suit); tube(el, grips(sx), 0.045, suit);
    const hip = V(sx * 0.13, pelvis.y - 0.02, pelvis.z);
    const knee = V(sx * 0.21, K.seatY - 0.1, hip.z - 0.36 + (st.kind === 'cruiser' ? -0.12 : 0));
    const foot = V(sx * 0.22, 0.3, 0.12);
    tube(hip, knee, 0.075, suit); tube(knee, foot, 0.06, suit);
    put(box(0.1, 0.07, 0.24, dark), foot.x, foot.y - 0.03, foot.z - 0.04);
  }

  group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // stripes + decals are added after the shadow pass: thin overlays should not cast shadows
  addBikeLivery({
    lean, def, cfg, wb,
    tank: K.tank ? { r: K.tank[0], l: K.tank[1], y: K.tank[2], z: K.tank[3] } : null,
    shield: scooterShield, floor: scooterFloor,
  });
  const gl = findOption('underglow', cfg.underglow);
  if (gl && gl.hex) group.add(createUnderglow(gl.hex, 1.3, wb + 1.4));

  return {
    group, body: lean, kind: 'bike',
    wheels: { fl: front, rl: rear },
    steerWheels: [front],
    setBrake(on) { brakeMat.emissiveIntensity += ((on ? 3.2 : 0.7) - brakeMat.emissiveIntensity) * 0.5; },
    setHeadlights(on) { headMat.emissiveIntensity = on ? 1.9 : 0.35; },
  };
}
