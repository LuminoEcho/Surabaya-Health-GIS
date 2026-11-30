/**
 * Penyimpan status aplikasi.
 *
 * Tanggung jawab yang dipegang di sini:
 * - Memuat dataset, atau beralih ke data contoh hanya bila diminta pengguna.
 * - Menyimpan seluruh pengaturan tampilan: level wilayah, metrik, filter jenis
 *   fasilitas, bobot skor prioritas, metode klasifikasi, dan tema.
 * - Menghitung metrik sekali per kombinasi masukan, lalu membagikannya ke
 *   seluruh halaman supaya angka antarpanel selalu konsisten.
 * - Menyediakan aksi impor yang tidak merusak data lama ketika gagal.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import type {
  DataBundle,
  Facility,
  FacilityKind,
  MetricId,
  Region,
  RegionLevel,
} from '../types';
import { FACILITY_KINDS } from '../types';
import { loadDataset, demoBundle, DatasetError } from '../lib/dataset';
import { DEFAULT_WEIGHTS, type PriorityWeights } from '../lib/priority';
import { classifyMetric, computeMetrics, type MetricsResult } from '../lib/metrics';
import type { ClassMethod } from '../lib/classify';
import { MAX_CHOROPLETH_CLASSES } from '../lib/constants';
import type { Classification } from '../lib/classify';
import {
  replaceFacilitiesInBundle,
  replaceRegionsInBundle,
  type ImportIssue,
  type ImportResult,
} from '../lib/io';
import {
  persistTheme,
  readThemePreference,
  type ThemeMode,
} from '../lib/theme';

export type { ThemeMode };

export interface ViewSettings {
  level: RegionLevel;
  metric: MetricId;
  /** Jenis fasilitas yang disertakan. Selalu berisi minimal satu jenis. */
  kinds: FacilityKind[];
  weights: PriorityWeights;
  classMethod: ClassMethod;
  classCount: number;
  theme: ThemeMode;
  /** Metrik yang tidak boleh dihitung karena penduduknya belum ada, tetap ditampilkan tetapi ditandai. */
  highlightId: string | null;
}

/** Jenis fasilitas bawaan: tiga bentuk yang aman digambar bersamaan di peta. */
export const DEFAULT_KINDS: FacilityKind[] = ['hospital', 'clinic', 'pharmacy'];

/**
 * Kedalaman wilayah dari hash, supaya tautan dalam seperti
 * `#peta?level=kelurahan` tetap membuka level yang sama setelah dimuat ulang.
 */
export function levelFromHash(hash?: string): RegionLevel {
  const source = hash ?? (typeof window === 'undefined' ? '' : window.location.hash);
  const match = /[?&]level=(kecamatan|kelurahan)\b/.exec(source);
  return match?.[1] === 'kelurahan' ? 'kelurahan' : 'kecamatan';
}

const DEFAULT_SETTINGS: ViewSettings = {
  level: levelFromHash(),
  metric: 'density',
  // Tiga jenis yang diminta pengguna; bentuk penandanya berbeda satu sama lain.
  kinds: DEFAULT_KINDS,
  weights: DEFAULT_WEIGHTS,
  classMethod: 'quantile',
  classCount: 5,
  theme: readThemePreference(),
  highlightId: null,
};

interface DataState {
  status: 'memuat' | 'siap' | 'galat';
  bundle: DataBundle | null;
  error: { message: string; guidance: string[] } | null;
  isDemo: boolean;
  /** Apakah pengguna sudah menerapkan impor pada sesi ini (belum dikembalikan). */
  imported: boolean;
}

interface FinanceActions {
  /** Muat ulang dataset dari berkas. */
  reload: () => Promise<void>;
  /** Pakai data contoh. Selalu butuh tindakan sadar pengguna. */
  useDemo: () => void;
  /** Ganti sebagian isi dataset lewat impor yang sudah tervalidasi. */
  applyImport: (result: ImportResult<Region | Facility>, kind: 'regions' | 'facilities') => void;
  /** Kembalikan dataset ke kondisi berkas semula. */
  resetToSource: () => void;
}

interface SettingsActions {
  update: (patch: Partial<ViewSettings>) => void;
  toggleKind: (kind: FacilityKind) => void;
  resetWeights: () => void;
  /** Kembalikan seluruh filter dan bobot ke pengaturan awal. */
  resetFilters: () => void;
}

interface StoreValue {
  data: DataState;
  settings: ViewSettings;
  metrics: MetricsResult | null;
  classification: Classification | null;
  actions: FinanceActions & SettingsActions;
}

const StoreContext = createContext<StoreValue | null>(null);

