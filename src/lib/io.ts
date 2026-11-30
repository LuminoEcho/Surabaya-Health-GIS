/**
 * Impor dan ekspor data.
 *
 * Prinsip yang dijaga: impor yang gagal tidak boleh merusak data yang sudah ada.
 * Karena itu setiap fungsi di sini mengembalikan hasil lengkap dengan daftar
 * masalah, dan hanya mengembalikan `ok: true` bila tidak ada satu pun baris yang
 * tidak valid. Pemanggil (store) baru mengganti state setelah `ok` bernilai true.
 */

import type {
  BBox,
  DataBundle,
  DataQuality,
  Facility,
  FacilityKind,
  LatLon,
  Region,
} from '../types';
import { FACILITY_KINDS, FACILITY_KIND_META } from '../types';
import { CITY_BBOX } from './constants';
import { geometryAreaKm2, geometryBBox, pointInGeometry, pointOnSurface } from './geo';

export interface ImportIssue {
  /** Nomor baris pada berkas asal (1 = baris pertama setelah header). */
  row: number;
  field?: string;
  message: string;
}

export interface ImportResult<T> {
  ok: boolean;
  data: T[];
  issues: ImportIssue[];
}

/** Buang BOM dan rapikan spasi di ujung setiap baris. */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Parser CSV sederhana yang sadar tanda kutip.
 *
 * Tidak memakai pemisahan dengan koma mentah karena alamat fasilitas sering
 * mengandung koma di dalam tanda kutip.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const input = stripBom(text);

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];

    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',' || char === ';') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export interface ParsedTable {
  headers: string[];
  rows: Record<string, string>[];
}

/** Ubah CSV menjadi objek per baris dengan header sebagai kunci. */
export function tableFromCsv(text: string): ParsedTable {
  const raw = parseCsv(text);
  if (raw.length === 0) return { headers: [], rows: [] };

  const headers = raw[0].map((h) => h.trim().toLowerCase());
  const rows = raw.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      record[header] = (cells[index] ?? '').trim();
    });
    return record;
  });

  return { headers, rows };
}

/**
 * Lindungi sel CSV dari penyisipan formula.
 *
 * Excel dan Google Sheets mengeksekusi sel yang diawali =, +, -, atau @.
 * Data yang diimpor pengguna bisa berisi nama seperti "=cmd|..." sehingga
 * ekspor harus dinetralkan lebih dahulu.
 */
function isPlainNumber(text: string): boolean {
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text);
}

