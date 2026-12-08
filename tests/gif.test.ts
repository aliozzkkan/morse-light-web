import { describe, expect, it } from 'vitest';
import { decompressFrames, parseGIF, type ParsedFrame } from 'gifuct-js';
import { morseToSegments } from '../src/morse/timing';
import { textToMorse } from '../src/morse/morse-text';
import { buildMorseGif } from '../src/gif/export';
import { readStrip } from '../src/strip/read';
import type { Bitmap } from '../src/strip/bitmap';
import { scale } from './helpers/image-ops';

type Frame = ParsedFrame;

/** gifuct patch (RGBA) -> Bitmap. Frames are full-size here. */
function frameToBitmap(frame: Frame, width: number): Bitmap {
  const { dims, patch } = frame;
  expect(dims.width).toBe(width);
  return { width: dims.width, height: dims.height, data: new Uint8ClampedArray(patch) };
}

function decode(gif: Uint8Array): Frame[] {
  return decompressFrames(parseGIF(gif.buffer as ArrayBuffer), true) as Frame[];
}

/** Composites frames onto a full canvas honoring dims and disposal (1 = keep, 2 = clear). */
function composite(frames: Frame[], width: number, height: number): Bitmap {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const f of frames) {
    const { left, top, width: fw, height: fh } = f.dims;
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const s = (y * fw + x) * 4;
        if (f.patch[s + 3] === 0) continue;
        const d = ((top + y) * width + left + x) * 4;
        data.set(f.patch.subarray(s, s + 4), d);
      }
    }
    expect(f.disposalType).toBe(1);
  }
  return { width, height, data };
}

describe('buildMorseGif', () => {
  const m = textToMorse('SOS');
  const px = (b: Bitmap, x: number, y: number): number[] => {
    const i = (y * b.width + x) * 4;
    return [b.data[i], b.data[i + 1], b.data[i + 2]];
  };

  it('starts every loop with the preamble; first frame carries the strip', () => {
    const frames = decode(buildMorseGif(m, { wpm: 10 }));
    // preamble on + 7 units off, then one frame per message segment
    expect(frames.length).toBe(morseToSegments(m).length + 2);
    expect(frames[0].delay).toBe(1000);
    expect(frames[1].delay).toBe(840);
    expect(frames[2].delay).toBe(120);
    expect(readStrip(frameToBitmap(frames[0], 480))).toBe(m);
  });

  it('frame delays follow on/off order: preamble on, off, then the message', () => {
    const frames = decode(buildMorseGif(m, { wpm: 10 }));
    const h = frames[0].dims.height;
    const segs = morseToSegments(m);
    const on = [true, false, ...segs.map((s) => s.on)];
    for (let i = 0; i < frames.length; i++) {
      const c = px(composite(frames.slice(0, i + 1), 480, h), 240, 160);
      expect(c, `frame ${i}`).toEqual(on[i] ? [0xff, 0xf6, 0xd5] : [0x22, 0x22, 0x22]);
    }
    expect(frames.slice(2).map((f) => f.delay)).toEqual(segs.map((s) => s.units * 120));
  });

  it('later frames are the light sub-rectangle only', () => {
    const frames = decode(buildMorseGif(m, { wpm: 10 }));
    expect(frames[1].dims.width).toBeLessThan(480);
    expect(frames[1].dims.height).toBeLessThanOrEqual(320);
    expect(frames[1].dims).toMatchObject({ left: 128, top: 48, width: 224, height: 224 });
  });

  it('composited final canvas still reads the strip, also at 0.4x', () => {
    const frames = decode(buildMorseGif(m, { wpm: 10 }));
    const h = frames[0].dims.height;
    const last = composite(frames, 480, h);
    expect(readStrip(last)).toBe(m);
    expect(readStrip(scale(last, 0.4))).toBe(m);
  });

  it('light disc toggles between on and off colors', () => {
    const frames = decode(buildMorseGif(m, { wpm: 10 }));
    const h = frames[0].dims.height;
    expect(px(composite(frames.slice(0, 1), 480, h), 240, 160)).toEqual([0xff, 0xf6, 0xd5]);
    expect(px(composite(frames.slice(0, 2), 480, h), 240, 160)).toEqual([0x22, 0x22, 0x22]);
    expect(px(composite(frames.slice(0, 3), 480, h), 240, 160)).toEqual([0xff, 0xf6, 0xd5]);
  });

  it('throws RangeError on empty morse', () => {
    expect(() => buildMorseGif('', { wpm: 10 })).toThrow(RangeError);
  });

  it('builds a 200-char message quickly and under 3 MB', () => {
    const long = textToMorse('K7QX2M9PLR4TNB8VZ3HC6DJ5WY1FG0A'.repeat(7).slice(0, 200));
    const t = performance.now();
    const gif = buildMorseGif(long, { wpm: 10 });
    expect(performance.now() - t).toBeLessThan(10_000); // generous: CI machines vary
    expect(gif.length).toBeLessThan(3 * 1024 * 1024);
  });
});
