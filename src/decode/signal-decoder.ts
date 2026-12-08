import { morseToText } from '../morse/morse-text';
import { WpmEstimator } from './wpm';

export type DecoderEvent =
  | { type: 'level'; value: number }
  | { type: 'on' }
  | { type: 'off' }
  | { type: 'char'; code: string; char: string }
  | { type: 'word' }
  | { type: 'wpm'; value: number }
  /** A preamble-length pulse just ended: a new transmission starts here. */
  | { type: 'preamble' };

/** EMA smoothing factor for incoming brightness. */
const EMA_ALPHA = 0.8;
/** Length of the sliding window used to find the dark and bright levels. */
const WINDOW_MS = 3000;
/** Light turns on above lo + ON_FRACTION * (hi - lo), off below lo + OFF_FRACTION * (hi - lo). */
const ON_FRACTION = 0.55;
const OFF_FRACTION = 0.4;
/** Minimum bright-dark contrast (0..1 brightness) before anything counts as a signal. */
const MIN_CONTRAST = 0.1;
/** Contrast must also exceed this multiple of the noise estimate (lower quartile of sample-to-sample steps). */
const NOISE_CONTRAST_FACTOR = 14;
/** Transitions closer than this to the previous one are ignored. */
const MIN_PULSE_MS = 15;
/** Silence (in units) after which the pending character / a word is closed. */
const CHAR_GAP_UNITS = 2;
const WORD_GAP_UNITS = 5;
/** On-pulses longer than this many units are preamble/noise, not elements. */
const MAX_PULSE_UNITS = 6;
/** Longest off-gap (ms) recorded as a speed sample before any estimate exists. */
const MAX_GAP_MS_UNSEEDED = 2500;
/** Pulse length range (ms) that counts as the sender's 1000 ms preamble. */
const PREAMBLE_MIN_MS = 700;
const PREAMBLE_MAX_MS = 1400;
/**
 * Once the speed is known, a preamble must also be clearly longer than a dah
 * (3 units, plus jitter). Matters at slow speeds, where 6 units exceed 700 ms.
 */
const PREAMBLE_MIN_UNITS = 3.8;
/** Same limit before any unit estimate exists. */
const MAX_PULSE_MS_UNSEEDED = 850;

type Item = { kind: 'char'; code: string } | { kind: 'word' };

/**
 * Turns a stream of brightness samples (about 30 per second) into Morse
 * characters. Thresholds adapt to the ambient level through a sliding window;
 * timing adapts to the sender's speed through a WpmEstimator.
 */
export class SignalDecoder {
  private readonly est = new WpmEstimator();
  private ema: number | null = null;
  private win: { v: number; t: number }[] = [];
  private isOn = false;
  private lastTransition = 0;
  private started = false;
  /** Raw alternating on/off durations (ms, starting with an on) not yet turned into characters. */
  private seq: { on: boolean; ms: number }[] = [];
  /** A preamble-length pulse has just ended; the next off-gap is exactly 7 units. */
  private afterPreamble = false;
  private items: Item[] = [];
  private lastWpm = 0;
  private prev: { v: number; t: number } | null = null;

  push(brightness: number, tMs: number): DecoderEvent[] {
    const events: DecoderEvent[] = [];
    this.ema = this.ema === null ? brightness : this.ema + EMA_ALPHA * (brightness - this.ema);
    const v = this.ema;
    events.push({ type: 'level', value: v });

    const prev = this.prev;
    this.prev = { v, t: tMs };
    this.win.push({ v, t: tMs });
    while (this.win.length > 0 && this.win[0].t < tMs - WINDOW_MS) this.win.shift();

    if (!this.started) {
      this.started = true;
      this.lastTransition = tMs;
      return events;
    }

    let lo = Infinity;
    let hi = -Infinity;
    for (const w of this.win) {
      if (w.v < lo) lo = w.v;
      if (w.v > hi) hi = w.v;
    }
    const range = hi - lo;
    const hasSignal = range >= Math.max(MIN_CONTRAST, NOISE_CONTRAST_FACTOR * this.noiseLevel());
    const sinceTransition = tMs - this.lastTransition;
    /** Time at which the filtered level crossed `thr`, interpolated between the last two samples. */
    const crossing = (thr: number): number => {
      if (!prev || prev.v === v) return tMs;
      const f = (thr - prev.v) / (v - prev.v);
      return prev.t + Math.min(1, Math.max(0, f)) * (tMs - prev.t);
    };

    if (!this.isOn) {
      if (hasSignal && v > lo + ON_FRACTION * range && sinceTransition >= MIN_PULSE_MS) {
        const at = Math.max(this.lastTransition, crossing(lo + ON_FRACTION * range));
        this.startPulse(at, events);
        this.isOn = true;
        this.lastTransition = at;
        events.push({ type: 'on' });
      } else {
        this.closeGaps(tMs, false, events);
      }
    } else if (
      (!hasSignal || v < lo + OFF_FRACTION * range) &&
      sinceTransition >= MIN_PULSE_MS
    ) {
      const at = Math.max(this.lastTransition, crossing(lo + OFF_FRACTION * range));
      const pulseMs = at - this.lastTransition;
      this.isOn = false;
      this.lastTransition = at;
      events.push({ type: 'off' });
      this.endPulse(pulseMs, events);
    }
    return events;
  }

