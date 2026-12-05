import { profile } from '../core/Profile.js';
import { MultiplayerScreen, formatTime, ordinal, STATUS_TEXT } from '../ui/MultiplayerScreen.js';
import { NetClient } from './NetClient.js';
import { RemoteCars } from './RemoteCars.js';
import { getServerUrl, NOT_CONFIGURED_MESSAGE, REMOTE_COLLISIONS } from './config.js';
import { getPath } from '../maps/mapData.js';

const SEND_INTERVAL = 1 / 20;           // position updates sent per second while racing (20)
const CODE_RE = /^[A-Za-z0-9]{6}$/;

/**
 * Glue between the game (Game.js), the network (NetClient) and the multiplayer menus.
 * The server owns rooms, timing and results; this class only reports where MY car is and draws everybody else.
 */
export class MultiplayerController {
  constructor(game, ui) {
    this.game = game; this.ui = ui;
    this.url = getServerUrl();
    this.net = null; this.remote = null;
    this.room = null; this.myId = null; this.names = new Map();
    this.active = false;                // a multiplayer race is running (countdown / racing)
    this.inRoom = false;
    this.seq = 0; this.epoch = 0; this.sendAcc = 0;
    this.board = null; this.boardAt = 0; this.laps = 3;
    this.preloadKey = ''; this.preloadTimer = 0;
    this.screen = new MultiplayerScreen(document.getElementById('screen-mp-root'), {
      back: () => this.#toMenu(), vehicles: () => this.toVehicles('vehicles'), garage: () => this.toVehicles('garage'),
      create: (n) => this.#create(n), join: (c, n) => this.#join(c, n), leave: () => this.leave(), ready: (r) => this.#act(() => this.net.setReady(r)),
      start: () => this.#act(() => this.net.startRace()), kick: (id) => this.#act(() => this.net.kick(id)),
      settings: (s) => this.#act(() => this.net.setSettings(s)), lobby: () => this.#act(() => this.net.backToLobby()),
      copy: (c) => this.#copy(c), share: (c) => navigator.share?.({ title: 'Ultimate Street Racing', text: `Join my race! Room code: ${c}`, url: location.origin + location.pathname }).catch(() => {}),
    });
    this.hud = { box: document.getElementById('mp-hud'), list: document.getElementById('mp-board'), conn: document.getElementById('mp-conn'), count: document.getElementById('mp-count') };
  }

