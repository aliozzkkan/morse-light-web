import { parseMorseInput } from '../morse/morse-text';
import { createBitmap, fillRect, type Bitmap } from './bitmap';

const WHITE = 255;

type Line = { startsWord: boolean; letters: { code: string; sepBefore: number }[] };

/** Width in units of one letter's marks (dit 1, dah 3, 1 between elements). */
function letterUnits(code: string): number {
  let w = 0;
  for (let i = 0; i < code.length; i++) w += (code[i] === '-' ? 3 : 1) + (i > 0 ? 1 : 0);
  return w;
}

/**
 * Renders Morse as a high-contrast data strip: white bars on black. Each line starts with a
 * 5x4 unit start block, then a gap (2u, or 7u when the line begins a word) and the elements.
 * Lines break only between letters. Throws RangeError for empty Morse or a letter that
 * cannot fit on one line.
 */
export function renderStrip(morse: string, opts: { width: number; unit?: number }): Bitmap {
  const u = opts.unit ?? 4;
  const canonical = parseMorseInput(morse);
  if (canonical === '') throw new RangeError('empty morse');
  if (!/^[.\- /]+$/.test(canonical)) throw new RangeError('invalid morse characters');

  const maxUnits = Math.floor((opts.width - 4 * u) / u);
  const lines: Line[] = [];
  let line: Line | null = null;
  let used = 0;

  const words = canonical.split(' / ');
  words.forEach((word) => {
    word.split(' ').forEach((code, li) => {
      const isWordStart = li === 0;
      const lw = letterUnits(code);
      if (line) {
        const sep = isWordStart ? 7 : 3;
        if (used + sep + lw <= maxUnits) {
          line.letters.push({ code, sepBefore: sep });
          used += sep + lw;
          return;
        }
      }
      const gap = isWordStart ? 7 : 2;
      if (5 + gap + lw > maxUnits) throw new RangeError('letter does not fit on one line');
      line = { startsWord: isWordStart, letters: [{ code, sepBefore: 0 }] };
      lines.push(line);
      used = 5 + gap + lw;
    });
  });

  const n = lines.length;
  const height = (4 + n * 4 + (n - 1) * 4 + 4) * u;
  const bmp = createBitmap(opts.width, height);
  lines.forEach((ln, i) => {
    const y = (4 + i * 8) * u;
    let x = 2;
    fillRect(bmp, x * u, y, 5 * u, 4 * u, WHITE);
    x += 5 + (ln.startsWord ? 7 : 2);
    for (const { code, sepBefore } of ln.letters) {
      x += sepBefore;
      for (let k = 0; k < code.length; k++) {
        if (k > 0) x += 1;
        const w = code[k] === '-' ? 3 : 1;
        fillRect(bmp, x * u, y, w * u, 4 * u, WHITE);
        x += w;
      }
    }
  });
  return bmp;
}
