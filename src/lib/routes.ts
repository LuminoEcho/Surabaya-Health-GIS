/**
 * Bentuk hash rute.
 *
 * Level kecamatan adalah bawaan, jadi tidak perlu ditulis: tautan tetap
 * sederhana (`#peta`, `#analisis`). Kedalaman kelurahan ditulis sebagai query
 * setelah hash agar dapat dimuat ulang tanpa kehilangan level.
 */

import type { RegionLevel } from '../types';

export function pageHash(page: string, level: RegionLevel): string {
  return level === 'kelurahan' ? `#${page}?level=kelurahan` : `#${page}`;
}
