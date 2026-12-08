/** Speed used for display until a first pulse has been seen. */
const DEFAULT_WPM = 15;
const MAX_SAMPLES = 12;
/** How strongly a seeded unit (from the sender's preamble) pulls the estimate, in "samples". */
const PRIOR_WEIGHT = 3;
/** Small preference for explanations in which pulses are dits (resolves pure scale ambiguity). */
const MULTIPLE_PENALTY = 0.05;
/** A rival scale must lose by at least this much cost before the estimate counts as confident. */
const CONFIDENT_MARGIN = 0.5;

/** Fastest speed considered (30 WPM): 1-frame pulses at 30 fps must not be read as 1/3 unit. */
const MIN_UNIT_MS = 40;

const ON_MULTIPLES = [1, 3];
const OFF_MULTIPLES = [1, 3, 7];

/**
 * Estimates the sender's Morse unit from observed on/off durations.
 *
 * On-pulses should last 1 or 3 units and off-gaps 1, 3 or 7 units. Every sample
 * divided by every plausible multiple is a unit candidate; the candidate that
 * explains all samples best (log-distance to the nearest multiple) wins and is
 * then refined by averaging. Pulses and gaps together resolve most dit/dah
 * ambiguity; a unit seeded from the preamble (7-unit gap) resolves the rest.
 */
export class WpmEstimator {
  private ons: number[] = [];
  private offs: number[] = [];
  private prior: number | null = null;
  private unit: number | null = null;
  private sure = false;

  addOn(ms: number): void {
    if (!(ms > 0)) return;
    this.ons.push(ms);
    if (this.ons.length > MAX_SAMPLES) this.ons.shift();
    this.recompute();
  }

  addOff(ms: number): void {
    if (!(ms > 0)) return;
    this.offs.push(ms);
    if (this.offs.length > MAX_SAMPLES) this.offs.shift();
    this.recompute();
  }

  /** Seeds the unit from external knowledge (the preamble is followed by exactly 7 units off). */
  seed(unitMs: number): void {
    if (!(unitMs > 0)) return;
    this.prior = unitMs;
    this.recompute();
  }

  hasEstimate(): boolean {
    return this.unit !== null;
  }

  /** True once the unit is seeded or the samples rule out a different dit/dah scale. */
  confident(): boolean {
    return this.sure;
  }

  unitMs(): number {
    return this.unit ?? 1200 / DEFAULT_WPM;
  }

  wpm(): number {
    return 1200 / this.unitMs();
  }

  reset(): void {
    this.ons = [];
    this.offs = [];
    this.prior = null;
    this.unit = null;
    this.sure = false;
  }

  private cost(u: number): number {
    let c = 0;
    for (const d of this.ons) c += nearest(d, u, ON_MULTIPLES).err;
    for (const g of this.offs) c += nearest(g, u, OFF_MULTIPLES).err;
    if (this.prior !== null) c += PRIOR_WEIGHT * Math.abs(Math.log(u / this.prior));
    return c;
  }

  private recompute(): void {
    const samples = [...this.ons, ...this.offs];
    if (samples.length === 0) {
      this.unit = this.prior;
      this.sure = this.prior !== null;
      return;
    }
    const candidates: number[] = this.prior !== null ? [this.prior] : [];
    for (const v of samples) for (const m of OFF_MULTIPLES) candidates.push(v / m);

    const valid = candidates.filter((u) => u >= MIN_UNIT_MS);
    if (valid.length > 0) candidates.splice(0, candidates.length, ...valid);
    let best = Infinity;
    let bestU = candidates[0];
    const scored = candidates.map((u) => {
      const c = this.cost(u);
      if (c < best) {
        best = c;
        bestU = u;
      }
      return { u, c };
    });
    let rival = Infinity;
    for (const s of scored) {
      if (Math.abs(Math.log(s.u / bestU)) > Math.log(1.5) && s.c < rival) rival = s.c;
    }

    // Refine: average the unit implied by every sample (and the prior) around the best candidate.
    let sum = 0;
    let weight = 0;
    for (const d of this.ons) {
      sum += d / nearest(d, bestU, ON_MULTIPLES).k;
      weight++;
    }
    for (const g of this.offs) {
      sum += g / nearest(g, bestU, OFF_MULTIPLES).k;
      weight++;
    }
    if (this.prior !== null) {
      sum += PRIOR_WEIGHT * this.prior;
      weight += PRIOR_WEIGHT;
    }
    this.unit = sum / weight;
    this.sure = this.prior !== null || rival - best >= CONFIDENT_MARGIN;
  }
}

/** Multiple of `u` closest (in log distance) to `v`, with its error including the dit preference. */
function nearest(v: number, u: number, multiples: number[]): { k: number; err: number } {
  let k = multiples[0];
  let err = Infinity;
  for (const m of multiples) {
    const e = Math.abs(Math.log(v / (m * u))) + (m > 1 ? MULTIPLE_PENALTY : 0);
    if (e < err) {
      err = e;
      k = m;
    }
  }
  return { k, err };
}