export function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  // Angka negatif (mis. lintang -7,2458) bukan formula dan tidak boleh diberi
  // apostrof: kalau diberi, berkas ekspor tidak dapat diimpor kembali karena
  // "-7.2458" berubah menjadi teks "'-7.2458". Guard hanya untuk teks yang
  // benar-benar dapat dieksekusi spreadsheet.
  const needsGuard = /^[=@\t\r]/.test(text) || (/^[+-]/.test(text) && !isPlainNumber(text));
  const escaped = text.replace(/"/g, '""');
  const guarded = needsGuard ? `'${escaped}` : escaped;
  return /[",\n\r]/.test(guarded) || needsGuard ? `"${guarded}"` : guarded;
}

/** Pulihkan sel teks yang sebelumnya diberi apostrof pengaman formula. */
function unguardCsvText(value: string): string {
  return value.length > 1 && value[0] === "'" && /^[=+\-@\t\r]/.test(value[1])
    ? value.slice(1)
    : value;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  // BOM agar Excel di Indonesia membaca UTF-8 dengan benar.
  return `﻿${lines.join('\r\n')}`;
}

function isFiniteNumber(value: string | undefined): boolean {
  if (value === undefined || value.trim() === '') return false;
  const parsed = Number(value);
  return Number.isFinite(parsed);
}

function inBBox(lat: number, lon: number, box: BBox): boolean {
  return lat >= box.minLat && lat <= box.maxLat && lon >= box.minLon && lon <= box.maxLon;
}

export const FACILITY_CSV_HEADERS = [
  'id',
  'name',
  'kind',
  'lat',
  'lon',
  'address',
  'phone',
  'operator',
  'beds',
] as const;

/**
 * Skema ekspor fasilitas.
 *
 * Header sengaja berbahasa Indonesia karena berkas ini dibuka pengguna di
 * Excel, tetapi impor menerima keduanya: header Indonesia dan header kanonik
 * berbahasa Inggris. Dengan begitu berkas hasil ekspor aplikasi dapat langsung
 * diimpor kembali tanpa disunting.
 */
export const FACILITY_EXPORT_HEADERS = [
  'id',
  'nama',
  'jenis',
  'lintang',
  'bujur',
  'alamat',
  'telepon',
  'operator',
  'wilayah',
  'sumber',
  'tempat_tidur',
] as const;

/** Alias header yang diterima untuk setiap bidang kanonik. */
const FACILITY_HEADER_ALIASES: Record<string, string[]> = {
  name: ['name', 'nama'],
  kind: ['kind', 'jenis', 'tipe'],
  lat: ['lat', 'lintang', 'latitude'],
  lon: ['lon', 'lng', 'bujur', 'longitude'],
  address: ['address', 'alamat'],
  phone: ['phone', 'telepon', 'telp'],
  operator: ['operator', 'penyedia'],
  beds: ['beds', 'tempat_tidur', 'tt'],
  region: ['wilayah', 'region', 'kecamatan', 'kelurahan'],
};

function headerFor(headers: string[], canonical: string): string | undefined {
  return (FACILITY_HEADER_ALIASES[canonical] ?? [canonical]).find((alias) =>
    headers.includes(alias),
  );
}

function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' dan ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const KIND_ALIASES: Record<string, FacilityKind> = {
  hospital: 'hospital',
  rumahsakit: 'hospital',
  rs: 'hospital',
  clinic: 'clinic',
  klinik: 'clinic',
  puskesmas: 'clinic',
  klinikdanpuskesmas: 'clinic',
  klinikpuskesmas: 'clinic',
  pharmacy: 'pharmacy',
  apotek: 'pharmacy',
  apotik: 'pharmacy',
  doctor: 'doctor',
  dokter: 'doctor',
  praktikdokter: 'doctor',
  healthpost: 'health_post',
  poskesehatan: 'health_post',
  posyandu: 'health_post',
  dentist: 'dentist',
  klinikgigi: 'dentist',
  doktergigi: 'dentist',
  laboratory: 'laboratory',
  laboratorium: 'laboratory',
  lab: 'laboratory',
};

/** Terima kode enum maupun label Indonesia yang dipakai pada berkas ekspor. */
export function resolveFacilityKind(value: string): FacilityKind | null {
  const token = normalizeToken(value).replace(/\s+/g, '');
  if (token === '') return null;
  if (FACILITY_KINDS.includes(value.trim().toLowerCase() as FacilityKind)) {
    return value.trim().toLowerCase() as FacilityKind;
  }
  return KIND_ALIASES[token] ?? null;
}

/** Wilayah terdalam yang memuat titik; kelurahan diutamakan atas kecamatan. */
export function regionAtPoint(
  point: LatLon,
  regions: Region[],
): { regionId: string | null; regionName: string | null } {
  const candidates = regions.filter((region) => pointInGeometry(point, region.geometry));
  if (candidates.length === 0) return { regionId: null, regionName: null };

  candidates.sort((a, b) => {
    if (a.level !== b.level) return a.level === 'kelurahan' ? -1 : 1;
    const areaA = a.areaKm2 ?? Number.POSITIVE_INFINITY;
    const areaB = b.areaKm2 ?? Number.POSITIVE_INFINITY;
    if (areaA !== areaB) return areaA - areaB;
    return a.id.localeCompare(b.id);
  });

  return { regionId: candidates[0].id, regionName: candidates[0].name };
}

/** Cocokkan nama wilayah secara longgar, hanya bila hasilnya tunggal. */
function uniqueRegionByName(name: string, regions: Region[]): Region | null {
  const target = normalizeRegionName(name);
  if (target === '') return null;
  const matches = regions.filter((region) => normalizeRegionName(region.name) === target);
  return matches.length === 1 ? matches[0] : null;
}

