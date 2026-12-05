import * as THREE from 'three';
import { profile } from '../core/Profile.js';
import { settings } from '../core/Settings.js';
import { Input } from '../core/Input.js';
import { AudioEngine } from '../core/Audio.js';
import { getVehicle } from './vehicles.js';
import { Vehicle, FIXED_DT } from './Vehicle.js';
import { createVehicleModel } from './VehicleFactory.js';
import { createSky, applySky, FOG_COLOR } from './Sky.js';
import { MapWorld } from '../maps/MapWorld.js';
import { createMapColliders, removeMapColliders } from '../maps/mapPhysics.js';
import { resolveLighting } from '../maps/lighting.js';
import { getMap } from '../maps/mapData.js';
import { LapTracker } from '../maps/trackPath.js';
import { loadMapPrefs, saveMapPrefs } from '../core/MapPrefs.js';
import { ChaseCamera } from './ChaseCamera.js';
import { ParticleSystem } from './Effects.js';
import { TouchControls } from '../ui/TouchControls.js';
import { qualityOf, pixelRatioFor, shadowSizeFor, detectDevice } from './quality.js';
import { AdaptiveRes } from './adaptiveRes.js';
import { snapToTexelGrid } from './shadowSnap.js';
import { setTextureScale } from '../maps/mapTextures.js';
import { gridPose } from '../maps/raceMath.js';
import { MultiplayerController } from '../net/MultiplayerController.js';

// The physics engine (with its embedded WebAssembly, ~4.3 MB) is loaded on demand in init() as its own chunk, so the game's
// own code downloads and parses first. Assigned once in init(); everything else in this file uses it after that.
let RAPIER = null;

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const ZERO_INPUT = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };

/**
 * States: loading | menu | garage | vehicles | maps | countdown | racing | paused
 */
export class Game {
  constructor(ui) {
    this.ui = ui;
    this.state = 'loading';
    this.prevState = 'racing';
    this.input = new Input();
    this.audio = new AudioEngine();
    this.acc = 0;
    this.last = 0;
    this.raceTime = 0;
    this.countdown = 0;
    this.countdownShown = -1;
    this.fpsFrames = 0; this.fpsTime = 0;
    this.smokeAcc = 0;
    this.tmpPos = new THREE.Vector3();
    this.tilt = { roll: 0, pitch: 0 };
    this.map = null; this.mapColliders = []; this.light = null; this.tracker = null; this.loadingMap = false;
    this.sunDir = new THREE.Vector3(-0.5, 0.55, -0.65).normalize();
    this.headlightMul = 1;
    this.lapStart = 0; this.progI = 0;
    this.mpActive = false; this.mpPauseOpen = false; this.mp = null; // Part 4: online multiplayer
    this.adaptive = new AdaptiveRes(); this.resScale = 1; this.mapQ = '';   // Stage 1: automatic resolution scaling; quality the current map was built with
  }