/** Berapa banyak metrik yang tetap dapat dihitung tanpa angka penduduk. */
export function metricNeedsPopulation(metric: MetricId): boolean {
  return (
    metric === 'density' ||
    metric === 'facilityRatio' ||
    metric === 'priorityScore'
  );
}

/** Apakah ada minimal satu wilayah yang sudah punya angka penduduk. */
export function populationAvailableIn(regions: Region[]): boolean {
  return regions.some((region) => region.population !== null);
}

/**
 * Metrik awal untuk ditampilkan.
 *
 * Metrik baku aplikasi adalah kepadatan penduduk, tetapi metrik itu butuh
 * angka penduduk. Selama angka penduduk belum diisi, seluruh wilayah akan
 * tampil abu-abu tanpa kelas sama sekali — peta terlihat rusak padahal
 * datanya memang belum ada. Karena itu bila penduduk belum tersedia,
 * tampilan awal jatuh ke metrik yang bisa dihitung sekarang.
 *
 * Jarak ke fasilitas terdekat dipilih sebagai pengganti karena ia yang paling
 * dekat maknanya dengan aksesibilitas, sasaran utama aplikasi ini.
 */
export function initialMetricFor(regions: Region[], preferred: MetricId = 'density'): MetricId {
  if (!metricNeedsPopulation(preferred)) return preferred;
  if (populationAvailableIn(regions)) return preferred;
  return 'nearestDistance';
}

/**
 * Metrik yang tetap dapat dihitung pada level tertentu.
 *
 * Angka penduduk pada dataset ini hanya tersedia untuk kecamatan. Saat
 * pengguna beralih ke kelurahan, metrik kepadatan/rasio/skor tidak dapat
 * dihitung, jadi tampilan jatuh ke metrik akses yang memang tersedia — dengan
 * pemberitahuan, bukan peta kosong.
 */
