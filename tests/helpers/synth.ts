import { morseToSegments, unitMs } from '../../src/morse/timing';

/** Deterministic pseudo-random value in [-1, 1) for a given integer index (and optional seed). */
export function seededNoise(i: number, seed = 0): number {
  let h = (Math.imul(i | 0, 0x9e3779b1) ^ Math.imul((seed | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h / 0x100000000) * 2 - 1;
}

export type SynthOptions = {
  /** Peak noise amplitude added to every sample. */
  noise?: number;
  seed?: number;
  low?: number;
  high?: number;
  /** Each element duration is scaled by 1 +/- jitter (uniform, seeded). */
  jitter?: number;
  /** Prepend the 1 s preamble and 7 units off (default true). */
  preamble?: boolean;
};

/** One transmission inside a synthetic stream: optional preamble, then the morse (ending with 7 units off). */
export type SynthPart = { morse: string; preamble?: boolean };

/**
 * Brightness stream as a camera would see the sender: 2 s dark, the 1 s preamble
 * plus 7 units off, the message, then 2 s dark. Sampled at `fps`.
 */
export function synthBrightness(
  morse: string,
  wpm: number,
  fps: number,
  opts: SynthOptions = {},
): { v: number; t: number }[] {
  return synthParts([{ morse, preamble: opts.preamble ?? true }], wpm, fps, opts);
}

/** Like synthBrightness, but for several transmissions back to back (e.g. a looping GIF). */
export function synthParts(
  parts: SynthPart[],
  wpm: number,
  fps: number,
  opts: SynthOptions = {},
): { v: number; t: number }[] {
  const { noise = 0, seed = 0, low = 0.1, high = 0.9, jitter = 0 } = opts;
  const u = unitMs(wpm);
  const edges: { on: boolean; ms: number }[] = [{ on: false, ms: 2000 }];
  let k = 0;
  for (const part of parts) {
    if (part.preamble ?? true) edges.push({ on: true, ms: 1000 }, { on: false, ms: 7 * u });
    for (const s of morseToSegments(part.morse)) {
      const scale = 1 + jitter * seededNoise(k++, seed + 101);
      edges.push({ on: s.on, ms: s.units * u * scale });
    }
  }
  edges.push({ on: false, ms: 2000 });

  const total = edges.reduce((a, e) => a + e.ms, 0);
  const out: { v: number; t: number }[] = [];
  const dt = 1000 / fps;
  let edgeIdx = 0;
  let edgeEnd = edges[0].ms;
  for (let n = 0, t = 0; t < total; n++, t = n * dt) {
    while (t >= edgeEnd && edgeIdx < edges.length - 1) {
      edgeIdx++;
      edgeEnd += edges[edgeIdx].ms;
    }
    const base = edges[edgeIdx].on ? high : low;
    out.push({ v: base + noise * seededNoise(n, seed), t });
  }
  return out;
}
