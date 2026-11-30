/**
 * Tes mesin metrik.
 *
 * Fokus regresi: metrik jarak harus memakai seluruh jenis fasilitas yang
 * aktif dan labelnya tidak boleh menyebut rumah sakit saja, karena nilai yang
 * dihitung adalah jarak ke fasilitas terdekat jenis apa pun.
 */

import { describe, expect, it } from 'vitest';
import { computeMetrics, metricValue } from './metrics';
import { METRIC_META, type Facility, type Region } from '../types';

const region: Region = {
  id: 'kec-1',
  name: 'Kecamatan Uji',
  level: 'kecamatan',
  parentId: null,
  parentName: null,
  population: null,
  populationYear: null,
  areaKm2: 100,
  areaOfficialKm2: null,
  centroid: { lat: -7.25, lon: 112.75 },
  bbox: { minLat: -7.3, minLon: 112.7, maxLat: -7.2, maxLon: 112.8 },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [112.7, -7.3],
        [112.8, -7.3],
        [112.8, -7.2],
        [112.7, -7.2],
        [112.7, -7.3],
      ],
    ],
  },
  notes: [],
};

const facility = (id: string, kind: Facility['kind'], lat: number, lon: number): Facility => ({
  id,
  name: id,
  kind,
  lat,
  lon,
  source: 'osm',
  regionId: null,
  regionName: null,
});

describe('metrik jarak ke fasilitas terdekat', () => {
  it('label dan deskripsi tidak lagi menyebut rumah sakit saja', () => {
    const meta = METRIC_META.nearestDistance;
    expect(meta.label).toBe('Jarak ke fasilitas terdekat');
    expect(meta.label.toLowerCase()).not.toContain('rumah sakit');
    expect(meta.description.toLowerCase()).toContain('jenis yang sedang aktif');
  });

  it('memakai fasilitas terdekat dari jenis apa pun yang aktif', () => {
    // Apotek berjarak ±0,9 km; rumah sakit ±2,8 km. Nilai yang benar adalah
    // apotek, bukan rumah sakit.
    const facilities = [
      facility('rs', 'hospital', -7.275, 112.75),
      facility('apotek', 'pharmacy', -7.258, 112.75),
    ];

    const metrics = computeMetrics([region], facilities, {
      kindsFilter: ['hospital', 'pharmacy'],
    });
    const entry = metrics.byId.get(region.id);

    expect(entry).toBeDefined();
    expect(entry?.values.nearestDistance).not.toBeNull();
    expect(entry?.values.nearestDistance as number).toBeLessThan(1.2);
    expect(entry?.values.nearestDistance).toBe(entry?.access.nearestAnyKm);
    expect(entry?.access.nearest.find((item) => item.kind === 'pharmacy')?.km).toBeLessThan(1.2);
  });

  it('mengikuti filter jenis: tanpa apotek, nilai menjadi jarak ke rumah sakit', () => {
    const facilities = [
      facility('rs', 'hospital', -7.275, 112.75),
      facility('apotek', 'pharmacy', -7.258, 112.75),
    ];

    const all = computeMetrics([region], facilities, { kindsFilter: ['hospital', 'pharmacy'] });
    const hospitalOnly = computeMetrics([region], facilities, { kindsFilter: ['hospital'] });

    const allValue = all.byId.get(region.id)?.values.nearestDistance as number;
    const hospitalValue = hospitalOnly.byId.get(region.id)?.values.nearestDistance as number;

    expect(hospitalValue).toBeGreaterThan(allValue);
  });

  it('metricValue memakai nilai akses yang sama dengan panel wilayah', () => {
    const facilities = [facility('apotek', 'pharmacy', -7.258, 112.75)];
    const metrics = computeMetrics([region], facilities, { kindsFilter: ['pharmacy'] });
    const entry = metrics.byId.get(region.id)!;
    const value = metricValue('nearestDistance', {
      counts: entry.counts,
      density: entry.values.density,
      ratio: entry.values.facilityRatio,
      access: entry.access,
      priorityScore: entry.values.priorityScore,
      kindFilter: null,
    });
    expect(value).toBe(entry.access.nearestAnyKm);
  });
});
