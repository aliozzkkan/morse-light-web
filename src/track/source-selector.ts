import { GRID_H, GRID_W, sampleBrightness } from './light-tracker';
import type { Box, LightSource } from './light-tracker';

export type Selection = { selectedId: number | null; box: Box | null; brightness: number | null };

const HISTORY_MS = 2000;
const SWITCH_RATIO = 1.3;
const TAP_DISTANCE = 0.12;
const FIXED_HALF = 2;

type Sample = { t: number; v: number };

function stdDev(h: Sample[]): number {
  if (h.length < 2) return 0;
  let mean = 0;
  for (const s of h) mean += s.v;
  mean /= h.length;
  let acc = 0;
  for (const s of h) acc += (s.v - mean) ** 2;
  return Math.sqrt(acc / h.length);
}

type Manual =
  | { kind: 'pending'; cx: number; cy: number }
  | { kind: 'source'; id: number }
  | { kind: 'box'; box: Box };

export class SourceSelector {
  private history = new Map<number, Sample[]>();
  private current: number | null = null;
  private manual: Manual | null = null;

  update(sources: LightSource[], grid: Float32Array, tMs: number): Selection {
    // Record history for every live source; forget the ones that are gone.
    const live = new Set(sources.map((s) => s.id));
    for (const id of [...this.history.keys()]) if (!live.has(id)) this.history.delete(id);
    for (const s of sources) {
      let h = this.history.get(s.id);
      if (!h) this.history.set(s.id, (h = []));
      h.push({ t: tMs, v: s.brightness });
      while (h.length && tMs - h[0].t > HISTORY_MS) h.shift();
    }

    if (this.manual?.kind === 'pending') this.resolveTap(this.manual, sources);

    if (this.manual?.kind === 'box') {
      return {
        selectedId: null,
        box: this.manual.box,
        brightness: sampleBrightness(grid, this.manual.box, 0),
      };
    }
    if (this.manual?.kind === 'source') {
      const lockedId = this.manual.id;
      const src = sources.find((s) => s.id === lockedId);
      if (src) {
        this.current = src.id;
        return { selectedId: src.id, box: src.box, brightness: src.brightness };
      }
      // Locked source timed out: fall back to automatic mode.
      this.manual = null;
      this.current = null;
    }

    return this.auto(sources);
  }

  /** Locks onto the source nearest the tap, or a fixed box if none is close. */
  selectAt(cx: number, cy: number): void {
    this.manual = { kind: 'pending', cx, cy };
  }

  clearManual(): void {
    this.manual = null;
    this.current = null;
  }

  private resolveTap(tap: { cx: number; cy: number }, sources: LightSource[]): void {
    let best: LightSource | null = null;
    let bestD = TAP_DISTANCE;
    for (const s of sources) {
      const d = Math.hypot(s.cx - tap.cx, s.cy - tap.cy);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    if (best) {
      this.manual = { kind: 'source', id: best.id };
      return;
    }
    const gx = Math.min(GRID_W - 1, Math.max(0, Math.floor(tap.cx * GRID_W)));
    const gy = Math.min(GRID_H - 1, Math.max(0, Math.floor(tap.cy * GRID_H)));
    const x0 = Math.min(Math.max(0, gx - FIXED_HALF), GRID_W - 1 - 2 * FIXED_HALF);
    const y0 = Math.min(Math.max(0, gy - FIXED_HALF), GRID_H - 1 - 2 * FIXED_HALF);
    this.manual = {
      kind: 'box',
      box: { x0, y0, x1: x0 + 2 * FIXED_HALF, y1: y0 + 2 * FIXED_HALF },
    };
  }

  private auto(sources: LightSource[]): Selection {
    if (this.current !== null && !sources.some((s) => s.id === this.current)) this.current = null;

    let best: LightSource | null = null;
    let bestSd = -1;
    for (const s of sources) {
      const sd = stdDev(this.history.get(s.id) ?? []);
      if (sd > bestSd) {
        bestSd = sd;
        best = s;
      }
    }
    if (best) {
      if (this.current === null) {
        this.current = best.id;
      } else if (best.id !== this.current) {
        const curSd = stdDev(this.history.get(this.current) ?? []);
        if (bestSd > curSd && bestSd >= SWITCH_RATIO * curSd) this.current = best.id;
      }
    }

    const src = sources.find((s) => s.id === this.current);
    if (!src) return { selectedId: null, box: null, brightness: null };
    return { selectedId: src.id, box: src.box, brightness: src.brightness };
  }
}
