import { GRID_H, GRID_W } from '../../src/track/light-tracker';
import { seededNoise, synthParts } from './synth';
import type { SynthPart } from './synth';

export type GridOptions = {
  wpm: number;
  blink: [number, number];
  steady?: [number, number];
  fps?: number;
  preamble?: boolean;
  /** Several transmissions back to back; replaces `morse` when given. */
  parts?: SynthPart[];
};

function stamp(g: Float32Array, [x, y]: [number, number], v: number): void {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) g[(y + dy) * GRID_W + x + dx] = v;
}

/** Camera frames of a blinking 3x3 light (plus an optional steady one) over a noisy dark background. */
export function synthGrids(morse: string, o: GridOptions): { grid: Float32Array; t: number }[] {
  const fps = o.fps ?? 30;
  const parts = o.parts ?? [{ morse, preamble: o.preamble ?? true }];
  const samples = synthParts(parts, o.wpm, fps, { low: 0, high: 1 });
  return samples.map((s, n) => {
    const grid = new Float32Array(GRID_W * GRID_H);
    for (let i = 0; i < grid.length; i++) grid[i] = 0.1 + 0.03 * seededNoise(i + n * 7919, 5);
    if (o.steady) stamp(grid, o.steady, 0.9);
    if (s.v > 0.5) stamp(grid, o.blink, 0.95);
    return { grid, t: s.t };
  });
}
