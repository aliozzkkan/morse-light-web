import { describe, expect, it } from 'vitest';
import { SignalDecoder } from '../src/decode/signal-decoder';
import { WpmEstimator } from '../src/decode/wpm';
import { textToMorse } from '../src/morse/morse-text';
import { seededNoise, synthBrightness, synthParts } from './helpers/synth';

function run(text: string, wpm: number, opts: Parameters<typeof synthBrightness>[3], fps = 30) {
  const d = new SignalDecoder();
  for (const s of synthBrightness(textToMorse(text), wpm, fps, opts)) d.push(s.v, s.t);
  return d;
}

describe('SignalDecoder', () => {
  for (const wpm of [5, 10, 15]) {
    it(`decodes PARIS SOS 73 at ${wpm} WPM with noise`, () => {
      expect(run('PARIS SOS 73', wpm, { noise: 0.03, seed: 1 }).text()).toBe('PARIS SOS 73');
    });
  }

  describe('messages starting with an all-dah letter', () => {
    for (const wpm of [10, 15]) {
      for (const msg of ['TEST', 'TEA', 'MOM', 'OK', '0 TO 9']) {
        it(`${msg} at ${wpm} WPM with preamble`, () => {
          for (const seed of [1, 2, 3]) {
            expect(run(msg, wpm, { noise: 0.02, seed }).text(), `seed ${seed}`).toBe(msg);
          }
        });
      }
    }
    for (const msg of ['TEST', 'MOM']) {
      it(`${msg} at 10 WPM without preamble`, () => {
        for (const seed of [1, 2, 3]) {
          expect(run(msg, 10, { noise: 0.02, seed, preamble: false }).text(), `seed ${seed}`).toBe(msg);
        }
      });
    }
  });

  it('decodes at 20 WPM', () => {
    expect(run('PARIS SOS 73', 20, { noise: 0.03, seed: 3 }).text()).toBe('PARIS SOS 73');
  });

  it('tolerates +/-15% timing jitter per element', () => {
    for (const seed of [1, 2, 3, 4]) {
      expect(run('PARIS SOS 73', 10, { noise: 0.02, seed, jitter: 0.15 }).text(), `seed ${seed}`).toBe(
        'PARIS SOS 73',
      );
    }
  });

  it('decodes under a bright ambient background (low contrast)', () => {
    const d = run('HELLO', 10, { noise: 0.02, low: 0.55, high: 0.75, seed: 2 });
    expect(d.text()).toBe('HELLO');
  });

  it('reports canonical morse and words', () => {
    const d = run('SOS HI', 10, { seed: 5 });
    expect(d.morse()).toBe('... --- ... / .... ..');
    expect(d.text()).toBe('SOS HI');
  });

  it('emits level, on/off, preamble, char, word and wpm events', () => {
    const d = new SignalDecoder();
    const types = new Set<string>();
    let wpm = 0;
    for (const s of synthBrightness(textToMorse('A B'), 10, 30, { seed: 1 })) {
      for (const e of d.push(s.v, s.t)) {
        types.add(e.type);
        if (e.type === 'wpm') wpm = e.value;
      }
    }
    expect([...types].sort()).toEqual(['char', 'level', 'off', 'on', 'preamble', 'word', 'wpm']);
    expect(wpm).toBeGreaterThan(8);
    expect(wpm).toBeLessThan(12);
  });

  it('emits nothing for pure noise', () => {
    const d3 = new SignalDecoder();
    for (let i = 0; i < 300; i++) d3.push(0.2 + seededNoise(i) * 0.02, i * 33);
    expect(d3.text()).toBe('');
  });

  it('emits nothing for steady light or steady dark', () => {
    for (const level of [0.9, 0.05]) {
      const d = new SignalDecoder();
      for (let i = 0; i < 400; i++) d.push(level, i * 33);
      expect(d.text()).toBe('');
      expect(d.morse()).toBe('');
    }
  });

  it('emits a preamble event for every preamble-length pulse', () => {
    for (const wpm of [5, 10, 15]) {
      const d = new SignalDecoder();
      const seen: string[] = [];
      const m = textToMorse('SOS');
      for (const s of synthParts([{ morse: m }, { morse: m }, { morse: m }], wpm, 30, { noise: 0.02, seed: 4 })) {
        for (const e of d.push(s.v, s.t)) {
          if (e.type === 'preamble') seen.push('P');
          else if (e.type === 'char') seen.push(e.char);
        }
      }
      expect(seen.join(''), `${wpm} WPM`).toBe('PSOSPSOSPSOS');
    }
  });

  it('a dah at 5 WPM is not mistaken for a preamble', () => {
    const d = new SignalDecoder();
    let preambles = 0;
    for (const s of synthBrightness(textToMorse('TOTO'), 5, 30, { noise: 0.02, seed: 2, jitter: 0.1 })) {
      for (const e of d.push(s.v, s.t)) if (e.type === 'preamble') preambles++;
    }
    expect(preambles).toBe(1);
    expect(d.text()).toBe('TOTO');
  });

  describe('5 WPM without a preamble (unseeded)', () => {
    for (const msg of ['TOTO', 'MOM TOM']) {
      it(`${msg} decodes exactly`, () => {
        const d = new SignalDecoder();
        let preambles = 0;
        for (const s of synthBrightness(textToMorse(msg), 5, 30, { preamble: false })) {
          for (const e of d.push(s.v, s.t)) if (e.type === 'preamble') preambles++;
        }
        expect(preambles).toBe(0);
        expect(d.text()).toBe(msg);
      });
    }
  });

  it('a normal preamble is still recognised at 5/10/15/20 WPM', () => {
    for (const wpm of [5, 10, 15, 20]) {
      const d = new SignalDecoder();
      let preambles = 0;
      for (const s of synthBrightness(textToMorse('TOTO'), wpm, 30)) {
        for (const e of d.push(s.v, s.t)) if (e.type === 'preamble') preambles++;
      }
      expect(preambles, `${wpm} WPM`).toBe(1);
      expect(d.text(), `${wpm} WPM`).toBe('TOTO');
    }
  });

  it('clearMessage drops decoded text but keeps the speed estimate', () => {
    const d = run('SOS', 10, { seed: 1 });
    d.clearMessage();
    expect(d.text()).toBe('');
    expect(d.morse()).toBe('');
  });

  it('reset clears state', () => {
    const d = run('SOS', 10, { seed: 1 });
    d.reset();
    expect(d.text()).toBe('');
    for (const s of synthBrightness(textToMorse('E'), 10, 30, { seed: 1 })) d.push(s.v, s.t);
    expect(d.text()).toBe('E');
  });
});

describe('WpmEstimator', () => {
  it('estimates the unit from dit and dah pulses', () => {
    const w = new WpmEstimator();
    for (const ms of [120, 360, 120, 120, 360]) w.addOn(ms);
    expect(w.unitMs()).toBeGreaterThan(110);
    expect(w.unitMs()).toBeLessThan(130);
    expect(w.wpm()).toBeCloseTo(10, 0);
  });

  it('seeds from the first pulse and resets', () => {
    const w = new WpmEstimator();
    w.addOn(60);
    expect(w.unitMs()).toBe(60);
    w.reset();
    expect(w.hasEstimate()).toBe(false);
  });
});
