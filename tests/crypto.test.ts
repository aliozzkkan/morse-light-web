import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode } from '../src/crypto/base32';
import { crc16 } from '../src/crypto/crc16';
import { decryptFromText, encryptToText, isCryptoText, isWellFormedCipher } from '../src/crypto/packet';
import { classifyMorse } from '../src/message';
import { textToMorse } from '../src/morse/morse-text';

const enc = (s: string) => new TextEncoder().encode(s);

describe('base32 / crc16', () => {
  it('encodes and decodes RFC 4648 unpadded', () => {
    expect(base32Encode(enc('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI')).toEqual(enc('foobar'));
  });
  it('rejects bad chars, lowercase and impossible lengths', () => {
    expect(base32Decode('MZXW6YT1')).toBeNull();
    expect(base32Decode('mzxw6ytb')).toBeNull();
    expect(base32Decode('A')).toBeNull();
    expect(base32Decode('AAA')).toBeNull();
    expect(base32Decode('AAAAAA')).toBeNull();
  });
  it('computes CRC-16/CCITT-FALSE', () => {
    expect(crc16(enc('123456789'))).toBe(0x29b1);
  });
});

describe('packet', () => {
  it('round-trips and classifies errors', async () => {
    const ct = await encryptToText('Merhaba dünya 🔦', 'kedi');
    expect(ct.startsWith('ZZKX')).toBe(true);
    expect(/^[A-Z2-7]+$/.test(ct)).toBe(true);
    expect(isCryptoText(ct)).toBe(true);
    expect(isCryptoText('  ' + ct)).toBe(true);
    expect(isCryptoText('SELAM')).toBe(false);
    expect(await decryptFromText(ct, 'kedi')).toEqual({ ok: true, text: 'Merhaba dünya 🔦' });
    expect(await decryptFromText(ct, 'kopek')).toEqual({ ok: false, error: 'password' });
    const flipped = ct.slice(0, 20) + (ct[20] === 'A' ? 'B' : 'A') + ct.slice(21);
    expect(await decryptFromText(flipped, 'kedi')).toEqual({ ok: false, error: 'transmission' });
    expect(await decryptFromText(ct.slice(0, -3), 'kedi')).toEqual({ ok: false, error: 'transmission' });
    expect(await decryptFromText('ZZKX', 'kedi')).toEqual({ ok: false, error: 'transmission' });
    expect(await decryptFromText('ZZKX1!!', 'kedi')).toEqual({ ok: false, error: 'transmission' });
  });
  it('rejects wrong version even with valid crc', async () => {
    const ct = await encryptToText('x', 'p');
    const bytes = base32Decode(ct.slice(4))!;
    bytes[0] = 2;
    const body = bytes.slice(0, -2);
    const c = crc16(body);
    bytes[bytes.length - 2] = c >> 8;
    bytes[bytes.length - 1] = c & 0xff;
    expect(await decryptFromText('ZZKX' + base32Encode(bytes), 'p')).toEqual({ ok: false, error: 'transmission' });
  });
});

describe('isWellFormedCipher', () => {
  it('accepts a real cipher and rejects corrupted, truncated or foreign text', async () => {
    const ct = await encryptToText('hello', 'pw');
    expect(isWellFormedCipher(ct)).toBe(true);
    expect(isWellFormedCipher(' ' + ct + ' ')).toBe(true);
    const i = ct.length - 10;
    const swapped = ct.slice(0, i) + (ct[i] === 'A' ? 'B' : 'A') + ct.slice(i + 1);
    expect(isWellFormedCipher(swapped)).toBe(false);
    expect(isWellFormedCipher(ct.slice(0, -3))).toBe(false);
    expect(isWellFormedCipher(ct + 'AA')).toBe(false);
    expect(isWellFormedCipher('ZZKX')).toBe(false);
    expect(isWellFormedCipher('HELLO')).toBe(false);
  });
});

describe('classifyMorse', () => {
  it('detects crypto and plain', async () => {
    const ct = await encryptToText('hi', 'pw');
    expect(classifyMorse(textToMorse(ct))).toEqual({ kind: 'crypto', cipherText: ct });
    expect(classifyMorse(textToMorse('SELAM'))).toEqual({ kind: 'plain', text: 'SELAM' });
  });

  it('takes the cipher from the last ZZKX to the end of that word', async () => {
    const ct = await encryptToText('hi', 'pw');
    expect(classifyMorse(textToMorse('E ' + ct))).toEqual({ kind: 'crypto', cipherText: ct });
    expect(classifyMorse(textToMorse('ZZKXAB ' + ct + ' K'))).toEqual({ kind: 'crypto', cipherText: ct });
    expect(classifyMorse(textToMorse('ET' + ct))).toEqual({ kind: 'crypto', cipherText: ct });
  });
});
