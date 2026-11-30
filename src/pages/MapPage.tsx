/**
 * Halaman Peta — eksplorasi sebaran dan aksesibilitas secara spasial.
 *
 * Tata letak: bilah filter di atas, peta mengisi sisa ruang, panel detail
 * wilayah di sisi kanan (menjadi lembar bawah pada layar kecil). Pada layar
 * sempit kedua bilah kontrol dilipat agar peta kembali menjadi permukaan
 * utama, bukan sisa ruang di bawah formulir.
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import { metricForLevel, useStore } from '../store/DataProvider';
import {
  MapCanvas,
  type BasemapId,
  type MapFocusFacility,
} from '../components/MapCanvas';
import { FilterBar } from '../components/FilterBar';
import { RegionPanel } from '../components/RegionPanel';
import { useMediaQuery } from '../components/ui';
import { FACILITY_KIND_META } from '../types';
import { rankByMetric } from '../lib/metrics';
import type { ClassMethod } from '../lib/classify';
import { formatNumber } from '../lib/format';
import { pageHash } from '../lib/routes';

/**
 * Metode pengelompokan kelas choropleth yang boleh dipilih pengguna.
 *
 * Keduanya punya sifat yang berlawanan dan itu justru gunanya. Pada data yang
 * banyak nilainya kembar, kuantil dapat menumpuk hampir semua wilayah ke satu
 * kelas sehingga peta tampak seragam; natural breaks (Jenks) memecahnya pada
 * celah nilai yang nyata, tetapi bisa menghasilkan kelas yang sangat timpang.
 * Karena keduanya bisa menyesatkan pada data yang berbeda, pilihan ini
 * diserahkan ke pengguna alih-alih ditetapkan di dalam kode — sekaligus
 * memenuhi janji pada halaman Metodologi.
 */
const CLASS_METHODS: { id: ClassMethod; label: string; hint: string }[] = [
  {
    id: 'quantile',
    label: 'Kuantil',
    hint: 'Setiap kelas berisi jumlah wilayah yang hampir seimbang. Baik untuk melihat peringkat relatif.',
  },
  {
    id: 'jenks',
    label: 'Alami (Jenks)',
    hint: 'Batas kelas diletakkan pada celah nilai yang nyata. Baik untuk memperlihatkan kelompok yang memang terpisah.',
  },
];

/**
 * Fokus fasilitas yang diminta halaman Fasilitas sebelum berpindah ke peta.
 *
 * Pembacaan tidak menghapus nilai di sini: React StrictMode memanggil
 * initializer state dua kali, dan penghapusan pada panggilan pertama akan
 * membuat panggilan kedua kehilangan target. Penghapusan dilakukan di effect.
 */
function readFocusFacility(): MapFocusFacility | null {
  try {
    const raw = window.sessionStorage.getItem('sig-fokus-fasilitas');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MapFocusFacility>;
    if (
      typeof parsed.id === 'string' &&
      typeof parsed.lat === 'number' &&
      typeof parsed.lon === 'number'
    ) {
      return { id: parsed.id, lat: parsed.lat, lon: parsed.lon };
    }
  } catch {
    // Penyimpanan sesi dapat diblokir; fokus fasilitas hanya tambahan.
  }
  return null;
}

