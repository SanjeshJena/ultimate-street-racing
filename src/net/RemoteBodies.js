// Physics bodies for the OTHER players' cars, so you can actually bump into them.
// Pure logic with the Rapier module injected (no three.js, no DOM): Node tests drive it with a fake Rapier.
//
// Each remote car is a kinematic body. Every physics step it is given a velocity that carries it toward where its owner's car is
// drawn right now (the interpolated pose) - the owner's machine stays authoritative about its own car, so nobody can be
// pushed through a wall by someone else's lag. Your own car (a normal dynamic body) bounces off it.
// Any Rapier error switches collisions off for the rest of the race instead of breaking the game.
const MAX_SPEED = 200;

export class RemoteBodies {
  constructor(RAPIER, world, { gain = 10, onError = () => {} } = {}) {
    this.RAPIER = RAPIER; this.world = world; this.gain = gain; this.onError = onError;
    this.items = new Map();            // id -> { body, collider, target }
    this.failed = false;
  }
  get count() { return this.items.size; }

  #guard(fn) {
    if (this.failed) return;
    try { fn(); } catch (e) { this.failed = true; this.onError(e); this.clear(); }
  }

  /** half = {x,y,z} half extents of the car's collider; pose = {x,z,yaw} where it starts. */
  add(id, half, pose) {
    this.remove(id);
    this.#guard(() => {
      const R = this.RAPIER;
      const body = this.world.createRigidBody(R.RigidBodyDesc.kinematicVelocityBased().setTranslation(pose.x, half.y + 0.02, pose.z).setCanSleep(false));
      body.setRotation({ x: 0, y: Math.sin(pose.yaw / 2), z: 0, w: Math.cos(pose.yaw / 2) }, true);
      const collider = this.world.createCollider(R.ColliderDesc.cuboid(half.x, half.y, half.z).setFriction(0).setRestitution(0.1), body);
      this.items.set(id, { body, collider, target: null });
    });
  }

  remove(id) {
    const it = this.items.get(id); if (!it) return;
    this.items.delete(id);
    try { this.world.removeRigidBody(it.body); } catch { /* world already gone */ }
  }
  clear() { for (const id of [...this.items.keys()]) this.remove(id); }

  /** Where the owner's car is right now: {x, z, yaw, vx, vz}. */
  setTarget(id, t) { const it = this.items.get(id); if (it) it.target = t; }

  /** Call once per fixed physics step, BEFORE world.step(). */
  step() {
    this.#guard(() => {
      for (const it of this.items.values()) {
        const t = it.target;
        if (!t) { it.body.setLinvel({ x: 0, y: 0, z: 0 }, true); continue; }
        const p = it.body.translation();
        let vx = t.vx + (t.x - p.x) * this.gain, vz = t.vz + (t.z - p.z) * this.gain;
        const sp = Math.hypot(vx, vz);
        if (sp > MAX_SPEED) { vx *= MAX_SPEED / sp; vz *= MAX_SPEED / sp; }
        it.body.setLinvel({ x: vx, y: 0, z: vz }, true);
        it.body.setRotation({ x: 0, y: Math.sin(t.yaw / 2), z: 0, w: Math.cos(t.yaw / 2) }, true);
      }
    });
  }
}
