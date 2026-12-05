import { profile } from '../core/Profile.js';
import { settings, DEFAULT_SETTINGS } from '../core/Settings.js';
import { VEHICLES, getVehicle } from '../game/vehicles.js';
import { QUALITY_NOTES } from '../game/quality.js';
import { GarageScreen } from './GarageScreen.js';
import { VehicleScreen } from './VehicleScreen.js';
import { MapScreen } from './MapScreen.js';
import { $, fmt } from './uiHelpers.js';

/** All DOM menus/HUD. Emits named actions (play, garage, ...) that Game subscribes to. */
export class UI {
  constructor() {
    this.handlers = new Map();
    this.el = {
      loading: $('loading'), fill: $('load-fill'), msg: $('load-msg'), error: $('error'),
      menu: $('screen-menu'), garage: $('screen-garage'), vehicles: $('screen-vehicles'), maps: $('screen-maps'), mp: $('screen-mp'),
      hud: $('hud'), pause: $('screen-pause'), settings: $('screen-settings'),
      fps: $('fps'), toast: $('toast'), countdown: $('countdown'), hint: $('hint'),
    };
    this.hudCache = {};
    this.toastTimer = 0;
    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-action]');
      if (!t || t.disabled) return;
      this.emit(t.dataset.action);
    });
    this.#bindSettings();
    profile.onChange(() => this.refreshProfile());
    this.refreshProfile();
    this.garage = new GarageScreen(this);
    this.vehicleScreen = new VehicleScreen(this);
    this.mapScreen = new MapScreen(this);
    this.applySettings();
    settings.onChange(() => this.applySettings());
  }

  get previewId() { return this.vehicleScreen.previewId; }
  refreshVehicles() { this.vehicleScreen.refresh(); }

  on(action, fn) { this.handlers.set(action, fn); return this; }
  emit(action, ...args) { this.handlers.get(action)?.(...args); }

  // ---------- loading / error ----------
  setLoading(ratio, msg) { this.el.fill.style.width = `${Math.round(ratio * 100)}%`; if (msg) this.el.msg.textContent = msg; }
  showLoading() { this.el.loading.classList.add('active'); }
  hideLoading() { this.el.loading.classList.remove('active'); }
  showError(message, hint = '') {
    $('error-msg').textContent = message; $('error-hint').textContent = hint;
    this.el.loading.classList.remove('active');
    this.el.error.classList.add('active');
  }

  // ---------- screens ----------
  showScreen(name) {
    for (const k of ['menu', 'garage', 'vehicles', 'maps', 'mp']) this.el[k].classList.toggle('active', k === name);
    if (name === 'menu') this.refreshMenuCar();
    if (name === 'garage') this.garage.open();
    if (name === 'vehicles') this.vehicleScreen.open();
    if (name === 'maps') this.mapScreen.open();
  }
  showHUD(on) {
    this.el.hud.classList.toggle('active', on);
    if (on) {
      this.el.hint.classList.remove('hide');
      clearTimeout(this.hintTimer);
      this.hintTimer = setTimeout(() => this.el.hint.classList.add('hide'), 9000);
    }
  }
  showPause(on) { this.el.pause.classList.toggle('active', on); }
  showSettings(on) { this.el.settings.classList.toggle('active', on); }
  get settingsOpen() { return this.el.settings.classList.contains('active'); }

  toast(text, ms = 3200) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), ms);
  }

  countdown(text, go = false) {
    const c = this.el.countdown;
    c.textContent = text; c.classList.toggle('go', go);
    c.classList.remove('pulse'); void c.offsetWidth; c.classList.add('pulse');
  }
  clearCountdown() { this.el.countdown.classList.remove('pulse'); this.el.countdown.textContent = ''; }

  // ---------- profile ----------
  refreshProfile() {
    const p = profile.xpProgress;
    $('p-name').textContent = profile.name;
    $('avatar').textContent = profile.name.trim().charAt(0).toUpperCase() || 'D';
    $('p-level').textContent = p.level;
    $('p-xp-fill').style.width = `${Math.round(p.ratio * 100)}%`;
    $('p-xp-text').textContent = `${fmt.format(p.into)} / ${fmt.format(p.needed)} XP`;
    $('p-coins').textContent = fmt.format(profile.coins);
    $('v-coins').textContent = fmt.format(profile.coins);
  }
  refreshMenuCar() {
    const d = getVehicle(profile.selected);
    $('menu-car').textContent = `Current vehicle: ${d.name} · ${d.cls} (${profile.ownedIds.length}/${VEHICLES.length} owned)`;
  }

  // ---------- HUD ----------
  #set(key, el, text) { if (this.hudCache[key] !== text) { this.hudCache[key] = text; el.textContent = text; } }
  /** Lap / checkpoint line of the HUD (Part 2 circuits). */
  setLap(text) { this.#set('lap', $('h-lap'), text); }
  updateHUD({ speed, rpm, gear, time, dist, top, nitro }) {
    const mph = settings.get('unit') === 'mph';
    const k = mph ? 2.23694 : 3.6;
    const v = Math.round(Math.abs(speed) * k);
    this.#set('speed', $('h-speed'), String(v));
    this.#set('unit', $('h-unit'), mph ? 'mph' : 'km/h');
    this.#set('gear', $('h-gear'), gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear));
    const m = Math.floor(time / 60), s = (time % 60).toFixed(1).padStart(4, '0');
    this.#set('time', $('h-time'), `${m}:${s}`);
    this.#set('dist', $('h-dist'), mph ? `${(dist / 1609.34).toFixed(2)} mi` : `${(dist / 1000).toFixed(2)} km`);
    this.#set('top', $('h-top'), `${Math.round(top * k)} ${mph ? 'mph' : 'km/h'}`);
    const r = Math.max(0, Math.min(1, rpm));
    const rr = Math.round(r * 200) / 2;
    if (this.hudCache.rpm !== rr) {
      this.hudCache.rpm = rr;
      const fill = $('g-fill');
      fill.style.strokeDashoffset = String(100 - rr);
      fill.classList.toggle('red', r > 0.9);
    }
    this.#nitroHUD(nitro);
    const fx = Math.max(0, Math.min(0.5, (speed * 3.6 - 130) / 260)) + (nitro ? 0.3 * nitro.boost : 0);
    const fxr = Math.round(fx * 50) / 50;
    if (this.hudCache.fx !== fxr) { this.hudCache.fx = fxr; $('speedfx').style.opacity = String(fxr); }
  }
  /** Nitro meter: only visible when the vehicle has a nitro kit installed. */
  #nitroHUD(n) {
    const show = !!(n && n.installed);
    if (this.hudCache.nitroShow !== show) { this.hudCache.nitroShow = show; $('nitro').hidden = !show; }
    if (!show) return;
    const pct = Math.round(n.tank * 100);
    if (this.hudCache.nitroPct !== pct) { this.hudCache.nitroPct = pct; $('nitro-fill').style.width = `${pct}%`; }
    const state = n.active ? 'boost' : n.locked ? 'recharging' : n.tank >= 0.999 ? 'ready' : 'charging';
    if (this.hudCache.nitroState !== state) {
      this.hudCache.nitroState = state;
      const box = $('nitro');
      box.dataset.state = state;
      $('nitro-state').textContent = { boost: 'BOOST', recharging: 'recharging…', ready: 'ready', charging: 'charging' }[state];
    }
  }
  setFps(value) { this.#set('fps', this.el.fps, `${value} FPS`); }

  // ---------- PWA update banner ----------
  showUpdate(on) { $('update-banner').hidden = !on; }

  // ---------- settings ----------
  #bindSettings() {
    $('s-volume').addEventListener('input', (e) => settings.set('volume', e.target.value / 100));
    $('s-muted').addEventListener('change', (e) => settings.set('muted', e.target.checked));
    $('s-quality').addEventListener('change', (e) => settings.set('quality', e.target.value));
    $('s-autores').addEventListener('change', (e) => settings.set('autoRes', e.target.checked));
    $('s-shadows').addEventListener('change', (e) => settings.set('shadows', e.target.checked));
    $('s-fov').addEventListener('change', (e) => settings.set('fovKick', e.target.checked));
    $('s-fps').addEventListener('change', (e) => settings.set('showFps', e.target.checked));
    $('s-unit').addEventListener('change', (e) => settings.set('unit', e.target.value));
    $('s-touch').addEventListener('change', (e) => settings.set('touchControls', e.target.value));
    $('s-touch-scale').addEventListener('input', (e) => settings.set('touchScale', e.target.value / 100));
    $('s-touch-opacity').addEventListener('input', (e) => settings.set('touchOpacity', e.target.value / 100));
    $('s-touch-swap').addEventListener('change', (e) => settings.set('touchSwap', e.target.checked));
    this.on('settings-reset', () => settings.reset());
  }
  applySettings() {
    $('s-volume').value = Math.round(settings.get('volume') * 100);
    $('s-volume-out').textContent = `${Math.round(settings.get('volume') * 100)}%`;
    $('s-muted').checked = settings.get('muted');
    $('s-quality').value = settings.get('quality');
    $('s-autores').checked = settings.get('autoRes');
    $('s-shadows').checked = settings.get('shadows');
    $('s-fov').checked = settings.get('fovKick');
    $('s-fps').checked = settings.get('showFps');
    $('s-unit').value = settings.get('unit');
    $('s-touch').value = settings.get('touchControls');
    $('s-touch-scale').value = Math.round(settings.get('touchScale') * 100);
    $('s-touch-scale-out').textContent = `${Math.round(settings.get('touchScale') * 100)}%`;
    $('s-touch-opacity').value = Math.round(settings.get('touchOpacity') * 100);
    $('s-touch-opacity-out').textContent = `${Math.round(settings.get('touchOpacity') * 100)}%`;
    $('s-touch-swap').checked = settings.get('touchSwap');
    $('s-quality-note').textContent = QUALITY_NOTES[settings.get('quality')] || '';
    this.el.fps.classList.toggle('on', settings.get('showFps'));
  }
}
export { DEFAULT_SETTINGS };
