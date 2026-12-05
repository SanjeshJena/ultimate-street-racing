import * as THREE from 'three';
import { getVehicle } from '../game/vehicles.js';
import { createVehicleModel } from '../game/VehicleFactory.js';
import { isValidOption } from '../game/parts.js';
import { DEFAULT_CONFIG } from '../game/parts.js';
import { RemoteTrack, ClockSync, ErrorSmoother, rowToSnap } from './interpolation.js';
import { RemoteBodies } from './RemoteBodies.js';
import { halfOf } from '../game/Vehicle.js';
import { gridPose } from '../maps/raceMath.js';

/** Other players' cars: models built from the shared catalogue (same code as your own car), smoothed with snapshot interpolation. */
export class RemoteCars {
  /** `physics` = { RAPIER, world } to make the cars solid (you can bump into them), or null for look-only cars. */
  constructor(scene, physics = null) {
    this.scene = scene; this.group = new THREE.Group(); scene.add(this.group);
    this.cars = new Map(); this.clock = new ClockSync(); this.lastServerT = 0;
    this.delay = 110;                                                  // current render delay in ms; follows clock.recommendedDelay() slowly
    this.bodies = physics ? new RemoteBodies(physics.RAPIER, physics.world, { onError: (e) => console.warn('remote car collisions switched off', e) }) : null;
  }
  /** Fixed physics step hook (before world.step). */
  physicsStep() { this.bodies?.step(); }

  /** Customization received from the network is validated again here; anything unknown falls back to the default. */
  static safeConfig(vehicleId, cfg) {
    const def = getVehicle(vehicleId), out = { ...DEFAULT_CONFIG };
    for (const [k, v] of Object.entries(cfg || {})) {
      if (typeof v !== 'string') continue;
      if (k === 'paint' ? /^#[0-9a-f]{6}$/i.test(v) : isValidOption(k, v)) out[k] = v;
    }
    if (!out.paint) out.paint = def.defaultPaint;
    return out;
  }

  add(id, name, vehicle, path, slot) {
    this.remove(id);
    const def = getVehicle(vehicle?.id);
    let model;
    try { model = createVehicleModel(def, RemoteCars.safeConfig(def.id, vehicle?.config)); }
    catch (e) { console.warn('remote car model failed, using defaults', e); model = createVehicleModel(def, RemoteCars.safeConfig(def.id, {})); }
    model.setHeadlights?.(true);
    const root = new THREE.Group(); root.add(model.group);
    const tag = makeNameTag(name);
    tag.position.set(0, def.type === 'bike' ? 2.4 : 2.3, 0);
    root.add(tag);
    const g = gridPose(path, slot);
    root.position.set(g.x, 0, g.z); root.rotation.y = g.yaw;
    this.group.add(root);
    this.cars.set(id, { id, name, def, model, root, tag, track: new RemoteTrack(), smooth: new ErrorSmoother(), wheelAngle: 0, connected: true, bike: def.type === 'bike' });
    this.bodies?.add(id, halfOf(def), g);
  }

  remove(id) {
    const c = this.cars.get(id); if (!c) return;
    this.group.remove(c.root);
    c.model.dispose?.(); c.tag.material.map?.dispose(); c.tag.material.dispose();
    this.bodies?.remove(id);
    this.cars.delete(id);
  }
  clear() { for (const id of [...this.cars.keys()]) this.remove(id); this.clock = new ClockSync(); this.delay = 110; }
  setConnected(id, on) { const c = this.cars.get(id); if (c) { c.connected = on; c.tag.material.opacity = on ? 1 : 0.45; } }

  /** snapshot message from the server: { t, p: [[id, x, y, z, yaw, vx, vz, st, f], ...] } */
  applySnapshot(msg, localNowMs) {
    this.clock.update(msg.t, localNowMs);
    for (const row of msg.p) this.cars.get(row[0])?.track.push(rowToSnap(msg.t, row));
  }

  update(dt, localNowMs, camera) {
    const st = this.clock.serverTime(localNowMs);
    // the render delay adapts to the measured network jitter, but changes by at most 5 % of real time so playback never visibly speeds up or slows down
    const want = this.clock.recommendedDelay(), maxStep = Math.max(0, dt) * 1000 * 0.05;
    this.delay += Math.max(-maxStep, Math.min(maxStep, want - this.delay));
    for (const c of this.cars.values()) {
      const o = st === null ? { valid: false } : c.track.sample(st - this.delay);
      if (o.valid) {
        const p = c.smooth.apply(o.x, o.z, o.vx, o.vz, dt);
        c.root.position.set(p.x, o.y, p.z); c.root.rotation.y = o.yaw;
        this.bodies?.setTarget(c.id, { x: p.x, z: p.z, yaw: o.yaw, vx: o.vx, vz: o.vz });
        const steer = Math.max(-0.6, Math.min(0.6, o.st));
        for (const w of c.model.steerWheels) w.steer.rotation.y = steer;
        c.wheelAngle += (Math.hypot(o.vx, o.vz) * dt) / (c.def.style?.wheelR || 0.34);
        for (const w of Object.values(c.model.wheels)) w.spin.rotation.x = (w.side > 0 ? -1 : 1) * c.wheelAngle;
        c.model.setBrake?.((o.f & 1) !== 0);
        if (c.bike) c.model.body.rotation.z = Math.max(-0.6, Math.min(0.6, -steer * 0.9 * Math.min(1, o.speed / 25)));
      }
      const d = camera ? camera.position.distanceTo(c.root.position) : 0;     // fade names with distance so they never clutter the view
      c.tag.visible = d < 140;
    }
  }
}

function makeNameTag(name) {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 64;
  const g = canvas.getContext('2d');
  g.font = '700 30px "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.strokeText(name, 128, 34);
  g.fillStyle = '#ffffff'; g.fillText(name, 128, 34);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  sprite.scale.set(4, 1, 1); sprite.renderOrder = 10;
  return sprite;
}
