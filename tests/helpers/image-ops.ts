// Test-only image helpers. Not shipped.
import { createBitmap, type Bitmap } from '../../src/strip/bitmap';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bilinear resample by factor f (no prefilter). */
export function scale(bmp: Bitmap, f: number): Bitmap {
  const w = Math.max(1, Math.round(bmp.width * f));
  const h = Math.max(1, Math.round(bmp.height * f));
  const out = createBitmap(w, h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(bmp.height - 1, Math.max(0, (y + 0.5) * (bmp.height / h) - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(bmp.height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < w; x++) {
      const sx = Math.min(bmp.width - 1, Math.max(0, (x + 0.5) * (bmp.width / w) - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(bmp.width - 1, x0 + 1);
      const fx = sx - x0;
      for (let c = 0; c < 3; c++) {
        const p = (yy: number, xx: number): number => bmp.data[(yy * bmp.width + xx) * 4 + c];
        const top = p(y0, x0) * (1 - fx) + p(y0, x1) * fx;
        const bot = p(y1, x0) * (1 - fx) + p(y1, x1) * fx;
        out.data[(y * w + x) * 4 + c] = top * (1 - fy) + bot * fy;
      }
    }
  }
  return out;
}

/** Box blur with radius r (window 2r+1), edge-clamped. */
export function boxBlur(bmp: Bitmap, r: number): Bitmap {
  const { width: w, height: h } = bmp;
  const out = createBitmap(w, h);
  const n = (2 * r + 1) ** 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let dy = -r; dy <= r; dy++) {
          const yy = Math.min(h - 1, Math.max(0, y + dy));
          for (let dx = -r; dx <= r; dx++) {
            const xx = Math.min(w - 1, Math.max(0, x + dx));
            s += bmp.data[(yy * w + xx) * 4 + c];
          }
        }
        out.data[(y * w + x) * 4 + c] = s / n;
      }
    }
  }
  return out;
}

/** Adds seeded uniform gray noise in [-amp, amp] to each pixel. */
export function addNoise(bmp: Bitmap, amp: number, seed: number): Bitmap {
  const rnd = mulberry32(seed);
  const out = createBitmap(bmp.width, bmp.height);
  for (let i = 0; i < bmp.width * bmp.height; i++) {
    const d = (rnd() * 2 - 1) * amp;
    for (let c = 0; c < 3; c++) out.data[i * 4 + c] = bmp.data[i * 4 + c] + d;
  }
  return out;
}

/** Places bmp at (x, y) on a mid-gray (128) canvas of outW x outH. */
export function embed(bmp: Bitmap, outW: number, outH: number, x: number, y: number): Bitmap {
  const out = createBitmap(outW, outH);
  for (let i = 0; i < outW * outH; i++) {
    out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = 128;
  }
  for (let yy = 0; yy < bmp.height; yy++) {
    for (let xx = 0; xx < bmp.width; xx++) {
      const ox = x + xx;
      const oy = y + yy;
      if (ox < 0 || oy < 0 || ox >= outW || oy >= outH) continue;
      const s = (yy * bmp.width + xx) * 4;
      const d = (oy * outW + ox) * 4;
      for (let c = 0; c < 3; c++) out.data[d + c] = bmp.data[s + c];
    }
  }
  return out;
}

export function randomNoiseBitmap(w: number, h: number, seed: number): Bitmap {
  const rnd = mulberry32(seed);
  const out = createBitmap(w, h);
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) out.data[i * 4 + c] = Math.floor(rnd() * 256);
  }
  return out;
}

export function solidBitmap(w: number, h: number, v: number): Bitmap {
  const out = createBitmap(w, h);
  for (let i = 0; i < w * h; i++) out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = v;
  return out;
}
