/**
 * Tes kontras token tema.
 *
 * Warna tombol dan batas kontrol diambil dari variabel CSS, jadi menguji
 * tokennya sekaligus menguji setiap `.btn--primary` dan `.input/.select` di
 * seluruh aplikasi. Ambang yang dipakai WCAG AA: 4,5:1 untuk teks normal dan
 * 3:1 untuk batas kontrol antarmuka.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const CSS = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

function blockAfter(selector: string): string {
  const start = CSS.indexOf(selector);
  if (start < 0) throw new Error(`Selector ${selector} tidak ditemukan`);
  const open = CSS.indexOf('{', start);
  const close = CSS.indexOf('\n}', open);
  return CSS.slice(open + 1, close);
}

const LIGHT = blockAfter(':root {');
const DARK = blockAfter(":root[data-theme='dark'] {");

function token(block: string, name: string): string {
  const match = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block);
  if (!match) throw new Error(`Token ${name} tidak ditemukan`);
  return match[1];
}

function channel(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

function contrast(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('kontras token tombol primer', () => {
  it('tema gelap: teks di atas accent default ≥4,5:1', () => {
    expect(contrast(token(DARK, '--ui-accent'), token(DARK, '--ui-accent-contrast'))).toBeGreaterThanOrEqual(4.5);
  });

  it('tema gelap: teks di atas accent hover ≥4,5:1', () => {
    expect(
      contrast(token(DARK, '--ui-accent-hover'), token(DARK, '--ui-accent-contrast')),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('tema terang: teks di atas accent default dan hover ≥4,5:1', () => {
    expect(contrast(token(LIGHT, '--ui-accent'), token(LIGHT, '--ui-accent-contrast'))).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(token(LIGHT, '--ui-accent-hover'), token(LIGHT, '--ui-accent-contrast')),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('aturan .btn--primary memakai token kontras, bukan putih tetap', () => {
    expect(CSS).toMatch(/\.btn--primary\s*\{[^}]*color:\s*var\(--ui-accent-contrast\)/);
    expect(CSS).not.toMatch(/\.btn--primary\s*\{[^}]*color:\s*#ffffff/i);
  });
});

describe('kontras batas dan cincin fokus kontrol formulir', () => {
  it('tema terang: batas kontrol dan fokus ≥3:1 terhadap permukaan', () => {
    const surface = token(LIGHT, '--ui-surface');
    expect(contrast(token(LIGHT, '--ui-control-border'), surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(token(LIGHT, '--ui-focus'), surface)).toBeGreaterThanOrEqual(3);
  });

  it('tema gelap: batas kontrol dan fokus ≥3:1 terhadap permukaan', () => {
    const surface = token(DARK, '--ui-surface');
    expect(contrast(token(DARK, '--ui-control-border'), surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(token(DARK, '--ui-focus'), surface)).toBeGreaterThanOrEqual(3);
  });

  it('input dan select memakai batas kontrol serta cincin fokus 2 px', () => {
    expect(CSS).toMatch(/\.input,\s*\n\.select\s*\{[^}]*border:\s*1px solid var\(--ui-control-border\)/);
    expect(CSS).toMatch(/\.input:focus-visible,\s*\n\.select:focus-visible\s*\{[^}]*outline:\s*2px solid/);
  });
});

describe('kontras teks redup (muted) terhadap permukaan', () => {
  it('tema terang: teks redup ≥4,5:1 terhadap permukaan, bidang, sunken, sidebar, dan data', () => {
    const muted = token(LIGHT, '--ui-text-muted');
    expect(contrast(muted, token(LIGHT, '--ui-surface'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, token(LIGHT, '--ui-plane'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, token(LIGHT, '--ui-surface-sunken'))).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(token(LIGHT, '--ui-sidebar-text-muted'), token(LIGHT, '--ui-sidebar')),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(token(LIGHT, '--data-muted'), token(LIGHT, '--data-surface')),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('tema gelap: teks redup ≥4,5:1 terhadap permukaan, raised, sunken, sidebar, dan data', () => {
    const muted = token(DARK, '--ui-text-muted');
    expect(contrast(muted, token(DARK, '--ui-surface'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, token(DARK, '--ui-surface-raised'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, token(DARK, '--ui-surface-sunken'))).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(token(DARK, '--ui-sidebar-text-muted'), token(DARK, '--ui-sidebar')),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(token(DARK, '--data-muted'), token(DARK, '--data-surface')),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