function normalizeRegionName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(kecamatan|kelurahan|kec|kel)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Impor fasilitas dari CSV.
 *
 * Kolom wajib: name/nama, kind/jenis, lat/lintang, lon/bujur. Koordinat harus
 * berupa angka dan berada di dalam kotak pembatas kota — titik di luar batas
 * hampir selalu berarti kolom tertukar atau salah salin, dan lebih baik ditolak
 * dengan pesan jelas. Setiap baris yang sah langsung dipetakan ke wilayah
 * memakai uji titik-dalam-poligon, sehingga angka per wilayah tetap konsisten
 * setelah impor.
 */
export function importFacilitiesCsv(
  text: string,
  bbox: BBox = CITY_BBOX,
  regions: Region[] = [],
): ImportResult<Facility> {
  const { headers, rows } = tableFromCsv(text);
  const issues: ImportIssue[] = [];
  const data: Facility[] = [];
  const seenIds = new Set<string>();

  const required = ['name', 'kind', 'lat', 'lon'];
  const columns = Object.fromEntries(
    required.map((field) => [field, headerFor(headers, field)]),
  ) as Record<(typeof required)[number], string | undefined>;

  const missing = required.filter((field) => !columns[field]);
  if (missing.length > 0) {
    return {
      ok: false,
      data: [],
      issues: [
        {
          row: 0,
          message: `Kolom wajib tidak ditemukan: ${missing.join(', ')} (boleh juga nama/jenis/lintang/bujur). Kolom yang terbaca: ${
            headers.join(', ') || '(tidak ada)'
          }`,
        },
      ],
    };
  }

  rows.forEach((record, index) => {
    const rowNumber = index + 1;
    const value = (field: string): string => {
      const header = headerFor(headers, field);
      return header ? unguardCsvText((record[header] ?? '').trim()) : '';
    };

    const name = value('name');
    const kindRaw = value('kind');
    const kind = resolveFacilityKind(kindRaw);
    const latRaw = columns.lat ? unguardCsvText((record[columns.lat] ?? '').trim()) : '';
    const lonRaw = columns.lon ? unguardCsvText((record[columns.lon] ?? '').trim()) : '';

    if (name === '') issues.push({ row: rowNumber, field: 'name', message: 'Nama kosong.' });

    if (kind === null) {
      issues.push({
        row: rowNumber,
        field: 'kind',
        message: `Jenis "${kindRaw}" tidak dikenal. Pilihan: ${FACILITY_KINDS.join(', ')} atau label Indonesia seperti "Rumah Sakit".`,
      });
    }

    if (!isFiniteNumber(latRaw) || !isFiniteNumber(lonRaw)) {
      issues.push({ row: rowNumber, field: 'lat/lon', message: 'Koordinat bukan angka yang sah.' });
    } else {
      const lat = Number(latRaw);
      const lon = Number(lonRaw);
      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        issues.push({ row: rowNumber, field: 'lat/lon', message: 'Koordinat di luar rentang yang sah.' });
      } else if (!inBBox(lat, lon, bbox)) {
        issues.push({
          row: rowNumber,
          field: 'lat/lon',
          message: `Koordinat (${lat}, ${lon}) berada di luar batas Kota Surabaya.`,
        });
      }
    }

    let id = (record.id ?? '').trim();
    if (id === '') id = `imp-${rowNumber}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`;
    if (seenIds.has(id)) {
      issues.push({ row: rowNumber, field: 'id', message: `ID "${id}" muncul lebih dari sekali.` });
    }
    seenIds.add(id);

    const beds = isFiniteNumber(value('beds')) ? Number(value('beds')) : undefined;

    if (issues.some((issue) => issue.row === rowNumber)) return;

    const lat = Number(latRaw);
    const lon = Number(lonRaw);
    const assigned = regionAtPoint({ lat, lon }, regions);
    const hint = value('region');
    const named =
      assigned.regionId === null && hint !== ''
        ? uniqueRegionByName(hint, regions)
        : null;

    data.push({
      id,
      name,
      kind: kind as FacilityKind,
      lat,
      lon,
      address: value('address') || undefined,
      phone: value('phone') || undefined,
      operator: value('operator') || undefined,
      beds: beds !== undefined && beds >= 0 ? beds : undefined,
      source: 'import',
      regionId: named ? named.id : assigned.regionId,
      regionName: named ? named.name : assigned.regionName,
    });
  });

  return { ok: issues.length === 0, data, issues };
}

