import * as THREE from 'three';

/** Free GPU memory for a model (geometries and materials are never shared between models). */
export function disposeObject(root) {
  const mats = new Set();
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
  });
  mats.forEach((m) => {
    if (m.map && m.map.userData && m.map.userData.owned) m.map.dispose();   // decal textures (the shared glow texture is not "owned")
    m.dispose();
  });
}

let glowTex = null;
/** Shared soft radial glow texture (never disposed; one per page). */
export function getGlowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

/** Underglow: a soft additive light pool on the road under the vehicle. */
export function createUnderglow(hex, width, length) {
  const mat = new THREE.MeshBasicMaterial({
    map: getGlowTexture(), color: hex, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2), mat);
  m.position.y = 0.06;
  m.renderOrder = 3;
  m.name = 'underglow';
  return m;
}

export function makePaintMaterial(hex, finish) {
  const p = finish.m;
  const mat = new THREE.MeshPhysicalMaterial({
    color: hex, metalness: p.metalness, roughness: p.roughness, clearcoat: p.clearcoat, clearcoatRoughness: p.clearcoatRoughness,
    envMapIntensity: 1.1,
  });
  if (p.sheen) { mat.sheen = 1; mat.sheenRoughness = 0.3; mat.sheenColor = new THREE.Color(0xbfd8ff); }
  return mat;
}
