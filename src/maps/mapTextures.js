import * as THREE from 'three';
import { mulberry32 } from './util.js';

// Texture sharpness. All drawing code below works in "logical" pixels; the canvas itself is TEX_SCALE times bigger and the
// context is scaled to match, so lines, window edges and lane paint get more real pixels without any drawing code changing.
let TEX_SCALE = 1;
export function setTextureScale(s) { TEX_SCALE = Math.max(1, Math.min(2, Number(s) || 1)); }
export function getTextureScale() { return TEX_SCALE; }
function cv(w, h) {
  const c = document.createElement('canvas'); c.width = Math.round(w * TEX_SCALE); c.height = Math.round(h * TEX_SCALE);
  const x = c.getContext('2d'); x.scale(c.width / w, c.height / h);
  return [c, x];
}
function tex(c, { rx = 1, ry = 1, srgb = true, aniso = 8, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry); t.anisotropy = aniso;
  return t;
}
function speckle(ctx, w, h, n, alpha, seed, lo = 60, hi = 200) {
  const r = mulberry32(seed);
  for (let i = 0; i < n; i++) { const v = Math.floor(lo + r() * (hi - lo)); ctx.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`; ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
}
const PAVE = 13.2, LANES = 3, SHOULDER = 1.2, LANE_W = 3.6;

/** Road texture: u = across (13.2 m), v = along (24 m tile). Returns {map, emissive?}. */
export function roadTextures(style, aniso) {
  const W = 512, H = 768, ppm = W / PAVE, mpp = H / 24;
  const [c, ctx] = cv(W, H);
  const [e, ectx] = cv(W, H); // emissive (only used when style.glow)
  ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
  ctx.fillStyle = style.base; ctx.fillRect(0, 0, W, H);
  for (let lane = 0; lane < LANES; lane++) {
    const cx = (SHOULDER + (lane + 0.5) * LANE_W) * ppm;
    for (const off of [-0.85, 0.85]) {
      const g = ctx.createLinearGradient(cx + off * ppm - 16, 0, cx + off * ppm + 16, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, `rgba(0,0,0,${style.wear ?? 0.2})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(cx + off * ppm - 16, 0, 32, H);
    }
  }
  speckle(ctx, W, H, 16000, 0.35, 7);
  const r = mulberry32(21);
  ctx.strokeStyle = 'rgba(10,10,12,0.45)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < (style.cracks ?? 10); i++) { let x = r() * W, y = r() * H; ctx.beginPath(); ctx.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 36; y += r() * 28; ctx.lineTo(x, y); } ctx.stroke(); }
  if (style.overlay) { // sand drifts / snow patches / leaves / oil stains at the road edges and between wheel paths
    for (let i = 0; i < style.overlayCount; i++) {
      const edge = r() < 0.7; const x = edge ? (r() < 0.5 ? r() * 70 : W - r() * 70) : r() * W, y = r() * H, rad = 8 + r() * 34;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, style.overlay); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }
  const lineC = style.line || '#e9ecef', edgeC = style.edge || lineC;
  const draw = (x, w, col, glow) => { ctx.fillStyle = col; ctx.fillRect(x - w / 2, 0, w, H); if (glow) { ectx.fillStyle = glow; ectx.fillRect(x - w / 2 - 2, 0, w + 4, H); } };
  draw((SHOULDER - 0.25) * ppm, 0.16 * ppm, edgeC, style.glowEdge);
  draw((PAVE - SHOULDER + 0.25) * ppm, 0.16 * ppm, edgeC, style.glowEdge);
  for (let l = 1; l < LANES; l++) {
    const x = (SHOULDER + l * LANE_W) * ppm;
    for (let d = 0; d < 2; d++) {
      ctx.fillStyle = lineC; ctx.fillRect(x - 0.075 * ppm, (d * 12 + 1.5) * mpp, 0.15 * ppm, 3 * mpp);
      if (style.glowLine) { ectx.fillStyle = style.glowLine; ectx.fillRect(x - 0.12 * ppm, (d * 12 + 1.5) * mpp, 0.24 * ppm, 3 * mpp); }
    }
  }
  speckle(ctx, W, H, 2500, 0.45, 9, 80, 150);
  const out = { map: tex(c, { aniso }) };
  if (style.glowLine || style.glowEdge) out.emissive = tex(e, { aniso });
  return out;
}

/** Barrier: base colour with a repeating reflector panel. One tile = 8 m. */
export function barrierTexture(a, b, hazard, aniso) {
  const [c, ctx] = cv(256, 64);
  ctx.fillStyle = a; ctx.fillRect(0, 0, 256, 64);
  speckle(ctx, 256, 64, 900, 0.4, 3, 120, 220);
  if (hazard) { ctx.fillStyle = '#15171b'; for (let i = -2; i < 12; i++) { ctx.beginPath(); ctx.moveTo(i * 28, 0); ctx.lineTo(i * 28 + 14, 0); ctx.lineTo(i * 28 + 2, 64); ctx.lineTo(i * 28 - 12, 64); ctx.fill(); } }
  else { ctx.fillStyle = b; ctx.fillRect(100, 12, 56, 14); ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, 48, 256, 16); }
  return tex(c, { aniso });
}

