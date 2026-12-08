import { base32Decode, base32Encode } from './base32';
import { crc16 } from './crc16';

export const CRYPTO_PREFIX = 'ZZKX';
const VERSION = 1;
const SALT_LEN = 8;
const IV_LEN = 12;
const TAG_LEN = 16;
const CRC_LEN = 2;
const ITERATIONS = 200000;

export type DecryptResult = { ok: true; text: string } | { ok: false; error: 'transmission' | 'password' };

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const subtle = globalThis.crypto.subtle;
  const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptToText(plain: string, password: string): Promise<string> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveKey(password, salt);
  const ct = new Uint8Array(
    await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain)),
  );
  const body = new Uint8Array(1 + SALT_LEN + IV_LEN + ct.length);
  body[0] = VERSION;
  body.set(salt, 1);
  body.set(iv, 1 + SALT_LEN);
  body.set(ct, 1 + SALT_LEN + IV_LEN);
  const crc = crc16(body);
  const packet = new Uint8Array(body.length + CRC_LEN);
  packet.set(body);
  packet[body.length] = crc >> 8;
  packet[body.length + 1] = crc & 0xff;
  return CRYPTO_PREFIX + base32Encode(packet);
}

export function isCryptoText(text: string): boolean {
  return text.trim().startsWith(CRYPTO_PREFIX);
}

/** Parses and validates Base32 + length + CRC + version; null if it is not a well-formed packet body. */
function parsePacket(text: string): Uint8Array | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith(CRYPTO_PREFIX)) return null;
  const packet = base32Decode(trimmed.slice(CRYPTO_PREFIX.length));
  if (!packet || packet.length < 1 + SALT_LEN + IV_LEN + TAG_LEN + CRC_LEN) return null;
  const body = packet.subarray(0, packet.length - CRC_LEN);
  const crc = (packet[packet.length - 2] << 8) | packet[packet.length - 1];
  if (crc16(body) !== crc || body[0] !== VERSION) return null;
  return body;
}

/** True if the text is a complete, uncorrupted cipher packet (checkable without the password). */
export function isWellFormedCipher(text: string): boolean {
  try {
    return parsePacket(text) !== null;
  } catch {
    return false;
  }
}

export async function decryptFromText(text: string, password: string): Promise<DecryptResult> {
  const fail = { ok: false, error: 'transmission' } as const;
  try {
    const body = parsePacket(text);
    if (!body) return fail;
    const salt = body.slice(1, 1 + SALT_LEN);
    const iv = body.slice(1 + SALT_LEN, 1 + SALT_LEN + IV_LEN);
    const ct = body.slice(1 + SALT_LEN + IV_LEN);
    try {
      const key = await deriveKey(password, salt);
      const plain = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
      return { ok: true, text: new TextDecoder().decode(plain) };
    } catch {
      return { ok: false, error: 'password' };
    }
  } catch {
    return fail;
  }
}
