import { describe, expect, it } from 'vitest';
import { resolveMorse } from '../src/decode/resolve';
import { textToMorse } from '../src/morse/morse-text';
import { encryptToText } from '../src/crypto/packet';

const never = async (): Promise<string | null> => {
  throw new Error('password should not be requested');
};

describe('resolveMorse', () => {
  it('returns plain text without asking for a password', async () => {
    expect(await resolveMorse(textToMorse('SELAM'), never)).toEqual({ kind: 'plain', text: 'SELAM' });
  });

  it('decrypts crypto text with the right password', async () => {
    const ct = await encryptToText('gizli', 'k');
    expect(await resolveMorse(textToMorse(ct), async () => 'k')).toEqual({
      kind: 'crypto',
      result: { ok: true, text: 'gizli' },
    });
  });

  it('reports a wrong password', async () => {
    const ct = await encryptToText('gizli', 'k');
    expect(await resolveMorse(textToMorse(ct), async () => 'yanlis')).toEqual({
      kind: 'crypto',
      result: { ok: false, error: 'password' },
    });
  });

  it('is cancelled when the password prompt is dismissed', async () => {
    const ct = await encryptToText('gizli', 'k');
    expect(await resolveMorse(textToMorse(ct), async () => null)).toEqual({ kind: 'cancelled' });
  });

  it('guards against empty morse', async () => {
    expect(await resolveMorse('', never)).toEqual({ kind: 'plain', text: '' });
  });
});
