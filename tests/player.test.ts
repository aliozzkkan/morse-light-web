import { describe, expect, it, vi } from 'vitest';
import { playSegments } from '../src/send/player';
import type { Clock } from '../src/send/player';
import { morseToSegments } from '../src/morse/timing';
import type { Segment } from '../src/morse/timing';

type FakeClock = Clock & { advance(ms: number): void };

/**
 * Manual clock. Timers fire in due order when `advance` passes their due time.
 * `lateMs` makes every timer fire `lateMs` after its requested delay, to model
 * a sluggish event loop.
 */
function createFakeClock(lateMs = 0): FakeClock {
  let time = 0;
  let seq = 0;
  const timers: { id: number; due: number; fn: () => void }[] = [];
  return {
    now: () => time,
    setTimeout(fn, ms) {
      const id = ++seq;
      timers.push({ id, due: time + Math.max(0, ms) + lateMs, fn });
      return id;
    },
    clearTimeout(handle) {
      const idx = timers.findIndex((t) => t.id === handle);
      if (idx >= 0) timers.splice(idx, 1);
    },
    advance(ms) {
      const end = time + ms;
      for (;;) {
        let next = -1;
        for (let i = 0; i < timers.length; i++) {
          const t = timers[i];
          if (t.due <= end && (next < 0 || t.due < timers[next].due)) next = i;
        }
        if (next < 0) break;
        const [t] = timers.splice(next, 1);
        time = t.due;
        t.fn();
      }
      time = end;
    },
  };
}

/** Plays `segments` on a fake clock to completion; returns [ms relative to start, on] pairs. */
function recordPlay(
  segments: Segment[],
  opts: { wpm: number; preamble?: boolean },
  lateMs = 0,
): [number, boolean][] {
  const clock = createFakeClock(lateMs);
  const start = clock.now();
  const events: [number, boolean][] = [];
  const h = playSegments(segments, {
    ...opts,
    onChange: (on) => events.push([clock.now() - start, on]),
    clock,
  });
  clock.advance(h.totalMs);
  return events;
}

describe('playSegments', () => {
  it('plays the preamble then the segments with the expected trace', () => {
    expect(recordPlay(morseToSegments('. -'), { wpm: 10, preamble: true })).toEqual([
      [0, true],
      [1000, false],
      [1840, true],
      [1960, false],
      [2320, true],
      [2680, false],
    ]);
  });

  it('plays segments without a preamble', () => {
    expect(recordPlay(morseToSegments('. -'), { wpm: 10 })).toEqual([
      [0, true],
      [120, false],
      [480, true],
      [840, false],
    ]);
  });

  it('reports totalMs as segment time, plus preamble when enabled', () => {
    const clock = createFakeClock();
    const noPre = playSegments(morseToSegments('. -'), { wpm: 10, onChange() {}, clock });
    expect(noPre.totalMs).toBe(1680);
    noPre.stop();

    const withPre = playSegments(morseToSegments('. -'), {
      wpm: 10,
      preamble: true,
      onChange() {},
      clock,
    });
    expect(withPre.totalMs).toBe(3520);
    withPre.stop();
  });

  it('plays only the preamble when segments are empty', () => {
    expect(recordPlay([], { wpm: 10, preamble: true })).toEqual([
      [0, true],
      [1000, false],
    ]);
  });

  it('resolves immediately with no calls when there is nothing to play', async () => {
    const onChange = vi.fn();
    const clock = createFakeClock();
    const h = playSegments([], { wpm: 10, onChange, clock });
    expect(h.totalMs).toBe(0);
    await expect(h.done).resolves.toBeUndefined();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('resolves done when playback finishes naturally', async () => {
    const clock = createFakeClock();
    const h = playSegments(morseToSegments('...'), { wpm: 10, onChange() {}, clock });
    clock.advance(h.totalMs);
    await expect(h.done).resolves.toBeUndefined();
  });

  it('ends with onChange(false) when segments stop on', async () => {
    const onChange = vi.fn();
    const clock = createFakeClock();
    const h = playSegments([{ on: true, units: 2 }], { wpm: 10, onChange, clock });
    clock.advance(h.totalMs);
    await h.done;
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('stop() during an on-phase turns the light off and resolves done', async () => {
    const onChange = vi.fn();
    const clock = createFakeClock();
    const h = playSegments(morseToSegments('...'), { wpm: 10, onChange, clock });
    clock.advance(60);
    h.stop();
    await h.done;
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(onChange.mock.calls).toEqual([[true], [false]]);
    clock.advance(10_000);
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('stop() during an off-phase does not announce a change', async () => {
    const onChange = vi.fn();
    const clock = createFakeClock();
    const h = playSegments(morseToSegments('. -'), { wpm: 10, onChange, clock });
    clock.advance(200); // on for 120 ms, then off
    h.stop();
    await h.done;
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('a second stop() is a no-op', async () => {
    const onChange = vi.fn();
    const clock = createFakeClock();
    const h = playSegments(morseToSegments('...'), { wpm: 10, onChange, clock });
    h.stop();
    const callsAfterFirst = onChange.mock.calls.length;
    h.stop();
    expect(onChange.mock.calls.length).toBe(callsAfterFirst);
    await expect(h.done).resolves.toBeUndefined();
  });

  it('keeps ideal timing when every timer fires late (no accumulated drift)', () => {
    const segments = morseToSegments('.-.-.-.-.-.-');
    const opts = { wpm: 10 };
    const ideal = recordPlay(segments, opts);
    const late = recordPlay(segments, opts, 7);

    expect(late.map(([, on]) => on)).toEqual(ideal.map(([, on]) => on));
    expect(late.length).toBeGreaterThan(5);
    for (let i = 0; i < ideal.length; i++) {
      const drift = late[i][0] - ideal[i][0];
      expect(drift, `event ${i}`).toBeGreaterThanOrEqual(0);
      expect(drift, `event ${i}`).toBeLessThanOrEqual(7);
    }
  });
});
