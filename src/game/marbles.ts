import type { Look } from '../core/types';
import { makeRng } from '../core/rng';

export const COLORS = ['#e8344e', '#ff6a1f', '#f5a623', '#ffd23f', '#4cc23a', '#16b39a', '#1fb5e8', '#2f6fe8', '#7a5cff', '#e04fb0', '#f4f1ea', '#23262e'];
export const ACCENTS = ['#ffffff', '#ffd0d8', '#fff3c4', '#f4ff9e', '#c4e6ff', '#9fe8ff', '#ffb36b', '#23262e'];

export const RIVALS: Look[] = [
  { name: 'Ruby', color: '#e8344e', accent: '#ffd0d8', pattern: 'swirl' },
  { name: 'Cobalt', color: '#2f6fe8', accent: '#c4e6ff', pattern: 'swirl' },
  { name: 'Lime', color: '#4cc23a', accent: '#f4ff9e', pattern: 'stripes' },
  { name: 'Amber', color: '#f5a623', accent: '#fff3c4', pattern: 'swirl' },
  { name: 'Onyx', color: '#23262e', accent: '#9fe8ff', pattern: 'swirl' },
  { name: 'Coral', color: '#ff6a1f', accent: '#ffffff', pattern: 'dots' },
  { name: 'Teal', color: '#16b39a', accent: '#ffffff', pattern: 'stripes' },
  { name: 'Pearl', color: '#f4f1ea', accent: '#ffb36b', pattern: 'glass' },
];

export const DEFAULT_LOOK: Look = { name: 'You', color: '#7a5cff', accent: '#ffffff', pattern: 'swirl' };

/** Equirectangular surface texture for a marble (wraps the sphere). */
export function marbleCanvas(look: Look, seed = 1): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!, w = 256, h = 128, rng = makeRng(seed);
  g.fillStyle = look.color; g.fillRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = look.accent; g.lineCap = 'round';
  const wave = (amp: number, freq: number, off: number, y0: number) => {
    g.beginPath();
    for (let x = -10; x <= w + 10; x += 8) { const y = y0 + Math.sin(x / w * Math.PI * 2 * freq + off) * amp; x < 0 ? g.moveTo(x, y) : g.lineTo(x, y); }
    g.stroke();
  };
  switch (look.pattern) {
    case 'swirl':
      g.globalAlpha = 0.85;
      for (let j = 0; j < 3; j++) { g.lineWidth = 14 - j * 3; wave(h * (0.3 - j * 0.07), j + 1, j * 2 + seed, h / 2); }
      g.globalAlpha = 1; g.fillRect(0, h * 0.47, w, h * 0.04);
      break;
    case 'stripes':
      g.lineWidth = 11;
      for (const y0 of [h * 0.28, h * 0.5, h * 0.72]) wave(5, 2, rng() * 6, y0);
      break;
    case 'dots':
      for (let i = 0; i < 26; i++) {
        const x = rng() * w, y = 14 + rng() * (h - 28), r = 5 + rng() * 7;
        for (const dx of [-w, 0, w]) { g.beginPath(); g.ellipse(x + dx, y, r * 1.4, r, 0, 0, 7); g.fill(); }
      }
      break;
    case 'glass':
      g.globalAlpha = 0.35; g.lineWidth = 22; wave(h * 0.22, 1, seed, h / 2);
      g.globalAlpha = 0.6; g.lineWidth = 4; wave(h * 0.18, 2, seed + 1, h / 2);
      g.globalAlpha = 1;
      break;
  }
  return c;
}

/** A shaded 2D picture of a marble for menus. */
export function marblePreview(look: Look, size: number, seed = 1): HTMLCanvasElement {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(size * dpr);
  c.style.width = c.style.height = size + 'px';
  const g = c.getContext('2d')!, s = c.width, r = s / 2 - 1;
  g.save(); g.beginPath(); g.arc(s / 2, s / 2, r, 0, 7); g.clip();
  const tex = marbleCanvas(look, seed);
  g.drawImage(tex, 40, 0, 140, 128, -s * 0.15, 0, s * 1.3, s);
  const hl = g.createRadialGradient(s * 0.34, s * 0.3, 0, s * 0.34, s * 0.3, s * 0.55);
  hl.addColorStop(0, 'rgba(255,255,255,.75)'); hl.addColorStop(0.18, 'rgba(255,255,255,.18)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hl; g.fillRect(0, 0, s, s);
  const sh = g.createRadialGradient(s * 0.45, s * 0.42, s * 0.25, s * 0.5, s * 0.5, s * 0.52);
  sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.45)');
  g.fillStyle = sh; g.fillRect(0, 0, s, s);
  g.restore();
  return c;
}
