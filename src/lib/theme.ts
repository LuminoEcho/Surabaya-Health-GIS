/**
 * Preferensi tema.
 *
 * Satu sumber kebenaran untuk lapisan pra-React (main.tsx) dan status React
 * (DataProvider). Sebelumnya keduanya punya nilai awal berbeda: main.tsx
 * membaca localStorage sedangkan store selalu mulai dari 'light', sehingga
 * pengguna tema gelap melihat kedipan terang dan pilihannya hilang saat
 * halaman dimuat ulang.
 */

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'sig-tema';

/** Tema tersimpan, lalu preferensi sistem, terakhir terang. */
export function readThemePreference(): ThemeMode {
  if (typeof window === 'undefined') return 'light';

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Penyimpanan dapat diblokir; lanjut ke preferensi sistem.
  }

  try {
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // matchMedia tidak tersedia pada lingkungan uji.
  }

  return 'light';
}

/** Simpan pilihan pengguna agar bertahan antar kunjungan. */
export function persistTheme(theme: ThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Diabaikan: tema tetap berlaku untuk sesi ini.
  }
}