  // =====================================================================
  async init() {
    const ui = this.ui;
    ui.setLoading(0.05, 'Creating renderer…');
    await nextFrame();
    try {
      // phones with a dense screen (dpr >= 2) look fine without MSAA and save a lot of GPU time
      this.device = detectDevice();
      const aa = !(this.device.mobile && (window.devicePixelRatio || 1) >= 2);
      this.renderer = new THREE.WebGLRenderer({ antialias: aa, powerPreference: 'high-performance' });
    } catch (err) {
      throw new Error('WebGL is not available. ' + (err?.message || ''));
    }
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.95;
    r.shadowMap.enabled = true;
    document.getElementById('viewport').appendChild(r.domElement);
    r.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      ui.showError('The graphics context was lost.', 'This can happen if the GPU driver resets. Reload the page to continue.');
    });

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(FOG_COLOR, 90, 700);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.2, 1200);
    this.chase = new ChaseCamera(this.camera);

    ui.setLoading(0.15, 'Starting physics engine…');
    await nextFrame();
    RAPIER = (await import('@dimforge/rapier3d-compat')).default;
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_DT;

    ui.setLoading(0.35, 'Painting the sky…');
    await nextFrame();
    this.sky = createSky();
    this.scene.add(this.sky);
    this.pmrem = new THREE.PMREMGenerator(r);

    this.hemi = new THREE.HemisphereLight(0x8d86b8, 0x3b2a20, 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffb070, 2.6);
    const sc = this.sun.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 160;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    this.sun.castShadow = true;
    this.scene.add(this.sun, this.sun.target);

    ui.setLoading(0.5, 'Building the map…');
    await nextFrame();
    this.prefs = loadMapPrefs();
    ui.mapScreen.set(this.prefs.map, this.prefs.time);
    await this.#loadMap(this.prefs.map, this.prefs.time);

    ui.setLoading(0.8, 'Preparing your car…');
    await nextFrame();
    this.carGroup = new THREE.Group();
    this.scene.add(this.carGroup);
    this.vehicle = new Vehicle(RAPIER, this.world, profile.effectiveStats(profile.selected));
    this.vehicle.loop = false;
    this.#toStart();
    this.#addHeadlights();
    this.#setCarModel(profile.selected);

    this.particles = new ParticleSystem(240);
    this.scene.add(this.particles.points);

    this.#bindUI();
    this.mp = new MultiplayerController(this, ui);
    this.input.onEscape = () => this.#escape();
    this.input.onReset = () => this.#resetCar();
    this.touch = new TouchControls(this.input, { onPause: () => this.#pause(true), onReset: () => this.#resetCar() });
    let rz = 0;
    const onResize = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => this.#resize()); };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => { onResize(); setTimeout(onResize, 250); setTimeout(onResize, 700); }); // iOS reports the new size late
    window.visualViewport?.addEventListener('resize', onResize);
    window.addEventListener('blur', () => { if (this.state === 'racing' || this.state === 'countdown') this.#pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && (this.state === 'racing' || this.state === 'countdown')) this.#pause(); });
    settings.onChange(() => this.#applyQuality());
    this.#applyQuality();
    this.#resize();

    this.chase.update(0.016, this.vehicle.pos, 0, 0);
    this.setScreen('menu', true);
    ui.setLoading(1, 'Ready');
    await nextFrame();
    // render a frame before revealing the menu
    this.last = performance.now();
    requestAnimationFrame(this.#frame);
    await nextFrame();
    ui.hideLoading();
  }

  // =====================================================================
  #bindUI() {
    const ui = this.ui;
    ui.on('play', () => this.setScreen('maps'))
      .on('mp-open', () => this.mp.open())
      .on('map-play', () => this.startRace())
      .on('map-changed', (map, time) => this.#selectionChanged(map, time))
      .on('garage', () => { this.#syncSelected(); this.setScreen('garage'); })
      .on('vehicles', () => this.setScreen('vehicles'))
      .on('settings', () => ui.showSettings(true))
      .on('settings-close', () => ui.showSettings(false))
      .on('back', () => this.#leaveSubScreen())
      .on('resume', () => this.#resume())
      .on('menu', () => this.#exitToMenu())
      .on('reload', () => location.reload())
      .on('fullscreen', () => this.#toggleFullscreen())
      .on('rename', () => {
        const n = window.prompt('Driver name (max 16 characters)', profile.name);
        if (n !== null) profile.rename(n);
      })
      .on('model-refresh', () => this.#syncSelected())   // customization / upgrade / garage vehicle change
      .on('vehicle-preview', (id) => this.#setCarModel(id))
      .on('vehicle-action', () => this.#vehicleAction());
  }

  setScreen(name, instant = false) {
    this.state = name;
    this.ui.showScreen(name);
    this.ui.showHUD(false);
    this.chase.setMode(name, { instant });
    this.input.enabled = false;
    this.input.clear();
    this.touch?.setRaceActive(false);
  }

  // =====================================================================
  // Part 2: maps, time of day, lap tracking
  // =====================================================================
  /** Reset the vehicle onto the start grid of the current map (always a valid spot on the road). */
  #toStart() {
    const sp = this.map.startPose, v = this.vehicle;
    v.reset(sp.x, sp.z, sp.yaw);
    this.world.step();
    v.reset(sp.x, sp.z, sp.yaw);
    this.progI = sp.i;
    this.tracker.reset(sp.s);
    this.lapStart = 0;
    this.#lapHud();
  }

  #lapHud() {
    const t = this.tracker, n = this.map.checkpoints.length;
    this.ui.setLap(t.finished ? 'Finished' : `Lap ${t.lap}/${t.laps} · CP ${t.next}/${n}`);
    const el = document.getElementById('h-map'); if (el && el.textContent !== this.map.map.name) el.textContent = this.map.map.name;
  }

  #trackProgress() {
    const p = this.map.path, pos = this.vehicle.pos;
    const near = p.nearestLocal(pos.x, pos.z, this.progI, 30);
    this.progI = near.i;
    for (const ev of this.tracker.update(near.s)) {
      if (ev.type === 'checkpoint') { this.ui.toast(`Checkpoint ${ev.index}/${ev.of}`, 1400); this.audio.beep(700, 0.12); }
      else if (ev.type === 'lap') { const lt = this.raceTime - this.lapStart; this.lapStart = this.raceTime; this.ui.toast(`Lap ${ev.lap} complete: ${lt.toFixed(1)} s`, 3200); this.audio.beep(880, 0.25); }
      else if (ev.type === 'finish') { this.ui.toast(`Race finished! Total time ${this.raceTime.toFixed(1)} s. Keep driving or open the menu.`, 6000); this.audio.beep(1000, 0.5); }
      this.#lapHud();
    }
  }

  #selectionChanged(map, time) {
    this.prefs = { map, time }; saveMapPrefs(this.prefs);
    clearTimeout(this.selTimer);
    this.selTimer = setTimeout(() => this.#ensureSelection(), 160); // live 3D preview behind the menu (debounced)
  }

  async #ensureSelection() {
    const { map, time } = this.prefs;
    if (this.loadingMap) { await this.loadingMap; }
    if (this.map.id !== map || this.light?.timeId !== time || this.#mapStale()) await this.#loadMap(map, time, this.map.id === map && this.#mapStale());
  }

  /** Textures are generated when a map is built, so a quality change that alters them rebuilds the map (menus only; never mid-race). */
  #mapQualityKey() { const q = qualityOf(settings.get('quality')); return `${q.textureScale}/${Math.min(q.anisotropy, this.renderer.capabilities.getMaxAnisotropy())}`; }
  #mapStale() { return !!this.map && this.mapQ !== this.#mapQualityKey(); }

  /** Switch to a map (disposing the previous one completely) and apply a time of day. */
  #loadMap(id, timeId, force = false) {
    const run = async () => {
      if (this.map && this.map.id === id && !force) { this.#applyTime(timeId); return; }
      const first = !this.map;
      if (!first) { this.ui.setLoading(0.3, 'Loading ' + getMap(id).name + '…'); this.ui.showLoading(); await nextFrame(); await nextFrame(); }
      if (this.map) {
        removeMapColliders(this.world, this.mapColliders);
        this.scene.remove(this.map.group);
        this.map.dispose();
        this.map = null;
      }
      const q = qualityOf(settings.get('quality'));
      setTextureScale(q.textureScale);                      // sharper procedural textures on higher presets
      const m = new MapWorld(id, { aniso: Math.min(q.anisotropy, this.renderer.capabilities.getMaxAnisotropy()) });
      this.mapQ = this.#mapQualityKey();
      this.scene.add(m.group);
      this.mapColliders = createMapColliders(RAPIER, this.world, m.path);
      this.map = m;
      this.tracker = new LapTracker(m.path.length, m.checkpoints, m.map.laps);
      this.#applyTime(timeId);
      if (this.vehicle) { this.#toStart(); this.particles?.clear(); this.chase.snapHeading(m.startPose.yaw); this.chase.update(0.016, this.vehicle.pos, m.startPose.yaw, 0); }
      if (!first) { this.ui.hideLoading(); }
    };
    this.loadingMap = run().finally(() => { this.loadingMap = null; });
    return this.loadingMap;
  }

  /** Sky, fog, light colours, exposure, environment reflections, lamps/windows and headlights for a time preset. */
  #applyTime(timeId) {
    const L = resolveLighting(this.map.id, timeId);
    this.light = L;
    const sc = this.scene;
    sc.fog.color.setHex(L.fogColor); sc.fog.near = L.fogNear; sc.fog.far = L.fogFar;
    applySky(this.sky, L);
    this.hemi.color.setHex(L.hemiSky); this.hemi.groundColor.setHex(L.hemiGround); this.hemi.intensity = L.hemiIntensity;
    this.sun.color.setHex(L.sunColor); this.sun.intensity = L.sunIntensity;
    this.sunDir.set(L.sunDir[0], Math.max(0.4, L.sunDir[1]), L.sunDir[2]).normalize();
    this.renderer.toneMappingExposure = L.exposure;
    // reflections: re-bake the sky into the environment map (only when the preset changes)
    const skyScene = new THREE.Scene(), tmp = createSky(); applySky(tmp, L); skyScene.add(tmp);
    const old = this.envMap;
    this.envMap = this.pmrem.fromScene(skyScene, 0, 0.1, 1000, { size: qualityOf(settings.get('quality')).envSize });   // sharper reflections on higher presets
    sc.environment = this.envMap.texture; sc.environmentIntensity = L.envIntensity;
    old?.dispose(); tmp.geometry.dispose(); tmp.material.dispose();
    this.map.setTime(L);
    this.headlightMul = L.headlight;
    if (this.model) this.#placeHeadlights(getVehicle(this.model.defId));
    this.sun.castShadow = settings.get('shadows') && L.shadow !== false;
  }

  #leaveSubScreen() {
    if (this.model.defId !== profile.selected) this.#setCarModel(profile.selected);
    if (this.mp?.inRoom && !this.mpActive) { this.mp.returnToLobby(); return; }   // came here from the multiplayer lobby
    this.setScreen('menu');
  }

  #vehicleAction() {
    const id = this.ui.previewId;
    if (!profile.owns(id)) {
      const res = profile.buy(id);
      if (!res.ok) { this.ui.toast(res.reason); this.ui.refreshVehicles(); return; }
      this.ui.toast(`${getVehicle(id).name} purchased and selected.`);
    } else profile.select(id);
    this.#syncSelected();
    this.ui.refreshVehicles();
    this.ui.refreshMenuCar();
  }

  // ---------------------------------------------------------------------
  /** Make physics + model + camera match the profile's selected vehicle (stats include its upgrades). */
  #syncSelected() {
    const id = profile.selected;
    this.vehicle.setDef(profile.effectiveStats(id));
    this.#toStart();
    this.#setCarModel(id);
  }

  /** (Re)build the 3D model of any catalogue vehicle using its saved customization. Also used for shop previews. */
  #setCarModel(id) {
    const def = getVehicle(id);
    if (this.model) {
      this.carGroup.remove(this.model.group);
      this.model.dispose();
    }
    this.model = createVehicleModel(def, profile.config(id));
    this.carGroup.add(this.model.group);
    this.model.setHeadlights(true);
    this.chase.sizeScale = def.camScale;
    this.#placeHeadlights(def);
    this.tilt.roll = this.tilt.pitch = 0;
  }

  #placeHeadlights(def) {
    const bike = def.type === 'bike';
    this.headlights.forEach((spot, i) => {
      const sx = i === 0 ? -1 : 1;
      const x = bike ? sx * 0.06 : sx * 0.65;
      spot.position.set(x, bike ? 0.95 : 0.75, bike ? -def.wheelbase / 2 - 0.2 : -2.0);
      spot.target.position.set(x, 0.1, -40);
      spot.intensity = (bike ? 420 : 700) * this.headlightMul;
    });
  }

  #addHeadlights() {
    this.headlights = [];
    for (const sx of [-1, 1]) {
      const spot = new THREE.SpotLight(0xfff1dc, 700, 90, 0.5, 0.55, 1.5);
      this.carGroup.add(spot, spot.target);
      this.headlights.push(spot);
    }
  }

  // ---------------------------------------------------------------------
  async startRace() {
    this.audio.unlock();
    if (this.model.defId !== profile.selected) this.#setCarModel(profile.selected);
    this.vehicle.setDef(profile.effectiveStats(profile.selected));
    this.ui.setLoading(0.2, 'Loading ' + getMap(this.ui.mapScreen.map).name + '…');
    await this.#ensureSelection();
    this.#toStart();
    this.particles.clear();
    this.acc = 0;
    this.raceTime = 0;
    this.state = 'countdown';
    this.countdown = 3;
    this.countdownShown = -1;
    this.ui.showScreen('none');
    this.ui.showSettings(false);
    this.ui.showHUD(true);
    this.chase.snapHeading(this.map.startPose.yaw);
    this.chase.setMode('chase');
    this.input.enabled = true;
    this.input.clear();
    this.audio.setRunning(true);
    this.touch.setRaceActive(true);
    this.#checkOrientation();
  }

  #escape() {
    if (this.ui.settingsOpen) { this.ui.showSettings(false); return; }
    if (this.mpActive) { if (this.mpPauseOpen) this.#resume(); else this.#pause(true); return; }
    if (this.state === 'racing' || this.state === 'countdown') this.#pause();
    else if (this.state === 'paused') this.#resume();
    else if (this.state === 'garage' || this.state === 'vehicles' || this.state === 'maps') this.#leaveSubScreen();
  }

  #pause(explicit = false) {
    if (this.mpActive) {   // online: the race clock cannot be stopped. Only an explicit pause opens the menu, and the car coasts.
      if (explicit && !this.mpPauseOpen) { this.mpPauseOpen = true; this.input.clear(); this.input.enabled = false; this.touch?.setRaceActive(false); this.ui.showPause(true); }
      return;
    }
    if (this.state !== 'racing' && this.state !== 'countdown') return;
    this.prevState = this.state;
    this.state = 'paused';
    this.input.clear();
    this.audio.setRunning(false);
    this.ui.showPause(true);
  }

  #resume() {
    if (this.mpActive) {
      if (!this.mpPauseOpen) return;
      this.mpPauseOpen = false; this.ui.showSettings(false); this.ui.showPause(false);
      this.input.clear(); this.input.enabled = true; this.touch?.setRaceActive(true);
      return;
    }
    if (this.state !== 'paused') return;
    this.ui.showSettings(false);
    this.ui.showPause(false);
    this.state = this.prevState;
    this.acc = 0;
    this.input.clear();
    this.audio.setRunning(true);
  }

  #exitToMenu() {
    if (this.mpActive) { this.mp.leaveRace(); return; }   // online: "Leave race" (no single-player rewards)
    const dist = this.vehicle.distance;
    const coins = Math.floor(dist / 50), xp = Math.floor(dist / 10);
    this.ui.showPause(false);
    this.ui.showSettings(false);
    this.ui.clearCountdown();
    this.audio.setRunning(false);
    this.#toStart();
    this.particles.clear();
    this.setScreen('menu');
    if (coins > 0 || xp > 0) {
      const res = profile.addRewards({ coins, xp });
      this.ui.toast(`Run complete: ${(dist / 1000).toFixed(2)} km driven. +${coins} coins, +${xp} XP${res.leveledUp ? ` — level ${res.level}!` : ''}`, 5000);
    }
  }

  #resetCar() {
    if (this.state !== 'racing') return;
    if (this.mpActive) { this.mp.requestRespawn(); return; }   // the server decides where you are put back
    this.#toStart();
    this.particles.clear();
    this.chase.snapHeading(this.map.startPose.yaw);
  }

  // =====================================================================
  // Part 4: online multiplayer hooks (called by net/MultiplayerController.js)
  // =====================================================================
  /** Load a map / time of day in the background (does not touch the single-player map preferences). */
  async #loadMapQuiet(map, time) {
    if (this.loadingMap) await this.loadingMap;
    if (!this.map || this.map.id !== map || this.light?.timeId !== time || this.#mapStale()) await this.#loadMap(map, time, !!this.map && this.map.id === map && this.#mapStale());
  }
  async mpPreload(map, time) { if (!this.mpActive && this.state === 'mp') await this.#loadMapQuiet(map, time); }

  /** Put my car on its grid slot and run the countdown. `getRemainingMs` keeps my GO in step with the server's. */
  async mpBeginRace({ map, time, laps, slot, getRemainingMs }) {
    this.audio.unlock();
    this.mpActive = true; this.mpPauseOpen = false;
    if (this.model.defId !== profile.selected) this.#setCarModel(profile.selected);
    this.vehicle.setDef(profile.effectiveStats(profile.selected));
    this.ui.setLoading(0.2, 'Loading ' + getMap(map).name + '…');
    await this.#loadMapQuiet(map, time);
    const g = gridPose(this.map.path, slot), v = this.vehicle;
    v.reset(g.x, g.z, g.yaw); this.world.step(); v.reset(g.x, g.z, g.yaw);
    this.progI = g.i;
    this.particles.clear();
    this.acc = 0; this.raceTime = 0;
    this.state = 'countdown';
    this.countdown = Math.max(0.05, getRemainingMs() / 1000);
    this.countdownShown = -1;
    this.ui.setLap(`Lap 1/${laps}`);
    this.ui.showScreen('none'); this.ui.showSettings(false); this.ui.showPause(false); this.ui.showHUD(true);
    this.chase.snapHeading(g.yaw); this.chase.setMode('chase');
    this.input.enabled = true; this.input.clear();
    this.audio.setRunning(true); this.touch.setRaceActive(true);
    this.#checkOrientation();
  }
  /** Server GO signal: if my local countdown is still running (message latency), end it now. */
  mpGo() { if (this.mpActive && this.state === 'countdown' && this.countdown > 0.02) this.countdown = 0.0001; }
  mpSetLap(text) { this.ui.setLap(text); }
  /** Rapier handles for the multiplayer code (so remote cars can be solid). */
  physicsHandle() { return { RAPIER, world: this.world }; }
  /** What other players need to draw my car (see server validateState). y is the model origin (ground level). */
  mpState() {
    const v = this.vehicle;
    return { x: v.pos.x, y: v.pos.y - v.centerY, z: v.pos.z, yaw: v.yaw, vx: v.vel.x, vz: v.vel.z, st: v.steerAngle, f: (v.braking ? 1 : 0) | (v.nitro.boost > 0.2 ? 2 : 0) | (v.slip > 0.4 ? 4 : 0) };
  }
  mpPose({ x, z, yaw }) { this.vehicle.reset(x, z, yaw); this.particles.clear(); this.chase.snapHeading(yaw); }
  /** Leave the race view (results, kicked, left). */
  mpExit(screen = 'mp') {
    this.mpActive = false; this.mpPauseOpen = false;
    this.ui.clearCountdown(); this.ui.showPause(false); this.ui.showSettings(false);
    this.audio.setRunning(false);
    this.setScreen(screen);
  }
  mpResetCar() { if (!this.mpActive && this.map && this.vehicle) { this.#toStart(); this.particles?.clear(); } }
  mpOpenSubScreen(which) { this.#syncSelected(); this.setScreen(which); }

  // =====================================================================
  #applyQuality() {
    const id = settings.get('quality'), q = qualityOf(id);
    this.renderer.setPixelRatio(pixelRatioFor(id, window.devicePixelRatio, this.device.mobile, settings.get('autoRes') ? this.resScale : 1));
    this.particleScale = q.particles;
    const sc = this.sun.shadow.camera, R = q.shadowRange;
    if (sc.right !== R) { sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.updateProjectionMatrix(); }
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.sun.castShadow = settings.get('shadows') && this.light?.shadow !== false;
    const shadowSize = shadowSizeFor(id, this.device.mobile);
    if (this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.chase.fovKick = settings.get('fovKick');
    // a new preset may need different textures: rebuild the current map, but only while a menu is open
    if (this.#mapStale() && !this.mpActive && ['menu', 'maps', 'garage', 'vehicles', 'mp'].includes(this.state)) {
      clearTimeout(this.qualityTimer);
      this.qualityTimer = setTimeout(() => { if (this.#mapStale() && !this.mpActive && !this.loadingMap) this.#loadMap(this.map.id, this.light.timeId, true); }, 500);
    }
  }

  /** Called twice a second with the measured FPS: lowers/raises the render resolution automatically (only while racing). */
  #adaptResolution(fps) {
    if (!settings.get('autoRes')) { if (this.resScale !== 1) { this.resScale = 1; this.adaptive.reset(); this.#applyPixelRatio(); } return; }
    if (this.state !== 'racing' && this.state !== 'countdown') return;
    if (this.adaptive.update(fps, 0.5)) { this.resScale = this.adaptive.scale; this.#applyPixelRatio(); }
  }
  #applyPixelRatio() {
    this.renderer.setPixelRatio(pixelRatioFor(settings.get('quality'), window.devicePixelRatio, this.device.mobile, this.resScale));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  #resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    document.body.classList.toggle('portrait', h > w * 1.05);
    this.chase.portrait = this.camera.aspect < 0.9;
    this.#checkOrientation();
  }

  /** Portrait on a touch device is unsuitable for racing: pause the race and let the CSS show the "rotate your device" message. */
  #checkOrientation() {
    const portrait = window.innerHeight > window.innerWidth * 1.05;
    if (portrait && this.touch?.wanted && (this.state === 'racing' || this.state === 'countdown')) this.#pause();
  }

  #toggleFullscreen() {
    const d = document;
    if (d.fullscreenElement) { d.exitFullscreen?.(); return; }
    const el = d.documentElement;
    const p = el.requestFullscreen?.({ navigationUI: 'hide' });
    if (!p) { this.ui.toast('Fullscreen is not available here. On iPhone use Share → Add to Home Screen.', 4500); return; }
    p.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => this.ui.toast('Fullscreen was blocked by the browser.'));
  }

  // =====================================================================
  #fixedStep() {
    const racing = this.state === 'racing';
    const inp = racing
      ? { throttle: this.input.throttle, brake: this.input.brake, steer: this.input.steer, handbrake: this.input.handbrake, nitro: this.input.nitro }
      : ZERO_INPUT;
    const v = this.vehicle;
    v.preStep(FIXED_DT, inp);
    if (this.mpActive) this.mp?.remote?.physicsStep();
    this.world.step();
    v.postStep(FIXED_DT);
    if (racing) this.raceTime += FIXED_DT;
    if (v.impact > 3) this.frameImpact = Math.max(this.frameImpact || 0, v.impact);
  }

  #frame = (now) => {
    requestAnimationFrame(this.#frame);
    const dt = Math.min(0.1, Math.max(0.0001, (now - this.last) / 1000));
    this.last = now;
    this.#fps(dt);
    try {
      this.#update(dt);
      this.renderer.render(this.scene, this.camera);
    } catch (err) {
      console.error(err);
      if (!this.failed) { this.failed = true; this.ui.showError('A runtime error stopped the game.', String(err?.message || err)); }
    }
  };

  #update(dt) {
    const v = this.vehicle, st = this.state;
    const simulating = st === 'racing' || st === 'countdown';

    if (st === 'countdown') {
      this.countdown -= dt;
      const shown = Math.max(0, Math.ceil(this.countdown));
      if (shown !== this.countdownShown) {
        this.countdownShown = shown;
        if (shown > 0) { this.ui.countdown(String(shown)); this.audio.beep(520, 0.16); }
      }
      if (this.countdown <= 0) {
        this.state = 'racing';
        this.ui.countdown('GO', true);
        this.audio.beep(900, 0.4);
      }
    }

    let alpha = 1;
    if (simulating) {
      this.acc += dt;
      let steps = 0;
      this.frameImpact = 0;
      while (this.acc >= FIXED_DT && steps < 5) { this.#fixedStep(); this.acc -= FIXED_DT; steps++; }
      if (steps === 5) this.acc = 0;
      alpha = this.acc / FIXED_DT;
    }

    const yaw = v.getRenderState(alpha, this.tmpPos);
    this.carGroup.position.set(this.tmpPos.x, this.tmpPos.y - this.vehicle.centerY, this.tmpPos.z);
    this.carGroup.rotation.y = yaw;

    if (st !== 'paused') this.#animateCar(dt, simulating);

    // camera (after the car transform so it never lags a frame behind). It is also updated while
    // paused, with dt = 0: time stands still but the camera stays attached to the car's transform.
    this.chase.update(st === 'paused' ? 0 : dt, this.tmpPos, yaw, v.speed);
    if (this.frameImpact > 0 && simulating) {
      this.audio.impact(this.frameImpact);
      this.chase.addShake(Math.min(0.9, this.frameImpact / 14));
      this.#sparks();
    }

    // environment follows the car
    this.sky.position.copy(this.camera.position);
    {   // move the shadow camera only in whole shadow-map texels so shadow edges do not crawl while driving
      const R = this.sun.shadow.camera.right, size = this.sun.shadow.mapSize.x || 1024;
      const t = snapToTexelGrid([this.tmpPos.x, 0, this.tmpPos.z], [this.sunDir.x, this.sunDir.y, this.sunDir.z], (2 * R) / size);
      this.sun.target.position.set(t[0], t[1], t[2]);
    }
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 70);

    this.particles.update(st === 'paused' ? 0 : dt, this.camera, this.renderer.domElement.height / this.renderer.getPixelRatio());
    this.map.update(st === 'paused' ? 0 : dt, this.camera.position, this.camera, this.renderer.domElement.height / this.renderer.getPixelRatio());
    if (st === 'racing' && !this.mpActive) this.#trackProgress();
    if (this.mpActive && st === 'racing') { const t = this.mp.raceSeconds(); if (t !== null) this.raceTime = t; }   // server clock

    if (simulating || st === 'paused') {
      this.ui.updateHUD({ speed: v.vf, rpm: v.rpm, gear: v.gear, time: this.raceTime, dist: v.distance, top: v.topSpeed, nitro: v.nitro });
    }
    if (simulating) {
      this.audio.update({ rpm: v.rpm, throttle: st === 'racing' ? this.input.throttle : 0, speed: v.speed, slip: v.slip });
    }
    this.audio.setNitro(simulating ? v.nitro.boost : 0);
    this.chase.boost = simulating ? v.nitro.boost : 0;
    if (simulating) this.#nitroFlames(dt);
    if (simulating) this.touch.setNitroAvailable(!!v.nitro.installed);
    this.mp?.frame(dt);
  }

  #animateCar(dt, simulating) {
    const v = this.vehicle, m = this.model;
    const k = 1 - Math.exp(-10 * dt);
    const steer = simulating ? v.steerAngle : 0;
    for (const w of m.steerWheels) w.steer.rotation.y = steer;
    for (const w of Object.values(m.wheels)) w.spin.rotation.x = (w.side > 0 ? -1 : 1) * v.wheelAngle;
    // body roll / pitch from lateral and longitudinal acceleration (motorcycles lean INTO the corner)
    const aLat = simulating ? v.vf * v.yawRate : 0;
    const bike = m.kind === 'bike';
    const roll = bike ? Math.max(-0.7, Math.min(0.7, Math.atan(aLat / 9.81) * 1.15)) : Math.max(-0.05, Math.min(0.05, -aLat * 0.0045));
    const pitch = Math.max(-0.04, Math.min(0.035, v.accLong * 0.0035));
    this.tilt.roll += (roll - this.tilt.roll) * k;
    this.tilt.pitch += (pitch - this.tilt.pitch) * k;
    m.body.rotation.z = this.tilt.roll;
    m.body.rotation.x = this.tilt.pitch;
    m.setBrake(v.braking && simulating);

    // tyre smoke while sliding / hard braking
    if (simulating && v.slip > 0.3 && v.speed > 6) {
      this.smokeAcc += dt * (30 + 90 * v.slip) * (this.particleScale ?? 1);
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
      while (this.smokeAcc >= 1) {
        this.smokeAcc -= 1;
        const bk = v.def.type === 'bike';
        const side = bk ? 0 : Math.random() < 0.5 ? -1 : 1;
        const back = bk ? v.def.wheelbase / 2 : 1.42 * (v.def.wheelbase / 2.7);
        const px = this.tmpPos.x - fx * back + rx * side * 0.98, pz = this.tmpPos.z - fz * back + rz * side * 0.98;
        this.particles.emit(px, 0.2, pz, (Math.random() - 0.5) * 1.5 + v.vel.x * 0.15, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 1.5 + v.vel.z * 0.15,
          { life: 0.9 + Math.random() * 0.6, size0: 0.5, size1: 2.4, alpha: 0.32, color: [0.72, 0.72, 0.74] });
      }
    }
  }

  /** Exhaust flames while the nitro is firing: a blue-white core with an orange tail, emitted behind the vehicle. */
  #nitroFlames(dt) {
    const v = this.vehicle, boost = v.nitro.boost;
    if (boost < 0.2) { this.flameAcc = 0; return; }
    this.flameAcc = (this.flameAcc || 0) + dt * 90 * boost * (this.particleScale ?? 1);
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    const bike = v.def.type === 'bike';
    const back = v.half.z + 0.12;                        // just behind the rear bumper / tail
    const y = bike ? 0.45 : 0.36;
    while (this.flameAcc >= 1) {
      this.flameAcc -= 1;
      const side = bike ? 0 : (Math.random() < 0.5 ? -1 : 1) * 0.55;
      const px = this.tmpPos.x - fx * back + rx * side, pz = this.tmpPos.z - fz * back + rz * side;
      const hot = Math.random() < 0.45;
      this.particles.emit(px, y + (Math.random() - 0.5) * 0.06, pz,
        -fx * (6 + Math.random() * 4) + v.vel.x * 0.9, (Math.random() - 0.5) * 0.4, -fz * (6 + Math.random() * 4) + v.vel.z * 0.9,
        { life: 0.16 + Math.random() * 0.12, size0: hot ? 0.34 : 0.28, size1: 0.05, alpha: 0.95, color: hot ? [0.55, 0.75, 1.0] : [1.0, 0.55, 0.12] });
    }
  }

  #sparks() {
    const v = this.vehicle;
    const side = Math.sign(v.pos.x) || 1;
    for (let i = 0; i < 14; i++) {
      this.particles.emit(v.pos.x + side * 0.9, 0.5 + Math.random() * 0.4, v.pos.z + (Math.random() - 0.5) * 3,
        -side * Math.random() * 3, 1 + Math.random() * 3, (Math.random() - 0.5) * 6 + v.vel.z * 0.4,
        { life: 0.5 + Math.random() * 0.4, size0: 0.14, size1: 0.05, alpha: 1, color: [1.0, 0.65, 0.2], gravity: 9 });
    }
  }

  #fps(dt) {
    this.fpsFrames++; this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      const fps = this.fpsFrames / this.fpsTime;
      this.ui.setFps(Math.round(fps));
      this.#adaptResolution(fps);
      this.fpsFrames = 0; this.fpsTime = 0;
    }
  }
}
