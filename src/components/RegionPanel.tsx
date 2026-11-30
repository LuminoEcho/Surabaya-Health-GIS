/**
 * Panel detail wilayah.
 *
 * Prinsip yang dipegang: setiap angka disertai asal-usulnya. Nilai yang tidak
 * dapat dihitung ditulis "data tidak tersedia" beserta alasannya, bukan
 * ditampilkan sebagai nol. Catatan kualitas data dari proses perakitan ikut
 * ditampilkan, sehingga keterbatasan sumber terlihat oleh pembaca laporan.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import type { Facility, Region } from '../types';
import { FACILITY_KIND_META, METRIC_META } from '../types';
import type { RegionMetrics } from '../lib/metrics';
import { formatArea, formatDistance, formatNumber, formatPercent, NO_DATA } from '../lib/format';
import { facilitiesWithin } from '../lib/access';
import { colorsFor, KIND_SHAPE } from '../lib/palette';
import { IconAlert, IconClose, IconTable } from './icons';
import { MetricRow, Notice } from './ui';
import type { ThemeMode } from '../store/DataProvider';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface RegionPanelProps {
  region: Region;
  entry: RegionMetrics | null;
  facilities: Facility[];
  theme: ThemeMode;
  rank: number | null;
  rankTotal: number;
  /** Di layar sempit panel menjadi lembar modal: Escape menutup, Tab berputar. */
  modal?: boolean;
  onClose: () => void;
  onShowInList: (regionId: string) => void;
}

