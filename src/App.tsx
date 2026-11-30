/**
 * Cangkang aplikasi: navigasi, bilah atas, perutean, dan tema.
 *
 * Perutean memakai hash (`#peta`, `#analisis`, …) supaya aplikasi tetap dapat
 * di-hosting sebagai berkas statis tanpa aturan penulisan ulang URL di server.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { StoreProvider, useStore } from './store/DataProvider';
import { MapPage } from './pages/MapPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { Notice } from './components/ui';
import {
  IconChart,
  IconMap,
  IconMoon,
  IconRefresh,
  IconSun,
} from './components/icons';
import { METRIC_META } from './types';
import { formatNumber, NO_DATA } from './lib/format';
import { pageHash } from './lib/routes';

type PageId = 'peta' | 'dashboard';

interface PageDef {
  id: PageId;
  label: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  /** Komponen ikon; semuanya menerima `size` dan `className`. */
  icon: typeof IconMap;
}

const PAGES: PageDef[] = [
  {
    id: 'peta',
    label: 'Peta sebaran',
    shortLabel: 'Peta',
    title: 'Peta sebaran dan aksesibilitas',
    subtitle: 'Sebaran fasilitas kesehatan terhadap kepadatan penduduk',
    icon: IconMap,
  },
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortLabel: 'Dashboard',
    title: 'Dashboard analisis wilayah',
    subtitle: 'Peringkat wilayah, sebaran nilai, dan identifikasi prioritas',
    icon: IconChart,
  },
];