/** Susun berkas CSV fasilitas yang dapat diimpor kembali tanpa disunting. */
export function facilitiesToCsv(facilities: Facility[]): string {
  const rows = facilities.map((facility) => [
    facility.id,
    facility.name,
    FACILITY_KIND_META[facility.kind].label,
    facility.lat,
    facility.lon,
    facility.address ?? '',
    facility.phone ?? '',
    facility.operator ?? '',
    facility.regionName ?? '',
    facility.source,
    facility.beds ?? '',
  ]);
  return toCsv([...FACILITY_EXPORT_HEADERS], rows);
}

export const POPULATION_CSV_HEADERS = ['wilayah', 'kecamatan_induk', 'level', 'penduduk', 'tahun', 'luas_km2'] as const;

/**
 * Impor angka penduduk per wilayah.
 *
 * Nama wilayah dicocokkan tanpa membedakan huruf besar/kecil dan tanda baca,
 * karena penulisan nama di berkas resmi sering tidak konsisten. Wilayah yang
 * tidak ditemukan dilaporkan, bukan diabaikan diam-diam.
 *
 * Beberapa kelurahan bisa punya nama sama — Kota Surabaya punya dua kelurahan
 * "Wonorejo" (Rungkut dan Tegalsari). Untuk itu kolom opsional
 * `kecamatan_induk` disediakan: mengisinya memilih kelurahan yang tepat alih-alih
 * menolak baris sebagai ambigu. Tanpa kolom itu, nama kembar tetap dilaporkan
 * sebagai ambigu agar pengguna tidak salah memasang angka.
 */
export function importPopulationCsv(
  text: string,
  regions: Region[],
): ImportResult<{ regionId: string; population: number; year: number | null; areaKm2: number | null }> {
  const { headers, rows } = tableFromCsv(text);
  const issues: ImportIssue[] = [];
  const data: { regionId: string; population: number; year: number | null; areaKm2: number | null }[] =
    [];

  const required = ['wilayah', 'penduduk'];
  const missing = required.filter((column) => !headers.includes(column));
  if (missing.length > 0) {
    return {
      ok: false,
      data: [],
      issues: [
        {
          row: 0,
          message: `Kolom wajib tidak ditemukan: ${missing.join(', ')}. Kolom yang terbaca: ${
            headers.join(', ') || '(tidak ada)'
          }`,
        },
      ],
    };
  }

  const normalize = normalizeRegionName;

  const byName = new Map<string, Region[]>();
  for (const region of regions) {
    const key = normalize(region.name);
    const bucket = byName.get(key);
    if (bucket) bucket.push(region);
    else byName.set(key, [region]);
  }

  const seen = new Set<string>();

  rows.forEach((record, index) => {
    const rowNumber = index + 1;
    const name = (record.wilayah ?? '').trim();
    const levelRaw = (record.level ?? '').trim().toLowerCase();
    const parentRaw = (record.kecamatan_induk ?? record.parent ?? record.induk ?? '').trim();

    if (name === '') {
      issues.push({ row: rowNumber, field: 'wilayah', message: 'Nama wilayah kosong.' });
      return;
    }

    const candidates = byName.get(normalize(name)) ?? [];
    if (candidates.length === 0) {
      issues.push({ row: rowNumber, field: 'wilayah', message: `Wilayah "${name}" tidak ada dalam batas wilayah.` });
      return;
    }

    let filtered =
      levelRaw === 'kecamatan' || levelRaw === 'kelurahan'
        ? candidates.filter((region) => region.level === levelRaw)
        : candidates;

    // Kolom kecamatan induk memilih di antara nama kembar. Perbandingannya
    // memakai normalisasi yang sama supaya "Kec. Rungkut" dan "Rungkut" sama.
    if (parentRaw !== '') {
      const parentKey = normalize(parentRaw);
      const narrowed = filtered.filter((region) => normalize(region.parentName ?? '') === parentKey);
      if (narrowed.length > 0) filtered = narrowed;
    }

    if (filtered.length === 0) {
      issues.push({
        row: rowNumber,
        field: 'level',
        message: `Wilayah "${name}" tidak ada pada level "${levelRaw}".`,
      });
      return;
    }

    if (filtered.length > 1) {
      issues.push({
        row: rowNumber,
        field: 'wilayah',
        message:
          `Nama "${name}" ditemukan di ${filtered.length} wilayah. ` +
          'Tambahkan kolom kecamatan_induk untuk memilih salah satunya.',
      });
      return;
    }

    const region = filtered[0];

    if (!isFiniteNumber(record.penduduk)) {
      issues.push({ row: rowNumber, field: 'penduduk', message: 'Angka penduduk bukan angka yang sah.' });
      return;
    }

    const population = Number(record.penduduk);
    if (population < 0) {
      issues.push({ row: rowNumber, field: 'penduduk', message: 'Angka penduduk tidak boleh negatif.' });
      return;
    }

    if (seen.has(region.id)) {
      issues.push({
        row: rowNumber,
        field: 'wilayah',
        message: `Wilayah "${region.name}" muncul lebih dari sekali dalam berkas ini.`,
      });
      return;
    }
    seen.add(region.id);

    const year = isFiniteNumber(record.tahun) ? Number(record.tahun) : null;
    const areaKm2 = isFiniteNumber(record.luas_km2) ? Number(record.luas_km2) : null;

    data.push({ regionId: region.id, population, year, areaKm2 });
  });

  return { ok: issues.length === 0, data, issues };
}

