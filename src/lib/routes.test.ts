/**
 * Tes bentuk hash rute: level kecamatan tetap menjadi tautan sederhana,
 * sedangkan level kelurahan membawa kedalamannya agar tahan muat ulang.
 */

import { describe, expect, it } from 'vitest';
import { pageHash } from './routes';

describe('pageHash', () => {
  it('memakai hash sederhana untuk level bawaan kecamatan', () => {
    expect(pageHash('peta', 'kecamatan')).toBe('#peta');
    expect(pageHash('analisis', 'kecamatan')).toBe('#analisis');
  });

  it('menyertakan level kelurahan pada hash', () => {
    expect(pageHash('peta', 'kelurahan')).toBe('#peta?level=kelurahan');
    expect(pageHash('analisis', 'kelurahan')).toBe('#analisis?level=kelurahan');
  });
});
