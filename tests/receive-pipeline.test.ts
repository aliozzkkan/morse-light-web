import { describe, expect, it } from 'vitest';
import { decryptFromText, encryptToText } from '../src/crypto/packet';
import { textToMorse } from '../src/morse/morse-text';
import { ReceivePipeline, displayText } from '../src/receive/pipeline';
import type { ReceiveState } from '../src/receive/pipeline';
import { synthGrids } from './helpers/grids';

describe('ReceivePipeline', () => {
  it('decodes a blinking light next to a steady one', () => {
    let last: ReceiveState | undefined;
    const p = new ReceivePipeline((s) => (last = s));
    for (const f of synthGrids(textToMorse('HI'), { wpm: 10, blink: [60, 40], steady: [20, 20] })) p.pushGrid(f.grid, f.t);
    expect(last!.text).toBe('HI');
    expect(last!.message).toEqual({ kind: 'plain', text: 'HI' });
    expect(last!.sources.length).toBeGreaterThan(0);
  });

  it('recognises an encrypted message with the exact cipher text', async () => {
    const cipher = await encryptToText('secret', 'pw');
    let last: ReceiveState | undefined;
    const p = new ReceivePipeline((s) => (last = s));
    for (const f of synthGrids(textToMorse(cipher), { wpm: 10, blink: [60, 40] })) p.pushGrid(f.grid, f.t);
    expect(last!.message).toEqual({ kind: 'crypto', cipherText: cipher });
  });
});

describe('ReceivePipeline robustness', () => {
  const run = (p: ReceivePipeline, frames: { grid: Float32Array; t: number }[], dt = 0) => {
    for (const f of frames) p.pushGrid(f.grid, f.t + dt);
  };

  it('reset() then a restarted clock decodes a second message', () => {
    let last: ReceiveState | undefined;
    const p = new ReceivePipeline((s) => (last = s));
    run(p, synthGrids(textToMorse('HI'), { wpm: 10, blink: [60, 40] }));
    expect(last!.text).toBe('HI');
    p.reset();
    expect(last!.text).toBe('');
    run(p, synthGrids(textToMorse('SOS'), { wpm: 10, blink: [30, 20] }));
    expect(last!.text).toBe('SOS');
  });

  it('survives time going backwards without an explicit reset', () => {
    let last: ReceiveState | undefined;
    const p = new ReceivePipeline((s) => (last = s));
    run(p, synthGrids(textToMorse('HI'), { wpm: 10, blink: [60, 40] }));
    run(p, synthGrids(textToMorse('E'), { wpm: 10, blink: [60, 40] }));
    expect(last!.text).toBe('E');
  });

  it('tapping another light resets the decoder', () => {
    let last: ReceiveState | undefined;
    const p = new ReceivePipeline((s) => (last = s));
    const first = synthGrids(textToMorse('HI'), { wpm: 10, blink: [60, 40] });
    run(p, first);
    expect(last!.text).toBe('HI');
    const end = first[first.length - 1].t + 100;
    p.selectAt(20.5 / 80, 20.5 / 60);
    run(p, synthGrids(textToMorse('E'), { wpm: 10, blink: [20, 20], steady: [60, 40] }), end);
    expect(last!.sourceChanges).toBe(1);
    expect(last!.text).toBe('E');
  });

  it('decoded cipher text decrypts with the right password only', async () => {
    const cipher = await encryptToText('hello', 'pw');
    let last: ReceiveState | undefined;
    const p = new ReceivePipeline((s) => (last = s));
    run(p, synthGrids(textToMorse(cipher), { wpm: 10, blink: [60, 40] }));
    const m = last!.message;
    expect(m.kind).toBe('crypto');
    if (m.kind !== 'crypto') return;
    expect(await decryptFromText(m.cipherText, 'pw')).toEqual({ ok: true, text: 'hello' });
    expect(await decryptFromText(m.cipherText, 'nope')).toEqual({ ok: false, error: 'password' });
  });
});

describe('ReceivePipeline message boundary', () => {
  it('drops noise decoded before the preamble and recognises the crypto message', async () => {
    const cipher = await encryptToText('gizli', 'pw');
    let last: ReceiveState | undefined;
    const p = new ReceivePipeline((s) => (last = s));
    const frames = synthGrids('', {
      wpm: 10,
      blink: [60, 40],
      parts: [
        { morse: textToMorse('E T'), preamble: false },
        { morse: textToMorse(cipher) },
      ],
    });
    for (const f of frames) p.pushGrid(f.grid, f.t);
    expect(last!.message).toEqual({ kind: 'crypto', cipherText: cipher });
    expect(last!.text).toBe(cipher);
  });

  it('a looping stream (message, preamble, message) yields one copy', () => {
    let last: ReceiveState | undefined;
    const p = new ReceivePipeline((s) => (last = s));
    const m = textToMorse('SOS HELP');
    for (const f of synthGrids('', { wpm: 10, blink: [60, 40], parts: [{ morse: m }, { morse: m }, { morse: m }] })) {
      p.pushGrid(f.grid, f.t);
    }
    expect(last!.text).toBe('SOS HELP');
    expect(last!.morse).toBe(m);
    expect(last!.previous).toMatchObject({ text: 'SOS HELP', morse: m });
  });

  it('a stream cut mid-repeat keeps showing the complete message until it diverges', () => {
    const m = textToMorse('SOS HELP');
    const partial = textToMorse('SOS');
    let last: ReceiveState | undefined;
    const p = new ReceivePipeline((s) => (last = s));
    for (const f of synthGrids('', { wpm: 10, blink: [60, 40], parts: [{ morse: m }, { morse: partial }] })) {
      p.pushGrid(f.grid, f.t);
    }
    expect(last!.text).toBe('SOS');
    expect(last!.previous?.text).toBe('SOS HELP');
    expect(displayText(last!)).toBe('SOS HELP');
    expect(displayText({ text: 'SOT', previous: last!.previous })).toBe('SOT');
    expect(displayText({ text: '', previous: last!.previous })).toBe('SOS HELP');
    expect(displayText({ text: 'HI', previous: null })).toBe('HI');
  });

  it('reset clears the previous message', () => {
    let last: ReceiveState | undefined;
    const p = new ReceivePipeline((s) => (last = s));
    const m = textToMorse('HI');
    for (const f of synthGrids('', { wpm: 10, blink: [60, 40], parts: [{ morse: m }, { morse: m }] })) p.pushGrid(f.grid, f.t);
    expect(last!.previous).not.toBeNull();
    p.reset();
    expect(last!.previous).toBeNull();
  });
});
