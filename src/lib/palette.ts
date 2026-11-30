/**
 * Palet warna.
 *
 * Nilai hex diambil apa adanya dari palet rujukan yang sudah tervalidasi
 * (lihat panduan visualisasi data: aturan "palet terdokumentasi" melarang
 * warna yang dikira-kira). Palet rujukan ini lolos seluruh gerbang warna:
 * rentang kecerahan, ambang kroma, pemisahan buta warna, dan kontras.
 *
 * KEPUTUSAN PENTING — batas jumlah seri pada peta:
 * Peta adalah bentuk "semua pasangan" (any two marks can sit side by side),
 * bukan "berpasangan". Pada uji semua-pasangan, hanya tiga slot pertama yang
 * lolos di kedua mode; slot keempat menempatkan kuning bersebelahan dengan
 * oranye dan gagal ambang.
 *
 * Karena itu tiga jenis yang diminta — rumah sakit, klinik, apotek — memakai
 * slot 1–3 dan aman secara buta warna. Dua jenis tambahan (praktik dokter,
 * pos kesehatan) hanya tampil bila dinyalakan pengguna, dan sejak awal
 * dibedakan lewat **bentuk penanda** (hue × bentuk), bukan warna saja.
 * Legenda selalu hadir, jadi identitas tidak pernah bergantung pada warna.
 *
 * Choropleth memakai satu hue berurutan (bukan kategorikal), maksimum 7 kelas.
 */

import type { FacilityKind, MetricId } from '../types';
import type { ThemeMode } from './theme';

export interface ModeColors {
  /** Permukaan kartu/peta tempat grafik digambar. */
  surface: string;
  pagePlane: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  gridline: string;
  axis: string;
  border: string;
  /** Warna teks untuk nilai yang membaik. */
  positive: string;
  negative: string;
  /** Slot kategorikal, urut dan tetap. */
  series: string[];
  /** Hue tunggal untuk skala berurutan (choropleth). */
  sequential: string[];
}

/**
 * Mode terang. Nilai dipilih untuk permukaan terang; mode gelap punya langkah
 * tersendiri dari ramp yang sama, bukan hasil pembalikan otomatis.
 */
export const LIGHT: ModeColors = {
  surface: '#ffffff',
  pagePlane: '#f4f6f8',
  textPrimary: '#0e171b',
  textSecondary: '#485660',
  textMuted: '#526071',
  gridline: '#7c8b9e',
  axis: '#64748b',
  border: 'rgba(14, 23, 27, 0.09)',
  positive: '#047857',
  negative: '#b91c1c',
  series: [
    '#0369a1', // 1 biru laut
    '#c2410c', // 2 oranye bata
    '#0f766e', // 3 teal
    '#a16207', // 4 kuning oker
    '#be185d', // 5 magenta
    '#15803d', // 6 hijau
    '#4f46e5', // 7 nila
    '#b91c1c', // 8 merah
  ],
  /*
   * Rampa dimulai dari biru yang cukup gelap. Kelas terendah sebelumnya
   * #cde2fb (1,3:1 terhadap putih) sehingga hilang di atas peta dasar terang.
   * Dengan titik awal #1c5cab dan isian 0,92, kelas terendah tetap ≥3:1
   * terhadap putih maupun laut pada peta dasar.
   */
  sequential: [
    '#1c5cab',
    '#1a58a5',
    '#18549f',
    '#184f95',
    '#164b8f',
    '#144789',
    '#124383',
    '#103f7d',
    '#0f3a70',
    '#0d366b',
    '#0b315f',
    '#092b53',
    '#061f3f',
  ],
};

