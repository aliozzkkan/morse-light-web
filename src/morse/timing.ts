import { parseMorseInput } from './morse-text';

/** One on/off interval, measured in Morse time units. */
export type Segment = { on: boolean; units: number };

/** Duration of one Morse time unit in milliseconds (PARIS standard). */
export function unitMs(wpm: number): number {
  return 1200 / wpm;
}

/**
 * Converts canonical Morse text into light on/off segments.
 * Intra-letter gap = 1 unit, letter gap = 3 units, word gap = 7 units.
 * A 7-unit off segment is appended at the end; equal adjacent states are merged.
 */
export function morseToSegments(morse: string): Segment[] {
  const out: Segment[] = [];
  const push = (on: boolean, units: number): void => {
    const last = out[out.length - 1];
    if (last && last.on === on) {
      last.units += units;
    } else {
      out.push({ on, units });
    }
  };

  const canonical = parseMorseInput(morse);
  if (canonical === '') return out;

  for (const word of canonical.split(' / ')) {
    const letters = word.split(' ').filter((l) => l.length > 0);
    letters.forEach((letter, li) => {
      if (li > 0) push(false, 3);
      [...letter].forEach((symbol, si) => {
        if (si > 0) push(false, 1);
        if (symbol === '.') push(true, 1);
        else if (symbol === '-') push(true, 3);
      });
    });
    push(false, 7);
  }
  return out;
}