/** Seamless surface tile for verges/sidewalks/ground details. */
export function surfaceTexture(base, fleck, seed, aniso, size = 256, lines = false) {
  const [c, ctx] = cv(size, size);
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  const r = mulberry32(seed);
  for (let i = 0; i < size * 14; i++) { ctx.fillStyle = fleck; ctx.globalAlpha = 0.05 + r() * 0.2; ctx.fillRect(r() * size, r() * size, 1 + r() * 3, 1 + r() * 3); }
  ctx.globalAlpha = 1;
  if (lines) { ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, size, size); }
  return tex(c, { aniso });
}

/** Facade with windows. palette = list of lit-window colours; litChance 0..1. Returns {map, emissive}. */
export function facadeTextures({ wall = '#4a4e58', lit = ['#ffc26b', '#bfe0ff'], litChance = 0.34, seed = 99, aniso = 8 } = {}) {
  const cw = 32, ch = 28, cols = 8, rows = 8, W = cols * cw, H = rows * ch;
  const [c, ctx] = cv(W, H), [e, ectx] = cv(W, H);
  ctx.fillStyle = wall; ctx.fillRect(0, 0, W, H); speckle(ctx, W, H, 5000, 0.25, 5, 90, 150);
  ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
  const r = mulberry32(seed);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const x = col * cw + 5, y = row * ch + 5, w = cw - 10, h = ch - 11, on = r() < litChance;
    ctx.fillStyle = on ? lit[0] : r() < 0.5 ? '#171c27' : '#232a38'; ctx.fillRect(x, y, w, h);
    if (on) { const col2 = lit[Math.floor(r() * lit.length)]; ectx.fillStyle = col2; ectx.globalAlpha = 0.55 + r() * 0.45; ectx.fillRect(x, y, w, h); ectx.globalAlpha = 1; ctx.fillStyle = col2; ctx.fillRect(x, y, w, h); }
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(x, y + h, w, 2);
  }
  return { map: tex(c, { aniso }), emissive: tex(e, { aniso }) };
}

/** Corrugated metal / shipping-container sheet. */
export function metalTexture(base, aniso, ribs = 24, seed = 4) {
  const [c, ctx] = cv(256, 128);
  ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < ribs; i++) { ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect((i * 256) / ribs, 0, 256 / ribs / 2.2, 128); ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect((i * 256) / ribs + 256 / ribs / 2, 0, 2, 128); }
  speckle(ctx, 256, 128, 700, 0.35, seed, 40, 160);
  ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(0, 0, 256, 4); ctx.fillRect(0, 124, 256, 4);
  return tex(c, { aniso });
}

export function waterNormalish(aniso) {
  const [c, ctx] = cv(256, 256); ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 256, 256);
  const r = mulberry32(12);
  for (let i = 0; i < 700; i++) { const v = 110 + r() * 60; ctx.strokeStyle = `rgba(${v},${v},${v},.5)`; ctx.lineWidth = 1 + r() * 2; const x = r() * 256, y = r() * 256; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 10, y + 5 + r() * 6, x + 24 + r() * 10, y); ctx.stroke(); }
  return tex(c, { aniso, srgb: false });
}

/** Banner: START / FINISH, CHECKPOINT or billboard artwork. */
export function bannerTexture(kind, text = '') {
  const [c, ctx] = cv(512, 128);
  if (kind === 'start') {
    ctx.fillStyle = '#101319'; ctx.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#fff' : '#111'; ctx.fillRect(i * 16, j * 12, 16, 12); }
    for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#fff' : '#111'; ctx.fillRect(i * 16, 104 + j * 12, 16, 12); }
    ctx.fillStyle = '#ffae42'; ctx.font = 'bold 62px Arial Black, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('START / FINISH', 256, 66);
  } else if (kind === 'check') {
    ctx.fillStyle = '#06222c'; ctx.fillRect(0, 0, 512, 128); ctx.strokeStyle = '#37e2ff'; ctx.lineWidth = 8; ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#7df0ff'; ctx.font = 'bold 64px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('CHECKPOINT', 256, 68);
  } else { // neon billboard: variant index in text
    const v = Number(text) || 0, cols = [['#ff2bd6', '#2bf0ff'], ['#2bf0ff', '#ffd22b'], ['#a35bff', '#ff2b6a'], ['#3cff9a', '#2b6bff']][v % 4];
    ctx.fillStyle = '#06030f'; ctx.fillRect(0, 0, 512, 128);
    const g = ctx.createLinearGradient(0, 0, 512, 0); g.addColorStop(0, cols[0]); g.addColorStop(1, cols[1]);
    ctx.strokeStyle = g; ctx.lineWidth = 6; ctx.strokeRect(5, 5, 502, 118);
    ctx.fillStyle = g; ctx.font = 'bold 66px Arial Black, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(['NEON.CITY', 'HYPER//DRIVE', 'AURORA', 'NITRO-X'][v % 4], 256, 66);
    for (let i = 0; i < 40; i++) { ctx.fillStyle = cols[i % 2]; ctx.globalAlpha = 0.5; ctx.fillRect(10 + i * 12, 112, 6, 5); } ctx.globalAlpha = 1;
  }
  return tex(c, { repeat: false });
}
