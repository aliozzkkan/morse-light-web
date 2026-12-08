import { describe, expect, it } from 'vitest';
import { ALPHABET } from '../src/morse/alphabet';
import { morseToText, normalizeText, parseMorseInput, textToMorse } from '../src/morse/morse-text';
import { morseToSegments, unitMs } from '../src/morse/timing';

describe('ALPHABET', () => {
  it('covers A-Z, 0-9 and the punctuation set', () => {
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
      expect(ALPHABET[ch], ch).toMatch(/^[.-]+$/);
    }
    for (const ch of ['.', ',', '?', "'", '!', '/', '(', ')', '&', ':', ';', '=', '+', '-', '_', '"', '@']) {
      expect(ALPHABET[ch], ch).toMatch(/^[.-]+$/);
    }
  });

  it('has unique codes so morse decoding is unambiguous', () => {
    const codes = Object.values(ALPHABET);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe('textToMorse', () => {
  it('encodes SOS', () => {
    expect(textToMorse('SOS')).toBe('... --- ...');
  });

  it('folds Turkish letters and separates words with " / "', () => {
    expect(textToMorse('Çağrı şu')).toBe('-.-. .- --. .-. .. / ... ..-');
  });

  it('returns an empty string for empty or fully unsupported text', () => {
    expect(textToMorse('')).toBe('');
    expect(textToMorse('😀')).toBe('');
  });

  it('does not leave a stray separator where unsupported text was removed', () => {
    expect(textToMorse('hi 😀 there')).toBe('.... .. / - .... . .-. .');
  });
});

describe('normalizeText', () => {
  it('reports unsupported graphemes once, in first-seen order', () => {
    expect(normalizeText('hi 😀').dropped).toEqual(['😀']);
    expect(normalizeText('a😀b😀c😃').dropped).toEqual(['😀', '😃']);
  });

  it('counts an emoji with modifiers as one dropped item', () => {
    expect(normalizeText('ok 👍🏽').dropped).toEqual(['👍🏽']);
  });

  it('returns empty text for an emoji-only input', () => {
    expect(normalizeText('😀').text).toBe('');
  });

  it('applies Turkish folding: ı, i, İ to I and ş, ğ, ö, ü, ç', () => {
    expect(normalizeText('ıiİ').text).toBe('III');
    expect(normalizeText('şğöüç').text).toBe('SGOUC');
    expect(normalizeText('ŞĞÖÜÇ').text).toBe('SGOUC');
  });

  it('collapses whitespace runs to one space and trims', () => {
    expect(normalizeText('  a \t\n  b   ').text).toBe('A B');
  });

  it('reports no drops for supported text', () => {
    expect(normalizeText('Merhaba 1').dropped).toEqual([]);
  });
});

describe('morseToText', () => {
  it('decodes letters and words', () => {
    expect(morseToText('.... .. / -- --- .-. ...')).toBe('HI MORS');
  });

  it('returns # for an unknown code', () => {
    expect(morseToText('........')).toBe('#');
  });

  it('tolerates surrounding spaces', () => {
    expect(morseToText('   ... --- ...  ')).toBe('SOS');
  });

  it('round-trips text through textToMorse', () => {
    expect(morseToText(textToMorse('HELLO 2026'))).toBe('HELLO 2026');
  });

  it('returns an empty string for empty input', () => {
    expect(morseToText('')).toBe('');
  });
});

describe('parseMorseInput', () => {
  it('maps Unicode variants to canonical symbols', () => {
    expect(parseMorseInput('·– –··· | ···\n')).toBe('.- -... / ...');
  });

  it('maps every dot, dash and separator variant', () => {
    expect(parseMorseInput('·•∙⋅')).toBe('....');
    expect(parseMorseInput('–—−_‒')).toBe('-----');
  });

  it('normalizes spacing and trims leading and trailing separators', () => {
    expect(parseMorseInput('  .-   -...  /  ... ')).toBe('.- -... / ...');
    expect(parseMorseInput('/ .- //  -...  / ')).toBe('.- / -...');
  });

  it('collapses repeated word separators', () => {
    expect(parseMorseInput('... // ---')).toBe('... / ---');
  });
});

describe('unitMs', () => {
  it('is 1200 / wpm', () => {
    expect(unitMs(10)).toBe(120);
    expect(unitMs(20)).toBe(60);
  });
});

describe('morseToSegments', () => {
  it('builds on/off segments with letter gaps and a trailing 7-unit off', () => {
    expect(morseToSegments('. -')).toEqual([
      { on: true, units: 1 },
      { on: false, units: 3 },
      { on: true, units: 3 },
      { on: false, units: 7 },
    ]);
  });

  it('uses a 7-unit gap for word separators and merges equal states', () => {
    expect(morseToSegments('.. / .')).toEqual([
      { on: true, units: 1 },
      { on: false, units: 1 },
      { on: true, units: 1 },
      { on: false, units: 7 },
      { on: true, units: 1 },
      { on: false, units: 7 },
    ]);
  });

  it('returns an empty array for empty input', () => {
    expect(morseToSegments('')).toEqual([]);
  });
});
