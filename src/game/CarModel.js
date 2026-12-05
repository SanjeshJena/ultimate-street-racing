import * as THREE from 'three';
import { makeWheel, wheelMaterials } from './WheelBuilder.js';
import { createUnderglow, makePaintMaterial } from './modelUtils.js';
import { FINISHES, RIM_COLORS, TINTS, findOption } from './parts.js';
import { addCarLivery } from './decals.js';

function extrudeProfile(shape, width, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 18,
  });
  g.translate(0, 0, -width / 2);
  g.rotateY(Math.PI / 2); // profile X (length, +front) -> world -Z, extrusion -> world X
  g.computeVertexNormals();
  return g;
}

/**
 * Body archetypes. `b` = lower shell side profile, `c` = glass cabin profile.
 * (profile X: +front, Y: height in metres). "coupe" reproduces the Stage 1 car exactly.
 */
const B = (rearX, tailY, deckY, deckX, beltR, beltF, hoodStartX, hoodY, noseTopY, frontX) => ({ rearX, tailY, deckY, deckX, beltR, beltF, hoodStartX, hoodY, noseTopY, frontX });
const C = (x0, c0x, rx0, rx1, c1x, x1, roofY, baseY, w) => ({ x0, c0x, rx0, rx1, c1x, x1, roofY, baseY, w });
export const ARCHETYPES = {
  coupe:    { b: B(2.2, 0.56, 0.94, -1.55, 0.97, 0.95, 1.35, 0.9, 0.58, 2.2),   c: C(-1.5, -1.2, -0.55, 0, 0.55, 1.05, 1.42, 0.92, 1.4) },
  hatch:    { b: B(2.2, 0.72, 1.0, -1.7, 1.0, 0.96, 1.4, 0.88, 0.56, 2.2),       c: C(-1.85, -1.8, -1.35, 0.15, 0.6, 1.05, 1.5, 0.96, 1.4) },
  wagon:    { b: B(2.2, 0.74, 1.02, -1.9, 1.03, 1.0, 1.4, 0.92, 0.6, 2.2),       c: C(-2.0, -1.98, -1.85, 0.1, 0.55, 1.05, 1.52, 1.0, 1.45) },
  sedan:    { b: B(2.25, 0.6, 0.98, -1.8, 1.0, 0.96, 1.4, 0.9, 0.58, 2.25),      c: C(-1.6, -1.35, -0.85, 0.05, 0.6, 1.1, 1.42, 0.96, 1.42) },
  suv:      { b: B(2.2, 0.8, 1.06, -1.9, 1.08, 1.04, 1.5, 0.98, 0.78, 2.2),      c: C(-2.0, -1.98, -1.85, 0.3, 0.85, 1.25, 1.74, 1.04, 1.55) },
  pickup:   { b: B(2.3, 0.62, 0.86, -1.2, 0.9, 1.0, 1.5, 1.0, 0.8, 2.3),         c: C(-0.45, -0.4, -0.35, 0.35, 0.85, 1.25, 1.72, 1.0, 1.55) },
  muscle:   { b: B(2.25, 0.6, 0.98, -1.6, 0.99, 0.98, 1.55, 0.93, 0.62, 2.3),    c: C(-1.3, -1.0, -0.65, -0.1, 0.35, 0.8, 1.38, 0.96, 1.4) },
  gt:       { b: B(2.2, 0.52, 0.9, -1.5, 0.92, 0.86, 1.5, 0.8, 0.52, 2.3),       c: C(-1.35, -1.0, -0.7, -0.15, 0.35, 0.95, 1.34, 0.9, 1.38) },
  wedge:    { b: B(2.15, 0.5, 0.88, -1.2, 0.86, 0.74, 1.2, 0.64, 0.5, 2.2),      c: C(-1.0, -0.8, -0.55, -0.05, 0.5, 1.35, 1.18, 0.84, 1.38) },
  hyper:    { b: B(2.2, 0.5, 0.86, -1.3, 0.86, 0.72, 1.3, 0.6, 0.46, 2.2),       c: C(-0.9, -0.7, -0.5, -0.05, 0.5, 1.45, 1.14, 0.82, 1.4) },
  roadster: { b: B(2.1, 0.56, 0.92, -1.4, 0.93, 0.9, 1.35, 0.86, 0.56, 2.1),     c: C(0.25, 0.3, 0.38, 0.48, 0.75, 1.0, 1.2, 0.92, 1.4), open: true },
  spyder:   { b: B(2.15, 0.5, 0.86, -1.2, 0.86, 0.74, 1.2, 0.64, 0.5, 2.2),      c: C(0.2, 0.25, 0.34, 0.44, 0.8, 1.15, 1.12, 0.84, 1.4), open: true },
};

