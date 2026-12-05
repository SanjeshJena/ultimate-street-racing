// One Race per room. The SERVER owns the clock, the lap/checkpoint logic and the results:
// clients only report where their car is; progress is derived here from those positions and checked for plausibility.
import { getMap, getPath, checkpointS } from './shared/mapData.js';
import { LapTracker } from './shared/trackPath.js';
import { gridPose, respawnPose, progressScore, sortStandings } from './shared/raceMath.js';

const MIN_RESPAWN_GAP_MS = 2500;

export class Race {
  /**
   * @param room    the room (players Map, settings)
   * @param config  server config
   * @param emit    (event, payload, {volatile}) => void   broadcasts to everyone in the room
   * @param onEnd   (results) => void                       called once when the race is over
   * @param onPhase (phase) => void                         called when the room status changes (countdown -> racing)
   */
  constructor({ room, config, emit, onEnd = () => {}, onPhase = () => {}, now = Date.now }) {
    this.room = room; this.config = config; this.emit = emit; this.onEnd = onEnd; this.onPhase = onPhase; this.now = now;
    const { map, time, laps } = room.settings;
    this.map = getMap(map); this.time = time; this.laps = laps;
    this.path = getPath(this.map);
    this.cpS = checkpointS(this.map, this.path);
    this.raceId = Math.random().toString(36).slice(2, 10);
    this.phase = 'idle';            // idle | countdown | racing | finished
    this.startAt = 0; this.endedAt = 0;
    this.entries = new Map();       // playerId -> entry
    this.timers = new Set();
    this.firstFinishAt = 0;
    this.minTimeMs = Math.ceil(((this.path.length * this.laps) / config.maxSpeed) * 1000); // nobody can be faster than this
  }

  // ------------------------------------------------------------------ lifecycle
  start() {
    let slot = 0;
    for (const p of this.room.players.values()) {
      const g = gridPose(this.path, slot);
      const tracker = new LapTracker(this.path.length, this.cpS, this.laps);
      tracker.reset(g.s);
      this.entries.set(p.id, {
        id: p.id, name: p.name, vehicle: p.vehicle, slot: slot++, tracker, progI: g.i,
        status: 'racing',               // racing | finished | dnf | dq | left
        time: 0, place: 0, violations: 0, epoch: 0,
        pos: { x: g.x, z: g.z }, state: null, lastStateAt: this.now(), lastSeq: -1, dirty: false, lastRespawnAt: 0, connected: p.connected,
        clockOff: null, lastCt: 0, sampleAt: 0, pending: [],    // per-car timeline: when each state was really sampled
      });
    }
    this.phase = 'countdown';
    this.room.status = 'countdown';
    this.startAt = this.now() + this.config.countdownMs;
    this.emit('race:start', {
      raceId: this.raceId, map: this.map.id, time: this.time, laps: this.laps, startsIn: this.config.countdownMs,
      checkpoints: this.cpS.length, grid: Object.fromEntries([...this.entries.values()].map((e) => [e.id, e.slot])),
    });
    this.#timeout(() => this.#go(), this.config.countdownMs);
  }

