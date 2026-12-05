// Rapier colliders for a map: one big ground slab and chained cuboid barrier walls on both sides of the road.
import { TRACK } from '../game/track.js';

/** Creates the colliders and returns their handles so a later map switch can remove exactly these. */
export function createMapColliders(RAPIER, world, path) {
  const handles = [];
  const b = path.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const hx = (b.maxX - b.minX) / 2 + 160, hz = (b.maxZ - b.minZ) / 2 + 160;
  handles.push(world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 0.5, hz).setTranslation(cx, -0.5, cz).setFriction(0).setRestitution(0)));
  const half = path.ds * 1.0 + 0.35;
  for (let i = 0; i < path.count; i += 2) {
    const yaw = Math.atan2(path.tx[i], path.tz[i]), q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    for (const side of [-1, 1]) {
      const x = path.x[i] + path.rightX(i) * side * TRACK.barrierX, z = path.z[i] + path.rightZ(i) * side * TRACK.barrierX;
      handles.push(world.createCollider(
        RAPIER.ColliderDesc.cuboid(TRACK.barrierThickness / 2, 1.2, half).setTranslation(x, 1.2, z).setRotation(q).setFriction(0).setRestitution(0.12)));
    }
  }
  return handles;
}
export function removeMapColliders(world, handles) {
  for (const h of handles) world.removeCollider(h, false);
  handles.length = 0;
  world.updateSceneQueries?.();
}
