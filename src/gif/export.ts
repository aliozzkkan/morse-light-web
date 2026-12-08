import { GIFEncoder } from 'gifenc';
import { morseToSegments, unitMs, type Segment } from '../morse/timing';
import { renderStrip } from '../strip/render';

const LIGHT_HEIGHT = 320;
const RADIUS = 110;
// Strip unit 6 keeps the strip decodable after chat apps downscale the GIF to ~0.4x.
const STRIP_UNIT = 6;
const COLOR_DEPTH = 2; // 4-color palette
/** Preamble at the start of every loop: 1000 ms on, then 7 units off (same as screen sending). */
const PREAMBLE_ON_MS = 1000;
const PREAMBLE_OFF_UNITS = 7;

// Palette indices.
const BLACK = 0;
const WHITE = 1;
const LIGHT_ON = 2;
const LIGHT_OFF = 3;
const PALETTE = [
  [0x00, 0x00, 0x00],
  [0xff, 0xff, 0xff],
  [0xff, 0xf6, 0xd5],
  [0x22, 0x22, 0x22],
];

/** Builds an indexed frame: light disc (color idx) on black on top, the strip rows below. */
function buildFrame(width: number, disc: number, strip: Uint8Array): Uint8Array {
  const buf = new Uint8Array(width * LIGHT_HEIGHT + strip.length);
  const cx = width / 2;
  const cy = LIGHT_HEIGHT / 2;
  for (let y = 0; y < LIGHT_HEIGHT; y++) {
    const dy = y + 0.5 - cy;
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - cx;
      buf[y * width + x] = dx * dx + dy * dy <= RADIUS * RADIUS ? disc : BLACK;
    }
  }
  buf.set(strip, width * LIGHT_HEIGHT);
  return buf;
}

/**
 * Builds a looping GIF that blinks the Morse as light in the top area, with the same
 * high-contrast data strip under every frame. Every loop starts with the preamble
 * (1000 ms on, 7 units off), so a camera reading the loop sees where each copy of
 * the message begins. Throws RangeError for empty Morse.
 */
export function buildMorseGif(morse: string, opts: { wpm: number; width?: number }): Uint8Array {
  const width = opts.width ?? 480;
  const segments = morseToSegments(morse);
  if (segments.length === 0) throw new RangeError('empty morse');

  const bmp = renderStrip(morse, { width, unit: STRIP_UNIT });
  const strip = new Uint8Array(bmp.width * bmp.height);
  for (let i = 0; i < strip.length; i++) strip[i] = bmp.data[i * 4] > 127 ? WHITE : BLACK;

  const frames = [buildFrame(width, LIGHT_OFF, strip), buildFrame(width, LIGHT_ON, strip)];
  const height = LIGHT_HEIGHT + bmp.height;
  const ms = unitMs(opts.wpm);
  const centis = (seg: Segment): number => Math.round(Math.round(seg.units * ms) / 10);
  // Frames after the first: the preamble's off gap, then the message.
  const rest: { on: boolean; cs: number }[] = [
    { on: false, cs: centis({ on: false, units: PREAMBLE_OFF_UNITS }) },
    ...segments.map((seg) => ({ on: seg.on, cs: centis(seg) })),
  ];

  // Later frames only repaint the disc's bounding box; frame 1 (full canvas, strip included)
  // persists because every frame uses disposal 1 ("do not dispose").
  const boxW = Math.min(2 * (RADIUS + 2), width);
  const boxH = Math.min(2 * (RADIUS + 2), LIGHT_HEIGHT);
  const left = Math.floor((width - boxW) / 2);
  const top = Math.floor((LIGHT_HEIGHT - boxH) / 2);

  // Only two distinct sub-images exist, so LZW-encode each once (graphic control ext + image
  // block, no header) and splice copies with the per-segment delay patched in.
  const blocks = frames.map((buf) => {
    const sub = new Uint8Array(boxW * boxH);
    for (let y = 0; y < boxH; y++) {
      const o = (top + y) * width + left;
      sub.set(buf.subarray(o, o + boxW), y * boxW);
    }
    const e = GIFEncoder({ auto: false });
    e.writeFrame(sub, boxW, boxH, { first: false, colorDepth: COLOR_DEPTH, delay: 0, dispose: 1 });
    const b = e.bytes();
    // Image descriptor follows the 8-byte GCE: 0x2C, left, top (uint16 LE), then size.
    b[9] = left & 0xff;
    b[10] = left >> 8;
    b[11] = top & 0xff;
    b[12] = top >> 8;
    return b;
  });

  const enc = GIFEncoder({ auto: false });
  enc.writeHeader();
  // Frame 1 (full canvas, strip included) is the preamble's on pulse.
  enc.writeFrame(frames[1], width, height, {
    first: true,
    palette: PALETTE,
    colorDepth: COLOR_DEPTH,
    delay: PREAMBLE_ON_MS,
    repeat: 0,
    dispose: 1,
  });
  for (const { on, cs } of rest) {
    const block = blocks[on ? 1 : 0].slice();
    block[4] = cs & 0xff; // GCE delay (little-endian centiseconds)
    block[5] = (cs >> 8) & 0xff;
    enc.stream.writeBytesView(block);
  }
  enc.finish();
  return enc.bytes();
}
