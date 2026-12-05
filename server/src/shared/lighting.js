// AUTO-GENERATED COPY of the frontend file. Do not edit here: change the original and run "npm run sync:shared".
// Time-of-day presets (pure data, no three.js). Colours are 0xRRGGBB numbers.
export const TIMES = [
  { id: 'sunrise', name: 'Sunrise', icon: '🌅' },
  { id: 'day', name: 'Day', icon: '☀️' },
  { id: 'sunset', name: 'Sunset', icon: '🌇' },
  { id: 'night', name: 'Night', icon: '🌙' },
];
export const TIME_IDS = TIMES.map((t) => t.id);

const P = {
  sunrise: {
    skyHorizon: 0xf7a97c, skyMid: 0xb98cb0, skyZenith: 0x3a5a96, sunColor: 0xffc090, sunDir: [0.62, 0.14, -0.77], sunIntensity: 2.3,
    hemiSky: 0xbfa9cc, hemiGround: 0x4d3d3a, hemiIntensity: 0.85, fogColor: 0xdca58a, fogNear: 70, fogFar: 640,
    exposure: 0.95, envIntensity: 0.75, stars: 0.12, lamp: 0.4, windows: 0.55, headlight: 0.55, roadGlow: 0, shadow: true, sunVisible: 1,
  },
  day: {
    skyHorizon: 0xc4dcf2, skyMid: 0x80b4ea, skyZenith: 0x2f78d0, sunColor: 0xfff2d8, sunDir: [-0.35, 0.78, -0.52], sunIntensity: 3.3,
    hemiSky: 0xbcd6ff, hemiGround: 0x6d5e4a, hemiIntensity: 1.05, fogColor: 0xbed4ea, fogNear: 110, fogFar: 820,
    exposure: 1.0, envIntensity: 0.9, stars: 0, lamp: 0, windows: 0.04, headlight: 0.2, roadGlow: 0, shadow: true, sunVisible: 1,
  },
  sunset: { // identical to the Part 1 look
    skyHorizon: 0xed8042, skyMid: 0x6b4d78, skyZenith: 0x0b1330, sunColor: 0xffb070, sunDir: [-0.55, 0.16, -0.82], sunIntensity: 2.6,
    hemiSky: 0x8d86b8, hemiGround: 0x3b2a20, hemiIntensity: 0.9, fogColor: 0xb2704f, fogNear: 90, fogFar: 700,
    exposure: 0.95, envIntensity: 0.85, stars: 0.35, lamp: 1, windows: 1, headlight: 1, roadGlow: 0.02, shadow: true, sunVisible: 1,
  },
  night: {
    skyHorizon: 0x141c36, skyMid: 0x080d22, skyZenith: 0x010312, sunColor: 0x8fa8ff, sunDir: [0.4, 0.5, -0.77], sunIntensity: 0.55,
    hemiSky: 0x4a5c9a, hemiGround: 0x1b2030, hemiIntensity: 0.62, fogColor: 0x0b1226, fogNear: 55, fogFar: 560,
    exposure: 1.1, envIntensity: 0.38, stars: 1, lamp: 1.2, windows: 1.4, headlight: 1.35, roadGlow: 0.06, shadow: true, sunVisible: 1,
  },
};

/** Per-map tweaks layered on top of the preset (kept small: the maps differ mostly through their own geometry). */
const MODS = {
  city: {},
  desert: { fogColorMul: [1.08, 0.98, 0.82], fogFarMul: 1.15, hemiGround: 0x8a6a40 },
  mountain: { fogFarMul: 0.8, fogNearMul: 0.7 },
  coastal: { fogFarMul: 1.2 },
  snow: { fogColorMul: [1.05, 1.08, 1.15], fogNearMul: 0.55, fogFarMul: 0.7, hemiGround: 0xaab4c8, hemiBoost: 1.15 },
  forest: { fogColorMul: [0.85, 1.0, 0.85], fogNearMul: 0.45, fogFarMul: 0.5 },
  industrial: { fogColorMul: [0.95, 0.95, 0.92], lampMin: 0.25, fogFarMul: 0.8 },
  neon: { lampMin: 1, windowsMin: 1.1, fogNearMul: 0.6, fogFarMul: 0.7, exposureMul: 0.92, hemiBoost: 1.7, fogTint: 0x2a0f4a, fogTintAmt: 0.45 },
};

const mulColor = (c, m) => {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * m[0])), g = Math.min(255, Math.round(((c >> 8) & 255) * m[1])), b = Math.min(255, Math.round((c & 255) * m[2]));
  return (r << 16) | (g << 8) | b;
};
const mixColor = (a, b, t) => {
  const ch = (s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

export function resolveLighting(mapId, timeId) {
  const base = P[timeId] || P.sunset;
  const m = MODS[mapId] || {};
  const L = { ...base, sunDir: [...base.sunDir], timeId: P[timeId] ? timeId : 'sunset' };
  if (m.fogColorMul) L.fogColor = mulColor(L.fogColor, m.fogColorMul);
  if (m.fogTint) L.fogColor = mixColor(L.fogColor, m.fogTint, m.fogTintAmt ?? 0.4);
  if (m.fogNearMul) L.fogNear *= m.fogNearMul;
  if (m.fogFarMul) L.fogFar *= m.fogFarMul;
  if (m.hemiGround && (timeId === 'day' || timeId === 'sunrise')) L.hemiGround = m.hemiGround;
  if (m.hemiBoost) L.hemiIntensity *= m.hemiBoost;
  if (m.exposureMul) L.exposure *= m.exposureMul;
  if (m.lampMin != null) L.lamp = Math.max(L.lamp, m.lampMin);
  if (m.windowsMin != null) L.windows = Math.max(L.windows, m.windowsMin);
  return L;
}