  text(): string {
    let s = '';
    for (const it of this.items) s += it.kind === 'char' ? morseToText(it.code) : ' ';
    return s.trimEnd();
  }

  morse(): string {
    let s = '';
    for (const it of this.items) {
      if (it.kind === 'word') s += ' / ';
      else s += (s !== '' && !s.endsWith('/ ') ? ' ' : '') + it.code;
    }
    return s.replace(/ \/ $/, '');
  }

  /**
   * Forgets the decoded characters (a new message starts) while keeping the
   * signal levels and the speed estimate.
   */
  clearMessage(): void {
    this.items = [];
    this.seq = [];
  }

  reset(): void {
    this.est.reset();
    this.ema = null;
    this.win = [];
    this.isOn = false;
    this.lastTransition = 0;
    this.started = false;
    this.seq = [];
    this.items = [];
    this.lastWpm = 0;
    this.prev = null;
    this.afterPreamble = false;
  }

  /** Robust noise estimate: lower quartile of |step| between consecutive window samples. */
  private noiseLevel(): number {
    if (this.win.length < 12) return Infinity; // warm-up: no detection yet
    const steps: number[] = [];
    for (let i = 1; i < this.win.length; i++) steps.push(Math.abs(this.win[i].v - this.win[i - 1].v));
    steps.sort((a, b) => a - b);
    return steps[Math.floor(steps.length / 4)];
  }

  /** Handles the silence that ends at an on-edge: seeds from the preamble, records the gap, closes characters. */
  private startPulse(at: number, events: DecoderEvent[]): void {
    const gap = at - this.lastTransition;
    if (this.afterPreamble) {
      this.afterPreamble = false;
      const unit = gap / 7;
      if (unit >= 15 && unit <= 500) {
        this.est.seed(unit);
        this.emitWpm(events);
      }
      return;
    }
    const plausible = this.est.hasEstimate() ? gap <= 10 * this.est.unitMs() : gap <= MAX_GAP_MS_UNSEEDED;
    if (this.seq.length > 0 && plausible) {
      this.est.addOff(gap);
      this.seq.push({ on: false, ms: gap });
    }
    this.closeGaps(at, true, events);
  }

  private endPulse(ms: number, events: DecoderEvent[]): void {
    const seeded = this.est.hasEstimate();
    const limit = seeded ? MAX_PULSE_UNITS * this.est.unitMs() : MAX_PULSE_MS_UNSEEDED;
    const preamble =
      ms >= PREAMBLE_MIN_MS &&
      ms <= PREAMBLE_MAX_MS &&
      (seeded ? ms >= PREAMBLE_MIN_UNITS * this.est.unitMs() : ms >= MAX_PULSE_MS_UNSEEDED);
    if (preamble || ms > limit) {
      // Preamble or noise: neither an element nor a speed sample. It ends any word in progress.
      this.commit(events);
      this.afterPreamble = preamble;
      if (preamble) events.push({ type: 'preamble' });
      return;
    }
    this.est.addOn(ms);
    this.seq.push({ on: true, ms });
    this.emitWpm(events);
  }

  private emitWpm(events: DecoderEvent[]): void {
    const wpm = Math.round(this.est.wpm() * 10) / 10;
    if (wpm !== this.lastWpm) {
      this.lastWpm = wpm;
      events.push({ type: 'wpm', value: wpm });
    }
  }

  /**
   * Closes pending characters / a word once the silence is long enough. While the
   * unit is still ambiguous, characters are held back (their raw timings are
   * re-segmented later) unless the silence is word-length.
   */
  private closeGaps(tMs: number, atOnEdge: boolean, events: DecoderEvent[]): void {
    const silence = tMs - this.lastTransition;
    const unit = this.est.unitMs();
    if (!atOnEdge && this.seq.length > 0) {
      // Silence is still running: the trailing gap is not in seq yet.
      if (silence >= CHAR_GAP_UNITS * unit && (this.est.confident() || silence >= WORD_GAP_UNITS * unit)) {
        this.commit(events);
      }
    } else if (atOnEdge && this.seq.length > 0 && this.est.confident() && silence >= CHAR_GAP_UNITS * unit) {
      this.commit(events);
    }
    const last = this.items[this.items.length - 1];
    if (this.seq.length === 0 && last && last.kind === 'char' && silence >= WORD_GAP_UNITS * unit) {
      this.items.push({ kind: 'word' });
      events.push({ type: 'word' });
    }
  }

  /** Segments all raw timings into characters/words using the current unit. */
  private commit(events: DecoderEvent[]): void {
    if (this.seq.length === 0) return;
    const unit = this.est.unitMs();
    let code = '';
    const flush = (): void => {
      if (code === '') return;
      this.items.push({ kind: 'char', code });
      events.push({ type: 'char', code, char: morseToText(code) });
      code = '';
    };
    for (const e of this.seq) {
      if (e.on) {
        code += e.ms < 2 * unit ? '.' : '-';
      } else if (e.ms >= WORD_GAP_UNITS * unit) {
        flush();
        this.items.push({ kind: 'word' });
        events.push({ type: 'word' });
      } else if (e.ms >= CHAR_GAP_UNITS * unit) {
        flush();
      }
    }
    flush();
    this.seq = [];
  }
}
