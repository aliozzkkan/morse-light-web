import { parseMorseInput } from '../morse/morse-text';
import type { Bitmap } from './bitmap';

type Comps = {
  count: number;
  x0: Int32Array;
  y0: Int32Array;
  x1: Int32Array;
  y1: Int32Array;
  area: Int32Array;
};

function toGray(img: Bitmap): Uint8Array {
  const n = img.width * img.height;
  const g = new Uint8Array(n);
  const d = img.data;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    g[i] = (((d[p] * 299 + d[p + 1] * 587 + d[p + 2] * 114) / 1000) * d[p + 3]) / 255; // transparent = black
  }
  return g;
}

/** Otsu threshold over histogram levels >= lo; bright means gray > result. -1 if degenerate. */
function otsu(hist: Int32Array, lo: number): number {
  let total = 0;
  let sum = 0;
  let distinct = 0;
  for (let i = lo; i < 256; i++) {
    total += hist[i];
    sum += i * hist[i];
    if (hist[i] > 0) distinct++;
  }
  if (distinct < 2) return -1;
  let wB = 0;
  let sB = 0;
  let best = -1;
  let bestT = -1;
  for (let t = lo; t < 255; t++) {
    wB += hist[t];
    sB += t * hist[t];
    const wF = total - wB;
    if (wB === 0 || wF === 0) continue;
    const diff = sB / wB - (sum - sB) / wF;
    const v = wB * wF * diff * diff;
    if (v > best) {
      best = v;
      bestT = t;
    }
  }
  return bestT;
}

/** 4-connected components of the bright mask, with bounding boxes and areas. */
function label(mask: Uint8Array, w: number, h: number): Comps {
  const labels = new Int32Array(w * h);
  // 4-connectivity yields at most ceil(w*h/2) provisional labels.
  const parent = new Int32Array((w * h >> 1) + 2);
  let next = 1;
  const find = (a: number): number => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const l = x > 0 ? labels[i - 1] : 0;
      const t = y > 0 ? labels[i - w] : 0;
      if (l === 0 && t === 0) {
        labels[i] = next;
        parent[next] = next;
        next++;
      } else if (l !== 0 && t !== 0) {
        const a = find(l);
        const b = find(t);
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
        labels[i] = Math.min(a, b);
      } else {
        labels[i] = l || t;
      }
    }
  }
  const n = next;
  const c: Comps = {
    count: n,
    x0: new Int32Array(n).fill(0x7fffffff),
    y0: new Int32Array(n).fill(0x7fffffff),
    x1: new Int32Array(n).fill(-1),
    y1: new Int32Array(n).fill(-1),
    area: new Int32Array(n),
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = labels[y * w + x];
      if (l === 0) continue;
      const r = find(l);
      if (x < c.x0[r]) c.x0[r] = x;
      if (x > c.x1[r]) c.x1[r] = x;
      if (y < c.y0[r]) c.y0[r] = y;
      if (y > c.y1[r]) c.y1[r] = y;
      c.area[r]++;
    }
  }
  return c;
}

const MAX_CANDIDATES = 3000;

