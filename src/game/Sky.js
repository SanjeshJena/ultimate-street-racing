import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(-0.55, 0.16, -0.82).normalize();
export const FOG_COLOR = 0xb2704f;

/**
 * Gradient sky dome (follows the camera). Also used to bake the reflection environment.
 * Colours/sun/stars are uniforms so the time-of-day presets (Part 2) can change them without rebuilding.
 * Defaults reproduce the Part 1 dusk sky exactly.
 */
export function createSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      sunDir: { value: SUN_DIR.clone() },
      cHorizon: { value: new THREE.Color(0.93, 0.50, 0.26) }, cMid: { value: new THREE.Color(0.42, 0.30, 0.47) }, cZenith: { value: new THREE.Color(0.045, 0.075, 0.19) },
      cSun: { value: new THREE.Color(1.0, 0.62, 0.28) }, stars: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // always at the far plane
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 sunDir, cHorizon, cMid, cZenith, cSun; uniform float stars;
      float hash(vec3 p){ p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(cHorizon, cMid, smoothstep(0.0, 0.28, h));
        col = mix(col, cZenith, smoothstep(0.12, 0.85, h));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        col += cSun * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.55 + pow(s, 4.0) * 0.22);
        vec3 sp = floor(d * 180.0);
        float star = step(0.9975, hash(sp)) * smoothstep(0.3, 0.8, h);
        col += vec3(star) * 0.6 * stars;
        if (d.y < 0.0) col = mix(cHorizon * 0.62, vec3(0.1, 0.08, 0.08) * (0.3 + cHorizon * 0.7), clamp(-d.y * 3.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return mesh;
}

/** Apply a resolved time-of-day preset (see maps/lighting.js) to a sky mesh. */
export function applySky(sky, L) {
  const u = sky.material.uniforms;
  u.cHorizon.value.setHex(L.skyHorizon); u.cMid.value.setHex(L.skyMid); u.cZenith.value.setHex(L.skyZenith); u.cSun.value.setHex(L.sunColor);
  u.sunDir.value.set(L.sunDir[0], L.sunDir[1], L.sunDir[2]).normalize();
  u.stars.value = L.stars;
}
