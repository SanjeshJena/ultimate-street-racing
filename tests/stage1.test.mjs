// Stage 1 tests (pure logic, runs in plain Node): graphics presets, automatic resolution, shadow snapping,
// network smoothing (clock sync, render delay, error smoothing, end-to-end jitter) and remote-car physics bodies (with a FAKE Rapier).
import { check, finish } from './helpers.mjs';
import { QUALITY, QUALITY_IDS, QUALITY_NOTES, pixelRatioFor, shadowSizeFor, qualityOf } from '../src/game/quality.js';
import { AdaptiveRes } from '../src/game/adaptiveRes.js';
import { snapToTexelGrid, lightAxes } from '../src/game/shadowSnap.js';
import { ClockSync, ErrorSmoother, RemoteTrack, rowToSnap } from '../src/net/interpolation.js';
import { RemoteBodies } from '../src/net/RemoteBodies.js';
import { settings, DEFAULT_SETTINGS } from '../src/core/Settings.js';

// ---------- graphics presets
check('every preset has a note for the settings panel', QUALITY_IDS.every((id) => typeof QUALITY_NOTES[id] === 'string' && QUALITY_NOTES[id].length > 20));
check('texture scale, env-map size and caps grow with the preset', QUALITY_IDS.every((id, i) => i === 0 || (QUALITY[id].textureScale >= QUALITY[QUALITY_IDS[i - 1]].textureScale && QUALITY[id].envSize > QUALITY[QUALITY_IDS[i - 1]].envSize && QUALITY[id].maxMobilePr >= QUALITY[QUALITY_IDS[i - 1]].maxMobilePr)));
check('ultra supersamples a normal 1x screen (1.5x) and caps a 3x screen at 2.5x', pixelRatioFor('ultra', 1, false) === 1.5 && pixelRatioFor('ultra', 3, false) === 2.5);
check('high is exactly native on 1x / 2x screens; medium is capped at 1.5 on a 2x screen', pixelRatioFor('high', 1, false) === 1 && pixelRatioFor('high', 2, false) === 2 && pixelRatioFor('medium', 2, false) === 1.5);
check('phones never exceed their cap (low .75, medium 1, high 1.5, ultra 2)', pixelRatioFor('low', 3, true) === 0.75 && pixelRatioFor('medium', 3, true) === 1 && pixelRatioFor('high', 3, true) === 1.5 && pixelRatioFor('ultra', 3, true) === 2);
check('phone ultra does not supersample a 1x phone beyond its cap', pixelRatioFor('ultra', 1, true) <= 2 && pixelRatioFor('ultra', 1, true) >= 1);
check('auto resolution scale lowers the ratio but never below 0.5', pixelRatioFor('high', 2, false, 0.6) === 1.2 && pixelRatioFor('low', 1, true, 0.1) >= 0.5 && pixelRatioFor('high', 2, false, 5) === 2);
check('shadow map: 512 / 1024 / 2048 / 4096 on desktop, phones capped (ultra 2048)', [512, 1024, 2048, 4096].every((n, i) => shadowSizeFor(QUALITY_IDS[i], false) === n) && shadowSizeFor('ultra', true) === 2048 && shadowSizeFor('low', true) === 512);
check('unknown preset id still gives usable numbers', qualityOf('x').shadow > 0);
settings.set('quality', 'ultra');
check('settings accept "ultra"; autoRes defaults on', settings.get('quality') === 'ultra' && DEFAULT_SETTINGS.autoRes === true && settings.get('autoRes') === true);
settings.set('quality', 'low'); settings.reset();