function decodeAt(gray: Uint8Array, w: number, h: number, thr: number): string | null {
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = gray[i] > thr ? 1 : 0;
  const c = label(mask, w, h);

  // Solid, bar-like components (any element or start block), sorted by left edge.
  const solid: number[] = [];
  for (let i = 1; i < c.count; i++) {
    if (c.area[i] === 0) continue;
    const cw = c.x1[i] - c.x0[i] + 1;
    const ch = c.y1[i] - c.y0[i] + 1;
    if (ch >= 5 && cw >= 1 && c.area[i] >= 0.6 * cw * ch && cw <= 2 * ch) solid.push(i);
  }
  solid.sort((a, b) => c.x0[a] - c.x0[b]);
  const sx = solid.map((i) => c.x0[i]);
  const firstAfter = (x: number): number => {
    let lo = 0;
    let hi = sx.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sx[mid] > x) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };

  // Start block candidates: squarish solid blocks with an element-like neighbour on the right.
  const cands: number[] = [];
  for (const i of solid) {
    const bw = c.x1[i] - c.x0[i] + 1;
    const bh = c.y1[i] - c.y0[i] + 1;
    const ratio = bw / bh;
    if (bw < 6 || bh < 5 || ratio < 0.9 || ratio > 1.6) continue;
    if (c.area[i] < 0.7 * bw * bh) continue;
    let ok = false;
    for (let k = firstAfter(c.x1[i]); k < solid.length; k++) {
      const j = solid[k];
      const gap = c.x0[j] - c.x1[i] - 1;
      if (gap > 8 * bw) break;
      if (gap < 0.2 * bw) continue;
      const jw = c.x1[j] - c.x0[j] + 1;
      const jh = c.y1[j] - c.y0[j] + 1;
      if (Math.abs(jh - bh) > 0.3 * bh) continue;
      if (Math.abs(c.y0[j] - c.y0[i]) > 0.3 * bh) continue;
      if (jw < 0.08 * bw || jw > 0.9 * bw) continue;
      ok = true;
      break;
    }
    if (ok) {
      cands.push(i);
      if (cands.length >= MAX_CANDIDATES) break;
    }
  }
  if (cands.length === 0) return null;

  // Group candidate blocks into possible strips: equal height, left-aligned, and stacked at
  // whole multiples of the 8u line pitch. Try the biggest groups first; accept the first one
  // whose lines all validate.
  const seen = new Set<string>();
  const groups: number[][] = [];
  for (const sd of cands) {
    const sh = c.y1[sd] - c.y0[sd] + 1;
    const su = (c.x1[sd] - c.x0[sd] + 1) / 5;
    const group: number[] = [];
    for (const m of cands) {
      const mh = c.y1[m] - c.y0[m] + 1;
      if (Math.abs(mh - sh) > 0.15 * sh) continue;
      if (Math.abs(c.x0[m] - c.x0[sd]) > Math.max(2, 0.6 * su)) continue;
      if (m !== sd) {
        const dy = Math.abs(c.y0[m] - c.y0[sd]);
        const k = Math.round(dy / (8 * su));
        if (k < 1 || Math.abs(dy - k * 8 * su) > Math.max(2, 0.04 * dy + 0.5 * su)) continue;
      }
      group.push(m);
    }
    group.sort((x, y) => c.y0[x] - c.y0[y]);
    const key = group.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    groups.push(group);
  }
  groups.sort((x, y) => y.length - x.length || c.y0[x[0]] - c.y0[y[0]]);

  for (const group of groups.slice(0, 8)) {
    const lines: { startsWord: boolean; text: string }[] = [];
    for (const blk of group) {
      const line = decodeLine(mask, w, h, c, solid, blk);
      if (!line) break;
      lines.push(line);
    }
    if (lines.length !== group.length) continue;
    let out = lines[0].text;
    for (let i = 1; i < lines.length; i++) {
      out += (lines[i].startsWord ? ' / ' : ' ') + lines[i].text;
    }
    const canonical = parseMorseInput(out);
    if (canonical !== '') return canonical;
  }
  return null;
}

/** True when (almost) no bright pixel lies in the box; out-of-image area counts as dark. */
function isDark(mask: Uint8Array, w: number, h: number, x0: number, x1: number, y0: number, y1: number): boolean {
  let bright = 0;
  let total = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      total++;
      if (x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x]) bright++;
    }
  }
  return total === 0 || bright <= 0.1 * total;
}

