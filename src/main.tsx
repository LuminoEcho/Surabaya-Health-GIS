/**
 * Titik masuk aplikasi.
 *
 * Tema awal ditentukan sebelum React dipasang supaya tidak ada kedipan warna
 * terang saat halaman pertama dibuka dalam mode gelap. Helper yang sama dipakai
 * store, sehingga nilai pra-cat dan nilai React tidak pernah berbeda.
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { persistTheme, readThemePreference } from './lib/theme';
import './styles.css';

document.documentElement.dataset.theme = readThemePreference();

const container = document.getElementById('root');
if (!container) throw new Error('Elemen #root tidak ditemukan pada index.html.');

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// Simpan perubahan tema agar pilihan pengguna bertahan antar kunjungan.
const observer = new MutationObserver(() => {
  const theme = document.documentElement.dataset.theme;
  if (theme === 'light' || theme === 'dark') persistTheme(theme);
});

observer.observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-theme'],
});