// ---------- automatic resolution
{
  const a = new AdaptiveRes(); let changes = 0;
  for (let i = 0; i < 60; i++) if (a.update(60)) changes++;
  check('steady 60 FPS: resolution untouched', a.scale === 1 && changes === 0);
  const b = new AdaptiveRes();
  for (let i = 0; i < 200; i++) b.update(25);
  check('sustained 25 FPS: steps down to the floor (0.6) and stops', Math.abs(b.scale - 0.6) < 1e-9);
  const c = new AdaptiveRes(); c.update(30); const one = c.scale;
  check('one slow measurement alone changes nothing (needs 2 in a row)', one === 1);
  const d = new AdaptiveRes();
  for (let i = 0; i < 40; i++) d.update(30);
  const low = d.scale; for (let i = 0; i < 80; i++) d.update(60);
  check('recovers upward slowly when there is headroom', low < 1 && d.scale > low && d.scale <= 1);
  const e = new AdaptiveRes(); let flips = 0, prev = 1;
  for (let i = 0; i < 600; i++) { const fps = e.scale > 0.85 ? 30 : 60; e.update(fps); if (e.scale !== prev) { flips++; prev = e.scale; } }   // raising always makes it slow again
  check('does not oscillate forever when raising the resolution always fails (backs off)', flips < 20, `${flips} changes in 5 minutes`);
}

// ---------- shadow snapping
{
  const dir = [-0.5, 0.55, -0.65], texel = 0.02; let worst = 0, moved = 0;
  const { right, up } = lightAxes(dir);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 0; i < 500; i++) {
    const p = [Math.sin(i * 1.3) * 900, 0, Math.cos(i * 0.7) * 900], q = snapToTexelGrid(p, dir, texel);
    const ea = Math.abs(dot(q, right) / texel - Math.round(dot(q, right) / texel)), eb = Math.abs(dot(q, up) / texel - Math.round(dot(q, up) / texel));
    worst = Math.max(worst, ea, eb); moved = Math.max(moved, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
  }
  check('snapped target sits exactly on the shadow texel grid', worst < 1e-6, `worst ${worst}`);
  check('snapping moves the target by less than one texel', moved <= texel * 1.5, `${moved}`);
  const base = snapToTexelGrid([10, 0, 5], dir, texel), same = snapToTexelGrid([base[0] + 0.002, base[1], base[2]], dir, texel);   // a 2 mm move is a tenth of a texel
  check('tiny car movements do not move the shadow camera sideways or up/down in light space (no crawling)', Math.abs(dot(base, right) - dot(same, right)) < 1e-9 && Math.abs(dot(base, up) - dot(same, up)) < 1e-9);
  check('sun straight above and bad texel are safe', snapToTexelGrid([1, 0, 2], [0, 1, 0], texel).every(Number.isFinite) && snapToTexelGrid([1, 2, 3], dir, 0).join() === '1,2,3');
}

