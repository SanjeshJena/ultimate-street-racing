// Graphics presets (pure data + helpers, no three.js, so Node tests can check them).
//
// Why the old presets looked blurry: the renderer was capped at 1.5x pixels, so on a 2x laptop/retina screen even "High"
// was drawn at 75 % of the screen's real resolution, "Medium" at half, and every texture was a small canvas stretched over the road.
// Stage 1 presets: Low draws at 1x, Medium at up to 1.5x, High at up to 2x (full resolution on a 2x screen), Ultra at up to 2.5x
// and also supersamples ordinary 1x screens (1.5x), with 2x bigger textures, 4096 shadows and sharper reflections.
// Phones are capped lower (maxMobilePr / maxMobileShadow) because they have far less GPU power per pixel.
export const QUALITY = Object.freeze({
  low:    Object.freeze({ pixelRatio: 1,   minPixelRatio: 0.5, shadow: 512,  shadowRange: 16, particles: 0.4, anisotropy: 2,  textureScale: 1,   envSize: 64,  maxMobilePr: 0.75, maxMobileShadow: 512 }),
  medium: Object.freeze({ pixelRatio: 1.5, minPixelRatio: 0.5, shadow: 1024, shadowRange: 20, particles: 0.7, anisotropy: 4,  textureScale: 1,   envSize: 128, maxMobilePr: 1.0,  maxMobileShadow: 1024 }),
  high:   Object.freeze({ pixelRatio: 2,   minPixelRatio: 0.5, shadow: 2048, shadowRange: 22, particles: 1,   anisotropy: 8,  textureScale: 1.5, envSize: 256, maxMobilePr: 1.5,  maxMobileShadow: 2048 }),
  ultra:  Object.freeze({ pixelRatio: 2.5, minPixelRatio: 1.5, shadow: 4096, shadowRange: 22, particles: 1,   anisotropy: 16, textureScale: 2,   envSize: 512, maxMobilePr: 2.0,  maxMobileShadow: 2048 }),
});
export const QUALITY_IDS = Object.freeze(Object.keys(QUALITY));
export const QUALITY_NOTES = Object.freeze({
  low: 'Low: normal resolution, small shadows, fewer particles. Best battery life and frame rate on weak phones and old laptops.',
  medium: 'Medium: sharper image on high-resolution screens, balanced shadows and effects.',
  high: 'High: full native resolution, crisp textures, large sharp shadows and all effects.',
  ultra: 'Ultra: supersampled image, 4096 shadows, sharpest textures and reflections. Needs a good GPU; phones use a reduced version.',
});

export function qualityOf(id) { return QUALITY[id] || QUALITY.high; }

/**
 * Renderer pixel ratio for a preset on a device. `dpr` = the screen's own ratio, `mobile` = touch-first device.
 * Never below the preset's floor (Ultra supersamples 1x screens), never above its cap. `scale` (0.5..1) is the automatic
 * resolution reduction applied while the frame rate is too low.
 */
export function pixelRatioFor(id, dpr = 1, mobile = false, scale = 1) {
  const q = qualityOf(id);
  const cap = mobile ? Math.min(q.pixelRatio, q.maxMobilePr) : q.pixelRatio;
  const floor = mobile ? Math.min(q.minPixelRatio, cap) : q.minPixelRatio;
  const base = Math.max(1e-3, Math.min(cap, Math.max(dpr || 1, floor)));
  return Math.max(0.5, base * Math.min(1, Math.max(0.5, scale)));
}

/** Shadow map size, reduced on phones. */
export function shadowSizeFor(id, mobile = false) { const q = qualityOf(id); return mobile ? Math.min(q.shadow, q.maxMobileShadow) : q.shadow; }

/** Preset chosen on the very first run (nothing saved yet). Desktop keeps the old default 'high'. */
export function defaultQualityFor({ mobile = false, memoryGB = 8, cores = 8, shortSide = 1080 } = {}) {
  if (!mobile) return 'high';
  if (memoryGB <= 3 || cores <= 4 || shortSide < 380) return 'low';
  return 'medium';
}

/** Read the environment (browser only; safe in Node where it returns desktop defaults). */
export function detectDevice() {
  if (typeof window === 'undefined') return { mobile: false, memoryGB: 8, cores: 8, shortSide: 1080 };
  const mobile = !!window.matchMedia?.('(pointer: coarse)')?.matches;
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  return { mobile, memoryGB: nav.deviceMemory || 4, cores: nav.hardwareConcurrency || 4, shortSide: Math.min(window.screen?.width || 800, window.screen?.height || 800) };
}
