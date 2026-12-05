import * as THREE from 'three';
import { TRACK, mulberry32 } from './track.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function finish(c, { repeat, srgb = true, maxAniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}
function speckle(ctx, w, h, count, alpha, light = 255) {
  const r = mulberry32(7);
  for (let i = 0; i < count; i++) {
    const v = Math.floor(r() * 80 + (light - 80) * r());
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

/** Asphalt with lane lines. One tile = TRACK.tile metres long, TRACK.paveWidth metres wide. */
export function makeRoadTexture(aniso) {
  const W = 768, H = 1024;
  const [c, ctx] = canvas(W, H);
  const ppm = W / TRACK.paveWidth;
  ctx.fillStyle = '#2a2d33'; ctx.fillRect(0, 0, W, H);
  // darker worn wheel paths in each lane
  for (let lane = 0; lane < TRACK.lanes; lane++) {
    const cx = (TRACK.shoulder + (lane + 0.5) * TRACK.laneWidth) * ppm;
    for (const off of [-0.85, 0.85]) {
      const g = ctx.createLinearGradient(cx + off * ppm - 22, 0, cx + off * ppm + 22, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(cx + off * ppm - 22, 0, 44, H);
    }
  }
  speckle(ctx, W, H, 26000, 0.35);
  // patches + cracks
  const r = mulberry32(21);
  ctx.strokeStyle = 'rgba(10,10,12,0.5)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) {
    let x = r() * W, y = r() * H; ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 40; y += r() * 30; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  const mpp = H / TRACK.tile; // pixels per metre along the road
  const line = (x, w) => { ctx.fillStyle = '#e9ecef'; ctx.fillRect(x - w / 2, 0, w, H); };
  // continuous edge lines
  line((TRACK.shoulder - 0.25) * ppm, 0.16 * ppm);
  line((TRACK.paveWidth - TRACK.shoulder + 0.25) * ppm, 0.16 * ppm);
  // dashed lane separators: 3 m paint / 9 m gap -> two per 24 m tile
  ctx.fillStyle = '#e9ecef';
  for (let l = 1; l < TRACK.lanes; l++) {
    const x = (TRACK.shoulder + l * TRACK.laneWidth) * ppm;
    for (let d = 0; d < 2; d++) ctx.fillRect(x - 0.075 * ppm, (d * 12 + 1.5) * mpp, 0.15 * ppm, 3 * mpp);
  }
  // paint wear
  speckle(ctx, W, H, 5000, 0.5, 120);
  return finish(c, { repeat: [1, TRACK.length / TRACK.tile], maxAniso: aniso });
}

export function makeBarrierTexture(aniso) {
  const [c, ctx] = canvas(512, 128);
  ctx.fillStyle = '#a3a8b0'; ctx.fillRect(0, 0, 512, 128);
  speckle(ctx, 512, 128, 3000, 0.4, 200);
  ctx.fillStyle = '#80858d'; ctx.fillRect(0, 0, 4, 128); ctx.fillRect(508, 0, 4, 128);
  // reflective chevron panel
  ctx.fillStyle = '#ffae42'; ctx.fillRect(200, 22, 112, 24);
  ctx.fillStyle = '#16181d';
  for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(200 + i * 20, 22); ctx.lineTo(214 + i * 20, 22); ctx.lineTo(202 + i * 20, 46); ctx.lineTo(188 + i * 20, 46); ctx.fill(); }
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(0, 100, 512, 28);
  return finish(c, { repeat: [TRACK.length / 16, 1], maxAniso: aniso });
}

export function makeSidewalkTexture(aniso) {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#6f727a'; ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, 4000, 0.4, 170);
  ctx.strokeStyle = 'rgba(20,20,24,.55)'; ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 256, 256);
  return finish(c, { repeat: [TRACK.sidewalkWidth / 2, TRACK.length / 2], maxAniso: aniso });
}

export function makeGroundTexture(aniso) {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#2b3125'; ctx.fillRect(0, 0, 256, 256);
  const r = mulberry32(5);
  for (let i = 0; i < 2600; i++) {
    const g = 40 + r() * 40;
    ctx.fillStyle = `rgba(${g * 0.8},${g * 1.1},${g * 0.6},${0.25 + r() * 0.3})`;
    ctx.fillRect(r() * 256, r() * 256, 2, 3 + r() * 3);
  }
  return finish(c, { repeat: [60, TRACK.length / 8], maxAniso: aniso });
}

/**
 * Facade textures. One tile = 8 windows x 8 floors, window cell 4 m x 3.5 m
 * => tile covers 32 m x 28 m. Returns colour map + emissive map (lit windows).
 */
export const FACADE = { cellW: 4, cellH: 3.5, cols: 8, rows: 8 };
export function makeFacadeTextures(aniso) {
  const cw = 32, ch = 28, W = FACADE.cols * cw, H = FACADE.rows * ch;
  const [c, ctx] = canvas(W, H);
  const [e, ectx] = canvas(W, H);
  ctx.fillStyle = '#4a4e58'; ctx.fillRect(0, 0, W, H);
  speckle(ctx, W, H, 6000, 0.25, 150);
  ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
  const r = mulberry32(99);
  for (let row = 0; row < FACADE.rows; row++) {
    for (let col = 0; col < FACADE.cols; col++) {
      const x = col * cw + 5, y = row * ch + 5, w = cw - 10, h = ch - 11;
      const lit = r() < 0.34;
      ctx.fillStyle = lit ? '#ffd58a' : r() < 0.5 ? '#171c27' : '#232a38';
      ctx.fillRect(x, y, w, h);
      if (lit) {
        const warm = r() < 0.75 ? '#ffc26b' : '#bfe0ff';
        ectx.fillStyle = warm; ectx.globalAlpha = 0.55 + r() * 0.45; ectx.fillRect(x, y, w, h); ectx.globalAlpha = 1;
        ctx.fillStyle = warm; ctx.fillRect(x, y, w, h);
      }
      ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(x, y + h, w, 2);
    }
  }
  return {
    map: finish(c, { maxAniso: aniso }),
    emissive: finish(e, { maxAniso: aniso }),
  };
}

export function makeGlowTexture() {
  const [c, ctx] = canvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