function bodyShape(a) {
  const s = new THREE.Shape();
  s.moveTo(-a.rearX, 0.3);
  s.lineTo(-a.rearX - 0.06, a.tailY);
  s.quadraticCurveTo(-a.rearX, a.deckY - 0.04, a.deckX, a.deckY);
  s.bezierCurveTo(a.deckX + 0.95, a.beltR, a.hoodStartX - 0.55, a.beltF, a.hoodStartX, a.hoodY);
  s.bezierCurveTo(a.hoodStartX + 0.5, a.hoodY - 0.06, a.frontX - 0.1, a.noseTopY + 0.16, a.frontX, a.noseTopY);
  s.quadraticCurveTo(a.frontX + 0.08, 0.44, a.frontX, 0.3);
  s.lineTo(-a.rearX, 0.3);
  return s;
}
function cabinShape(c) {
  const s = new THREE.Shape();
  s.moveTo(c.x0, c.baseY);
  s.quadraticCurveTo(c.c0x, c.roofY - 0.04, c.rx0, c.roofY);
  s.lineTo(c.rx1, c.roofY);
  s.quadraticCurveTo(c.c1x, c.roofY - 0.02, c.x1, c.baseY);
  s.lineTo(c.x0, c.baseY);
  return s;
}

/**
 * Builds a car from procedural geometry.
 * Local space: forward = -Z, +X = right, origin on the ground at the car's centre.
 * cfg: { paint, finish, rimStyle, rimColor, tint, spoiler, underglow } (see parts.js).
 * Returns { group, body, wheels, setBrake, setHeadlights }.
 */