export function RegionPanel({
  region,
  entry,
  facilities,
  theme,
  rank,
  rankTotal,
  modal = false,
  onClose,
  onShowInList,
}: RegionPanelProps) {
  const palette = colorsFor(theme);
  const [showAll, setShowAll] = useState(false);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setShowAll(false);
  }, [region.id]);

  const nearest = entry ? facilitiesWithin(region.centroid, facilities, 5) : [];
  const visibleNearest = showAll ? nearest : nearest.slice(0, 5);
  // Metrik yang memerlukan angka penduduk ditandai secara eksplisit agar
  // pembaca tidak menyimpulkan "tidak ada fasilitas" dari nilai yang kosong.
  const populationMissing = region.population === null;
  const distanceOnlyPriority = Boolean(
    entry?.priority &&
      entry.priority.missing.includes('density') &&
      entry.priority.missing.includes('scarcity'),
  );

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !modal) return;

    const panel = panelRef.current;
    if (!panel) return;
    const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (element) => element.offsetParent !== null,
    );
    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <aside
      className="region-panel"
      id="region-panel"
      ref={panelRef}
      tabIndex={-1}
      role={modal ? 'dialog' : undefined}
      aria-modal={modal ? true : undefined}
      aria-label={`Detail wilayah ${region.name}`}
      onKeyDown={handleKeyDown}
    >
      <div className="region-panel__header">
        <div className="region-panel__heading">
          <div className="region-panel__meta">
            <span className="region-panel__badge">{region.level}</span>
            {rank !== null ? (
              <span>
                Peringkat <strong>#{rank}</strong> dari {rankTotal}
              </span>
            ) : null}
          </div>
          <h2 className="region-panel__title">{region.name}</h2>
          {region.level === 'kelurahan' && region.parentName ? (
            <div className="region-panel__parent">Kecamatan {region.parentName}</div>
          ) : null}
        </div>

        <button
          type="button"
          className="btn btn--ghost btn--icon region-panel__close"
          onClick={onClose}
          aria-label="Tutup panel detail"
        >
          <IconClose size={16} />
        </button>
      </div>

      <div className="region-panel__body">
        {populationMissing ? (
          <Notice tone="warning" title="Angka penduduk belum tersedia">
            <p>
              Wilayah ini belum memiliki angka penduduk, sehingga kepadatan, rasio fasilitas, dan skor
              prioritas tidak dapat dihitung. Ini bukan berarti angkanya nol.
            </p>
            <p>
              Isi angka dari BPS Kota Surabaya pada berkas{' '}
              <code>data/templates/penduduk-template.csv</code>, lalu jalankan{' '}
              <code>npm run data:build</code>.
            </p>
          </Notice>
        ) : null}

        <div>
          <div className="section-title" style={{ marginBottom: 6 }}>
            Kependudukan dan wilayah
          </div>
          <MetricRow
            label="Jumlah penduduk"
            value={region.population === null ? NO_DATA : `${formatNumber(region.population)} jiwa`}
            missing={region.population === null}
            hint={
              region.populationYear
                ? `Tahun rujukan ${region.populationYear}`
                : populationMissing
                  ? 'Belum ada tahun rujukan'
                  : undefined
            }
          />
          <MetricRow
            label="Luas wilayah"
            value={formatArea(region.areaKm2)}
            missing={region.areaKm2 === null}
            hint="Dihitung dari poligon batas wilayah"
          />
          {region.areaOfficialKm2 !== null ? (
            <MetricRow
              label="Luas menurut sumber resmi"
              value={formatArea(region.areaOfficialKm2)}
              hint="Sebagai pembanding luas hasil hitungan poligon"
            />
          ) : null}
          <MetricRow
            label="Kepadatan penduduk"
            value={
              entry?.values.density === null || !entry
                ? NO_DATA
                : `${formatNumber(entry.values.density)} jiwa/km²`
            }
            missing={!entry || entry.values.density === null}
          />
        </div>

        <div>
          <div className="section-title" style={{ marginBottom: 6 }}>
            Fasilitas kesehatan
          </div>
          {entry ? (
            <>
              {(Object.keys(FACILITY_KIND_META) as (keyof typeof FACILITY_KIND_META)[]).map((kind) => {
                const meta = FACILITY_KIND_META[kind];
                const count = entry.counts[kind];
                return (
                  <MetricRow key={kind} label={meta.label} value={formatNumber(count)} />
                );
              })}
              <MetricRow label="Total fasilitas" value={formatNumber(entry.counts.total)} />
              <MetricRow
                label="Fasilitas per 1.000 penduduk"
                value={
                  entry.values.facilityRatio === null
                    ? NO_DATA
                    : formatNumber(entry.values.facilityRatio, 2)
                }
                missing={entry.values.facilityRatio === null}
                hint="Dihitung dari seluruh jenis fasilitas yang sedang aktif"
              />
            </>
          ) : (
            <MetricRow label="Total fasilitas" value={NO_DATA} missing />
          )}
        </div>

        <div>
          <div className="section-title" style={{ marginBottom: 6 }}>
            Aksesibilitas
          </div>
          {entry ? (
            <>
              <MetricRow
                label="Jarak terdekat (jenis aktif)"
                value={formatDistance(entry.access.nearestAnyKm)}
                missing={entry.access.nearestAnyKm === null}
                hint="Jarak garis lurus dari titik pusat wilayah ke jenis fasilitas yang sedang aktif"
              />
              {entry.access.nearest.map((item) => {
                const meta = FACILITY_KIND_META[item.kind];
                if (item.km === null) return null;
                return (
                  <MetricRow
                    key={item.kind}
                    label={`Terdekat: ${meta.label}`}
                    value={formatDistance(item.km)}
                    hint={item.facilityName ?? undefined}
                  />
                );
              })}
              <MetricRow
                label="Cakupan radius 1 km"
                value={formatPercent(entry.access.coverage[1])}
                missing={entry.access.coverage[1] === null}
              />
              <MetricRow
                label="Cakupan radius 3 km"
                value={formatPercent(entry.access.coverage[3])}
                missing={entry.access.coverage[3] === null}
              />
              <MetricRow
                label="Cakupan radius 5 km"
                value={formatPercent(entry.access.coverage[5])}
                missing={entry.access.coverage[5] === null}
                hint={`Perkiraan dari ${formatNumber(entry.access.samplePoints)} titik sampel berjarak 500 m`}
              />
            </>
          ) : (
            <MetricRow label="Jarak terdekat" value={NO_DATA} missing />
          )}

          <div className="details" style={{ marginTop: 12 }}>
            <details>
              <summary>Cara aksesibilitas dihitung</summary>
              <ul>
                <li>
                  Jarak memakai <strong>jarak garis lurus</strong>, bukan jarak tempuh jaringan jalan.
                  Wilayah yang terhalang sungai atau tanpa jalan tembus dapat terlihat lebih dekat
                  daripada kenyataan.
                </li>
                <li>Titik ukur adalah titik representatif wilayah yang dijamin berada di dalam poligon.</li>
                <li>
                  Cakupan dihitung dari sampel titik berjarak 500 m di dalam wilayah, jadi nilainya
                  perkiraan dengan ketelitian terbatas pada kerapatan sampel.
                </li>
              </ul>
            </details>
          </div>
        </div>

        {entry?.priority ? (
          <div>
            <div className="section-title" style={{ marginBottom: 8 }}>
              {distanceOnlyPriority ? 'Skor akses jarak (prioritas parsial)' : 'Skor prioritas'}
            </div>

            <div className="priority-box">
              <div className="priority-box__header">
                <span className="priority-box__label">
                  {distanceOnlyPriority ? 'Skor Akses Jarak' : 'Indeks Prioritas Wilayah'}
                </span>
                <div className="priority-box__score">
                  {entry.priority.score === null ? NO_DATA : formatNumber(entry.priority.score, 1)}
                  <span className="priority-box__max">/ 100</span>
                </div>
              </div>

              <div className="priority-box__bars">
                <div className="priority-box__bar-row">
                  <span className="priority-box__bar-name">Kepadatan</span>
                  <div className="priority-box__bar-track">
                    <div
                      className="priority-box__bar-fill"
                      style={{
                        width: entry.priority.components.density !== null ? `${Math.round(entry.priority.components.density * 100)}%` : '0%',
                        background: 'var(--series-1)',
                      }}
                    />
                  </div>
                  <span className="priority-box__bar-val">
                    {entry.priority.components.density !== null ? Math.round(entry.priority.components.density * 100) : '-'}
                  </span>
                </div>

                <div className="priority-box__bar-row">
                  <span className="priority-box__bar-name">Kelangkaan</span>
                  <div className="priority-box__bar-track">
                    <div
                      className="priority-box__bar-fill"
                      style={{
                        width: entry.priority.components.scarcity !== null ? `${Math.round(entry.priority.components.scarcity * 100)}%` : '0%',
                        background: 'var(--series-2)',
                      }}
                    />
                  </div>
                  <span className="priority-box__bar-val">
                    {entry.priority.components.scarcity !== null ? Math.round(entry.priority.components.scarcity * 100) : '-'}
                  </span>
                </div>

                <div className="priority-box__bar-row">
                  <span className="priority-box__bar-name">Jarak faskes</span>
                  <div className="priority-box__bar-track">
                    <div
                      className="priority-box__bar-fill"
                      style={{
                        width: entry.priority.components.distance !== null ? `${Math.round(entry.priority.components.distance * 100)}%` : '0%',
                        background: 'var(--series-3)',
                      }}
                    />
                  </div>
                  <span className="priority-box__bar-val">
                    {entry.priority.components.distance !== null ? Math.round(entry.priority.components.distance * 100) : '-'}
                  </span>
                </div>
              </div>
            </div>

            {entry.priority.missing.length > 0 ? (
              <div className="stat__note" style={{ marginTop: 6 }}>
                Skor dihitung hanya dari komponen yang datanya tersedia. Komponen yang kosong:{' '}
                {entry.priority.missing
                  .map(
                    (key) =>
                      ({
                        density: 'kepadatan',
                        scarcity: 'kelangkaan fasilitas',
                        distance: 'jarak',
                      })[key] ?? key,
                  )
                  .join(', ')}
                .
              </div>
            ) : null}
          </div>
        ) : null}

        <div>
          <div className="section-title" style={{ marginBottom: 6 }}>
            Fasilitas dalam 5 km
          </div>
          {nearest.length === 0 ? (
            <p className="stat__note">
              Tidak ada fasilitas yang sedang aktif dalam jarak 5 km dari titik pusat wilayah.
            </p>
          ) : (
            <>
            <ul className="facility-list">
              {visibleNearest.map(({ facility, km }) => {
                const meta = FACILITY_KIND_META[facility.kind];
                return (
                  <li className="facility-list__item" key={facility.id}>
                    <span
                      className={`chip__mark chip__mark--${KIND_SHAPE[facility.kind]}`}
                      style={{
                        background: palette.series[meta.slot],
                      }}
                    />
                    <span className="facility-list__name" title={facility.name}>
                      {facility.name}
                    </span>
                    <span className="facility-list__distance">{formatDistance(km)}</span>
                  </li>
                );
              })}
            </ul>
            {nearest.length > 5 ? (
              <button
                type="button"
                className="btn btn--sm"
                aria-expanded={showAll}
                style={{ marginTop: 8 }}
                onClick={() => setShowAll((value) => !value)}
              >
                {showAll
                  ? `Tampilkan 5 terdekat saja`
                  : `Lihat semua ${formatNumber(nearest.length)} fasilitas`}
              </button>
            ) : null}
            </>
          )}
        </div>

        {region.notes.length > 0 ? (
          <div className="details">
            <details>
              <summary>
                <IconAlert size={13} />
                <span style={{ marginLeft: 5 }}>Catatan kualitas data ({region.notes.length})</span>
              </summary>
              <ul>
                {region.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </details>
          </div>
        ) : null}

        <div className="stat__note">
          Satuan metrik: {METRIC_META.density.unit}, {METRIC_META.facilityRatio.unit},{' '}
          {METRIC_META.nearestDistance.unit}, {METRIC_META.coverage.unit}.
        </div>
      </div>

      {/* Aksi utama selalu terlihat: tidak lagi terkubur di bawah 135 baris
          fasilitas terdekat. */}
      <div className="region-panel__footer">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => onShowInList(region.id)}
          style={{ width: '100%', gap: 8 }}
        >
          <IconTable size={16} />
          Lihat di tabel peringkat
        </button>
      </div>
    </aside>
  );
}