  // ---------------------------------------------------------------- opening / closing
  async open() {
    this.game.setScreen('mp');
    this.#ensureNet();
    this.screen.setStatus(this.net.status);
    this.#home();
    if (!this.url) { this.screen.setError(NOT_CONFIGURED_MESSAGE); return; }
    const sess = this.net.session;
    if (sess && !this.inRoom) {                                       // page reloaded / app restarted while in a room
      this.screen.showMessage('Reconnecting…', 'Getting you back into your room.');
      try { await this.net.connect(); const r = await this.net.tryRejoin(); if (!r) this.#home(); }
      catch (e) { this.#home(); this.screen.setError(e.message); }
    }
  }

  #ensureNet() {
    if (this.net) return;
    this.net = new NetClient({ url: this.url });
    this.remote = new RemoteCars(this.game.scene, REMOTE_COLLISIONS ? this.game.physicsHandle() : null);
    const n = this.net;
    n.on('status', ({ status }) => { this.screen.setStatus(status, n.rtt); this.#hudConn(status); });
    n.on('rtt', (rtt) => { this.screen.setStatus(n.status, rtt); this.#hudConn(n.status); });
    n.on('room:update', (room) => this.#onRoom(room));
    n.on('room:kicked', () => { this.ui.toast('The host removed you from the room.', 4000); this.#cleanup(); this.game.mpExit('mp'); this.#home(); });
    n.on('race:start', (info) => this.#beginRace(info));
    n.on('race:snap', (m) => this.remote.applySnapshot(m, performance.now()));
    n.on('race:go', () => this.game.mpGo());                           // the server's GO: never start later than the server's clock says
    n.on('race:board', (b) => this.#onBoard(b));
    n.on('race:event', (e) => this.#onEvent(e));
    n.on('race:finished', (r) => this.#onFinished(r));
    n.on('rejoined', (r) => this.#onRejoined(r));
    n.on('session-lost', () => { this.ui.toast('Your room is no longer available.', 4000); this.#cleanup(); if (this.active) this.game.mpExit('mp'); this.#home(); });
  }

  #home() {
    this.inRoom = false;
    this.screen.setError('');
    this.screen.showHome({ name: profile.name, vehicleId: profile.selected, paint: profile.config(profile.selected).paint, configured: !!this.url });
  }
  #toMenu() { if (this.inRoom) { this.leave(); return; } this.net?.disconnect(); this.game.setScreen('menu'); }

  async leave() {
    const wasRacing = this.active;
    this.screen.setBusy(true);
    await this.net?.leaveRoom();
    this.#cleanup();
    if (wasRacing) this.game.mpExit('mp');
    else this.game.mpResetCar();
    this.game.setScreen('mp');
    this.#home();
  }
  /** Used by the pause menu ("Leave race"). */
  async leaveRace() { await this.leave(); }

  #cleanup() {
    this.inRoom = false; this.room = null; this.myId = null; this.active = false; this.board = null;
    this.remote?.clear(); this.#hudShow(false);
    this.net?.clearSession();
    this.game.mpResetCar();
  }

  // ---------------------------------------------------------------- menu actions
  #vehicle() { const id = profile.selected; return { id, config: profile.config(id) }; }
  async #guard(fn) {
    this.screen.setError(''); this.screen.setBusy(true);
    try { return await fn(); }
    catch (e) { this.screen.setError(e.message || 'Something went wrong.'); return null; }
    finally { this.screen.setBusy(false); }
  }
  #act(fn) { return this.#guard(fn); }

  async #create(name) {
    const n = (name || '').trim().slice(0, 16) || profile.name;
    profile.rename(n);
    const r = await this.#guard(async () => { await this.net.connect(); return this.net.createRoom(n, this.#vehicle()); });
    if (r) this.#enter(r);
  }
  async #join(code, name) {
    const c = (code || '').replace(/[\s-]/g, '');
    if (!CODE_RE.test(c)) { this.screen.setError('Enter the 6-character room code (letters and digits).'); return; }
    const n = (name || '').trim().slice(0, 16) || profile.name;
    profile.rename(n);
    const r = await this.#guard(async () => { await this.net.connect(); return this.net.joinRoom(c, n, this.#vehicle()); });
    if (r) this.#enter(r);
  }
  #enter(res) {
    this.inRoom = true; this.myId = res.playerId; this.room = res.room;
    this.#showLobby();
    this.#preload(res.room.settings);
  }
  #paintOf = (p) => /^#[0-9a-f]{6}$/i.test(p.vehicle?.config?.paint || '') ? p.vehicle.config.paint : '#8d97a9';
  #showLobby() { if (this.room) this.screen.showRoom(this.room, this.myId, this.#paintOf); }

  /** Coming back from the garage / vehicle screens: tell the room about the (possibly new) vehicle. */
  toVehicles(which) { this.game.mpOpenSubScreen(which); }
  returnToLobby() {
    this.game.setScreen('mp');
    if (this.inRoom) { this.#act(() => this.net.setVehicle(this.#vehicle())); this.#showLobby(); } else this.#home();
  }

  async #copy(code) {
    try { await navigator.clipboard.writeText(code); this.ui.toast('Room code copied'); }
    catch { this.ui.toast(`Room code: ${code}`, 5000); }
  }

  // ---------------------------------------------------------------- server events
  #onRoom(room) {
    this.room = room;
    if (!this.inRoom) return;
    if (this.active) {                                                // during a race: only connection flags matter
      for (const p of room.players) this.remote.setConnected(p.id, p.connected);
      for (const id of [...this.remote.cars.keys()]) if (!room.players.some((p) => p.id === id)) this.remote.remove(id);
      return;
    }
    if (this.game.state === 'mp') {
      if (room.status === 'lobby') { this.#showLobby(); this.#preload(room.settings); this.game.mpResetCar(); }
    }
  }

  /** Load the selected map in the background so the race starts without a delay. */
  #preload(s) {
    const key = `${s.map}/${s.time}`;
    if (key === this.preloadKey) return;
    this.preloadKey = key;
    clearTimeout(this.preloadTimer);
    this.preloadTimer = setTimeout(() => this.game.mpPreload(s.map, s.time), 250);
  }

  async #beginRace(info, resume = false) {
    if (!this.room || !this.inRoom) return;
    this.active = true; this.board = null; this.seq = 0; this.sendAcc = 0; this.laps = info.laps;
    this.names = new Map(this.room.players.map((p) => [p.id, p.name]));
    this.remote.clear();
    const path = getPath(info.map);
    for (const p of this.room.players) if (p.id !== this.myId) this.remote.add(p.id, p.name, p.vehicle, path, info.grid[p.id] ?? 0);
    this.#hudShow(true); this.#renderBoard(null);
    const t0 = performance.now();
    await this.game.mpBeginRace({ map: info.map, time: info.time, laps: info.laps, slot: info.grid[this.myId] ?? 0, getRemainingMs: () => Math.max(0, (info.startsIn ?? 0) - (performance.now() - t0)) });
    if (resume) await this.#resumePose();
  }

  async #resumePose() {
    try { const r = await this.net.respawn(); this.epoch = r.pose.epoch; this.game.mpPose(r.pose); }
    catch { this.ui.toast('Press R to put your car back on the track.', 4000); }
  }

  #onRejoined(res) {
    this.inRoom = true; this.myId = res.playerId; this.room = res.room;
    this.net.saveSession(res);
    if (res.race && (res.race.phase === 'racing' || res.race.phase === 'countdown')) {
      if (res.race.me) this.epoch = res.race.me.epoch;
      this.ui.toast('Reconnected', 1800);
      if (!this.active) this.#beginRace({ map: res.race.map, time: res.race.time, laps: res.race.laps, grid: res.race.grid, startsIn: 0 }, true);
      return;
    }
    if (res.results && res.room.status === 'finished') { this.game.mpExit('mp'); this.screen.showResults(res.results, res.room, this.myId); return; }
    this.game.setScreen('mp'); this.#showLobby();
  }

  #onBoard(b) {
    this.board = b; this.boardAt = performance.now();
    this.#renderBoard(b);
    const me = b.rows.find((r) => r.id === this.myId);
    if (me) this.game.mpSetLap(me.st === 'finished' ? `Finished · ${ordinal(me.pos)}` : `Lap ${me.lap}/${b.laps} · CP ${me.cp}/${b.checkpoints} · P${me.pos}/${b.rows.length}`);
  }
  /** Race clock in seconds from the server (smoothly extrapolated between leaderboard messages), or null before the first one. */
  raceSeconds() { return this.board ? (this.board.elapsed + (performance.now() - this.boardAt)) / 1000 : null; }

  #onEvent(e) {
    const mine = e.id === this.myId, who = this.names.get(e.id) || 'A driver';
    if (e.type === 'checkpoint' && mine) { this.ui.toast(`Checkpoint ${e.index}/${e.of}`, 1200); this.game.audio.beep(700, 0.12); }
    else if (e.type === 'lap' && mine) { this.ui.toast(`Lap ${e.lap} complete`, 2400); this.game.audio.beep(880, 0.25); }
    else if (e.type === 'finish') { this.ui.toast(mine ? `You finished ${ordinal(e.place)}! ${formatTime(e.time)}` : `${who} finished ${ordinal(e.place)}`, mine ? 6000 : 3000); if (mine) this.game.audio.beep(1000, 0.5); }
    else if (e.type === 'dq') this.ui.toast(mine ? 'You were disqualified (impossible movement).' : `${who} was disqualified`, 5000);
    else if (e.type === 'left' && !mine) this.ui.toast(`${who} left the race`, 2500);
  }

  #onFinished(res) {
    this.active = false;
    this.game.mpExit('mp');
    this.#hudShow(false);
    this.screen.showResults(res, this.room, this.myId);
  }

  // ---------------------------------------------------------------- per frame
  frame(dt) {
    if (this.remote) this.remote.update(dt, performance.now(), this.game.camera);
    if (!this.active || !this.net?.connected) return;
    const st = this.game.state;
    if (st !== 'racing' && st !== 'countdown') return;
    this.sendAcc += dt;
    if (this.sendAcc < SEND_INTERVAL) return;
    this.sendAcc = 0;
    this.net.sendState({ ...this.game.mpState(), seq: ++this.seq, ep: this.epoch, ct: Math.round(performance.now() * 10) / 10 });   // ct = when this state was sampled (client clock): lets the server rebuild a jitter-free timeline
  }

  async requestRespawn() {
    try { const r = await this.net.respawn(); this.epoch = r.pose.epoch; this.game.mpPose(r.pose); this.ui.toast('Back on the track', 1200); }
    catch (e) { this.ui.toast(e.code === 'BAD_STATE' ? 'Respawn not available yet' : e.message, 1500); }
  }

  // ---------------------------------------------------------------- HUD (leaderboard, connection, player count)
  #hudShow(on) { if (this.hud.box) this.hud.box.hidden = !on; const b = document.querySelector('#screen-pause [data-action="menu"]'); if (b) b.textContent = on ? 'Leave race' : 'Main menu'; }
  #hudConn(status) {
    if (!this.hud.conn) return;
    this.hud.conn.dataset.state = status;
    this.hud.conn.textContent = status === 'connected' ? (this.net.rtt ? `${this.net.rtt} ms` : 'Online') : STATUS_TEXT[status] || status;
  }
  #renderBoard(b) {
    const list = this.hud.list; if (!list) return;
    list.replaceChildren();
    const rows = b ? b.rows : [...this.names.keys()].map((id, i) => ({ id, pos: i + 1, st: 'racing', conn: true, time: 0 }));
    for (const r of rows) {
      const li = document.createElement('li');
      if (r.id === this.myId) li.className = 'me';
      if (!r.conn) li.classList.add('off');
      const pos = document.createElement('span'); pos.className = 'pos'; pos.textContent = String(r.pos);
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = (this.names.get(r.id) || '?') + (r.conn ? '' : ' (offline)');
      const tm = document.createElement('span'); tm.className = 'tm';
      tm.textContent = r.st === 'finished' ? formatTime(r.time) : r.st === 'racing' ? (b ? `L${r.lap}` : '') : r.st === 'dq' ? 'DQ' : 'DNF';
      li.append(pos, nm, tm); list.append(li);
    }
    if (this.hud.count) this.hud.count.textContent = `${rows.filter((r) => r.st === 'racing' || r.st === 'finished').length}/${rows.length} players`;
  }
}