export function createCarModel(def, cfg) {
  const st = def.style;
  const arch = ARCHETYPES[st.body] || ARCHETYPES.coupe;
  const b = arch.b, c = arch.c;
  const L = st.length, W = st.width, H = st.height, R = st.roof;
  const wheelR = st.wheelR || 0.34;
  const lift = st.lift || 0;
  const group = new THREE.Group();

  const finish = FINISHES.find((f) => f.id === cfg.finish) || FINISHES[0];
  const paint = makePaintMaterial(cfg.paint, finish);
  const tint = TINTS.find((t) => t.id === cfg.tint) || TINTS[0];
  const glass = new THREE.MeshPhysicalMaterial({ color: tint.color, metalness: 0.3, roughness: 0.05, clearcoat: 1, envMapIntensity: 1.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.7, metalness: 0.2 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0x9aa0aa, metalness: 1, roughness: 0.25 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x3a0000, emissive: 0xff1208, emissiveIntensity: 0.7, roughness: 0.4 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xdfe9ff, emissive: 0xcfe0ff, emissiveIntensity: 1.8, roughness: 0.3 });

  const body = new THREE.Group();   // everything that rolls/pitches with the suspension
  body.position.y = lift;
  group.add(body);
  const add = (mesh, x, y, z, parent = body) => { mesh.position.set(x, y, z); parent.add(mesh); return mesh; };
  const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);

  // lower shell
  const shell = new THREE.Mesh(extrudeProfile(bodyShape(b), 1.74, 0.08), paint);
  shell.scale.set(W, H, L);
  body.add(shell);

  // glass cabin (a windscreen-only wedge for open cars)
  const cabinW = c.w;
  const cabin = new THREE.Mesh(extrudeProfile(cabinShape(c), cabinW, 0.07), glass);
  cabin.scale.set(W, R * H, L);
  cabin.position.y = c.baseY * H * (1 - R);
  body.add(cabin);

  let roof = null;   // roof panel geometry, used to continue racing stripes over the roof
  if (!arch.open) {
    const roofTop = (c.roofY + 0.07) * R * H + cabin.position.y;
    const roofLen = (c.rx1 - c.rx0) + 0.07;
    add(box((cabinW - 0.06) * W, 0.045, roofLen * L, paint), 0, roofTop - 0.015, -((c.rx0 + c.rx1) / 2) * L);
    roof = { y: roofTop + 0.0115, z: -((c.rx0 + c.rx1) / 2) * L, len: roofLen * L * 0.96 };
  } else {
    // open cockpit: dark tub, seats and head rests on top of the deck
    const dy = b.deckY * H;
    add(box(1.3 * W, 0.03, 1.25 * L, dark), 0, dy + 0.02, 0.5 * L);
    for (const sx of [-1, 1]) {
      add(box(0.46 * W, 0.2, 0.5 * L, dark), sx * 0.4 * W, dy + 0.12, 0.55 * L);
      add(box(0.3 * W, 0.26, 0.12 * L, dark), sx * 0.4 * W, dy + 0.32, 0.85 * L);
    }
    add(box(1.5 * W, 0.05, 0.1 * L, paint), 0, dy + 0.08, 1.15 * L); // rear hoop-line
  }

  // pickup bed
  if (st.body === 'pickup') {
    const dy = b.deckY * H;
    add(box(1.62 * W, 0.02, 1.7 * L, dark), 0, dy + 0.01, 1.4 * L);
    for (const sx of [-1, 1]) add(box(0.1, 0.32, 1.9 * L, paint), sx * 0.86 * W, dy + 0.16, 1.35 * L);
    add(box(1.8 * W, 0.34, 0.1, paint), 0, dy + 0.17, (b.rearX - 0.05) * L);
    add(box(1.8 * W, 0.34, 0.1, paint), 0, dy + 0.17, 0.42 * L);
  }

  // underbody + splitter
  add(box(1.7 * W, 0.2, (b.rearX + b.frontX - 0.1) * L, dark), 0, 0.26, 0);
  add(box(1.95 * W, 0.05, 0.4, dark), 0, 0.22, -b.frontX * L - 0.05);

  // lights, exhausts, mirrors
  const mirrorZ = -(c.x1 - 0.27) * L;
  const mirrorY = (arch.open ? b.deckY + 0.12 : c.baseY + 0.05) * H;
  for (const sx of [-1, 1]) {
    const hl = box(0.4, 0.09, 0.05, headMat);
    hl.rotation.y = sx * 0.12;
    add(hl, sx * 0.66 * W, Math.min(b.noseTopY + 0.08, 0.9) * H, -(b.frontX + 0.04) * L);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 12), chrome);
    pipe.rotation.x = Math.PI / 2;
    add(pipe, sx * 0.55, 0.32, b.rearX * L);
    add(box(0.2, 0.1, 0.14, paint), sx * 0.87 * W, mirrorY, mirrorZ);
  }
  add(box(1.5 * W, 0.09, 0.07, brakeMat), 0, Math.max(0.6, b.tailY + 0.14) * H, (b.rearX + 0.11) * L);

  // spoiler (cfg overrides the car's stock one)
  const sp = cfg.spoiler && cfg.spoiler !== 'stock' ? cfg.spoiler : st.spoiler;
  const rz = b.rearX * L, dk = b.deckY * H;
  if (sp === 'wing' || sp === 'gtwing') {
    const big = sp === 'gtwing';
    add(box((big ? 1.9 : 1.7) * W, 0.06, big ? 0.5 : 0.42, dark), 0, dk + (big ? 0.64 : 0.44), rz - (big ? 0.25 : 0.2));
    for (const sx of [-1, 1]) add(box(0.06, big ? 0.52 : 0.4, 0.12, dark), sx * 0.55 * W, dk + (big ? 0.36 : 0.24), rz - (big ? 0.25 : 0.2));
    if (big) for (const sx of [-1, 1]) add(box(0.04, 0.2, 0.52, dark), sx * 0.95 * W, dk + 0.64, rz - 0.25); // end plates
  } else if (sp === 'ducktail') {
    const lip = box(1.5 * W, 0.05, 0.3, paint); lip.rotation.x = -0.18;
    add(lip, 0, dk + 0.06, rz - 0.12);
  } else if (sp === 'lip' || sp === 'low') {
    add(box(1.6 * W, 0.04, 0.22, dark), 0, dk + 0.03, rz - 0.07);
  }

  // wheels + arches
  const rim = RIM_COLORS.find((r) => r.id === cfg.rimColor) || RIM_COLORS[0];
  const wm = wheelMaterials(rim);
  const wheels = {};
  const wx = 0.98 * W, wz = 1.42 * (def.wheelbase / 2.7) * L;
  const tireW = 0.27 * (wheelR / 0.34);
  for (const [key, [sx, sz]] of Object.entries({ fl: [-1, -1], fr: [1, -1], rl: [-1, 1], rr: [1, 1] })) {
    const w = makeWheel(sx, wheelR, tireW, cfg.rimStyle, wm);
    w.steer.position.set(sx * wx, wheelR, sz * wz);
    group.add(w.steer);
    wheels[key] = w;
    const arch = new THREE.Mesh(new THREE.CircleGeometry(wheelR + 0.05, 24), dark);
    arch.rotation.y = (sx * Math.PI) / 2;
    arch.position.set(sx * 0.955 * W, wheelR + 0.05 + 0.0, sz * wz);
    body.add(arch);
  }

  group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // stripes + decals are added after the shadow pass: thin overlays should not cast shadows
  addCarLivery({ body, shape: bodyShape(b), arch, st, def, cfg, W, H, L, roof });
  const gl = findOption('underglow', cfg.underglow);
  if (gl && gl.hex) group.add(createUnderglow(gl.hex, 2.9 * W, (b.rearX + b.frontX + 0.8) * L));

  return {
    group, body, wheels, kind: 'car',
    setBrake(on) { brakeMat.emissiveIntensity += ((on ? 3.2 : 0.7) - brakeMat.emissiveIntensity) * 0.5; },
    setHeadlights(on) { headMat.emissiveIntensity = on ? 1.9 : 0.35; },
  };
}
