import { describe, expect, it } from 'vitest';
import { GRID_H, GRID_W, LightTracker, sampleBrightness } from '../src/track/light-tracker';
import type { Box } from '../src/track/light-tracker';
import { SourceSelector } from '../src/track/source-selector';
import { seededNoise } from './helpers/synth';

expect.extend({
  toContainCell(box: Box | null, x: number, y: number) {
    const pass = !!box && x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
    return {
      pass,
      message: () => `expected box ${JSON.stringify(box)} ${pass ? 'not ' : ''}to contain cell (${x}, ${y})`,
    };
  },
});

declare module 'vitest' {
  interface Assertion {
    toContainCell(x: number, y: number): void;
  }
  interface AsymmetricMatchersContaining {
    toContainCell(x: number, y: number): void;
  }
}

function background(frame: number, seed = 1): Float32Array {
  const g = new Float32Array(GRID_W * GRID_H);
  for (let i = 0; i < g.length; i++) g[i] = 0.1 + 0.03 * seededNoise(i + frame * 7919, seed);
  return g;
}

/** Paints a size x size square centered on cell (cx, cy). */
function paint(g: Float32Array, cx: number, cy: number, v: number, size = 3) {
  const h = Math.floor(size / 2);
  for (let y = cy - h; y <= cy - h + size - 1; y++)
    for (let x = cx - h; x <= cx - h + size - 1; x++)
      if (x >= 0 && x < GRID_W && y >= 0 && y < GRID_H) g[y * GRID_W + x] = v;
}

const FRAME_MS = 1000 / 30;

function runScenario(o: {
  steady: [number, number];
  blinking: [number, number];
  frames: number;
  tapAt?: [number, number];
}) {
  const tracker = new LightTracker();
  const selector = new SourceSelector();
  if (o.tapAt) selector.selectAt(o.tapAt[0], o.tapAt[1]);
  let lastBox: Box | null = null;
  const ids: (number | null)[] = [];
  const blinkerIds = new Set<number>();
  for (let f = 0; f < o.frames; f++) {
    const g = background(f);
    paint(g, o.steady[0], o.steady[1], 0.9);
    const on = Math.floor(f / 4) % 2 === 0;
    if (on) paint(g, o.blinking[0], o.blinking[1], 0.95);
    const t = f * FRAME_MS;
    const sources = tracker.update(g, t);
    for (const s of sources)
      if (Math.abs(s.cx - (o.blinking[0] + 0.5) / GRID_W) < 0.02) blinkerIds.add(s.id);
    const sel = selector.update(sources, g, t);
    lastBox = sel.box;
    ids.push(sel.selectedId);
  }
  const tail = ids.slice(Math.floor(o.frames / 2));
  return {
    lastBox,
    idStableAcrossOff: tail.every((id) => id !== null && id === tail[0]),
    blinkerIds,
  };
}