/** Baca halaman dari hash URL; hash tak dikenal jatuh ke peta. */
function pageFromHash(): PageId {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  if (raw === 'dashboard' || raw === 'analisis') return 'dashboard';
  return 'peta';
}

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const { data, settings, actions } = useStore();
  const [page, setPage] = useState<PageId>(pageFromHash);
  const contentRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRoute = useRef(true);

  // Perutean berbasis hash: tombol maju/mundur peramban tetap bekerja.
  useEffect(() => {
    const onHashChange = () => setPage(pageFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback(
    (next: PageId) => {
      // Kedalaman kelurahan ikut di hash agar muat ulang mempertahankannya;
      // level bawaan (kecamatan) tetap memakai tautan sederhana.
      window.location.hash = pageHash(next, settings.level);
      setPage(next);
    },
    [settings.level],
  );

  // Setiap perpindahan halaman dimulai dari atas dan memberi fokus ke judul,
  // supaya pengguna keyboard/screen reader tidak mendarat di tengah halaman
  // yang berbeda tanpa konteks.
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    try {
      if (contentRef.current && !window.sessionStorage.getItem('sig-peringkat-target')) {
        contentRef.current.scrollTop = 0;
      }
    } catch {
      if (contentRef.current) contentRef.current.scrollTop = 0;
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [page]);

  // Tema dipasang pada elemen <html> supaya warna halaman di luar kartu
  // (latar, bilah gulir) ikut berubah, bukan hanya isi kartu.
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  const active = PAGES.find((item) => item.id === page) ?? PAGES[0];

  useEffect(() => {
    document.title = `${active.label} · SIG Kesehatan Kota Surabaya`;
  }, [active.label]);
  const isMapPage = page === 'peta';
  const ready = data.status === 'siap' && data.bundle !== null;
  const title =
    data.status === 'galat'
      ? 'Dataset belum dapat dimuat'
      : ready
        ? active.title
        : 'Menyiapkan data';
  const subtitle =
    data.status === 'galat'
      ? 'Berkas dataset gagal dimuat: ikuti panduan perbaikan di bawah'
      : ready
        ? active.subtitle
        : 'Membaca berkas dataset lokal…';

  return (
    <div className="app">
      <a
        className="skip-link"
        href="#konten-utama"
        onClick={(event) => {
          // Tautan ini harus memindahkan fokus, bukan menjalankan perutean
          // hash yang akan melempar pengguna ke halaman peta.
          event.preventDefault();
          contentRef.current?.focus();
        }}
      >
        Lompat ke isi utama
      </a>

      <aside className="app__sidebar">
        <div className="brand">
          <div className="brand__mark">
            <span className="brand__glyph" aria-hidden="true">
              <IconMap size={18} />
            </span>
            <div className="brand__text-wrap">
              <div className="brand__title">SIG Kesehatan</div>
              <div className="brand__subtitle">Kota Surabaya</div>
            </div>
          </div>
        </div>

        <nav className="nav" aria-label="Navigasi utama">
          {PAGES.map((item) => {
            const Icon = item.icon;
            const isCurrent = item.id === page;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav__item${isCurrent ? ' nav__item--active' : ''}`}
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => navigate(item.id)}
                disabled={!ready}
              >
                <span className="nav__icon-wrap">
                  <Icon size={17} />
                </span>
                <span className="nav__label">{item.label}</span>
                {isCurrent ? <span className="nav__pill-indicator" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          {ready ? (
            <>
              <div className="sidebar-foot__line">
                <span className="sidebar-foot__badge">
                  {formatNumber(
                    data.bundle!.regions.filter((region) => region.level === 'kecamatan').length,
                  )}{' '}
                  KEC
                </span>
                <span className="sidebar-foot__sep">·</span>
                <span className="sidebar-foot__badge">
                  {formatNumber(data.bundle!.facilities.length)} FASKES
                </span>
              </div>
              <div className="sidebar-foot__line sidebar-foot__line--muted">
                {data.isDemo
                  ? 'Data contoh (bukan angka nyata)'
                  : 'Peta & fasilitas: © kontributor OpenStreetMap, ODbL 1.0. Penduduk: BPS 2025.'}
              </div>
            </>
          ) : (
            <div className="sidebar-foot__line sidebar-foot__line--muted">Dataset belum termuat</div>
          )}
        </div>
      </aside>

      <div className="app__main">
        {/* Penanda mode contoh diletakkan di bilah atas, bukan di dalam halaman,
            supaya terlihat di semua halaman tanpa mengganggu tata letak peta
            yang memakai tinggi penuh. */}
        {data.isDemo ? (
          <div className="demo-bar" role="status">
            <strong>Mode data contoh.</strong> Angka dan bentuk wilayah bukan Kota Surabaya, hanya
            untuk memeriksa tampilan. Jalankan <code>npm run data:all</code> untuk memuat data
            sebenarnya.
          </div>
        ) : null}

        <header className="topbar">
          <div className="topbar__heading">
            <div className="topbar__breadcrumbs">
              <span>Konsol Geospasial</span>
              <span className="topbar__sep" aria-hidden="true">/</span>
              <span className="topbar__current">{active.shortLabel}</span>
            </div>
            <h1 className="topbar__title" ref={headingRef} tabIndex={-1}>
              {title}
            </h1>
            <div className="topbar__subtitle">{subtitle}</div>
          </div>

          <div className="topbar__actions">
            {ready ? (
              <span className="topbar__metric" title={METRIC_META[settings.metric].description}>
                <span className="topbar__metric-label">Metrik Aktif</span>
                <span className="topbar__metric-value">
                  {METRIC_META[settings.metric].label}
                </span>
              </span>
            ) : null}

            <button
              type="button"
              className="btn btn--ghost btn--icon"
              onClick={() =>
                actions.update({ theme: settings.theme === 'light' ? 'dark' : 'light' })
              }
              aria-label={
                settings.theme === 'light' ? 'Ganti ke tema gelap' : 'Ganti ke tema terang'
              }
              title={settings.theme === 'light' ? 'Tema gelap' : 'Tema terang'}
            >
              {settings.theme === 'light' ? <IconMoon size={17} /> : <IconSun size={17} />}
            </button>
          </div>
        </header>

        <main
          ref={contentRef}
          className={`app__content${isMapPage && ready ? ' app__content--flush' : ''}`}
          id="konten-utama"
          tabIndex={-1}
        >
          {renderPage()}
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Navigasi utama (layar kecil)">
        {PAGES.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="bottom-nav__item"
              aria-current={item.id === page ? 'page' : undefined}
              onClick={() => navigate(item.id)}
              disabled={!ready}
            >
              <Icon size={18} />
              {item.shortLabel}
            </button>
          );
        })}
      </nav>
    </div>
  );

  function renderPage() {
    if (!ready) return <SetupScreen />;

    switch (page) {
      case 'peta':
        return <MapPage />;
      case 'dashboard':
        return <AnalysisPage />;
      default:
        return <MapPage />;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Layar penyiapan dan galat                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Ditampilkan selama dataset dimuat, dan ketika berkas dataset belum ada.
 *
 * Layar ini sengaja memberi langkah perbaikan yang konkret, bukan sekadar
 * "terjadi kesalahan": berkas data memang belum ada sampai skrip dijalankan.
 */
function SetupScreen() {
  const { data, actions } = useStore();

  if (data.status === 'memuat') {
    return (
      <div className="setup">
        <div className="empty setup__loading" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <div className="empty__title">Memuat dataset…</div>
          <div className="empty__body">
            Membaca batas wilayah, data fasilitas, dan metadata sumber dari berkas lokal. Navigasi
            dinonaktifkan sampai data selesai dibaca.
          </div>
        </div>
      </div>
    );
  }

  const error = data.error;

  return (
    <div className="setup">
      <div role="alert">
        <Notice tone="critical" title="Dataset belum dapat dimuat">
          <p>{error?.message ?? 'Terjadi galat yang tidak dikenal.'}</p>
          {error && error.guidance.length > 0 ? (
            <ul className="prose-list" style={{ marginTop: 8, marginBottom: 0 }}>
              {error.guidance.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          ) : null}
        </Notice>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card__body">
          <h2 className="method__title">Menyiapkan data untuk pertama kali</h2>
          <p className="prose">
            Jalankan perintah berikut di folder proyek. Tahap pertama dan kedua memerlukan koneksi
            internet karena mengambil data dari OpenStreetMap; setelah itu aplikasi berjalan
            sepenuhnya luring.
          </p>
          <ol className="steps">
            <li>
              <code>npm run data:boundaries</code>
              <span>Batas kecamatan dan kelurahan.</span>
            </li>
            <li>
              <code>npm run data:facilities</code>
              <span>Fasilitas kesehatan dari Overpass API.</span>
            </li>
            <li>
              <code>npm run data:population</code>
              <span>Menyiapkan template angka penduduk untuk diisi dari data BPS.</span>
            </li>
            <li>
              <code>npm run data:build</code>
              <span>Merakit dataset akhir ke folder public/data/.</span>
            </li>
          </ol>

          <div className="template-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                void actions.reload();
              }}
            >
              <IconRefresh size={15} />
              Coba muat ulang
            </button>
            <button type="button" className="btn" onClick={actions.useDemo}>
              Lihat tampilan dengan data contoh
            </button>
          </div>

          <p className="stat__note" style={{ marginTop: 10 }}>
            Data contoh berisi wilayah dan angka buatan. Tidak ada nilainya yang berasal dari Kota
            Surabaya, dan aplikasi akan menampilkan penanda selama mode ini aktif.
          </p>
        </div>
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card__body">
          <h2 className="method__title">Bila sumber data gagal diakses</h2>
          <p className="prose">
            Pengambilan otomatis bergantung pada layanan Overpass yang bisa sedang sibuk. Bila
            gagal, jalankan ulang perintahnya setelah beberapa saat, atau periksa berkas di folder{' '}
            <code>public/data/</code>. Angka penduduk memang tidak diambil otomatis; skrip hanya
            menyiapkan template berisi nama wilayah resmi, karena angka penduduk harus dikutip dari
            publikasi BPS beserta tahunnya, bukan ditebak.
          </p>
          <p className="stat__note">
            Nilai yang tidak tersedia selalu ditulis <em>{NO_DATA}</em> dan tidak pernah ditampilkan
            sebagai 0.
          </p>
        </div>
      </section>
    </div>
  );
}
