import { storage } from './Storage.js';
import { defaultQualityFor, detectDevice, QUALITY_IDS } from '../game/quality.js';

const KEY = 'usr.settings.v1';
export const DEFAULT_SETTINGS = Object.freeze({
  volume: 0.7,
  muted: false,
  quality: 'high', // low | medium | high | ultra
  autoRes: true,   // lower the render resolution automatically while the frame rate is too low
  shadows: true,
  fovKick: true,
  showFps: true,
  unit: 'kmh', // kmh | mph
  touchControls: 'auto', // auto | on | off (on-screen controls)
  touchScale: 1,         // 0.7 .. 1.4 button size
  touchOpacity: 0.85,    // 0.4 .. 1
  touchSwap: false,      // mirror the layout (steering on the right)
});

class SettingsStore {
  constructor() {
    this.listeners = new Set();
    this.values = { ...DEFAULT_SETTINGS };
    const raw = storage.get(KEY);
    if (raw === null) this.values.quality = defaultQualityFor(detectDevice()); // first run: phones start on a lighter preset
    try {
      const saved = JSON.parse(raw || '{}');
      for (const k of Object.keys(DEFAULT_SETTINGS)) {
        if (typeof saved[k] === typeof DEFAULT_SETTINGS[k]) this.values[k] = saved[k];
      }
      if (!QUALITY_IDS.includes(this.values.quality)) this.values.quality = 'high';
      if (!['auto', 'on', 'off'].includes(this.values.touchControls)) this.values.touchControls = 'auto';
      this.values.touchScale = Math.min(1.4, Math.max(0.7, this.values.touchScale));
      this.values.touchOpacity = Math.min(1, Math.max(0.4, this.values.touchOpacity));
    } catch { /* ignore corrupt data */ }
  }
  get(k) { return this.values[k]; }
  set(k, v) {
    if (!(k in DEFAULT_SETTINGS) || this.values[k] === v) return;
    this.values[k] = v;
    this.save();
    this.emit();
  }
  reset() { this.values = { ...DEFAULT_SETTINGS, quality: defaultQualityFor(detectDevice()) }; this.save(); this.emit(); }
  save() { storage.set(KEY, JSON.stringify(this.values)); }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(this.values); }
}

export const settings = new SettingsStore();
