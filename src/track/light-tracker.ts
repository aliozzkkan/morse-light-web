export const GRID_W = 80;
export const GRID_H = 60;

/** Inclusive cell rectangle. */
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type LightSource = { id: number; cx: number; cy: number; box: Box; brightness: number };

const MAX_SOURCES = 4;
const MIN_COMPONENT = 4;
const MATCH_DISTANCE = 0.12;
const TIMEOUT_MS = 1500;
const THRESHOLD_RATIO = 0.65;
const ABS_MIN = 0.45;
const MIN_RANGE = 0.15;

/** Mean luma of the box grown by `pad` cells on every side (clamped to the grid). */
export function sampleBrightness(grid: Float32Array, box: Box, pad = 1): number {
  const x0 = Math.max(0, box.x0 - pad);
  const y0 = Math.max(0, box.y0 - pad);
  const x1 = Math.min(GRID_W - 1, box.x1 + pad);
  const y1 = Math.min(GRID_H - 1, box.y1 + pad);
  let sum = 0;
  let n = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      sum += grid[y * GRID_W + x];
      n++;
    }
  }
  return n > 0 ? sum / n : 0;
}

type Blob = { cx: number; cy: number; box: Box; mean: number };
type Track = { id: number; cx: number; cy: number; box: Box; lastSeen: number };

function detectBlobs(grid: Float32Array): Blob[] {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < grid.length; i++) {
    const v = grid[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (max - min < MIN_RANGE) return [];
  const threshold = Math.max(min + THRESHOLD_RATIO * (max - min), ABS_MIN);

  const visited = new Uint8Array(GRID_W * GRID_H);
  const blobs: Blob[] = [];
  const stack: number[] = [];
  for (let start = 0; start < visited.length; start++) {
    if (visited[start] || grid[start] < threshold) continue;
    visited[start] = 1;
    stack.push(start);
    let count = 0;
    let sx = 0;
    let sy = 0;
    let sv = 0;
    let x0 = GRID_W;
    let y0 = GRID_H;
    let x1 = -1;
    let y1 = -1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % GRID_W;
      const y = (i - x) / GRID_W;
      count++;
      sx += x;
      sy += y;
      sv += grid[i];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const nbrs = [
        x > 0 ? i - 1 : -1,
        x < GRID_W - 1 ? i + 1 : -1,
        y > 0 ? i - GRID_W : -1,
        y < GRID_H - 1 ? i + GRID_W : -1,
      ];
      for (const n of nbrs) {
        if (n < 0 || visited[n]) continue;
        visited[n] = 1;
        if (grid[n] >= threshold) stack.push(n);
      }
    }
    if (count < MIN_COMPONENT) continue;
    blobs.push({
      cx: (sx / count + 0.5) / GRID_W,
      cy: (sy / count + 0.5) / GRID_H,
      box: { x0, y0, x1, y1 },
      mean: sv / count,
    });
  }
  return blobs;
}

export class LightTracker {
  private tracks: Track[] = [];
  private nextId = 1;

  update(grid: Float32Array, tMs: number): LightSource[] {
    const blobs = detectBlobs(grid);

    // Greedy nearest pairs first.
    const pairs: { b: number; k: number; d: number }[] = [];
    blobs.forEach((blob, b) =>
      this.tracks.forEach((tr, k) => {
        const d = Math.hypot(blob.cx - tr.cx, blob.cy - tr.cy);
        if (d < MATCH_DISTANCE) pairs.push({ b, k, d });
      }),
    );
    pairs.sort((p, q) => p.d - q.d);
    const blobTrack = new Map<number, Track>();
    const usedTracks = new Set<number>();
    for (const p of pairs) {
      if (blobTrack.has(p.b) || usedTracks.has(p.k)) continue;
      blobTrack.set(p.b, this.tracks[p.k]);
      usedTracks.add(p.k);
    }

    // Matched/new blobs, brightest first.
    const order = blobs.map((_, i) => i).sort((a, b) => blobs[b].mean - blobs[a].mean);
    const matched: Track[] = [];
    for (const bi of order) {
      const blob = blobs[bi];
      let tr = blobTrack.get(bi);
      if (!tr) tr = { id: this.nextId++, cx: blob.cx, cy: blob.cy, box: blob.box, lastSeen: tMs };
      tr.cx = blob.cx;
      tr.cy = blob.cy;
      tr.box = blob.box;
      tr.lastSeen = tMs;
      matched.push(tr);
    }
    // Alive but unmatched (e.g. blinking light currently off), ranked after.
    const alive = this.tracks.filter(
      (tr) => !matched.includes(tr) && tMs - tr.lastSeen <= TIMEOUT_MS,
    );

    this.tracks = [...matched, ...alive].slice(0, MAX_SOURCES).sort((a, b) => a.id - b.id);
    return this.tracks.map((tr) => ({
      id: tr.id,
      cx: tr.cx,
      cy: tr.cy,
      box: tr.box,
      brightness: sampleBrightness(grid, tr.box),
    }));
  }

  reset(): void {
    this.tracks = [];
    this.nextId = 1;
  }
}
