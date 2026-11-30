/**
 * Halaman Analisis — peringkat wilayah, sebaran, hubungan antarmetrik, dan
 * skor prioritas dengan bobot yang dapat diubah.
 *
 * Semua angka di halaman ini berasal dari satu mesin metrik yang sama dengan
 * halaman peta, sehingga tidak mungkin ada dua nilai berbeda untuk wilayah
 * dan metrik yang sama.
 */

import { useEffect, useMemo, useState } from 'react';

import { metricForLevel, useStore } from '../store/DataProvider';
import { FilterBar } from '../components/FilterBar';
import {
  BarRankChart,
  ChartCard,
  Histogram,
  ScatterChart,
  type HistogramBin,
} from '../components/charts';
import { Notice, StatTile, TableWrap } from '../components/ui';
import { METRIC_META, type FacilityKind } from '../types';
import { rankByMetric } from '../lib/metrics';
import { colorsFor } from '../lib/palette';
import { toCsv, downloadText } from '../lib/io';
import { formatNumber, formatRatioPercent, NO_DATA } from '../lib/format';
import { todayIso } from '../lib/format';
import { scrollWithinContent } from '../lib/scroll';
import { pageHash } from '../lib/routes';
import { IconDownload, IconSliders } from '../components/icons';

const TOP_N = 15;

/**
 * Target tabel peringkat yang diminta dari panel wilayah di halaman Peta.
 * Pembacaan bebas efek samping; penghapusan dilakukan di effect agar aman
 * terhadap pemanggilan ganda initializer oleh React StrictMode.
 */
function readRankTarget(): string | null {
  try {
    return window.sessionStorage.getItem('sig-peringkat-target');
  } catch {
    return null;
  }
}

