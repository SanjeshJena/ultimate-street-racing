/**
 * Track layout constants shared by the world builder and the physics colliders.
 * The road runs along -Z. It is a seamless endless loop: when the car passes
 * z = -length/2 it is moved forward by `length`, and the scenery is tiled so
 * the join is invisible.
 */
export const TRACK = {
  length: 1200,       // metres (must be a multiple of tile and lampSpacing)
  tile: 24,           // road texture tile length
  lanes: 3,
  laneWidth: 3.6,
  shoulder: 1.2,
  barrierThickness: 0.6,
  barrierHeight: 0.95,
  lampSpacing: 40,
  sidewalkWidth: 5,
};
TRACK.roadWidth = TRACK.lanes * TRACK.laneWidth;               // 10.8
TRACK.roadHalf = TRACK.roadWidth / 2;                          // 5.4
TRACK.paveWidth = TRACK.roadWidth + TRACK.shoulder * 2;        // 13.2
TRACK.barrierX = TRACK.roadHalf + TRACK.shoulder + TRACK.barrierThickness / 2; // centre line of barrier
TRACK.barrierInner = TRACK.barrierX - TRACK.barrierThickness / 2;
TRACK.sidewalkInner = TRACK.barrierX + TRACK.barrierThickness / 2;
TRACK.sidewalkOuter = TRACK.sidewalkInner + TRACK.sidewalkWidth;
TRACK.halfLength = TRACK.length / 2;

// Deterministic RNG so the city looks identical on every run.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Static Rapier colliders: ground + two barrier walls (and end-caps are unnecessary - the road wraps). */
export function createTrackColliders(RAPIER, world) {
  const L = TRACK.length;
  const ground = RAPIER.ColliderDesc.cuboid(300, 0.5, L).setTranslation(0, -0.5, 0).setFriction(0.0).setRestitution(0);
  world.createCollider(ground);
  for (const side of [-1, 1]) {
    const wall = RAPIER.ColliderDesc.cuboid(TRACK.barrierThickness / 2, 1.2, L)
      .setTranslation(side * TRACK.barrierX, 1.2, 0)
      .setFriction(0.0)
      .setRestitution(0.12);
    world.createCollider(wall);
  }
}
