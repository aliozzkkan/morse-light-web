import { normalizeText, textToMorse } from '../morse/morse-text';
import { morseToSegments } from '../morse/timing';
import { playSegments } from '../send/player';
import { encryptToText } from '../crypto/packet';

export type Mode = 'plain' | 'crypto';
export type Validation =
  | { ok: true }
  | { ok: false; reason: 'empty' | 'unsupported' | 'tooLong'; dropped?: string[] };

export const MAX_PLAIN = 300;
export const MAX_CRYPTO = 200;
/** Crypto also caps the UTF-8 size, so emoji-heavy text cannot make a huge packet. */
export const MAX_CRYPTO_BYTES = 600;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function graphemeCount(s: string): number {
  let n = 0;
  for (const _ of segmenter.segment(s)) n++;
  return n;
}

export function validateOutgoing(text: string, mode: Mode): Validation {
  if (text.trim() === '') return { ok: false, reason: 'empty' };
  if (graphemeCount(text) > (mode === 'crypto' ? MAX_CRYPTO : MAX_PLAIN)) {
    return { ok: false, reason: 'tooLong' };
  }
  if (mode === 'crypto') {
    if (new TextEncoder().encode(text).length > MAX_CRYPTO_BYTES) return { ok: false, reason: 'tooLong' };
    return { ok: true };
  }
  const { text: normalized, dropped } = normalizeText(text);
  if (normalized === '') return { ok: false, reason: 'unsupported', dropped };
  return { ok: true };
}

export type Outgoing = { morse: string; estMs: (wpm: number) => number };

export async function prepareOutgoing(text: string, mode: Mode, password = ''): Promise<Outgoing> {
  let morse: string;
  if (mode === 'crypto') {
    if (password === '') throw new Error('password required');
    morse = textToMorse(await encryptToText(text, password));
  } else {
    morse = textToMorse(text);
  }
  const segments = morseToSegments(morse);
  return {
    morse,
    estMs: (wpm) =>
      playSegments(segments, { wpm, preamble: true, onChange: () => {}, clock: nullClock }).totalMs,
  };
}

// Never fires: we only need totalMs, not actual playback.
const nullClock = {
  now: () => 0,
  setTimeout: () => 0,
  clearTimeout: () => {},
};