  #go() {
    if (this.phase !== 'countdown') return;
    this.phase = 'racing';
    this.room.status = 'racing';
    this.emit('race:go', { raceId: this.raceId, elapsed: 0 });
    this.onPhase('racing');
    this.#interval(() => this.#broadcastSnapshot(), this.config.snapshotMs);
    this.#interval(() => this.#broadcastBoard(), this.config.boardMs);
    this.#timeout(() => this.finish('timeout'), this.config.maxRaceMs);
  }

  elapsed() { return this.phase === 'racing' ? Math.max(0, this.now() - this.startAt) : this.phase === 'finished' ? Math.max(0, this.endedAt - this.startAt) : 0; }

  stop() {
    for (const t of this.timers) { clearTimeout(t); clearInterval(t); }
    this.timers.clear();
    if (this.phase !== 'finished') this.phase = 'finished';
  }

  #timeout(fn, ms) { const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms); t.unref?.(); this.timers.add(t); return t; }
  #interval(fn, ms) { const t = setInterval(fn, ms); t.unref?.(); this.timers.add(t); return t; }

  // ------------------------------------------------------------------ player input
  /** A validated position update. Returns false when it was ignored. */
  handleState(playerId, s) {
    const e = this.entries.get(playerId);
    if (!e || (this.phase !== 'countdown' && this.phase !== 'racing')) return false;
    if (e.status !== 'racing' && e.status !== 'finished') return false;
    if (s.ep < e.epoch) return false;                              // sent before the last respawn
    if (s.seq <= e.lastSeq && s.ep === e.epoch && e.lastSeq >= 0) return false; // old / duplicate packet
    const t = this.now();
    const dt = Math.min(5, Math.max(0.02, (t - e.lastStateAt) / 1000));
    const jump = Math.hypot(s.x - e.pos.x, s.z - e.pos.z);
    if (jump > 6 + this.config.maxSpeed * dt) {                    // impossible movement: ignore it, and eventually disqualify
      e.violations++;
      if (e.violations >= this.config.maxViolations && e.status === 'racing') this.#disqualify(e, 'impossible movement');
      return false;
    }
    e.pos = { x: s.x, z: s.z }; e.state = s; e.lastStateAt = t; e.lastSeq = s.seq; e.dirty = true;
    e.sampleAt = this.#sampleTime(e, s, t);
    e.pending.push({ s, at: e.sampleAt });                          // every accepted state is forwarded (not just the newest) so bunched-up packets lose no samples
    if (e.pending.length > 5) e.pending.shift();
    if (this.phase === 'racing' && e.status === 'racing') this.#progress(e, t);
    return true;
  }

  /**
   * The time (server clock) at which the car was really in the state it just reported. Network delay varies from packet to
   * packet; the client's own timestamp (`ct`) does not, so the timeline is rebuilt as ct + a slowly-moving offset. Everybody
   * who draws this car then sees evenly spaced samples, which is what makes remote cars look smooth. Clients that send no `ct`
   * (older versions) fall back to the arrival time.
   */
  #sampleTime(e, s, t) {
    let at = t;
    if (s.ct !== null && s.ct !== undefined) {
      const o = t - s.ct;
      if (e.clockOff === null || s.ct < e.lastCt - 1000 || Math.abs(o - e.clockOff) > 2000) e.clockOff = o;   // first packet, page reloaded, or a big clock change
      else { const d = o - e.clockOff; e.clockOff += d * (d < 0 ? 0.05 : 0.005); }
      e.lastCt = s.ct;
      at = s.ct + e.clockOff;                                         // may be a few ms ahead of the arrival time when one packet was late; that is fine, only spacing matters
    }
    return Math.max(at, e.sampleAt + 1);                            // strictly increasing per car
  }

  #progress(e, t) {
    const near = this.path.nearestLocal(e.pos.x, e.pos.z, e.progI, 30);
    if (near.d > 60) return;                                       // far away from the road: no progress
    e.progI = near.i;
    for (const ev of e.tracker.update(near.s)) {
      if (ev.type === 'checkpoint') this.emit('race:event', { type: 'checkpoint', id: e.id, index: ev.index, of: ev.of });
      else if (ev.type === 'lap') this.emit('race:event', { type: 'lap', id: e.id, lap: ev.lap, of: this.laps });
      else if (ev.type === 'finish') this.#finishPlayer(e, t);
    }
  }

  #finishPlayer(e, t) {
    const time = t - this.startAt;
    if (time < this.minTimeMs) { this.#disqualify(e, 'impossible time'); return; }
    e.status = 'finished'; e.time = time;
    e.place = [...this.entries.values()].filter((x) => x.status === 'finished').length;
    this.emit('race:event', { type: 'finish', id: e.id, place: e.place, time });
    if (!this.firstFinishAt) {
      this.firstFinishAt = t;
      this.#timeout(() => this.finish('timeout-after-first'), this.config.finishTimeoutMs);
    }
    this.#checkEnd();
  }

  #disqualify(e, why) {
    e.status = 'dq';
    this.emit('race:event', { type: 'dq', id: e.id, reason: why });
    this.#checkEnd();
  }

  /** Server-chosen respawn (R key): the last checkpoint passed. Returns the pose or null if not allowed yet. */
  respawn(playerId) {
    const e = this.entries.get(playerId);
    if (!e || this.phase !== 'racing' || e.status !== 'racing') return null;
    const t = this.now();
    if (t - e.lastRespawnAt < MIN_RESPAWN_GAP_MS) return null;
    const pose = respawnPose(this.path, this.cpS, e.tracker, e.slot);
    e.lastRespawnAt = t; e.epoch++; e.lastSeq = -1;
    e.pos = { x: pose.x, z: pose.z }; e.progI = pose.i; e.tracker.s = pose.s; e.lastStateAt = t;
    return { x: pose.x, z: pose.z, yaw: pose.yaw, epoch: e.epoch };
  }

  // ------------------------------------------------------------------ connection changes
  playerDisconnected(playerId) { const e = this.entries.get(playerId); if (e) e.connected = false; }
  playerReconnected(playerId) { const e = this.entries.get(playerId); if (e) e.connected = true; }
  /** Left for good (clicked leave, kicked, or the reconnect grace ran out). */
  playerGone(playerId, status = 'left') {
    const e = this.entries.get(playerId);
    if (!e || this.phase === 'finished') return;
    if (e.status === 'racing') { e.status = status; e.connected = false; this.emit('race:event', { type: 'left', id: e.id }); }
    this.#checkEnd();
  }

  // ------------------------------------------------------------------ standings / broadcasts
  standings() {
    const rows = [...this.entries.values()].map((e) => ({
      id: e.id, name: e.name, slot: e.slot, status: e.status, time: e.time,
      progress: progressScore(e.tracker, this.cpS, this.path.length), lap: Math.min(this.laps, e.tracker.lap), cp: e.tracker.next, connected: e.connected,
    }));
    return sortStandings(rows).map((r, i) => ({ ...r, pos: i + 1 }));
  }

  #broadcastBoard() {
    this.emit('race:board', {
      elapsed: this.elapsed(), laps: this.laps, checkpoints: this.cpS.length,
      rows: this.standings().map((r) => ({ id: r.id, pos: r.pos, lap: r.lap, cp: r.cp, st: r.status, time: r.status === 'finished' ? r.time : 0, conn: r.connected, pr: Math.round(r.progress * 1000) / 1000 })),
    }, { volatile: true });
  }

  #broadcastSnapshot() {
    const p = [], nowMs = this.now();
    for (const e of this.entries.values()) {
      if (!e.pending.length) continue;
      e.dirty = false;
      for (const { s, at } of e.pending) {
        const age = Math.round(Math.max(-200, Math.min(2000, nowMs - at)) * 10) / 10;   // ms between sampling and this broadcast
        p.push([e.id, s.x, s.y, s.z, s.yaw, s.vx, s.vz, s.st, s.f, age]);
      }
      e.pending.length = 0;
    }
    if (p.length) this.emit('race:snap', { t: this.elapsed(), p }, { volatile: true });
  }

  #checkEnd() {
    if (this.phase !== 'racing') return;
    const open = [...this.entries.values()].some((e) => e.status === 'racing');
    if (!open) this.finish('complete');
  }

  /** Close the race: anyone still racing is DNF. Sends the official results. */
  finish(reason) {
    if (this.phase === 'finished') return null;
    if (this.phase === 'racing') for (const e of this.entries.values()) if (e.status === 'racing') e.status = 'dnf';
    this.endedAt = this.now();
    const results = this.standings().map((r) => ({ id: r.id, name: r.name, pos: r.pos, status: r.status, time: r.status === 'finished' ? r.time : 0, lap: r.lap }));
    this.stop();
    this.phase = 'finished';
    this.room.status = 'finished';
    this.room.results = { raceId: this.raceId, reason, results };
    this.emit('race:finished', this.room.results);
    this.onEnd(this.room.results);
    return this.room.results;
  }
}
