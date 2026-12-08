import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('built offline PWA', () => {
  it('has a service worker that precaches every built asset', () => {
    expect(existsSync('dist/sw.js')).toBe(true);
    const sw = readFileSync('dist/sw.js', 'utf8');
    const assets = readdirSync('dist/assets');
    expect(assets.length).toBeGreaterThan(0);
    for (const f of assets) expect(sw).toContain(f);
    expect(sw).toContain('index.html');
  });

  it('has a manifest with the required icons', () => {
    expect(existsSync('dist/manifest.webmanifest')).toBe(true);
    const m = JSON.parse(readFileSync('dist/manifest.webmanifest', 'utf8'));
    expect(m.name).toBe('Morse Light');
    expect(m.display).toBe('standalone');
    const icons = m.icons as { src: string; sizes: string; purpose?: string }[];
    expect(icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && (i.purpose ?? 'any') === 'any')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
    for (const i of icons) expect(existsSync(join('dist', i.src))).toBe(true);
  });

  it('index.html has a description and an apple-touch-icon that is built', () => {
    const html = readFileSync('dist/index.html', 'utf8');
    expect(html).toMatch(/<meta\s+name="description"\s+content="[^"]+"/);
    const icon = /<link rel="apple-touch-icon" href="([^"]+)"/.exec(html);
    expect(icon).not.toBeNull();
    expect(existsSync(join('dist', icon![1]))).toBe(true);
  });

  it('makes no network calls from src', () => {
    const hits: string[] = [];
    for (const f of walk('src').filter((p) => /\.(ts|css|html)$/.test(p))) {
      const lines = readFileSync(f, 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (/\bfetch\(|https?:\/\/(?!www\.w3\.org)/.test(line)) hits.push(`${f}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