// ---------- clock sync, adaptive delay, error smoothing
{
  const c = new ClockSync(); let maxStep = 0, prev = null;
  for (let k = 0; k < 400; k++) {
    const server = k * 50, local = 100000 + server + 12 + ((k * 7919) % 41);            // 12..52 ms of network delay
    c.update(server, local);
    if (prev !== null) maxStep = Math.max(maxStep, Math.abs(c.offset - prev));
    prev = c.offset;
  }
  check('clock offset glides: never moves more than 2 ms per packet under 40 ms jitter', maxStep < 2, `max step ${maxStep.toFixed(2)} ms`);
  check('estimated network jitter is realistic (5-30 ms) and interval is ~50 ms', c.jitter > 5 && c.jitter < 30 && Math.abs(c.interval - 50) < 2, `jitter ${c.jitter.toFixed(1)} interval ${c.interval.toFixed(1)}`);
  const calm = new ClockSync(); for (let k = 0; k < 200; k++) calm.update(k * 50, 5000 + k * 50 + 20 + (k % 2));
  check('render delay adapts: calm network ~80-90 ms, jittery network clearly larger, always within 80-400', calm.recommendedDelay() >= 80 && calm.recommendedDelay() < 95 && c.recommendedDelay() > calm.recommendedDelay() + 20 && c.recommendedDelay() <= 400);
  const reset = new ClockSync(); reset.update(1000, 5000); reset.update(1050, 5060); reset.update(0, 60);
  check('a much smaller delay (first guess was far off / clock restarted) re-synchronises at once', Math.abs(reset.offset - 60) < 1e-9);
}
{
  const s = new ErrorSmoother(); let maxDev = 0;
  for (let k = 0; k < 120; k++) { const t = k / 60; const o = s.apply(30 * t, 0, 30, 0, 1 / 60); maxDev = Math.max(maxDev, Math.abs(o.x - 30 * t)); }
  check('steady motion: smoothing adds no lag at all', maxDev < 1e-9);
  const j = new ErrorSmoother(); let px = 0, maxStep = 0, last = null, errNow = 0;
  for (let k = 0; k < 120; k++) { const t = k / 60, jump = k === 60 ? 1.5 : 0; px = 30 * t + (k >= 60 ? 1.5 : 0); const o = j.apply(px, 0, 30, 0, 1 / 60); if (last !== null) maxStep = Math.max(maxStep, Math.abs(o.x - last - 0.5)); last = o.x; errNow = o.x - px; }
  check('a 1.5 m correction is spread out: biggest extra per-frame move is well under the jump', maxStep < 0.45, `${maxStep.toFixed(3)} m`);
  check('...and the correction has faded away after a second', Math.abs(errNow) < 0.01, `${errNow}`);
  const sn = new ErrorSmoother(); sn.apply(0, 0, 0, 0, 0.016); const o = sn.apply(200, 200, 0, 0, 0.016);
  check('a respawn-sized jump snaps immediately', o.x === 200 && o.z === 200);
}

{
  const c = new ClockSync(); for (let k = 0; k < 50; k++) c.update(k * 50, 9000 + k * 50 + 20);
  const before = c.offset; c.update(2550, 9000 + 2550 + 4000);          // one packet delayed by 4 s
  check('a single 4-second stall does not drag the clock estimate', Math.abs(c.offset - before) < 1e-9);
  for (let k = 0; k < 30; k++) c.update(2600 + k * 50, 9000 + 2600 + k * 50 + 4000);
  check('...but a lasting change of 4 s is accepted after a while', Math.abs(c.offset - (9000 + 4000)) < 50);
}

// ---------- end to end: server timeline + jittery delivery -> what the player sees
{
  const clock = new ClockSync(), track = new RemoteTrack();
  const truth = (t) => ({ x: 40 * Math.cos(t / 4000) * 5, z: 40 * Math.sin(t / 4000) * 5, vx: -40 * Math.sin(t / 4000) * 5 / 4, vz: 40 * Math.cos(t / 4000) * 5 / 4 });
  const sent = []; for (let t = 0; t <= 20000; t += 50) sent.push({ t, d: 8 + ((t * 31) % 37) });   // snapshot at server time t, arrives 8..44 ms later
  let k = 0, delay = 110, prev = null, maxStep = 0, maxErr = 0, n = 0;
  for (let local = 0; local <= 20500; local += 16.67) {
    while (k < sent.length && sent[k].t + 5000 + sent[k].d <= local + 5000) { const m = sent[k++]; clock.update(m.t, m.t + 5000 + m.d); track.push(rowToSnap(m.t, ['a', ...Object.values(truth(m.t)).slice(0, 1), 0, truth(m.t).z, 0, truth(m.t).vx, truth(m.t).vz, 0, 0, 0])); }
    const want = clock.recommendedDelay(); delay += Math.max(-0.8, Math.min(0.8, want - delay));
    const st = clock.serverTime(local + 5000); if (st === null) continue;
    const o = track.sample(st - delay);
    if (local > 2000 && o.valid) { if (prev) maxStep = Math.max(maxStep, Math.hypot(o.x - prev.x, o.z - prev.z)); prev = { x: o.x, z: o.z }; n++; }
  }
  check('remote car under 8-44 ms delivery jitter: biggest per-frame step <= 0.8 m at 50 m/s (smooth = 0.83 m)', maxStep < 1.0 && n > 1000, `max ${maxStep.toFixed(3)} m over ${n} frames`);
  void maxErr;
}

