import { describe, expect, it } from 'vitest';
import { MAX_CRYPTO_BYTES, prepareOutgoing, validateOutgoing } from '../src/ui/outgoing';
import { textToMorse } from '../src/morse/morse-text';
import { decryptFromText } from '../src/crypto/packet';
import { morseToText } from '../src/morse/morse-text';

describe('validateOutgoing', () => {
  it('rejects unsupported-only plain text', () => {
    expect(validateOutgoing('😀', 'plain')).toEqual({ ok: false, reason: 'unsupported', dropped: ['😀'] });
  });
  it('rejects blank', () => {
    expect(validateOutgoing('   ', 'plain')).toEqual({ ok: false, reason: 'empty' });
    expect(validateOutgoing('  ', 'crypto')).toEqual({ ok: false, reason: 'empty' });
  });
  it('limits length', () => {
    expect(validateOutgoing('a'.repeat(300), 'plain')).toEqual({ ok: true });
    expect(validateOutgoing('a'.repeat(301), 'plain')).toMatchObject({ ok: false, reason: 'tooLong' });
    expect(validateOutgoing('a'.repeat(200), 'crypto')).toEqual({ ok: true });
    expect(validateOutgoing('a'.repeat(201), 'crypto')).toMatchObject({ ok: false, reason: 'tooLong' });
  });
  it('allows anything in crypto mode', () => {
    expect(validateOutgoing('😀', 'crypto')).toEqual({ ok: true });
  });
  it('is ok when some chars are dropped but text remains', () => {
    expect(validateOutgoing('hi 😀', 'plain')).toEqual({ ok: true });
  });
  it('counts graphemes, not code units', () => {
    // 150 emoji = 300 UTF-16 code units but 150 graphemes (and exactly 600 UTF-8 bytes)
    expect(validateOutgoing('😀'.repeat(150), 'crypto')).toEqual({ ok: true });
  });
  it('caps crypto at 600 UTF-8 bytes', () => {
    expect(MAX_CRYPTO_BYTES).toBe(600);
    expect(validateOutgoing('😀'.repeat(151), 'crypto')).toEqual({ ok: false, reason: 'tooLong' });
    expect(validateOutgoing('ş'.repeat(200), 'crypto')).toEqual({ ok: true }); // 400 bytes
    expect(validateOutgoing('👨‍👩‍👧'.repeat(40), 'crypto')).toEqual({ ok: false, reason: 'tooLong' }); // 40 graphemes, 720 bytes
  });
});

describe('prepareOutgoing', () => {
  it('plain: morse and estimate', async () => {
    const o = await prepareOutgoing('sos', 'plain');
    expect(o.morse).toBe(textToMorse('sos'));
    expect(o.estMs(10)).toBeGreaterThan(1000);
    expect(o.estMs(5)).toBeGreaterThan(o.estMs(20));
  });
  it('crypto: round-trips with the password', async () => {
    const o = await prepareOutgoing('merhaba', 'crypto', 'pw');
    const text = morseToText(o.morse).replace(/\s/g, '');
    const r = await decryptFromText(text, 'pw');
    expect(r).toEqual({ ok: true, text: 'merhaba' });
  });
  it('crypto: requires a password', async () => {
    await expect(prepareOutgoing('x', 'crypto', '')).rejects.toThrow();
  });
});
