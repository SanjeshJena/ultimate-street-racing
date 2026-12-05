import * as THREE from 'three';

const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
const dampAngle = (a, b, lambda, dt) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * (1 - Math.exp(-lambda * dt));
};
const smooth = (t) => t * t * (3 - 2 * t);

const ORBIT = {
  menu: { radius: 6.8, height: 1.7, offset: 1.7, fov: 48 },
  garage: { radius: 5.6, height: 1.45, offset: 1.5, fov: 46 },
  vehicles: { radius: 6.4, height: 1.55, offset: 2.0, fov: 46 },
  maps: { radius: 7.4, height: 1.9, offset: 0, fov: 50 },
};

/**
 * Third-person chase camera + showroom orbit camera, with smooth blending between them.
 * The chase position is derived analytically from the (already interpolated) car transform,
 * and only the heading/distance are low-pass filtered with frame-rate independent damping,
 * so there is no positional lag or jitter.
 */
export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.heading = 0;
    this.dist = 7;
    this.orbitAngle = 0.9;
    this.orbit = { ...ORBIT.menu };
    this.mode = 'menu';
    this.blend = 1;
    this.blendTime = 1.2;
    this.fromPos = new THREE.Vector3();
    this.fromLook = new THREE.Vector3();
    this.fromFov = 50;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.shake = 0;
    this._t1 = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this.fovKick = true;
    this.sizeScale = 1; // <1 for motorcycles: camera sits closer and lower
    this.portrait = false; // tall screens: keep the showroom car in the upper part (the menu is a bottom sheet there)
    this.boost = 0;     // nitro boost 0..1: widens the field of view, pulls the camera back and adds a little rumble
  }

  setMode(mode, { instant = false } = {}) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (instant) { this.blend = 1; return; }
    this.fromPos.copy(this.pos); this.fromLook.copy(this.look); this.fromFov = this.camera.fov;
    this.blend = 0;
  }

  /** Snap the chase heading to the car (used when a race starts). */
  snapHeading(yaw) { this.heading = yaw; }
  addShake(v) { this.shake = Math.min(1, this.shake + v); }

  update(dt, carPos, carYaw, speed) {
    const cam = this.camera;
    const desiredPos = this._t1, desiredLook = this.look;
    let desiredFov;
    if (this.mode === 'chase') {
      this.heading = dampAngle(this.heading, carYaw, 7, dt);
      const k = this.sizeScale;
      this.dist = damp(this.dist, (6.9 + Math.min(speed, 70) * 0.028 + this.boost * 0.9) * k, 3, dt);
      const hx = -Math.sin(this.heading), hz = -Math.cos(this.heading); // forward = (-sin, -cos)
      desiredPos.set(carPos.x - hx * this.dist, carPos.y + (2.05 + Math.min(speed, 70) * 0.004) * (0.55 + 0.45 * k), carPos.z - hz * this.dist);
      desiredLook.set(carPos.x + hx * 5.5 * k, carPos.y + 0.75 * (0.6 + 0.4 * k), carPos.z + hz * 5.5 * k);
      desiredFov = (this.fovKick ? 62 + Math.min(1, speed / 70) * 14 : 64) + (this.fovKick ? this.boost * 9 : 0);
    } else {
      const o = ORBIT[this.mode] || ORBIT.menu;
      const ks = this.sizeScale;
      this.orbit.radius = damp(this.orbit.radius, o.radius * ks, 3, dt);
      this.orbit.height = damp(this.orbit.height, o.height * (0.6 + 0.4 * ks), 3, dt);
      this.orbit.offset = damp(this.orbit.offset, o.offset * ks, 3, dt);
      this.orbit.fov = damp(this.orbit.fov, o.fov, 3, dt);
      this.orbitAngle += dt * 0.22;
      const a = this.orbitAngle;
      desiredPos.set(carPos.x + Math.sin(a) * this.orbit.radius, carPos.y + this.orbit.height, carPos.z + Math.cos(a) * this.orbit.radius);
      // shift the look target sideways so the car sits in the right-hand part of the screen (menus are on the left)
      this._right.set(Math.cos(a), 0, -Math.sin(a));
      const off = this.portrait ? 0 : this.orbit.offset;
      desiredLook.set(carPos.x - this._right.x * off, carPos.y + 0.55 - (this.portrait ? this.orbit.radius * 0.42 : 0), carPos.z - this._right.z * off);
      desiredFov = this.orbit.fov;
    }

    // narrow windows (4:3 tablets, portrait phones) get a wider vertical FOV so the road and the car stay in view; 16:9 and wider is unchanged
    const asp = cam.aspect || 1.78;
    if (asp < 1.5) desiredFov = Math.min(100, desiredFov * Math.pow(1.5 / asp, 0.55));

    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendTime);
      const k = smooth(this.blend);
      this.pos.lerpVectors(this.fromPos, desiredPos, k);
      this.look.lerpVectors(this.fromLook, desiredLook, k);
      cam.fov = this.fromFov + (desiredFov - this.fromFov) * k;
    } else {
      this.pos.copy(desiredPos);
      cam.fov = damp(cam.fov, desiredFov, 5, dt);
    }

    cam.position.copy(this.pos);
    if (this.boost > 0.05 && dt > 0) this.shake = Math.max(this.shake, this.boost * 0.07);
    if (this.shake > 0.001) {
      const s = this.shake * 0.18;
      cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; cam.position.z += (Math.random() - 0.5) * s;
      this.shake = damp(this.shake, 0, 7, dt);
    }
    if (cam.position.y < 0.45) cam.position.y = 0.45; // never below the road surface
    cam.lookAt(this.look);
    cam.updateProjectionMatrix();
  }
}