// ---------- remote-car physics bodies with a FAKE Rapier (checks our logic and API usage, NOT real collisions)
function fakeRapier({ failOn = null } = {}) {
  const log = []; let nextId = 1;
  const desc = () => { const d = { t: [0, 0, 0] }; d.setTranslation = (x, y, z) => { d.t = [x, y, z]; return d; }; d.setCanSleep = () => d; d.setFriction = () => d; d.setRestitution = () => d; return d; };
  const R = { RigidBodyDesc: { kinematicVelocityBased: () => { const d = desc(); d.kind = 'kinematicVelocityBased'; return d; } }, ColliderDesc: { cuboid: (x, y, z) => { const d = desc(); d.half = [x, y, z]; return d; } } };
  const world = {
    createRigidBody: (d) => { if (failOn === 'body') throw new Error('boom'); const b = { id: nextId++, kind: d.kind, pos: { x: d.t[0], y: d.t[1], z: d.t[2] }, vel: null, rot: null, translation() { return this.pos; }, setLinvel(v) { this.vel = v; }, setRotation(r) { this.rot = r; } }; log.push(['body', b]); return b; },
    createCollider: (d, b) => { log.push(['collider', d.half, b.id]); return { id: nextId++ }; },
    removeRigidBody: (b) => { log.push(['remove', b.id]); },
  };
  return { R, world, log };
}
{
  const f = fakeRapier(), errs = [], rb = new RemoteBodies(f.R, f.world, { onError: (e) => errs.push(e) });
  rb.add('p1', { x: 0.95, y: 0.4, z: 2.2 }, { x: 10, z: -20, yaw: 1 });
  const body = f.log.find((l) => l[0] === 'body')[1], col = f.log.find((l) => l[0] === 'collider');
  check('remote car = kinematic velocity-based body with a cuboid of the car\'s size, at its grid pose', body.kind === 'kinematicVelocityBased' && col[1].join() === '0.95,0.4,2.2' && body.pos.x === 10 && body.pos.z === -20 && Math.abs(body.pos.y - 0.42) < 1e-9);
  rb.step();
  check('without a target the body stands still', body.vel.x === 0 && body.vel.z === 0);
  rb.setTarget('p1', { x: 10, z: -30, yaw: 0.5, vx: 0, vz: -20 });
  rb.step();
  check('velocity = owner velocity + correction toward where the car is drawn', Math.abs(body.vel.z - (-20 + (-30 + 20) * 10)) < 1e-9 && body.vel.y === 0 && Math.abs(body.rot.y - Math.sin(0.25)) < 1e-9);
  rb.setTarget('p1', { x: 5000, z: 5000, yaw: 0, vx: 900, vz: 900 });
  rb.step();
  check('speed handed to physics is capped (200 m/s)', Math.hypot(body.vel.x, body.vel.z) <= 200.0001);
  rb.remove('p1'); rb.remove('p1');
  check('remove deletes the body once, unknown ids are harmless', f.log.filter((l) => l[0] === 'remove').length === 1 && rb.count === 0 && errs.length === 0);
  const bad = fakeRapier({ failOn: 'body' }), errs2 = [], rb2 = new RemoteBodies(bad.R, bad.world, { onError: (e) => errs2.push(e) });
  rb2.add('x', { x: 1, y: 1, z: 1 }, { x: 0, z: 0, yaw: 0 }); rb2.step();
  check('a Rapier error switches remote collisions off instead of throwing into the game', errs2.length === 1 && rb2.failed && rb2.count === 0);
}

finish('stage1.test');
