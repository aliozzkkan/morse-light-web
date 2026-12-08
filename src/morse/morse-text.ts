import { ALPHABET } from './alphabet';

const DECODE: ReadonlyMap<string, string> = new Map(
  Object.entries(ALPHABET).map(([char, code]) => [code, char] as const),
);

// Turkish folding applied before uppercasing (İ is not handled by toUpperCase).
const TURKISH_FOLD: Readonly<Record<string, string>> = {
  Ç: 'C', ç: 'C',
  Ğ: 'G', ğ: 'G',
  İ: 'I', ı: 'I', i: 'I',
  Ö: 'O', ö: 'O',
  Ş: 'S', ş: 'S',
  Ü: 'U', ü: 'U',
};

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * Uppercases and Turkish-folds text, keeping only characters the alphabet can send.
 * Each unsupported grapheme is listed once in `dropped` (first-seen order).
 * Whitespace runs collapse to one space, and the result is trimmed.
 */
export function normalizeText(text: string): { text: string; dropped: string[] } {
  let out = '';
  const dropped: string[] = [];
  for (const { segment } of segmenter.segment(text.normalize('NFC'))) {
    if (/^\s+$/u.test(segment)) {
      if (!out.endsWith(' ')) out += ' ';
      continue;
    }
    const folded = [...segment].map((ch) => TURKISH_FOLD[ch] ?? ch).join('').toUpperCase();
    if ([...folded].every((ch) => Object.hasOwn(ALPHABET, ch))) {
      out += folded;
    } else if (!dropped.includes(segment)) {
      dropped.push(segment);
    }
  }
  return { text: out.trim(), dropped };
}

/** Encodes text as canonical Morse: letters separated by " ", words by " / ". */
export function textToMorse(text: string): string {
  const { text: normalized } = normalizeText(text);
  if (normalized === '') return '';
  return normalized
    .split(' ')
    .map((word) => [...word].map((ch) => ALPHABET[ch]).join(' '))
    .join(' / ');
}

/** Decodes canonical (or loosely formatted) Morse back to text. Unknown codes become `#`. */
export function morseToText(morse: string): string {
  const canonical = parseMorseInput(morse);
  if (canonical === '') return '';
  return canonical
    .split(' / ')
    .map((word) => word.split(' ').map((code) => DECODE.get(code) ?? '#').join(''))
    .join(' ');
}

/** Converts Unicode Morse variants into the canonical `.`, `-`, single-space, ` / ` form. */
export function parseMorseInput(raw: string): string {
  return raw
    .replace(/[·•∙⋅]/g, '.')
    .replace(/[–—−_‒]/g, '-')
    .replace(/\|/g, '/')
    .replace(/\s+/g, ' ')
    .replace(/\s*\/[/\s]*/g, ' / ')
    .trim()
    .replace(/^(?:\/\s*)+|(?:\s*\/)+$/g, '')
    .trim();
}
