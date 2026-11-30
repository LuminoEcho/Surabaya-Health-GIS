/**
 * Bilah filter.
 *
 * Semua filter berada dalam satu baris di atas isi yang diaturnya, sehingga
 * setiap panel dan grafik di bawahnya selalu memakai potongan data yang sama.
 * Tidak ada filter yang diletakkan di dalam kartu grafik.
 *
 * Pada layar sempit bilah ini dilipat: tombol "Filter & tampilan" membuka
 * isinya. Aturan lipatan berada di styles.css setelah aturan dasar, supaya
 * tidak kalah oleh kaskade seperti pada versi sebelumnya.
 */

import { useId, useState, type ReactNode } from 'react';

import type { FacilityKind, MetricId, RegionLevel } from '../types';
import { FACILITY_KINDS, FACILITY_KIND_META, METRIC_META } from '../types';
import { colorsFor, KIND_SHAPE } from '../lib/palette';
import { formatNumber } from '../lib/format';
import type { BasemapId } from './MapCanvas';
import { IconRefresh } from './icons';
import type { ThemeMode } from '../store/DataProvider';
import { metricNeedsPopulation } from '../store/DataProvider';

const METRIC_SHORT_LABEL: Record<MetricId, string> = {
  density: 'Kepadatan',
  facilityRatio: 'Rasio faskes',
  nearestDistance: 'Jarak',
  coverage: 'Cakupan',
  priorityScore: 'Prioritas',
  facilityCount: 'Fasilitas',
};

const LEVEL_SHORT_LABEL: Record<RegionLevel, string> = {
  kecamatan: 'Kec.',
  kelurahan: 'Kel.',
};

interface FilterBarProps {
  metric: MetricId;
  level: RegionLevel;
  activeKinds: FacilityKind[];
  kindCounts: Record<FacilityKind, number>;
  theme: ThemeMode;
  basemap: BasemapId | 'auto';
  onMetric: (metric: MetricId) => void;
  onLevel: (level: RegionLevel) => void;
  onToggleKind: (kind: FacilityKind) => void;
  onBasemap: (basemap: BasemapId | 'auto') => void;
  onReset: () => void;
  /** Metrik yang tidak dapat dihitung karena angka penduduk belum ada. */
  populationAvailable: boolean;
  showBasemap?: boolean;
  /** Kontrol tambahan khusus peta, mis. sakelar penanda fasilitas. */
  extraControls?: ReactNode;
}

