import { CRYPTO_PREFIX } from './crypto/packet';
import { morseToText } from './morse/morse-text';

export type Message = { kind: 'plain'; text: string } | { kind: 'crypto'; cipherText: string };

/**
 * Classifies decoded Morse. Anything containing the crypto prefix is crypto; the
 * cipher text runs from the LAST prefix to the end of that word (Base32 characters
 * only), so noise letters before it or after it are ignored.
 */
export function classifyMorse(morse: string): Message {
  const t = morseToText(morse);
  const i = t.lastIndexOf(CRYPTO_PREFIX);
  if (i >= 0) {
    const m = /^[A-Z2-7]+/.exec(t.slice(i));
    return { kind: 'crypto', cipherText: m ? m[0] : CRYPTO_PREFIX };
  }
  return { kind: 'plain', text: t };
}