function finiteProperty(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function optionalString(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function isPosition(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    Number.isFinite(Number(value[0])) &&
    Number.isFinite(Number(value[1]))
  );
}

/** Geometri wajib memiliki cincin luar dengan minimal empat posisi yang sah. */
function isValidRegionGeometry(
  geometry: { type?: string; coordinates?: unknown } | undefined,
): geometry is Region['geometry'] {
  if (!geometry || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')) return false;
  if (!Array.isArray(geometry.coordinates) || geometry.coordinates.length === 0) return false;

  const polygons =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  if (!Array.isArray(polygons) || polygons.length === 0) return false;

  return polygons.every((polygon) => {
    if (!Array.isArray(polygon) || polygon.length === 0) return false;
    return polygon.every(
      (ring) => Array.isArray(ring) && ring.length >= 4 && ring.every(isPosition),
    );
  });
}

const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;

/**
 * Impor batas wilayah dari GeoJSON FeatureCollection.
 *
 * Wilayah dengan ID yang sudah ada dipertahankan datanya, lalu diganti
 * geometri, nama, level, induk, dan catatannya. Angka penduduk yang tidak
 * disertakan pada berkas tetap memakai nilai lama — menghapus angka yang sudah
 * benar hanya karena berkas batas tidak memuatnya akan merusak analisis.
 * Sentroid, bbox, dan luas selalu dihitung ulang dari geometri baru.
 */
export function importBoundariesGeojson(
  text: string,
  existingRegions: Region[] = [],
): ImportResult<Region> {
  const issues: ImportIssue[] = [];
  let parsed: unknown;

  try {
    parsed = JSON.parse(stripBom(text));
  } catch (error) {
    return {
      ok: false,
      data: [],
      issues: [{ row: 0, message: `Berkas bukan JSON yang sah: ${(error as Error).message}` }],
    };
  }

  const collection = parsed as { type?: string; features?: unknown[] };
  if (collection.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    return {
      ok: false,
      data: [],
      issues: [{ row: 0, message: 'GeoJSON harus berupa FeatureCollection dengan array "features".' }],
    };
  }

  const data: Region[] = [];
  const existingById = new Map(existingRegions.map((region) => [region.id, region]));
  const seen = new Set<string>();

  collection.features.forEach((feature, index) => {
    const rowNumber = index + 1;
    const item = feature as {
      properties?: Record<string, unknown>;
      geometry?: { type?: string; coordinates?: unknown };
    };

    const geometry = item.geometry;
    if (!isValidRegionGeometry(geometry)) {
      issues.push({
        row: rowNumber,
        message:
          'Geometri harus Polygon atau MultiPolygon dengan cincin luar minimal empat koordinat yang sah.',
      });
      return;
    }

    const properties = item.properties ?? {};
    const name = String(
      properties.name ?? properties.nama ?? properties.NAME ?? properties.wilayah ?? '',
    ).trim();
    if (name === '') {
      issues.push({ row: rowNumber, field: 'name', message: 'Properti nama wilayah kosong.' });
      return;
    }

    const levelProperty = properties.level ?? properties.tingkat;
    const levelRaw = levelProperty === undefined ? '' : String(levelProperty).trim().toLowerCase();
    if (levelRaw !== '' && levelRaw !== 'kecamatan' && levelRaw !== 'kelurahan') {
      issues.push({
        row: rowNumber,
        field: 'level',
        message: `Level "${String(levelProperty)}" tidak dikenal. Pilihan: kecamatan, kelurahan.`,
      });
      return;
    }

    const derivedId = `${levelRaw || 'kelurahan'}-${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}`;
    const id = optionalString(properties.id) ?? derivedId;
    if (seen.has(id)) {
      issues.push({ row: rowNumber, field: 'id', message: `ID "${id}" muncul lebih dari sekali.` });
      return;
    }
    seen.add(id);

    const existing = existingById.get(id);
    const level = (levelRaw || existing?.level || 'kelurahan') as Region['level'];

    // Penduduk hanya diganti bila propertinya benar-benar ada. Bila tidak,
    // nilai lama dipertahankan agar impor batas tidak menghapus data penduduk.
    const populationRaw = properties.population ?? properties.penduduk;
    const hasPopulationProperty =
      populationRaw !== undefined && populationRaw !== null && populationRaw !== '';
    const parsedPopulation = finiteProperty(populationRaw);
    if (hasPopulationProperty && (parsedPopulation === null || parsedPopulation < 0)) {
      issues.push({
        row: rowNumber,
        field: 'population',
        message: 'Angka penduduk harus berupa angka tidak negatif.',
      });
      return;
    }

    const population = hasPopulationProperty ? parsedPopulation : (existing?.population ?? null);
    const populationYear = hasPopulationProperty
      ? finiteProperty(properties.population_year)
      : (existing?.populationYear ?? null);

    const officialRaw = properties.area_official_km2 ?? properties.luas_km2;
    const areaOfficialKm2 =
      finiteProperty(officialRaw) ?? existing?.areaOfficialKm2 ?? null;

    const parentId =
      properties.parent_id !== undefined
        ? optionalString(properties.parent_id)
        : (existing?.parentId ?? null);
    const parentName =
      properties.parent_name !== undefined
        ? optionalString(properties.parent_name)
        : (existing?.parentName ?? null);

    const notes = Array.isArray(properties.notes)
      ? properties.notes.map(String)
      : (existing?.notes ?? []);

    const areaKm2 = round6(geometryAreaKm2(geometry));
    const centroid = pointOnSurface(geometry);
    const bbox = geometryBBox(geometry);

    data.push({
      id,
      name,
      level,
      parentId,
      parentName,
      population,
      populationYear,
      areaKm2,
      areaOfficialKm2,
      centroid: { lat: round6(centroid.lat), lon: round6(centroid.lon) },
      bbox: {
        minLat: round6(bbox.minLat),
        minLon: round6(bbox.minLon),
        maxLat: round6(bbox.maxLat),
        maxLon: round6(bbox.maxLon),
      },
      geometry,
      notes,
    });
  });

  return { ok: issues.length === 0, data, issues };
}

/** Ringkasan perubahan agar pesan sukses menyebut apa yang benar-benar berubah. */
export interface RegionImportSummary {
  updated: number;
  added: number;
  geometryChanged: number;
  nameChanged: number;
}

export function summarizeRegionImport(
  existing: Region[],
  imported: Region[],
): RegionImportSummary {
  const byId = new Map(existing.map((region) => [region.id, region]));
  const summary: RegionImportSummary = {
    updated: 0,
    added: 0,
    geometryChanged: 0,
    nameChanged: 0,
  };

  for (const region of imported) {
    const previous = byId.get(region.id);
    if (!previous) {
      summary.added += 1;
      continue;
    }
    summary.updated += 1;
    if (JSON.stringify(previous.geometry) !== JSON.stringify(region.geometry)) {
      summary.geometryChanged += 1;
    }
    if (previous.name !== region.name) summary.nameChanged += 1;
  }

  return summary;
}

/** Ringkasan kualitas data yang dihitung ulang dari isi bundle saat ini. */
export function computeDataQuality(
  regions: Region[],
  facilities: Facility[],
  previous?: DataQuality,
): DataQuality {
  const kelurahanIds = new Set(
    regions.filter((region) => region.level === 'kelurahan').map((region) => region.id),
  );

  return {
    facilitiesTotal: facilities.length,
    facilitiesWithoutName: facilities.filter(
      (facility) => facility.name.trim() === '' || facility.name === '(tanpa nama)',
    ).length,
    // Fasilitas di luar batas dibuang saat perakitan dan impor menolak
    // koordinat di luar kota, jadi angka lama tetap berlaku.
    facilitiesOutsideBoundary: previous?.facilitiesOutsideBoundary ?? 0,
    facilitiesUnassignedToKelurahan: facilities.filter(
      (facility) => !facility.regionId || !kelurahanIds.has(facility.regionId),
    ).length,
    regionsWithPopulation: regions.filter((region) => region.population !== null).length,
    regionsTotal: regions.length,
    // Selisih luas hanya dapat diperiksa terhadap luas resmi yang tersimpan;
    // angka lama dipertahankan bila tidak ada pembanding baru.
    regionsWithAreaMismatch: previous?.regionsWithAreaMismatch ?? 0,
  };
}

/** Ganti fasilitas ber-ID sama dan hitung ulang ringkasan kualitas. */
export function replaceFacilitiesInBundle(
  bundle: DataBundle,
  imported: Facility[],
): DataBundle {
  const importedIds = new Set(imported.map((facility) => facility.id));
  const facilities = [
    ...bundle.facilities.filter((facility) => !importedIds.has(facility.id)),
    ...imported,
  ];
  return {
    ...bundle,
    facilities,
    quality: computeDataQuality(bundle.regions, facilities, bundle.quality),
  };
}

/** Ganti wilayah ber-ID sama (rekaman penuh) dan hitung ulang ringkasan. */
export function replaceRegionsInBundle(bundle: DataBundle, imported: Region[]): DataBundle {
  const importedById = new Map(imported.map((region) => [region.id, region]));
  const existingIds = new Set(bundle.regions.map((region) => region.id));
  const regions = [
    ...bundle.regions.map((region) => importedById.get(region.id) ?? region),
    ...imported.filter((region) => !existingIds.has(region.id)),
  ];

  // Nama wilayah juga disimpan (denormalisasi) pada fasilitas dan pada
  // parentName kelurahan. Saat wilayah diganti namanya, salinan itu ikut
  // diperbarui supaya daftar fasilitas tidak menampilkan nama lama.
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const syncedRegions = regions.map((region) => {
    if (!region.parentId || !importedById.has(region.parentId)) return region;
    const parent = regionById.get(region.parentId);
    return parent && parent.name !== region.parentName
      ? { ...region, parentName: parent.name }
      : region;
  });
  const facilities = bundle.facilities.map((facility) => {
    const region = facility.regionId ? importedById.get(facility.regionId) : undefined;
    return region && region.name !== facility.regionName
      ? { ...facility, regionName: region.name }
      : facility;
  });

  return {
    ...bundle,
    regions: syncedRegions,
    facilities,
    quality: computeDataQuality(syncedRegions, facilities, bundle.quality),
  };
}

/** Ringkas daftar masalah impor menjadi kalimat yang bisa ditampilkan. */
export function describeIssues(issues: ImportIssue[], limit = 6): string {
  if (issues.length === 0) return '';
  const shown = issues.slice(0, limit).map((issue) => {
    const where = issue.row > 0 ? `Baris ${issue.row}` : 'Berkas';
    const field = issue.field ? ` (${issue.field})` : '';
    return `${where}${field}: ${issue.message}`;
  });
  if (issues.length > limit) shown.push(`… dan ${issues.length - limit} masalah lain.`);
  return shown.join('\n');
}

/** Unduh teks sebagai berkas di browser. */
export function downloadText(filename: string, text: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}