export function metricForLevel(
  level: RegionLevel,
  regions: Region[],
  preferred: MetricId = 'density',
): MetricId {
  if (!metricNeedsPopulation(preferred)) return preferred;
  const levelRegions = regions.filter((region) => region.level === level);
  return populationAvailableIn(levelRegions) ? preferred : 'nearestDistance';
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<DataState>({
    status: 'memuat',
    bundle: null,
    error: null,
    isDemo: false,
    imported: false,
  });

  const [settings, setSettings] = useState<ViewSettings>(DEFAULT_SETTINGS);

  /** Sumber asli, dipakai untuk mengembalikan keadaan setelah impor. */
  const [sourceBundle, setSourceBundle] = useState<DataBundle | null>(null);

  const load = useCallback(async () => {
    setData((prev) => ({ ...prev, status: 'memuat', error: null }));
    try {
      const bundle = await loadDataset();
      setSourceBundle(bundle);
      setData({ status: 'siap', bundle, error: null, isDemo: false, imported: false });
      // Peta dibuka pada metrik kepadatan penduduk. Bila angka penduduk belum
      // ada, metrik itu kosong untuk semua wilayah — alihkan tampilan awal ke
      // metrik yang memang bisa dihitung dari data yang tersedia.
      setSettings((prev) => ({
        ...prev,
        metric: metricForLevel(prev.level, bundle.regions, prev.metric),
      }));
    } catch (error) {
      const isDatasetError = error instanceof DatasetError;
      setData({
        status: 'galat',
        bundle: null,
        error: {
          message: error instanceof Error ? error.message : 'Terjadi galat yang tidak dikenal.',
          guidance: isDatasetError
            ? (error as DatasetError).guidance
            : ['Coba muat ulang halaman.', 'Jalankan: npm run data:all'],
        },
        isDemo: false,
        imported: false,
      });
    }
  }, []);

  // Pemuatan awal dijalankan sekali saat provider dipasang. Diletakkan di
  // dalam useEffect, bukan saat render, supaya tidak ada permintaan jaringan
  // yang terpicu dua kali pada mode pengembangan React.
  useEffect(() => {
    void load();
  }, [load]);

  const useDemo = useCallback(() => {
    const bundle = demoBundle();
    setData({ status: 'siap', bundle, error: null, isDemo: true, imported: false });
    setSettings((prev) => ({
      ...prev,
      metric: metricForLevel(prev.level, bundle.regions, prev.metric),
    }));
  }, []);

  const reload = useCallback(async () => {
    await load();
  }, [load]);

  const resetToSource = useCallback(() => {
    if (!sourceBundle) return;
    setData((prev) => ({
      ...prev,
      bundle: sourceBundle,
      isDemo: false,
      imported: false,
    }));
  }, [sourceBundle]);

  const applyImport = useCallback(
    (result: ImportResult<Region | Facility>, kind: 'regions' | 'facilities') => {
      setData((prev) => {
        if (!prev.bundle) return prev;

        if (kind === 'regions') {
          const imported = result.data as Region[];
          // Rekaman wilayah yang cocok diganti utuh (geometri, nama, level,
          // induk, catatan), lalu ringkasan kualitas dihitung ulang. Impor
          // batas sudah menggabungkan angka penduduk yang tidak disertakan,
          // sehingga data lama tidak hilang hanya karena berkas tidak memuatnya.
          return {
            ...prev,
            bundle: replaceRegionsInBundle(prev.bundle, imported),
            isDemo: false,
            imported: true,
          };
        }

        const imported = result.data as Facility[];
        // Fasilitas dengan ID sama diganti, bukan diduplikasi; total dan
        // fasilitas tak terpetakan langsung mengikuti isi bundle yang baru.
        return {
          ...prev,
          bundle: replaceFacilitiesInBundle(prev.bundle, imported),
          isDemo: false,
          imported: true,
        };
      });
    },
    [],
  );

  const update = useCallback((patch: Partial<ViewSettings>) => {
    if (patch.theme) persistTheme(patch.theme);
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleKind = useCallback((kind: FacilityKind) => {
    setSettings((prev) => {
      const active = prev.kinds.includes(kind);
      // Minimal satu jenis harus tetap aktif; filter kosong akan menghasilkan
      // peta yang tampak rusak, bukan kosong.
      if (active && prev.kinds.length === 1) return prev;
      const kinds = active ? prev.kinds.filter((k) => k !== kind) : [...prev.kinds, kind];
      return { ...prev, kinds: FACILITY_KINDS.filter((k) => kinds.includes(k)) };
    });
  }, []);

  const resetWeights = useCallback(() => {
    setSettings((prev) => ({ ...prev, weights: DEFAULT_WEIGHTS }));
  }, []);

  /**
   * Kembalikan semua filter dan bobot, bukan hanya sebagian. Level wilayah dan
   * tema dipertahankan karena keduanya konteks tampilan, bukan filter data.
   */
  const resetFilters = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      metric: metricForLevel(prev.level, data.bundle?.regions ?? [], 'density'),
      kinds: DEFAULT_KINDS,
      weights: DEFAULT_WEIGHTS,
      classMethod: 'quantile',
      classCount: 5,
      highlightId: null,
    }));
  }, [data.bundle]);

  // Level kelurahan tidak memiliki angka penduduk pada dataset bawaan. Jangan
  // biarkan pengguna menghadapi peta kosong: jatuhkan metrik ke ukuran akses
  // yang memang dapat dihitung, dan biarkan halaman menampilkan alasannya.
  useEffect(() => {
    if (!data.bundle) return;
    setSettings((prev) => {
      const metric = metricForLevel(prev.level, data.bundle!.regions, prev.metric);
      return metric === prev.metric ? prev : { ...prev, metric };
    });
  }, [data.bundle, settings.level]);

  // Metrik dihitung ulang hanya saat data, filter jenis, atau bobot berubah.
  const metrics = useMemo(() => {
    if (!data.bundle) return null;
    return computeMetrics(data.bundle.regions, data.bundle.facilities, {
      kindsFilter: settings.kinds,
      weights: settings.weights,
    });
  }, [data.bundle, settings.kinds, settings.weights]);

  const classification = useMemo(() => {
    if (!metrics) return null;
    return classifyMetric(
      metrics,
      settings.level,
      settings.metric,
      settings.classMethod,
      Math.min(settings.classCount, MAX_CHOROPLETH_CLASSES),
    );
  }, [metrics, settings.level, settings.metric, settings.classMethod, settings.classCount]);

  const value = useMemo<StoreValue>(
    () => ({
      data,
      settings,
      metrics,
      classification,
      actions: {
        reload,
        useDemo,
        applyImport,
        resetToSource,
        update,
        toggleKind,
        resetWeights,
        resetFilters,
      },
    }),
    [data, settings, metrics, classification, reload, useDemo, applyImport, resetToSource, update, toggleKind, resetWeights, resetFilters],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore dipakai di luar StoreProvider.');
  return value;
}

/** Ringkas masalah impor untuk ditampilkan pada antarmuka. */
export function summarizeIssues(issues: ImportIssue[]): string {
  if (issues.length === 0) return '';
  const first = issues[0];
  const where = first.row > 0 ? `baris ${first.row}` : 'berkas';
  const rest = issues.length > 1 ? ` (dan ${issues.length - 1} masalah lain)` : '';
  return `${where}: ${first.message}${rest}`;
}