export function AnalysisPage() {
  const { data, settings, metrics, classification, actions } = useStore();
  const [rankTarget] = useState<string | null>(readRankTarget);
  const targetId = rankTarget || settings.highlightId;

  useEffect(() => {
    if (!rankTarget) return;
    try {
      window.sessionStorage.removeItem('sig-peringkat-target');
    } catch {
      // Target tetap dipakai pada render ini meskipun penyimpanan diblokir.
    }
  }, [rankTarget]);

  const bundle = data.bundle;

  /** Jumlah fasilitas per jenis, sebelum filter diterapkan. */
  const counts = useMemo(() => {
    const result = {} as Record<FacilityKind, number>;
    for (const facility of bundle?.facilities ?? []) {
      result[facility.kind] = (result[facility.kind] ?? 0) + 1;
    }
    return result;
  }, [bundle]);

  const ranking = useMemo(
    () => (metrics ? rankByMetric(metrics, settings.level, settings.metric) : []),
    [metrics, settings.level, settings.metric],
  );

  /** Lima belas wilayah teratas menurut arah metrik (terendah/tertinggi). */
  const topRows = useMemo(() => {
    const usable = ranking.filter((row) => row.value !== null);
    return usable.slice(0, TOP_N).map((row) => ({
      id: row.regionId,
      label: row.name,
      value: row.value as number,
      note: metrics?.byId.get(row.regionId)?.parentName ?? undefined,
    }));
  }, [ranking, settings.metric, metrics]);

  /** Sebaran nilai ke dalam kelas yang sama dengan choropleth. */
  const histogram = useMemo<HistogramBin[]>(() => {
    if (!classification || classification.classes.length === 0) return [];
    const meta = METRIC_META[settings.metric];
    return classification.classes.map((cls) => ({
      label: `${formatNumber(cls.min, meta.decimals)}–${formatNumber(cls.max, meta.decimals)}`,
      count: cls.count,
      min: cls.min,
      max: cls.max,
    }));
  }, [classification, settings.metric]);

  /** Data diagram sebar: kepadatan terhadap rasio fasilitas. */
  const scatter = useMemo(() => {
    if (!metrics) return [];
    return metrics.regions
      .filter((region) => region.level === settings.level)
      .map((region) => {
        const entry = metrics.byId.get(region.id);
        if (!entry) return null;
        const density = entry.values.density;
        const ratio = entry.values.facilityRatio;
        if (density === null || ratio === null) return null;
        return {
          id: region.id,
          label: region.name,
          x: density,
          y: ratio,
          size: entry.population ?? undefined,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [metrics, settings.level]);

  const levelPopulationAvailable = useMemo(
    () =>
      bundle
        ? bundle.regions.some(
          (region) => region.level === settings.level && region.population !== null,
        )
        : false,
    [bundle, settings.level],
  );

  if (!bundle || !metrics || !classification) return null;

  const meta = METRIC_META[settings.metric];
  // Tanpa angka penduduk, komponen kepadatan dan kelangkaan tidak ada. Skor
  // yang tersisa hanya jarak, jadi harus disebut "skor akses jarak" — bukan
  // skor prioritas lengkap.
  const priorityDistanceOnly = !levelPopulationAvailable;
  const palette = colorsFor(settings.theme);

  const totalPopulation = bundle.regions
    .filter((region) => region.level === settings.level && region.population !== null)
    .reduce((acc, region) => acc + (region.population ?? 0), 0);

  const regionsWithData = ranking.filter((row) => row.value !== null).length;
  const weightsTotal =
    settings.weights.density + settings.weights.scarcity + settings.weights.distance;

  function changeLevel(next: typeof settings.level) {
    const metric = metricForLevel(next, bundle!.regions, settings.metric);
    actions.update({ level: next, metric, highlightId: null });
    try {
      window.history.replaceState(null, '', pageHash('dashboard', next));
    } catch {
      // Level tetap berlaku di state meskipun history API dibatasi.
    }
  }

  /** Pilihan wilayah dari tabel/diagram membuka detailnya di peta. */
  function openRegionOnMap(regionId: string) {
    actions.update({ highlightId: regionId });
    window.location.hash = pageHash('peta', settings.level);
  }

  /** Unduh tabel peringkat lengkap sebagai CSV. */
  function exportRanking() {
    const headers = [
      'wilayah',
      'level',
      'kecamatan_induk',
      'peringkat',
      `nilai_${settings.metric}`,
      'satuan',
      'penduduk',
      'luas_km2',
      'jumlah_fasilitas',
      'jarak_terdekat_km',
      'cakupan_3km_persen',
      'skor_prioritas',
    ];

    const rows = ranking.map((row) => {
      const entry = metrics!.byId.get(row.regionId);
      return [
        row.name,
        settings.level,
        entry?.parentName ?? '',
        row.rank ?? '',
        row.value ?? '',
        meta.unit,
        entry?.population ?? '',
        entry?.areaKm2 ?? '',
        entry?.counts.total ?? '',
        entry?.access.nearestAnyKm ?? '',
        entry?.access.coverage[3] ?? '',
        entry?.priority?.score ?? '',
      ];
    });

    downloadText(
      `peringkat-${settings.metric}-${settings.level}-${todayIso()}.csv`,
      toCsv(headers, rows),
    );
  }

  return (
    <div className="page">
      <FilterBar
        metric={settings.metric}
        level={settings.level}
        activeKinds={settings.kinds}
        kindCounts={counts}
        theme={settings.theme}
        basemap="auto"
        onMetric={(metric) => actions.update({ metric })}
        onLevel={changeLevel}
        onToggleKind={actions.toggleKind}
        onBasemap={() => undefined}
        onReset={actions.resetFilters}
        populationAvailable={levelPopulationAvailable}
      />

      <div className="grid grid--kpi">
        <StatTile
          label={`Wilayah ${settings.level}`}
          value={formatNumber(ranking.length)}
          note={
            regionsWithData < ranking.length
              ? `${formatNumber(regionsWithData)} memiliki nilai yang dapat dihitung`
              : 'Seluruh wilayah memiliki nilai'
          }
        />
        <StatTile
          label="Fasilitas aktif"
          value={formatNumber(metrics.usedFacilities.length)}
          note={`Sesuai filter jenis · ${formatNumber(
            metrics.usedFacilities.length,
          )} dari ${formatNumber(bundle.facilities.length)} total`}
        />
        <StatTile
          label="Cakupan Data Penduduk"
          value={
            levelPopulationAvailable
              ? formatNumber(
                bundle.regions.filter(
                  (r) => r.level === settings.level && r.population !== null,
                ).length,
              )
              : 'Belum tersedia'
          }
          missing={!levelPopulationAvailable}
          note={
            levelPopulationAvailable && totalPopulation > 0
              ? `Total ${formatNumber(totalPopulation)} jiwa`
              : 'Lengkapi data/templates/penduduk-template.csv lalu rakit ulang dataset'
          }
        />
        <StatTile
          label={meta.label}
          value={
            topRows.length > 0 ? formatNumber(topRows[0].value, meta.decimals) : NO_DATA
          }
          unit={meta.unit}
          note={
            topRows.length > 0
              ? `${meta.higherIsBetter ? 'Tertinggi' : 'Terendah'}: ${topRows[0].label}`
              : undefined
          }
        />
      </div>

      {!levelPopulationAvailable ? (
        <Notice tone="warning" title="Metrik berbasis penduduk belum dapat dihitung">
          <p>
            Kepadatan penduduk, rasio fasilitas per 1.000 penduduk, cakupan berbobot, dan skor
            prioritas memerlukan angka penduduk pada level <strong>{settings.level}</strong>{' '}
            {settings.level === 'kelurahan'
              ? '(dataset bawaan hanya memuat angka penduduk kecamatan).'
              : '.'}{' '}
            Nilai yang belum ada ditampilkan sebagai "data tidak tersedia" (bukan nol, karena nol
            berarti terukur dan hasilnya nol).
          </p>
          <p>
            Jarak ke fasilitas terdekat dan cakupan radius tetap dapat dihitung karena hanya
            memerlukan lokasi fasilitas dan bentuk wilayah. Pilih level Kecamatan pada filter untuk
            melihat metrik berbasis penduduk.
          </p>
        </Notice>
      ) : null}

      <ChartCard
        title={`Peringkat wilayah dengan ${meta.label}`}
        subtitle={`Grafik menampilkan ${TOP_N} wilayah teratas; tabel memuat seluruh ${formatNumber(
          ranking.length,
        )} wilayah. Satuan ${meta.unit}. ${meta.description} Meliputi ${formatNumber(
          metrics.usedFacilities.length,
        )} fasilitas pada ${settings.level}.`}
        height={320}
        defaultView={rankTarget ? 'table' : undefined}
        tableTargetId={rankTarget}
        actions={
          <button type="button" className="btn btn--sm" onClick={exportRanking}>
            <IconDownload size={15} />
            Unduh CSV
          </button>
        }
        table={
          <RankTable
            ranking={ranking}
            metricLabel={meta.label}
            decimals={meta.decimals}
            unit={meta.unit}
            targetId={targetId}
            focusTargetId={rankTarget}
            onSelect={openRegionOnMap}
          />
        }
      >
        <BarRankChart
          data={topRows}
          unit={meta.label}
          format={(value) => formatNumber(value, meta.decimals)}
          color={palette.series[0]}
          noteLabel="Kecamatan induk"
          onSelect={openRegionOnMap}
        />
      </ChartCard>

      <div className="grid grid--halves">
        <ChartCard
          title="Sebaran nilai antarwilayah"
          subtitle={`Jumlah ${settings.level} pada setiap kelas nilai ${meta.label.toLowerCase()}.`}
          height={280}
          table={
            <SimpleTable
              headers={['Kelas', `Jumlah ${settings.level}`]}
              rows={histogram.map((bin) => [bin.label, formatNumber(bin.count)])}
            />
          }
        >
          <Histogram
            bins={histogram}
            unit={meta.unit}
            format={(value) => formatNumber(value, meta.decimals)}
            decimals={meta.decimals}
            countNoun={settings.level}
          />
        </ChartCard>

        <ChartCard
          title="Kepadatan penduduk dan ketersediaan fasilitas"
          subtitle="Setiap titik adalah satu wilayah. Sumbu tegak berisi fasilitas per 1.000 penduduk."
          height={340}
          table={
            <SimpleTable
              headers={['Wilayah', 'Penduduk/km²', 'Fasilitas per 1.000 penduduk']}
              rows={scatter.map((point) => [
                point.label,
                formatNumber(point.x),
                formatNumber(point.y, 2),
              ])}
            />
          }
        >
          {scatter.length === 0 ? (
            <Notice tone="info">
              Diagram ini memerlukan angka penduduk. Pilih level Kecamatan pada filter atau lengkapi
              angka penduduk pada dataset.
            </Notice>
          ) : (
            <ScatterChart
              data={scatter}
              xLabel="Kepadatan penduduk (jiwa/km²)"
              yLabel="Fasilitas per 1.000 penduduk"
              formatX={(value) => formatNumber(value)}
              formatY={(value) => formatNumber(value, 2)}
              onSelect={openRegionOnMap}
            />
          )}
        </ChartCard>
      </div>

      <WeightPanel />

      <ChartCard
        title={
          priorityDistanceOnly
            ? 'Peringkat berdasarkan skor akses jarak'
            : 'Peringkat berdasarkan skor prioritas'
        }
        subtitle={
          priorityDistanceOnly
            ? 'Angka penduduk belum tersedia pada level ini, sehingga skor hanya memakai komponen jarak. Skor ini setara dengan peringkat jarak ke fasilitas terdekat, bukan skor prioritas lengkap; komponen kepadatan dan kelangkaan fasilitas bertanda “data tidak tersedia”.'
            : weightsTotal === 0
              ? 'Semua bobot nol, sehingga skor dihitung dengan bobot sama (1:1:1) untuk setiap komponen yang tersedia. Ubah bobot di atas untuk memakai model lain.'
              : 'Skor tinggi berarti kepadatan tinggi, fasilitas sedikit, dan jarak jauh. Bobot komponen dapat diubah di atas.'
        }
        height={320}
        table={
          <SimpleTable
            headers={
              priorityDistanceOnly
                ? ['Peringkat', 'Wilayah', 'Skor akses jarak', 'Komponen jarak']
                : ['Peringkat', 'Wilayah', 'Skor', 'Kepadatan', 'Kelangkaan fasilitas', 'Jarak']
            }
            columns={
              priorityDistanceOnly
                ? ['rank', 'text', 'num', 'num']
                : ['rank', 'text', 'num', 'num', 'num', 'num']
            }
            rows={(metrics.priorityByLevel[settings.level] ?? [])
              .slice(0, TOP_N)
              .map((result, index) => {
                const entry = metrics.byId.get(result.regionId);
                const base = [
                  formatNumber(index + 1),
                  entry?.name ?? result.regionId,
                  result.score === null ? NO_DATA : formatNumber(result.score, 1),
                ];
                if (priorityDistanceOnly) {
                  return [
                    ...base,
                    result.components.distance === null
                      ? NO_DATA
                      : formatNumber(result.components.distance * 100, 0),
                  ];
                }
                return [
                  ...base,
                  result.components.density === null
                    ? NO_DATA
                    : formatNumber(result.components.density * 100, 0),
                  result.components.scarcity === null
                    ? NO_DATA
                    : formatNumber(result.components.scarcity * 100, 0),
                  result.components.distance === null
                    ? NO_DATA
                    : formatNumber(result.components.distance * 100, 0),
                ];
              })}
          />
        }
      >
        <BarRankChart
          data={(metrics.priorityByLevel[settings.level] ?? [])
            .filter((result) => result.score !== null)
            .slice(0, TOP_N)
            .map((result) => ({
              id: result.regionId,
              label: metrics.byId.get(result.regionId)?.name ?? result.regionId,
              value: result.score as number,
              note: metrics.byId.get(result.regionId)?.parentName ?? undefined,
            }))}
          unit={priorityDistanceOnly ? 'skor akses jarak' : 'skor prioritas'}
          format={(value) => formatNumber(value, 1)}
          color={palette.series[1]}
          noteLabel="Kecamatan induk"
          onSelect={openRegionOnMap}
        />
      </ChartCard>

    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Komponen pendukung                                                          */
/* -------------------------------------------------------------------------- */

interface RankTableProps {
  ranking: { regionId: string; name: string; value: number | null; rank: number | null }[];
  metricLabel: string;
  decimals: number;
  unit: string;
  onSelect: (id: string) => void;
  /** Baris yang disorot secara pasif bila tabel dibuka. */
  targetId?: string | null;
  /** Baris yang secara eksplisit diminta digulir dan difokuskan (mis. dari panel wilayah). */
  focusTargetId?: string | null;
}

function RankTable({
  ranking,
  metricLabel,
  decimals,
  unit,
  onSelect,
  targetId,
  focusTargetId,
}: RankTableProps) {
  const { metrics } = useStore();

  useEffect(() => {
    if (!focusTargetId) return;
    const frame = window.requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(`[data-region-row="${focusTargetId}"]`);
      if (!row) return;
      scrollWithinContent(row, 'center');
      row.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusTargetId]);

  if (ranking.length === 0) {
    return <div className="empty"><div className="empty__body">Tidak ada wilayah untuk ditampilkan.</div></div>;
  }

  return (
    <TableWrap label={`Tabel peringkat wilayah menurut ${metricLabel}`}>
      <table className="data">
        <caption>
          {metricLabel}, seluruh {formatNumber(ranking.length)} wilayah menurut peringkat ({unit}).
          Semua baris ditampilkan.
        </caption>
        <thead>
          <tr>
            <th scope="col">Peringkat</th>
            <th scope="col">Wilayah</th>
            <th scope="col" className="num">
              {metricLabel}
            </th>
            <th scope="col" className="num">
              Penduduk
            </th>
            <th scope="col" className="num">
              Fasilitas
            </th>
          </tr>
        </thead>
        <tbody>
          {ranking.map((row) => {
            const entry = metrics?.byId.get(row.regionId);
            return (
              <tr
                key={row.regionId}
                data-region-row={row.regionId}
                data-selected={targetId === row.regionId ? 'true' : undefined}
                className={targetId === row.regionId ? 'table__row--selected' : undefined}
              >
                <td>
                  {row.rank === null ? (
                    <span className="cell-muted">-</span>
                  ) : (
                    <span className="rank-badge">{row.rank}</span>
                  )}
                </td>
                <td className="cell-name">
                  <button type="button" className="link-btn" onClick={() => onSelect(row.regionId)}>
                    {row.name}
                  </button>
                  {targetId === row.regionId ? (
                    <span className="target-pill">Terpilih</span>
                  ) : null}
                </td>
                <td className="num">
                  {row.value === null ? (
                    <span className="cell-muted">Data tidak tersedia</span>
                  ) : (
                    formatNumber(row.value, decimals)
                  )}
                </td>
                <td className="num">
                  {entry?.population === null || entry?.population === undefined ? (
                    <span className="cell-muted">-</span>
                  ) : (
                    formatNumber(entry.population)
                  )}
                </td>
                <td className="num">{formatNumber(entry?.counts.total ?? 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableWrap>
  );
}

type SimpleColumnAlign = 'text' | 'rank' | 'num';

function SimpleTable({
  headers,
  rows,
  columns,
}: {
  headers: string[];
  rows: (string | number)[][];
  columns?: SimpleColumnAlign[];
}) {
  if (rows.length === 0) {
    return <div className="empty"><div className="empty__body">Tidak ada data untuk ditampilkan.</div></div>;
  }

  const colAlign = (index: number): SimpleColumnAlign => columns?.[index] ?? (index === 0 ? 'text' : 'num');

  return (
    <TableWrap label={`Tabel ${headers.join(', ')}`}>
      <table className="data">
        <thead>
          <tr>
            {headers.map((header, index) => {
              const align = colAlign(index);
              return (
                <th
                  key={header}
                  scope="col"
                  className={align === 'num' ? 'num' : align === 'rank' ? 'cell-rank' : undefined}
                >
                  {header}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => {
                const align = colAlign(cellIndex);
                return (
                  <td
                    key={cellIndex}
                    className={align === 'num' ? 'num' : align === 'rank' ? 'cell-rank' : 'cell-name'}
                  >
                    {cell}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

/**
 * Panel bobot skor prioritas.
 *
 * Bobot sengaja ditampilkan dan dapat diubah supaya skor tidak menjadi kotak
 * hitam: pembaca laporan dapat menguji sendiri seberapa besar kesimpulan
 * bergantung pada pilihan bobot ini.
 */
function WeightPanel() {
  const { data, settings, actions, metrics } = useStore();
  const total =
    settings.weights.density + settings.weights.scarcity + settings.weights.distance;
  const levelPopulationAvailable =
    data.bundle?.regions.some(
      (region) => region.level === settings.level && region.population !== null,
    ) ?? false;
  // Bobot ditampilkan sebagai bagian dari bobot yang benar-benar aktif, bukan
  // dari seluruh slider: komponen yang tidak tersedia tidak ikut dihitung.
  const activeTotal = levelPopulationAvailable ? total : settings.weights.distance;

  const rows: { key: keyof typeof settings.weights; label: string; hint: string }[] = [
    { key: 'density', label: 'Kepadatan penduduk', hint: 'Penduduk padat menaikkan skor' },
    { key: 'scarcity', label: 'Kelangkaan fasilitas', hint: 'Fasilitas sedikit menaikkan skor' },
    { key: 'distance', label: 'Jarak ke fasilitas', hint: 'Jarak jauh menaikkan skor' },
  ];

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2 className="card__title">
            <IconSliders size={15} />{' '}
            {levelPopulationAvailable ? 'Bobot skor prioritas' : 'Bobot skor akses jarak'}
          </h2>
          <div className="card__subtitle">
            Bobot dinormalisasi otomatis, jadi jumlahnya tidak harus 100%. Wilayah yang datanya tidak
            lengkap dihitung hanya dari komponen yang tersedia.
          </div>
        </div>
        <button type="button" className="btn btn--sm" onClick={actions.resetWeights}>
          Kembalikan bawaan
        </button>
      </div>

      <div className="card__body">
        {rows.map((row) => {
          // Komponen kepadatan dan kelangkaan memerlukan angka penduduk. Bila
          // level ini tidak punya angka penduduk, slider-nya dinonaktifkan
          // supaya tidak terlihat seolah mengubah hasil.
          const needsPopulation = row.key === 'density' || row.key === 'scarcity';
          const disabled = needsPopulation && !levelPopulationAvailable;
          return (
            <div className="weight-row" key={row.key}>
              <label className="weight-row__label" htmlFor={`weight-${row.key}`}>
                {row.label}
                <div className="stat__note" style={{ marginTop: 0 }}>
                  {disabled ? 'Tidak tersedia: angka penduduk belum ada pada level ini' : row.hint}
                </div>
              </label>
              <input
                id={`weight-${row.key}`}
                className="slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.weights[row.key]}
                disabled={disabled}
                aria-valuetext={
                  disabled
                    ? 'Tidak aktif: angka penduduk belum tersedia'
                    : `${formatRatioPercent(
                      activeTotal === 0 ? 1 : settings.weights[row.key] / activeTotal,
                      0,
                    )} dari bobot aktif`
                }
                onChange={(event) =>
                  actions.update({
                    weights: { ...settings.weights, [row.key]: Number(event.target.value) },
                  })
                }
              />
              <span className="weight-row__value">
                {disabled
                  ? '-'
                  : formatRatioPercent(
                    activeTotal === 0 ? 1 : settings.weights[row.key] / activeTotal,
                    0,
                  )}
              </span>
            </div>
          );
        })}

        {!levelPopulationAvailable ? (
          <Notice tone="info" title="Hanya bobot jarak yang berlaku pada level ini">
            Angka penduduk belum tersedia untuk level <strong>{settings.level}</strong>, sehingga
            komponen kepadatan dan kelangkaan fasilitas tidak dapat dihitung. Slider keduanya
            dinonaktifkan; skor yang tampil adalah skor akses jarak, bukan skor prioritas lengkap.
          </Notice>
        ) : null}

        {total === 0 ? (
          <Notice tone="info" title="Bobot nol: dipakai bobot sama">
            Semua bobot bernilai nol, sehingga skor prioritas memakai bobot yang sama (1:1:1) untuk
            setiap komponen yang tersedia. Ini adalah pilihan yang ditampilkan secara terbuka,
            bukan skor yang tersembunyi. Naikkan salah satu bobot untuk memakai model berbobot.
          </Notice>
        ) : null}

        {metrics && (metrics.priorityByLevel[settings.level] ?? []).some((r) => r.score === null) ? (
          <Notice tone="info">
            {(metrics.priorityByLevel[settings.level] ?? []).filter((r) => r.score === null).length}{' '}
            wilayah tidak memiliki skor karena seluruh komponennya memerlukan angka penduduk yang
            belum tersedia.
          </Notice>
        ) : null}
      </div>
    </section>
  );
}