export function MapPage() {
  const { data, settings, metrics, classification, actions } = useStore();
  const [basemap, setBasemap] = useState<BasemapId | 'auto'>('auto');
  const [focusFacility] = useState<MapFocusFacility | null>(readFocusFacility);
  // Marker default mati: 480 penanda menutupi choropleth pada zoom kota.
  // Saat datang dari halaman Fasilitas, layer dinyalakan agar fasilitas yang
  // dicari benar-benar terlihat, termasuk bila jenisnya bukan jenis utama peta.
  const [showFacilities, setShowFacilities] = useState<boolean>(() => focusFacility !== null);
  // Pada lembar modal, panel wilayah ditahan sampai pengguna memilih wilayah
  // sendiri agar penanda fasilitas yang difokuskan tidak tertutup. Pilihan
  // pertama pengguna melepas tahanan ini.
  const [suppressFocusPanel, setSuppressFocusPanel] = useState<boolean>(
    () => focusFacility !== null,
  );
  const [coverageRadius, setCoverageRadius] = useState<number | null>(null);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const controlsId = useRef(`map-controls-${Math.random().toString(36).slice(2)}`).current;
  const previousSelectedId = useRef<string | null>(null);
  // Di bawah 1180 px panel detail menjadi lembar bawah yang bersifat modal:
  // peta, filter, bilah atas, dan navigasi bawah tidak boleh menerima fokus.
  const isSheetLayout = useMediaQuery('(max-width: 1180px)');

  useEffect(() => {
    if (!focusFacility) return;
    try {
      window.sessionStorage.removeItem('sig-fokus-fasilitas');
    } catch {
      // Tidak apa-apa bila penyimpanan sesi diblokir.
    }
  }, [focusFacility]);

  const bundle = data.bundle;

  const regions = useMemo(
    () => (bundle ? bundle.regions.filter((region) => region.level === settings.level) : []),
    [bundle, settings.level],
  );

  /** Jumlah fasilitas per jenis, sebelum filter jenis diterapkan. */
  const kindCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const facility of bundle?.facilities ?? []) {
      counts[facility.kind] = (counts[facility.kind] ?? 0) + 1;
    }
    return counts as Record<keyof typeof FACILITY_KIND_META, number>;
  }, [bundle]);

  const selectedRegion = useMemo(() => {
    // Saat datang dari halaman Fasilitas pada layar yang memakai lembar
    // modal, jangan otomatis membuka panel wilayah: panel setinggi 78vh akan
    // menutupi penanda fasilitas yang baru difokuskan. Wilayah tetap
    // tersorot di peta dan dapat diketuk untuk membuka detailnya.
    if (suppressFocusPanel && isSheetLayout) return null;
    return regions.find((region) => region.id === settings.highlightId) ?? null;
  }, [regions, settings.highlightId, suppressFocusPanel, isSheetLayout]);

  const selectedEntry = settings.highlightId
    ? (metrics?.byId.get(settings.highlightId) ?? null)
    : null;

  const ranking = useMemo(
    () => (metrics ? rankByMetric(metrics, settings.level, settings.metric) : []),
    [metrics, settings.level, settings.metric],
  );

  const selectedRank = useMemo(() => {
    if (!settings.highlightId) return null;
    const found = ranking.find((row) => row.regionId === settings.highlightId);
    return found?.rank ?? null;
  }, [ranking, settings.highlightId]);

  const levelPopulationAvailable = useMemo(() => {
    if (!bundle) return false;
    return bundle.regions.some(
      (region) => region.level === settings.level && region.population !== null,
    );
  }, [bundle, settings.level]);

  const resolvedBasemap: BasemapId =
    basemap === 'auto' ? (settings.theme === 'dark' ? 'gelap' : 'standar') : basemap;

  /** Lingkaran cakupan dibatasi ke fasilitas wilayah terpilih dan kelurahannya. */
  const coverageFacilities = useMemo(() => {
    if (!bundle || !selectedRegion) return [];
    const ids = new Set<string>([selectedRegion.id]);
    if (selectedRegion.level === 'kecamatan') {
      for (const region of bundle.regions) {
        if (region.parentId === selectedRegion.id) ids.add(region.id);
      }
    }
    return bundle.facilities.filter(
      (facility) =>
        facility.regionId !== null &&
        facility.regionId !== undefined &&
        ids.has(facility.regionId) &&
        settings.kinds.includes(facility.kind),
    );
  }, [bundle, selectedRegion, settings.kinds]);

  // Umumkan perubahan pilihan wilayah lewat live region dan pindahkan fokus
  // ke panel hanya saat panel benar-benar terbuka. Pemanggilan pertama saat
  // halaman dibuka tidak mengumumkan apa pun: tidak ada pilihan yang berubah.
  useEffect(() => {
    const previous = previousSelectedId.current;
    previousSelectedId.current = selectedRegion?.id ?? null;

    if (!selectedRegion) {
      // Hanya transisi dari "ada wilayah terpilih" ke "tidak ada" yang
      // diumumkan. Pemuatan pertama (null -> null) tidak mengumumkan apa pun,
      // termasuk saat efek dijalankan dua kali oleh React StrictMode.
      if (previous !== null) setAnnouncement('Pilihan wilayah dibersihkan.');
      return;
    }
    const population =
      selectedRegion.population === null
        ? 'Angka penduduk belum tersedia.'
        : `Penduduk ${formatNumber(selectedRegion.population)} jiwa.`;
    setAnnouncement(`Detail wilayah ${selectedRegion.name} dibuka. ${population}`);
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('region-panel')?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selectedRegion]);

  // Lembar wilayah di layar sempit bersifat modal: latar dibuat inert supaya
  // tidak ada poligon, tombol legenda, filter, atau navigasi bawah yang tetap
  // dapat difokuskan di belakang lembar. Fokus dikembalikan saat lembar ditutup.
  useEffect(() => {
    if (!isSheetLayout || !selectedRegion) return;
    const targets = Array.from(
      document.querySelectorAll<HTMLElement>(
        '.map-page > .filterbar, .map-page > .level-note, .map-pane, .topbar, .app__sidebar, .bottom-nav',
      ),
    );
    const previous = targets.map((element) => element.inert);
    targets.forEach((element) => {
      element.inert = true;
    });
    return () => {
      targets.forEach((element, index) => {
        element.inert = previous[index];
      });
    };
  }, [isSheetLayout, selectedRegion]);

  if (!bundle || !metrics) return null;

  function changeLevel(next: typeof settings.level) {
    const metric = metricForLevel(next, bundle!.regions, settings.metric);
    actions.update({ level: next, metric, highlightId: null });
    try {
      // Kedalaman ikut hash agar tautan dapat dibagikan, tanpa memicu
      // perutean ulang halaman.
      window.history.replaceState(null, '', pageHash('peta', next));
    } catch {
      // Sebagian peramban membatasi history API; level tetap berlaku di state.
    }
  }

  function closePanel() {
    const regionId = settings.highlightId;
    actions.update({ highlightId: null });
    window.setTimeout(() => {
      const polygon = regionId
        ? document.querySelector<HTMLElement>(`[data-region-id="${regionId}"]`)
        : null;
      (polygon ?? document.getElementById('konten-utama'))?.focus({ preventScroll: true });
    }, 0);
  }

  return (
    /*
     * Pembungkus ini bukan hiasan. Tanpa flex ber-min-height: 0, .map-layout
     * yang memakai height: 100% menghitung tinggi terhadap SELURUH tinggi
     * konten, bukan sisa ruang di bawah bilah filter, sehingga peta melampaui
     * dasar jendela.
     */
    <div className="map-page">
      <FilterBar
        metric={settings.metric}
        level={settings.level}
        activeKinds={settings.kinds}
        kindCounts={kindCounts}
        theme={settings.theme}
        basemap={basemap}
        onMetric={(metric) => actions.update({ metric })}
        onLevel={changeLevel}
        onToggleKind={actions.toggleKind}
        onBasemap={setBasemap}
        onReset={actions.resetFilters}
        populationAvailable={levelPopulationAvailable}
      />

      {/* Kontrol tambahan khusus peta, juga dapat dilipat pada layar sempit. */}
      <div className="filterbar filterbar--map-controls">
        <button
          type="button"
          className="filterbar__toggle"
          aria-expanded={controlsOpen}
          aria-controls={controlsId}
          aria-label={`Kontrol peta: ${
            coverageRadius === null ? 'radius mati' : `radius ${coverageRadius} km`
          }, ${controlsOpen ? 'tutup' : 'buka'}`}
          onClick={() => setControlsOpen((value) => !value)}
        >
          <span>Kontrol peta</span>
          <span className="filterbar__toggle-meta">
            <span className="filterbar__toggle-context">
              {coverageRadius === null ? 'Radius mati' : `Radius ${coverageRadius} km`}
            </span>
            <span className="filterbar__toggle-state">{controlsOpen ? 'Tutup' : 'Buka'}</span>
          </span>
        </button>

        <div
          id={controlsId}
          className={`filterbar__body${controlsOpen ? ' filterbar__body--open' : ''}`}
        >
          <div className="filterbar__row">
            <div className="filterbar__group">
              <label className="filterbar__label" htmlFor="basemap-select">
                Peta dasar
              </label>
              <select
                id="basemap-select"
                className="select"
                style={{ width: 'auto' }}
                value={basemap}
                onChange={(event) => setBasemap(event.target.value as BasemapId | 'auto')}
              >
                <option value="auto">Ikuti tema</option>
                <option value="standar">Standar OpenStreetMap</option>
                <option value="terang">Terang (Esri)</option>
                <option value="gelap">Gelap (Esri)</option>
              </select>
            </div>

            <div className="filterbar__group">
              <span className="filterbar__label">Cakupan radius</span>
              <div className="segmented" role="group" aria-label="Radius cakupan">
                {[null, 1, 3, 5].map((radius) => (
                  <button
                    key={String(radius)}
                    type="button"
                    className="segmented__option"
                    aria-pressed={coverageRadius === radius}
                    onClick={() => setCoverageRadius(radius)}
                  >
                    {radius === null ? 'Mati' : `${radius} km`}
                  </button>
                ))}
              </div>
            </div>

            <div className="filterbar__group">
              <span className="filterbar__label">Kelas peta</span>
              <div className="segmented" role="group" aria-label="Metode pengelompokan kelas">
                {CLASS_METHODS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="segmented__option"
                    aria-pressed={settings.classMethod === option.id}
                    title={option.hint}
                    onClick={() => actions.update({ classMethod: option.id })}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <label className="filterbar__label" htmlFor="class-count" style={{ marginLeft: 4 }}>
                Jumlah
              </label>
              <select
                id="class-count"
                className="select"
                style={{ width: 'auto' }}
                value={settings.classCount}
                onChange={(event) => actions.update({ classCount: Number(event.target.value) })}
              >
                {[3, 4, 5, 6, 7].map((count) => (
                  <option key={count} value={count}>
                    {count} kelas
                  </option>
                ))}
              </select>
            </div>

            <div className="filterbar__spacer" />

            {selectedRegion ? (
              <div className="filterbar__group">
                <button type="button" className="btn btn--sm" onClick={closePanel}>
                  Bersihkan pilihan wilayah
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {settings.level === 'kelurahan' && !levelPopulationAvailable ? (
        <div className="level-note" role="note">
          Angka penduduk per kelurahan belum tersedia pada dataset ini. Peta menampilkan metrik
          akses (jarak, cakupan, jumlah fasilitas). Kepadatan, rasio per penduduk, dan skor
          prioritas tidak dapat dihitung; grafik skor di Dashboard hanya memakai komponen
          jarak dan diberi label “skor akses jarak”, bukan skor prioritas lengkap.
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      <div
        className={`map-layout${
          selectedRegion ? ' map-layout--panel-open' : ' map-layout--panel-hidden'
        }`}
      >
        <div className="map-pane">
          <MapCanvas
            regions={regions}
            metrics={metrics}
            classification={classification}
            metric={settings.metric}
            facilities={bundle.facilities}
            activeKinds={settings.kinds}
            selectedId={settings.highlightId}
            panelOpen={selectedRegion !== null}
            onSelect={(regionId) => {
              // Pilihan wilayah eksplisit dari pengguna selalu membuka panel,
              // termasuk wilayah yang sama dengan sorotan dari halaman Fasilitas.
              setSuppressFocusPanel(false);
              actions.update({ highlightId: regionId });
            }}
            theme={settings.theme}
            basemap={resolvedBasemap}
            showFacilities={showFacilities}
            onToggleFacilities={() => setShowFacilities((value) => !value)}
            coverageRadius={coverageRadius}
            coverageFacilities={coverageFacilities}
            focusFacility={focusFacility}
          />
        </div>

        {selectedRegion && isSheetLayout ? (
          <div
            className="region-panel-backdrop"
            aria-hidden="true"
            onClick={closePanel}
          />
        ) : null}

        {selectedRegion ? (
          <RegionPanel
            region={selectedRegion}
            entry={selectedEntry}
            facilities={bundle.facilities.filter((facility) =>
              settings.kinds.includes(facility.kind),
            )}
            theme={settings.theme}
            rank={selectedRank}
            rankTotal={regions.length}
            modal={isSheetLayout}
            onClose={closePanel}
            onShowInList={(regionId) => {
              try {
                window.sessionStorage.setItem('sig-peringkat-target', regionId);
              } catch {
                // Bila penyimpanan sesi diblokir, pengguna tetap tiba di halaman
                // Analisis dan dapat mencari barisnya sendiri.
              }
              actions.update({ highlightId: regionId });
              window.location.hash = pageHash('dashboard', settings.level);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
