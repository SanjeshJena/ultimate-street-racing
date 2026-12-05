// Stylised preview artwork for each map (canvas 2D, no assets). Reflects the selected time of day.
import { resolveLighting } from '../maps/lighting.js';
import { mulberry32 } from '../game/track.js';

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const mix = (a, b, t) => { const c = (s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); return (c(16) << 16) | (c(8) << 8) | c(0); };
const shade = (n, k) => { const c = (s) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k))); return (c(16) << 16) | (c(8) << 8) | c(0); };

/** Draws into a canvas of any size. mapId: city|desert|mountain|coastal|snow|forest|industrial|neon */
export function drawMapPreview(canvas, mapId, timeId) {
  const W = canvas.width, H = canvas.height, g = canvas.getContext('2d');
  if (!g) return;
  const L = resolveLighting(mapId, timeId), night = timeId === 'night', dusk = timeId === 'sunset' || timeId === 'sunrise';
  const hz = H * 0.56, r = mulberry32(mapId.length * 977 + 13);
  const sky = g.createLinearGradient(0, 0, 0, hz);
  sky.addColorStop(0, hex(L.skyZenith)); sky.addColorStop(0.55, hex(L.skyMid)); sky.addColorStop(1, hex(L.skyHorizon));
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  if (L.stars > 0.2) { g.fillStyle = '#fff'; for (let i = 0; i < 40; i++) { g.globalAlpha = 0.3 + r() * 0.6 * L.stars; g.fillRect(r() * W, r() * hz * 0.7, 1.5, 1.5); } g.globalAlpha = 1; }
  // sun / moon
  const sx = W * (0.5 + L.sunDir[0] * 0.6), sy = hz - L.sunDir[1] * H * 0.75;
  const sg = g.createRadialGradient(sx, sy, 0, sx, sy, H * 0.35); sg.addColorStop(0, hex(L.sunColor) + (night ? '99' : 'dd')); sg.addColorStop(1, hex(L.sunColor) + '00');
  g.fillStyle = sg; g.fillRect(0, 0, W, hz);
  g.fillStyle = night ? '#dfe8ff' : hex(mix(L.sunColor, 0xffffff, 0.5)); g.beginPath(); g.arc(sx, sy, H * (night ? 0.035 : 0.045), 0, 7); g.fill();
  const dark = night ? 0.45 : dusk ? 0.8 : 1;
  const col = (c, k = 1) => hex(shade(c, dark * k));
  const ground = { city: 0x2c2e35, desert: 0xd1a661, mountain: 0x4a5a42, coastal: 0xe0cd9a, snow: 0xe4ebf6, forest: 0x2f4a2a, industrial: 0x5d6066, neon: 0x0d0b1a }[mapId];
  const lit = (x, y, w, h, c) => { g.fillStyle = hex(c); g.globalAlpha = night ? 0.95 : dusk ? 0.6 : 0.12; g.fillRect(x, y, w, h); g.globalAlpha = 1; };

  const ridge = (base, amp, c, seed, jag = 0.6) => { const q = mulberry32(seed); g.fillStyle = col(c); g.beginPath(); g.moveTo(0, hz + 4); let x = 0; while (x < W + 30) { g.lineTo(x, base - amp * (0.3 + q() * jag)); x += 14 + q() * 26; } g.lineTo(W, hz + 4); g.fill(); };
  const tri = (x, y, w, h, c) => { g.fillStyle = col(c); g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x, y - h); g.lineTo(x + w / 2, y); g.fill(); };
  const skyline = (n, hmax, c, neon) => {
    for (let i = 0; i < n; i++) {
      const w = W / n * (0.8 + r() * 0.6), x = (i / n) * W, h = hmax * (0.25 + r() * 0.75);
      g.fillStyle = col(c, 0.8 + r() * 0.4); g.fillRect(x, hz - h, w, h + 6);
      for (let yy = hz - h + 5; yy < hz - 4; yy += 7) for (let xx = x + 3; xx < x + w - 4; xx += 6) if (r() < 0.4) lit(xx, yy, 2.5, 3.5, neon ? [0x2bf0ff, 0xff2bd6, 0xa35bff][Math.floor(r() * 3)] : 0xffd58a);
      if (neon) { g.fillStyle = ['#ff2bd6', '#2bf0ff', '#a35bff'][i % 3]; g.fillRect(x, hz - h, 2, h); }
    }
  };
  g.fillStyle = col(ground); g.fillRect(0, hz, W, H - hz);

  switch (mapId) {
    case 'city': skyline(14, H * 0.5, 0x3b4150, false); break;
    case 'desert':
      ridge(hz - 4, H * 0.12, 0xb9633a, 4, 0.2); g.fillStyle = col(0xb9633a); g.fillRect(W * 0.62, hz - H * 0.2, W * 0.14, H * 0.2); g.fillRect(W * 0.58, hz - H * 0.07, W * 0.22, H * 0.07);
      g.fillStyle = col(0xe3b977); g.beginPath(); g.moveTo(0, hz + 2); g.quadraticCurveTo(W * 0.25, hz - H * 0.12, W * 0.5, hz + 2); g.quadraticCurveTo(W * 0.75, hz - H * 0.08, W, hz + 2); g.fill(); break;
    case 'mountain': ridge(hz + 4, H * 0.5, 0x59616b, 6, 0.9); ridge(hz + 6, H * 0.3, 0x434b52, 9, 0.8); g.fillStyle = col(0xffffff, 0.9); for (let i = 0; i < 5; i++) tri(W * (0.1 + i * 0.2), hz - H * 0.34, 30, 18, 0xf4f7ff); for (let i = 0; i < 9; i++) tri(r() * W, hz + 6, 14, 28, 0x2c4a32); break;
    case 'coastal': g.fillStyle = col(0x2f8fbf); g.fillRect(0, hz, W, H * 0.12); ridge(hz, H * 0.08, 0x7a8f6a, 3, 0.3);
      for (let i = 0; i < 4; i++) { const x = W * (0.08 + i * 0.12), y = hz + H * 0.22; g.strokeStyle = col(0x6b4a2a); g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 6, y - 30, x + 2, y - 52); g.stroke(); g.fillStyle = col(0x2d8a4a); for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(x + 2 + Math.cos(k) * 14, y - 52 + Math.sin(k) * 6, 15, 3, k * 0.9, 0, 7); g.fill(); } } break;
    case 'snow': ridge(hz + 4, H * 0.5, 0x8e9bb4, 6, 0.9); g.fillStyle = col(0xffffff); for (let i = 0; i < 6; i++) tri(W * (0.05 + i * 0.18), hz - H * 0.3, 34, 24, 0xffffff); for (let i = 0; i < 18; i++) { const x = r() * W; tri(x, hz + 10 + r() * 14, 14, 40, 0x24432d); tri(x, hz - 14 + 10 + r() * 14, 12, 12, 0xffffff); } break;
    case 'forest': for (let i = 0; i < 34; i++) { const x = r() * W, h = 40 + r() * 70, y = hz + 14 + r() * 8; tri(x, y, 26 + r() * 10, h, i % 3 ? 0x1e4a2a : 0x2b5a30); tri(x, y - h * 0.5, 20, h * 0.6, 0x2a6234); } break;
    case 'industrial': skyline(8, H * 0.22, 0x5a5f66, false);
      g.strokeStyle = col(0xd9a21b); g.lineWidth = 3; g.beginPath(); g.moveTo(W * 0.18, hz); g.lineTo(W * 0.18, hz - H * 0.4); g.lineTo(W * 0.5, hz - H * 0.4); g.lineTo(W * 0.5, hz); g.moveTo(W * 0.18, hz - H * 0.4); g.lineTo(W * 0.02, hz - H * 0.34); g.stroke();
      g.fillStyle = col(0xb4472f); g.fillRect(W * 0.64, hz - H * 0.09, 26, 14); g.fillStyle = col(0x3d6c8a); g.fillRect(W * 0.64 + 26, hz - H * 0.09, 26, 14); g.fillStyle = col(0xd8d8d8); g.fillRect(W * 0.82, hz - H * 0.36, 12, H * 0.36); g.fillStyle = col(0xc0392b); g.fillRect(W * 0.82, hz - H * 0.3, 12, 8); break;
    case 'neon': skyline(13, H * 0.58, 0x1a1535, true); g.fillStyle = hex(0xff2bd6); g.globalAlpha = 0.8; g.fillRect(W * 0.12, hz - H * 0.3, 44, 10); g.fillStyle = hex(0x2bf0ff); g.fillRect(W * 0.66, hz - H * 0.42, 52, 10); g.globalAlpha = 1; break;
  }
  // road in perspective
  const rw0 = W * 0.04, rw1 = W * 0.62, cx = W * (0.5 + (mapId.length % 3 - 1) * 0.03);
  g.fillStyle = hex(mapId === 'neon' ? 0x0e0c1a : mapId === 'snow' ? shade(0x4a4e57, dark) : shade(0x2d3036, dark));
  g.beginPath(); g.moveTo(cx - rw0, hz); g.lineTo(cx + rw0, hz); g.lineTo(cx + rw1, H); g.lineTo(cx - rw1, H); g.fill();
  g.strokeStyle = mapId === 'neon' ? '#ff2bd6' : '#e9ecef'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - rw0, hz); g.lineTo(cx - rw1, H); g.moveTo(cx + rw0, hz); g.lineTo(cx + rw1, H); g.stroke();
  g.strokeStyle = mapId === 'neon' ? '#2bf0ff' : '#f5e9b0'; g.setLineDash([10, 14]); g.lineWidth = 3; g.beginPath(); g.moveTo(cx, hz); g.lineTo(cx, H); g.stroke(); g.setLineDash([]);
  // night / dusk: lamp glow pools and headlight cone
  if (night || dusk) {
    const gl = g.createRadialGradient(cx, H * 0.9, 0, cx, H * 0.9, H * 0.55); gl.addColorStop(0, 'rgba(255,240,210,0.45)'); gl.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = gl; g.fillRect(0, hz, W, H - hz);
  }
  // fog haze at the horizon
  const fg = g.createLinearGradient(0, hz - 20, 0, hz + 30); fg.addColorStop(0, hex(L.fogColor) + '00'); fg.addColorStop(0.5, hex(L.fogColor) + '66'); fg.addColorStop(1, hex(L.fogColor) + '00');
  g.fillStyle = fg; g.fillRect(0, hz - 20, W, 50);
  // vignette
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.95); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
}
