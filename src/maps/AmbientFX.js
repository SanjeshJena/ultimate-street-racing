import * as THREE from 'three';

/** GPU-animated particles (dust, snow, pollen, ash, sparks) that wrap around the camera: no per-particle CPU work. */
export class AmbientFX {
  constructor(cfg) {
    const n = cfg.count, seed = new Float32Array(n * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    this.cfg = cfg;
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: cfg.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...cfg.box) }, uVel: { value: new THREE.Vector3(...cfg.vel) },
        uSize: { value: cfg.size }, uScale: { value: 600 }, uColor: { value: new THREE.Color(cfg.color) }, uAlpha: { value: cfg.alpha }, uLight: { value: 1 }, uSway: { value: cfg.sway ?? 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed; uniform float uTime, uSize, uScale, uSway; uniform vec3 uCenter, uBox, uVel; varying float vA;
        void main() {
          vec3 p = aSeed * uBox + uVel * uTime + vec3(sin(uTime * 0.7 + aSeed.x * 40.0), 0.0, cos(uTime * 0.6 + aSeed.z * 40.0)) * uSway;
          vec3 rel = mod(p - uCenter + uBox * 0.5, uBox) - uBox * 0.5;
          vec3 w = uCenter + rel; w.y = mod(p.y, uBox.y);
          vec4 mv = viewMatrix * vec4(w, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(uSize * uScale / max(0.5, -mv.z), 1.0, 64.0);
          vA = smoothstep(0.0, 6.0, -mv.z) * (1.0 - smoothstep(0.35, 0.5, length(rel.xz / uBox.xz)));
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uAlpha, uLight; varying float vA;
        void main() { vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
          gl_FragColor = vec4(uColor * uLight, uAlpha * vA * (1.0 - d * 2.0)); }`,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.t = 0;
  }
  setLight(k) { this.material.uniforms.uLight.value = k; }
  update(dt, center, fovDeg, viewH) {
    this.t += dt;
    const u = this.material.uniforms;
    u.uTime.value = this.t; u.uCenter.value.copy(center);
    u.uScale.value = (viewH * 0.5) / Math.tan((fovDeg * Math.PI) / 360);
  }
}