export function FilterBar({
  metric,
  level,
  activeKinds,
  kindCounts,
  theme,
  basemap,
  onMetric,
  onLevel,
  onToggleKind,
  onBasemap,
  onReset,
  populationAvailable,
  showBasemap = false,
  extraControls,
}: FilterBarProps) {
  const palette = colorsFor(theme);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const bodyId = useId();
  const kindsHintId = useId();

  const metricOptions: MetricId[] = [
    'density',
    'facilityRatio',
    'nearestDistance',
    'coverage',
    'priorityScore',
    'facilityCount',
  ];

  return (
    <div className="filterbar" role="group" aria-label="Filter tampilan">
      <button
        type="button"
        className="filterbar__toggle"
        aria-expanded={filtersOpen}
        aria-controls={bodyId}
        aria-label={`Filter & tampilan: ${METRIC_META[metric].label}, level ${level}, ${
          filtersOpen ? 'tutup' : 'buka'
        }`}
        onClick={() => setFiltersOpen((value) => !value)}
      >
        <span>Filter &amp; tampilan</span>
        <span className="filterbar__toggle-meta">
          <span className="filterbar__toggle-context">
            <span className="filterbar__toggle-context-full">
              {METRIC_META[metric].label} · {level}
            </span>
            <span className="filterbar__toggle-context-short" aria-hidden="true">
              {METRIC_SHORT_LABEL[metric]} · {LEVEL_SHORT_LABEL[level]}
            </span>
          </span>
          <span className="filterbar__toggle-state">{filtersOpen ? 'Tutup' : 'Buka'}</span>
        </span>
      </button>

      <div
        id={bodyId}
        className={`filterbar__body${filtersOpen ? ' filterbar__body--open' : ''}`}
      >
        <div className="filterbar__row">
          <div className="filterbar__group">
            <label className="filterbar__label" htmlFor="metric-select">
              Metrik
            </label>
            <select
              id="metric-select"
              className="select"
              style={{ width: 'auto', minWidth: 210 }}
              value={metric}
              onChange={(event) => onMetric(event.target.value as MetricId)}
            >
              {metricOptions.map((id) => {
                const meta = METRIC_META[id];
                const unavailable = !populationAvailable && metricNeedsPopulation(id);
                return (
                  <option key={id} value={id} disabled={unavailable}>
                    {meta.label}
                    {unavailable ? ' (perlu angka penduduk)' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="filterbar__group">
            <span className="filterbar__label" id={`${bodyId}-level`}>
              Level
            </span>
            <div className="segmented" role="group" aria-labelledby={`${bodyId}-level`}>
              <button
                type="button"
                className="segmented__option"
                aria-pressed={level === 'kecamatan'}
                onClick={() => onLevel('kecamatan')}
              >
                Kecamatan
              </button>
              <button
                type="button"
                className="segmented__option"
                aria-pressed={level === 'kelurahan'}
                onClick={() => onLevel('kelurahan')}
              >
                Kelurahan
              </button>
            </div>
          </div>

          {showBasemap ? (
            <div className="filterbar__group">
              <label className="filterbar__label" htmlFor="basemap-select">
                Peta dasar
              </label>
              <select
                id="basemap-select"
                className="select"
                style={{ width: 'auto' }}
                value={basemap}
                onChange={(event) => onBasemap(event.target.value as BasemapId | 'auto')}
              >
                <option value="auto">Ikuti tema</option>
                <option value="standar">Standar OpenStreetMap</option>
                <option value="terang">Terang (Esri)</option>
                <option value="gelap">Gelap (Esri)</option>
              </select>
            </div>
          ) : null}

          <div className="filterbar__spacer" />

          <div className="filterbar__group">
            <button
              type="button"
              className="btn btn--icon"
              onClick={onReset}
              aria-label="Kembalikan semua filter dan bobot ke pengaturan awal"
              title="Kembalikan semua filter"
            >
              <IconRefresh size={17} />
            </button>
          </div>
        </div>

        <div className="filterbar__row filterbar__row--kinds">
          <div className="filterbar__group">
            <span className="filterbar__label">Jenis</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {FACILITY_KINDS.map((kind) => {
                const meta = FACILITY_KIND_META[kind];
                const active = activeKinds.includes(kind);
                const locked = active && activeKinds.length === 1;
                const shape = KIND_SHAPE[kind];
                return (
                  <button
                    key={kind}
                    type="button"
                    className="chip"
                    aria-pressed={active}
                    aria-describedby={kindsHintId}
                    aria-label={`${meta.label}: ${formatNumber(kindCounts[kind] ?? 0)} fasilitas`}
                    disabled={locked}
                    onClick={() => onToggleKind(kind)}
                    title={
                      locked
                        ? 'Minimal satu jenis fasilitas harus tetap aktif. Pilih jenis lain sebelum menonaktifkan yang ini.'
                        : active
                          ? `Sembunyikan ${meta.label}`
                          : `Tampilkan ${meta.label}`
                    }
                  >
                    <span
                      className={`chip__mark chip__mark--${shape}`}
                      style={{ background: active ? palette.series[meta.slot] : 'var(--ui-text-muted)' }}
                    />
                    {meta.label}
                    <span className="chip__count">{formatNumber(kindCounts[kind] ?? 0)}</span>
                  </button>
                );
              })}
            </div>
            <span id={kindsHintId} className="sr-only">
              Minimal satu jenis fasilitas harus tetap aktif.
            </span>
          </div>

          {extraControls ? <div className="filterbar__group">{extraControls}</div> : null}
        </div>
      </div>
    </div>
  );
}
