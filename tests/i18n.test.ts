import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en, setLang, t, tr } from '../src/ui/i18n';

describe('i18n', () => {
  beforeEach(() => setLang('en'));

  it('has identical keys in both dictionaries', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(tr).sort());
  });

  it('has no empty strings', () => {
    for (const d of [tr, en]) for (const v of Object.values(d)) expect(v.length).toBeGreaterThan(0);
  });

  it('switches language', () => {
    setLang('tr');
    expect(t('tab.send')).toBe(tr['tab.send']);
    setLang('en');
    expect(t('tab.send')).toBe(en['tab.send']);
    expect(tr['tab.send']).not.toBe(en['tab.send']);
  });

  it('interpolates placeholders', () => {
    expect(t('send.tooLong', { max: 300 })).toContain('300');
    expect(t('send.tooLong', { max: 300 })).not.toContain('{max}');
  });
});

describe('i18n persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  function memoryStorage(): Storage {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
      key: () => null,
      get length() {
        return m.size;
      },
    } as Storage;
  }

  it('remembers the chosen language for the next load', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.resetModules();
    const a = await import('../src/ui/i18n');
    a.setLang('tr', true);
    vi.resetModules();
    const b = await import('../src/ui/i18n');
    expect(b.getLang()).toBe('tr');
    b.setLang('en', true);
    vi.resetModules();
    expect((await import('../src/ui/i18n')).getLang()).toBe('en');
  });

  it('works when storage throws', async () => {
    const broken = memoryStorage();
    broken.getItem = () => {
      throw new Error('blocked');
    };
    broken.setItem = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', broken);
    vi.resetModules();
    const m = await import('../src/ui/i18n');
    expect(() => m.setLang('tr', true)).not.toThrow();
    expect(m.getLang()).toBe('tr');
  });
});
