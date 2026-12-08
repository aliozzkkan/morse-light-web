import { unitMs } from '../morse/timing';
import type { Segment } from '../morse/timing';

/** Minimal timing source. Injected in tests; the default uses the browser clock. */
export type Clock = {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

export type PlayOptions = {
  wpm: number;
  /** Prepend 1000 ms ON followed by 7 units OFF (lets the receiver calibrate). */
  preamble?: boolean;
  onChange: (on: boolean) => void;
  clock?: Clock;
};

export type PlayHandle = {
  stop(): void;
  done: Promise<void>;
  totalMs: number;
};

const PREAMBLE_ON_MS = 1000;
const WORD_GAP_UNITS = 7;

const defaultClock: Clock = {
  now: () => performance.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** A state change at `at` ms after start; `end` marks the final tick at totalMs. */
type StateChange = { at: number; on: boolean; end?: true };

/**
 * Plays light segments as on/off changes. Each change is scheduled against the
 * absolute target (start + cumulative ms), so timer lateness does not accumulate.
 * `onChange` fires only when the state actually changes; the light is always
 * turned off when playback ends, whether naturally or via `stop()`.
 */
export function playSegments(segments: Segment[], opts: PlayOptions): PlayHandle {
  const clock = opts.clock ?? defaultClock;
  const unit = unitMs(opts.wpm);

  const intervals: { on: boolean; ms: number }[] = [];
  if (opts.preamble) {
    intervals.push({ on: true, ms: PREAMBLE_ON_MS }, { on: false, ms: WORD_GAP_UNITS * unit });
  }
  for (const seg of segments) intervals.push({ on: seg.on, ms: seg.units * unit });

  const events: StateChange[] = [];
  let cursor = 0;
  let lit = false;
  for (const iv of intervals) {
    if (iv.on !== lit) {
      events.push({ at: cursor, on: iv.on });
      lit = iv.on;
    }
    cursor += iv.ms;
  }
  const totalMs = cursor;
  events.push({ at: totalMs, on: false, end: true });

  lit = false;
  let index = 0;
  let finished = false;
  let handle: unknown;
  const start = clock.now();
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });

  const finish = (): void => {
    finished = true;
    handle = undefined;
    resolveDone();
  };

  const setLit = (on: boolean): void => {
    if (on === lit) return;
    lit = on;
    opts.onChange(on);
  };

  const run = (): void => {
    while (!finished && index < events.length) {
      const ev = events[index];
      const delay = start + ev.at - clock.now();
      if (delay > 0) {
        handle = clock.setTimeout(tick, delay);
        return;
      }
      index++;
      if (ev.end) {
        setLit(false);
        finish();
        return;
      }
      setLit(ev.on);
    }
  };

  const tick = (): void => {
    handle = undefined;
    if (finished) return;
    run();
  };

  run();

  return {
    totalMs,
    done,
    stop(): void {
      if (finished) return;
      if (handle !== undefined) clock.clearTimeout(handle);
      setLit(false);
      finish();
    },
  };
}
