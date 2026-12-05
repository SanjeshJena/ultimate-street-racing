import * as THREE from 'three';

/**
 * One wheel. Hierarchy: steer (Y rotation) > flip (mirrors detail outward) > spin (X rotation).
 * radius/width in metres. style: classic | mesh | blade | disc. mats: { tire, rim, dark }.
 * Dimensions are scaled from the original 0.34 m car wheel so "classic" at 0.34 is unchanged.
 */
export function makeWheel(side, radius, width, style, mats) {
  const s = radius / 0.34;
  const steer = new THREE.Group();
  const flip = new THREE.Group();
  const spin = new THREE.Group();
  steer.add(flip); flip.add(spin);
  if (side < 0) flip.rotation.y = Math.PI;
  const cyl = (r, w, mat, seg = 24) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, seg), mat);
    m.rotation.z = Math.PI / 2;
    return m;
  };
  spin.add(cyl(radius, width, mats.tire, 28));
  spin.add(cyl(0.235 * s, width + 0.005, mats.rim));
  if (style === 'disc') {
    spin.add(cyl(0.225 * s, width + 0.015, mats.rim, 28));
    spin.add(cyl(0.07 * s, width + 0.02, mats.dark, 14));
  } else {
    spin.add(cyl(0.16 * s, width + 0.015, mats.dark, 20));
    const n = style === 'mesh' ? 12 : style === 'blade' ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.x = (i * Math.PI * 2) / n;
      const dims = style === 'mesh' ? [0.02, 0.44 * s, 0.025] : style === 'blade' ? [0.03, 0.43 * s, 0.11] : [0.04, 0.44 * s, 0.07];
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(...dims), mats.rim);
      spoke.position.x = width * 0.37;
      if (style === 'blade') spoke.rotation.y = 0.5;
      pivot.add(spoke);
      spin.add(pivot);
    }
    spin.add(cyl(0.1 * s, width + 0.02, mats.rim, 14));
  }
  return { steer, spin, side };
}

export function wheelMaterials(rimColor) {
  return {
    tire: new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.95 }),
    rim: new THREE.MeshStandardMaterial({ color: rimColor.hex, metalness: rimColor.metal, roughness: 0.28 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.7, metalness: 0.2 }),
  };
}
