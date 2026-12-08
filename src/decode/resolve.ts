import { decryptFromText } from '../crypto/packet';
import type { DecryptResult } from '../crypto/packet';
import { classifyMorse } from '../message';

export type Resolved =
  | { kind: 'plain'; text: string }
  | { kind: 'crypto'; result: DecryptResult }
  | { kind: 'cancelled' };

/**
 * Turns canonical morse into a result: plain text directly, crypto text after
 * asking for a password. A wrong password is reported, not retried; the caller
 * decides whether to ask again.
 */
export async function resolveMorse(
  morse: string,
  getPassword: () => Promise<string | null>,
): Promise<Resolved> {
  if (morse.trim() === '') return { kind: 'plain', text: '' };
  const msg = classifyMorse(morse);
  if (msg.kind === 'plain') return { kind: 'plain', text: msg.text };
  const pw = await getPassword();
  if (pw === null) return { kind: 'cancelled' };
  return { kind: 'crypto', result: await decryptFromText(msg.cipherText, pw) };
}