export const DARK: ModeColors = {
  surface: '#11191f',
  pagePlane: '#070c0e',
  textPrimary: '#f0f4f6',
  textSecondary: '#94a3b8',
  textMuted: '#8b9cb3',
  // Sama dengan variabel CSS --data-gridline/--data-axis: ≥3,7:1 dan ≥5,0:1
  // terhadap kartu gelap (#11191f).
  gridline: '#64748b',
  axis: '#7a8a9e',
  border: 'rgba(255, 255, 255, 0.08)',
  positive: '#10b981',
  negative: '#f87171',
  series: [
    '#38bdf8', // 1 biru langit
    '#fb923c', // 2 oranye
    '#2dd4bf', // 3 teal
    '#fbbf24', // 4 kuning
    '#f472b6', // 5 magenta
    '#4ade80', // 6 hijau
    '#a78bfa', // 7 violet
    '#f87171', // 8 merah
  ],
  /*
   * Pada tema gelap arah rampa dibalik: nilai rendah tetap cukup terang
   * terhadap peta dasar gelap, nilai tinggi makin terang. Semua langkah
   * berada di atas ambang 3:1 terhadap permukaan gelap.
   */
  sequential: [
    '#4f8fe0',
    '#5a97e4',
    '#64a0e8',
    '#6da7ec',
    '#78adee',
    '#82b4f0',
    '#8cbaf2',
    '#96c0f3',
    '#9ec5f4',
    '#a9ccf6',
    '#b7d3f6',
    '#c8def9',
    '#e8f3fe',
  ],
};

/** Warna status — makna tetap, tidak pernah dipakai sebagai warna seri. */
export const STATUS = {
  good: '#0ca30c',
  warning: '#fab219',
  serious: '#ec835a',
  critical: '#d03b3b',
} as const;

/**
 * Jenis fasilitas yang aman ditampilkan bersamaan sebagai penanda peta.
 * Tiga jenis ini adalah yang diminta pengguna dan sesuai batas uji
 * semua-pasangan. Jenis di luar daftar ini tetap ada di data dan di daftar
 * fasilitas, tetapi layer petanya harus dinyalakan secara sadar.
 */
export const MAP_PRIMARY_KINDS: FacilityKind[] = ['hospital', 'clinic', 'pharmacy'];

/**
 * Bentuk penanda per jenis. Ini kanal identitas kedua di samping warna,
 * sehingga pengguna dengan buta warna total tetap dapat membedakan jenis.
 */
export const KIND_SHAPE: Record<
  FacilityKind,
  'circle' | 'square' | 'diamond' | 'triangle' | 'cross' | 'hexagon' | 'star'
> = {
  hospital: 'circle',
  clinic: 'square',
  pharmacy: 'diamond',
  doctor: 'triangle',
  health_post: 'cross',
  dentist: 'hexagon',
  laboratory: 'star',
};

export function colorsFor(mode: 'light' | 'dark'): ModeColors {
  return mode === 'dark' ? DARK : LIGHT;
}

/** Langkah ramp berurutan untuk indeks kelas choropleth (0 = terendah). */
export function sequentialStep(classIndex: number, classCount: number, mode: 'light' | 'dark'): string {
  const ramp = colorsFor(mode).sequential;
  if (classCount <= 1) return ramp[Math.floor(ramp.length / 2)];
  const span = ramp.length - 1;
  // Kelas terendah memakai langkah paling terang, tertinggi paling gelap.
  const position = Math.round((classIndex / (classCount - 1)) * span);
  return ramp[Math.max(0, Math.min(span, position))];
}

/**
 * Keterangan arah rampa.
 *
 * Pada tema terang nilai tinggi memakai warna gelap; pada tema gelap rampa
 * dibalik agar tetap kontras, sehingga nilai tinggi justru lebih terang.
 * Teks keterangan harus mengikuti tema, bukan selalu mengatakan "makin gelap".
 */
const NOTE_TAILS: Record<MetricId, string> = {
  density: 'penduduk makin padat',
  facilityRatio: 'fasilitas makin banyak per 1.000 penduduk',
  nearestDistance: 'jarak ke fasilitas terdekat makin jauh',
  coverage: 'cakupan radius makin luas',
  priorityScore: 'wilayah makin perlu perhatian',
  facilityCount: 'jumlah fasilitas makin banyak',
};

export function metricNote(metric: MetricId, mode: ThemeMode): string {
  const direction = mode === 'dark' ? 'Makin terang' : 'Makin gelap';
  return `${direction} berarti ${NOTE_TAILS[metric]}.`;
}