function decodeLine(
  mask: Uint8Array,
  w: number,
  h: number,
  c: Comps,
  solid: number[],
  b: number,
): { startsWord: boolean; text: string } | null {
  const bx0 = c.x0[b];
  const by0 = c.y0[b];
  const by1 = c.y1[b];
  const bh = by1 - by0 + 1;
  const u = (c.x1[b] - bx0 + 1) / 5;

  // Right end of the line: follow aligned elements until a gap longer than 12u.
  let xEnd = c.x1[b];
  for (const j of solid) {
    if (c.x0[j] <= c.x1[b]) continue;
    const jh = c.y1[j] - c.y0[j] + 1;
    if (Math.abs(jh - bh) > 0.3 * bh || Math.abs(c.y0[j] - by0) > 0.3 * bh) continue;
    if (c.x0[j] - xEnd - 1 > 12 * u) break;
    if (c.x1[j] > xEnd) xEnd = c.x1[j];
  }

  // Per-column majority vote inside the middle half of the block's height.
  const ya = by0 + Math.round(bh * 0.25);
  const yb = Math.max(ya, by1 - Math.round(bh * 0.25));
  const rows = yb - ya + 1;
  const cols: boolean[] = [];
  for (let x = bx0; x <= xEnd; x++) {
    let n = 0;
    for (let y = ya; y <= yb; y++) n += mask[y * w + x];
    cols.push(n * 2 > rows);
  }

  // Run-length decode; runs shorter than 0.3u are compression flicker and get merged away.
  const runs: { bright: boolean; len: number }[] = [];
  for (const v of cols) {
    const last = runs[runs.length - 1];
    if (last && last.bright === v) last.len++;
    else runs.push({ bright: v, len: 1 });
  }
  for (let r = 1; r < runs.length; ) {
    if (runs[r].len >= 0.3 * u) {
      r++;
    } else if (r + 1 < runs.length) {
      runs[r - 1].len += runs[r].len + runs[r + 1].len;
      runs.splice(r, 2);
    } else {
      runs[r - 1].len += runs[r].len;
      runs.splice(r, 1);
    }
  }
  if (runs.length < 3 || !runs[0].bright) return null;

  // Structure checks: dark margin around the block and after the line, a 2u/7u start gap,
  // and run lengths that quantize to 1/3 (marks) and 1/3/7 (gaps) units.
  const pu = Math.max(1, Math.ceil(u));
  const bx1 = c.x1[b];
  if (!isDark(mask, w, h, bx0 - pu, bx0 - 1, by0, by1)) return null;
  if (!isDark(mask, w, h, bx0, bx1, by0 - pu, by0 - 1)) return null;
  if (!isDark(mask, w, h, bx0, bx1, by1 + 1, by1 + pu)) return null;
  if (!isDark(mask, w, h, xEnd + 1, xEnd + Math.ceil(1.5 * u), by0, by1)) return null;
  const g0 = runs[1].len / u;
  if (runs[1].bright || !((g0 >= 1.4 && g0 <= 3.2) || (g0 >= 5 && g0 <= 10))) return null;
  const startsWord = g0 >= 5;

  let text = '';
  let letter = '';
  let sep = ' ';
  let elements = 0;
  let invalid = 0;
  const flush = (): void => {
    if (letter) text += (text ? sep : '') + letter;
    letter = '';
  };
  for (let r = 2; r < runs.length; r++) {
    const q = runs[r].len / u;
    if (runs[r].bright) {
      if (q >= 0.45 && q <= 1.7) letter += '.';
      else if (q >= 2.2 && q <= 4.2) letter += '-';
      else {
        invalid++;
        letter += q < 2 ? '.' : '-';
      }
      elements++;
    } else if (q >= 0.45 && q <= 1.8) {
      // element gap
    } else if (q >= 2.2 && q <= 4.4) {
      flush();
      sep = ' ';
    } else if (q >= 5 && q <= 10) {
      flush();
      sep = ' / ';
    } else {
      invalid++;
      if (q >= 2) {
        flush();
        sep = q >= 5 ? ' / ' : ' ';
      }
    }
  }
  flush();
  if (elements === 0) return null;
  if (invalid > Math.floor(0.1 * (runs.length - 2))) return null;
  return { startsWord, text };
}

/**
 * Reads Morse from a data strip anywhere inside an image (rescaled, blurred, noisy or
 * embedded). Returns canonical Morse, or null when no strip is found. Never throws.
 */
export function readStrip(img: Bitmap): string | null {
  try {
    const { width: w, height: h } = img;
    if (w < 8 || h < 8 || img.data.length < w * h * 4) return null;
    const gray = toGray(img);
    const hist = new Int32Array(256);
    for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
    let lo = 0;
    while (hist[lo] === 0) lo++;
    let hi = 255;
    while (hist[hi] === 0) hi--;
    if (hi - lo < 64) return null;
    const t1 = otsu(hist, 0);
    if (t1 < 0) return null;
    const first = decodeAt(gray, w, h, t1);
    if (first !== null) return first;
    // Mid-gray surroundings (e.g. an embedded screenshot): re-threshold among the bright levels.
    const t2 = otsu(hist, t1 + 1);
    if (t2 > t1) return decodeAt(gray, w, h, t2);
    return null;
  } catch {
    return null;
  }
}
