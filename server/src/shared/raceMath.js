// AUTO-GENERATED COPY of the frontend file. Do not edit here: change the original and run "npm run sync:shared".
// Pure race maths shared by the browser (src/net) and the multiplayer server (server/src/shared copy).
// No three.js, no DOM: grid positions, respawn poses and the progress score used for the live leaderboard.

export const GRID_FIRST_ROW = 22;   // metres before the start line for the first row (same as the single-player start)
export const GRID_ROW_GAP = 9;      // metres between rows
export const GRID_LATERAL = 2.4;    // metres left / right of the road centre (road half-width is 5.4 m)

/** Starting-grid pose for a slot (0-7): two cars per row, rows behind the start line. */
export function gridPose(path, slot) {
  const row = Math.floor(slot / 2), side = slot % 2 === 0 ? -1 : 1;
  const i = path.indexAt(path.length - (GRID_FIRST_ROW + row * GRID_ROW_GAP));
  return {
    x: path.x[i] + path.rightX(i) * side * GRID_LATERAL,
    z: path.z[i] + path.rightZ(i) * side * GRID_LATERAL,
    yaw: path.yawAt(i), i, s: path.s[i],
  };
}

/** Pose on the road centre at arc length s. */
export function roadPose(path, s) {
  const i = path.indexAt(s);
  return { x: path.x[i], z: path.z[i], yaw: path.yawAt(i), i, s: path.s[i] };
}

/**
 * Where a player is put back on the road: at the last checkpoint they passed, just after the start line on later laps,
 * or on their grid slot if they have not passed anything yet.
 */
export function respawnPose(path, cpS, { next, lap }, slot) {
  if (next > 0) return roadPose(path, cpS[next - 1]);
  if (lap > 1) return roadPose(path, 4);
  return gridPose(path, slot);
}

/**
 * A single number that grows as a player makes progress (laps, then checkpoints, then distance inside the section).
 * Used for ordering the live leaderboard; `tracker` is a LapTracker.
 */
export function progressScore(tracker, cpS, length) {
  const markers = [0, ...cpS, length];
  const next = tracker.next;
  let s = tracker.s;
  if (next === 0 && s > length / 2) s -= length;          // still behind the start line on the grid
  const a = markers[next], b = markers[next + 1];
  const frac = Math.max(0, Math.min(1, (s - a) / (b - a || 1)));
  const perLap = cpS.length + 1;
  return (tracker.finished ? tracker.laps * perLap : (tracker.lap - 1) * perLap + next + frac);
}

/** Order standings: finished first (by time), then everyone still racing by progress, then DNF / disqualified. */
export function sortStandings(rows) {
  const rank = (r) => (r.status === 'finished' ? 0 : r.status === 'racing' ? 1 : 2);
  return [...rows].sort((p, q) => {
    const a = rank(p), b = rank(q);
    if (a !== b) return a - b;
    if (a === 0) return p.time - q.time;
    return q.progress - p.progress || (p.slot ?? 0) - (q.slot ?? 0);
  });
}