describe('LightTracker', () => {
  it('returns nothing for a flat dim frame', () => {
    expect(new LightTracker().update(new Float32Array(GRID_W * GRID_H).fill(0.1), 0)).toEqual([]);
  });

  it('finds a blob with normalized center and sampled brightness', () => {
    const g = background(0);
    paint(g, 40, 30, 0.9);
    const [s] = new LightTracker().update(g, 0);
    expect(s.id).toBe(1);
    expect(s.cx).toBeCloseTo(40.5 / GRID_W, 5);
    expect(s.cy).toBeCloseTo(30.5 / GRID_H, 5);
    expect(s.box).toEqual({ x0: 39, y0: 29, x1: 41, y1: 31 });
    expect(s.brightness).toBeCloseTo(sampleBrightness(g, s.box), 6);
  });

  it('ignores components smaller than 4 cells', () => {
    const g = background(0);
    paint(g, 10, 10, 0.95, 1);
    paint(g, 40, 30, 0.95, 2);
    paint(g, 60, 40, 0.95, 3);
    const out = new LightTracker().update(g, 0);
    expect(out.length).toBe(2);
  });

  it('keeps an id when the source moves', () => {
    const tr = new LightTracker();
    let id = -1;
    for (let f = 0; f < 30; f++) {
      const g = background(f);
      paint(g, 20 + f, 30, 0.95);
      const [s] = tr.update(g, f * FRAME_MS);
      if (f === 0) id = s.id;
      expect(s.id).toBe(id);
    }
  });

  it('keeps a vanished source with its last box until 1500 ms, then drops it', () => {
    const tr = new LightTracker();
    const g = background(0);
    paint(g, 20, 20, 0.95);
    paint(g, 60, 40, 0.95);
    const first = tr.update(g, 0);
    expect(first.length).toBe(2);
    const dark = background(1);
    paint(dark, 20, 20, 0.95);
    const mid = tr.update(dark, 1000);
    expect(mid.length).toBe(2);
    const gone = mid.find((s) => s.cx > 0.5)!;
    expect(gone.box).toEqual({ x0: 59, y0: 39, x1: 61, y1: 41 });
    const late = tr.update(dark, 1600);
    expect(late.length).toBe(1);
  });

  it('keeps tracks through a flat frame, then expires them', () => {
    const tr = new LightTracker();
    const g = background(0);
    paint(g, 20, 20, 0.95);
    tr.update(g, 0);
    expect(tr.update(new Float32Array(GRID_W * GRID_H).fill(0.1), 500).length).toBe(1);
    expect(tr.update(new Float32Array(GRID_W * GRID_H).fill(0.1), 1600).length).toBe(0);
  });

  it('returns at most 4 sources, sorted by id', () => {
    const g = background(0);
    const spots: [number, number, number][] = [
      [10, 10, 0.95], [30, 10, 0.93], [50, 10, 0.91], [10, 40, 0.89], [30, 40, 0.87], [50, 40, 0.85],
    ];
    for (const [x, y, v] of spots) paint(g, x, y, v);
    const out = new LightTracker().update(g, 0);
    expect(out.length).toBe(4);
    expect(out.map((s) => s.id)).toEqual([...out.map((s) => s.id)].sort((a, b) => a - b));
  });

  it('restarts ids after reset()', () => {
    const tr = new LightTracker();
    const g = background(0);
    paint(g, 20, 20, 0.95);
    tr.update(g, 0);
    tr.reset();
    expect(tr.update(g, 10)[0].id).toBe(1);
  });
});

describe('SourceSelector', () => {
  it('auto-selects the blinking source and keeps it through OFF periods', () => {
    const sel = runScenario({ steady: [20, 20], blinking: [60, 40], frames: 120 });
    expect(sel.lastBox).toContainCell(60, 40);
    expect(sel.idStableAcrossOff).toBe(true);
    expect(sel.blinkerIds.size).toBe(1);
  });

  it('tap selects the steady source', () => {
    const sel2 = runScenario({
      steady: [20, 20],
      blinking: [60, 40],
      frames: 60,
      tapAt: [20 / 80, 20 / 60],
    });
    expect(sel2.lastBox).toContainCell(20, 20);
  });

  it('tap with no source nearby uses a fixed 5x5 box, clamped to the grid', () => {
    const s = new SourceSelector();
    s.selectAt(0, 0);
    const g = background(0);
    const r = s.update([], g, 0);
    expect(r.selectedId).toBeNull();
    expect(r.box).toEqual({ x0: 0, y0: 0, x1: 4, y1: 4 });
    expect(r.brightness).not.toBeNull();
  });

  it('clearManual returns to auto mode', () => {
    const tracker = new LightTracker();
    const s = new SourceSelector();
    s.selectAt(20 / 80, 20 / 60);
    for (let f = 0; f < 90; f++) {
      const g = background(f);
      paint(g, 20, 20, 0.9);
      if (Math.floor(f / 4) % 2 === 0) paint(g, 60, 40, 0.95);
      const src = tracker.update(g, f * FRAME_MS);
      const r = s.update(src, g, f * FRAME_MS);
      if (f === 45) {
        expect(r.box).toContainCell(20, 20);
        s.clearManual();
      }
      if (f === 89) expect(r.box).toContainCell(60, 40);
    }
  });

  it('clears selection when the selected source times out', () => {
    const tracker = new LightTracker();
    const s = new SourceSelector();
    const g = background(0);
    paint(g, 20, 20, 0.95);
    let r = s.update(tracker.update(g, 0), g, 0);
    expect(r.selectedId).toBe(1);
    const flat = new Float32Array(GRID_W * GRID_H).fill(0.1);
    r = s.update(tracker.update(flat, 2000), flat, 2000);
    expect(r).toEqual({ selectedId: null, box: null, brightness: null });
  });
});
