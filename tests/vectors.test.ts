import { deflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { base32Encode } from '../src/crypto/base32';
import { decryptFromText } from '../src/crypto/packet';
import { textToMorse } from '../src/morse/morse-text';
import { renderStrip } from '../src/strip/render';
import { readStrip } from '../src/strip/read';

// Format v1 test vectors (see FORMATS.md). Regenerate with: WRITE_VECTORS=1 npm test -- vectors
const PASSWORD = 'morse-light';
const PLAINTEXT = 'HELLO WORLD';
const SALT = Uint8Array.from({ length: 8 }, (_, i) => 0x01 + i);
const IV = Uint8Array.from({ length: 12 }, (_, i) => 0x10 + i);
const DIR = 'docs/vectors';

// Independent re-implementation of the documented layout (the production API picks salt/IV randomly).
function crc16ccitt(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

async function buildVectorPacket(): Promise<string> {
  const subtle = globalThis.crypto.subtle;
  const base = await subtle.importKey('raw', new TextEncoder().encode(PASSWORD), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey(
    { name: 'PBKDF2', salt: SALT, iterations: 200000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: IV }, key, new TextEncoder().encode(PLAINTEXT)));
  const body = new Uint8Array(1 + 8 + 12 + ct.length);
  body[0] = 0x01;
  body.set(SALT, 1);
  body.set(IV, 9);
  body.set(ct, 21);
  const crc = crc16ccitt(body);
  const packet = new Uint8Array(body.length + 2);
  packet.set(body);
  packet[body.length] = crc >> 8;
  packet[body.length + 1] = crc & 0xff;
  return 'ZZKX' + base32Encode(packet);
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
/** 8-bit RGBA PNG encoder (deterministic). */
function encodePng(width: number, height: number, rgba: Uint8ClampedArray): Uint8Array {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const parts = [
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const SOS = textToMorse('SOS');
const strip = renderStrip(SOS, { width: 240, unit: 4 });

describe('format v1 test vectors', () => {
  it('regenerates committed vectors (WRITE_VECTORS=1 rewrites them)', async () => {
    const text = await buildVectorPacket();
    const png = encodePng(strip.width, strip.height, strip.data);
    if (process.env.WRITE_VECTORS === '1') {
      mkdirSync(DIR, { recursive: true });
      writeFileSync(`${DIR}/packet.txt`, text + '\n');
      writeFileSync(`${DIR}/strip-sos-unit4.png`, png);
    }
    expect(readFileSync(`${DIR}/packet.txt`, 'utf8').trim()).toBe(text);
    expect(Buffer.from(readFileSync(`${DIR}/strip-sos-unit4.png`)).equals(Buffer.from(png))).toBe(true);
  });

  it('decrypts the documented packet with the documented password', async () => {
    const text = readFileSync(`${DIR}/packet.txt`, 'utf8').trim();
    expect(await decryptFromText(text, PASSWORD)).toEqual({ ok: true, text: PLAINTEXT });
    expect(await decryptFromText(text, 'wrong')).toEqual({ ok: false, error: 'password' });
  });

  it('reads the SOS strip back', () => {
    expect(readStrip(strip)).toBe('... --- ...');
  });
});
