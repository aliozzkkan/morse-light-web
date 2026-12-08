import { describe, expect, it } from 'vitest';
import { textToMorse } from '../src/morse/morse-text';
import { createBitmap, fillRect } from '../src/strip/bitmap';
import { renderStrip } from '../src/strip/render';
import { readStrip } from '../src/strip/read';
import {
  addNoise,
  boxBlur,
  embed,
  randomNoiseBitmap,
  scale,
  solidBitmap,
} from './helpers/image-ops';

describe('data strip', () => {
  const m = textToMorse('HELLO WORLD 123');
  const bmp = renderStrip(m, { width: 480 });

  it('round-trips pristine, scaled, blurred+noisy and embedded strips', () => {
    expect(readStrip(bmp)).toBe(m);
    expect(readStrip(scale(bmp, 0.6))).toBe(m);
    expect(readStrip(addNoise(boxBlur(scale(bmp, 0.75), 1), 25, 1))).toBe(m);
    expect(readStrip(embed(bmp, 700, 1200, 90, 600))).toBe(m);
  });

  it('wraps long crypto-like messages over many lines', () => {
    const long = textToMorse('ZZKX' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.repeat(12));
    expect(renderStrip(long, { width: 480 }).height).toBeGreaterThan(60);
    expect(readStrip(scale(renderStrip(long, { width: 480 }), 0.8))).toBe(long);
    expect(readStrip(renderStrip(long, { width: 480 }))).toBe(long);
  });

  it('returns null for non-strip images', () => {
    expect(readStrip(randomNoiseBitmap(400, 300, 7))).toBeNull();
    expect(readStrip(solidBitmap(400, 300, 255))).toBeNull();
    expect(readStrip(solidBitmap(400, 300, 0))).toBeNull();
    expect(readStrip({ width: 0, height: 0, data: new Uint8ClampedArray(0) })).toBeNull();
  });

  it('has exact width and derived height, white on black', () => {
    const one = renderStrip('.-', { width: 480 });
    expect(one.width).toBe(480);
    expect(one.height).toBe((4 + 4 + 4) * 4);
    expect(Array.from(one.data.slice(0, 4))).toEqual([0, 0, 0, 255]);
    const i = (4 * 4 * 480 + 2 * 4) * 4; // first pixel of the start block (x=2u, y=4u)
    expect(Array.from(one.data.slice(i, i + 4))).toEqual([255, 255, 255, 255]);
  });

  it('keeps marks inside the side margins and breaks at word boundaries', () => {
    for (const width of [200, 320, 480]) {
      for (const unit of [3, 4, 5]) {
        const long = textToMorse('THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG 0123456789 ' .repeat(2));
        const s = renderStrip(long, { width, unit });
        expect(s.width).toBe(width);
        let minX = width;
        let maxX = -1;
        for (let y = 0; y < s.height; y++) {
          for (let x = 0; x < s.width; x++) {
            if (s.data[(y * s.width + x) * 4] > 0) {
              minX = Math.min(minX, x);
              maxX = Math.max(maxX, x);
            }
          }
        }
        expect(minX).toBe(2 * unit);
        expect(maxX).toBeLessThan(width - 2 * unit);
        expect(readStrip(s)).toBe(long);
      }
    }
  });

  it('throws RangeError for empty morse or unfit letters', () => {
    expect(() => renderStrip('', { width: 480 })).toThrow(RangeError);
    expect(() => renderStrip('   ', { width: 480 })).toThrow(RangeError);
    expect(() => renderStrip('-----', { width: 40 })).toThrow(RangeError);
  });

  it('reads a large image quickly', () => {
    const noise = randomNoiseBitmap(2000, 2000, 3);
    const t = Date.now();
    expect(readStrip(noise)).toBeNull();
    expect(Date.now() - t).toBeLessThan(10_000); // generous: CI machines vary
  });

  it('reads genuine one-letter strips', () => {
    expect(readStrip(renderStrip('.', { width: 480 }))).toBe('.');
    expect(readStrip(renderStrip('-', { width: 480 }))).toBe('-');
    expect(readStrip(embed(renderStrip('.', { width: 480 }), 700, 500, 40, 200))).toBe('.');
  });

  it('round-trips unit 6, also downscaled to 0.4', () => {
    const m6 = textToMorse('HELLO WORLD 123');
    const s6 = renderStrip(m6, { width: 720, unit: 6 });
    expect(readStrip(s6)).toBe(m6);
    expect(readStrip(scale(s6, 0.4))).toBe(m6);
  });

  it('rejects ordinary UI shapes', () => {
    const probe = createBitmap(300, 200);
    fillRect(probe, 40, 40, 24, 24, 255);
    fillRect(probe, 80, 40, 6, 24, 255);
    expect(readStrip(probe)).toBeNull();
    const icons = createBitmap(400, 300);
    for (let i = 0; i < 5; i++) fillRect(icons, 20, 20 + i * 50, 30, 30, 255);
    fillRect(icons, 70, 20, 8, 30, 255);
    fillRect(icons, 85, 20, 20, 30, 255);
    expect(readStrip(icons)).toBeNull();
    const glyphs = createBitmap(400, 100);
    for (let i = 0; i < 20; i++) fillRect(glyphs, 10 + i * 18, 30, 4 + (i % 3) * 4, 30, 255);
    expect(readStrip(glyphs)).toBeNull();
    const grad = createBitmap(400, 300);
    for (let y = 0; y < 300; y++) for (let x = 0; x < 400; x++) fillRect(grad, x, y, 1, 1, Math.floor((x / 400) * 255));
    expect(readStrip(grad)).toBeNull();
  });

  it('finds a short strip among decoys', () => {
    const real = renderStrip(textToMorse('SOS'), { width: 480 });
    const img = embed(real, 800, 700, 200, 400);
    fillRect(img, 20, 400, 100, 40, 0);
    fillRect(img, 30, 410, 24, 24, 255);
    fillRect(img, 70, 410, 6, 24, 255);
    for (let i = 0; i < 3; i++) {
      fillRect(img, 195, 30 + i * 60, 60, 60, 0);
      fillRect(img, 202, 36 + i * 60, 24, 24, 255);
    }
    expect(readStrip(img)).toBe(textToMorse('SOS'));
  });

  it('treats transparent pixels as background', () => {
    const t = renderStrip(textToMorse('SOS'), { width: 480 });
    for (let i = 0; i < t.width * t.height; i++) {
      if (t.data[i * 4] === 0) {
        t.data[i * 4] = t.data[i * 4 + 1] = t.data[i * 4 + 2] = 255;
        t.data[i * 4 + 3] = 0;
      }
    }
    expect(readStrip(t)).toBe(textToMorse('SOS'));
  });
});
