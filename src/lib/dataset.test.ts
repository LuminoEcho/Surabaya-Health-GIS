/**
 * Tes data contoh.
 *
 * Demo dipakai sebagai kesan pertama ketika dataset asli belum tersedia.
 * Wilayah demo sebelumnya memiliki areaKm2 null, sehingga metrik kepadatan
 * kosong untuk semua wilayah dan legenda peta tampil tanpa kelas. Tes ini
 * menjaga agar demo selalu menghasilkan kelas choropleth yang dapat dibaca.
 */

import { describe, expect, it } from 'vitest';
import { demoBundle } from './dataset';
import { classifyMetric, computeMetrics } from './metrics';
import { bboxIntersects, pointInGeometry } from './geo';

describe('demoBundle', () => {
  it('memberi luas wilayah sehingga kepadatan dapat dihitung', () => {
    const bundle = demoBundle();
    expect(bundle.regions.length).toBeGreaterThan(0);
    for (const region of bundle.regions) {
      expect(region.areaKm2).not.toBeNull();
      expect(region.areaKm2 as number).toBeGreaterThan(0);
    }
  });

  it('menghasilkan kelas choropleth dan legenda yang tidak kosong', () => {
    const bundle = demoBundle();
    const metrics = computeMetrics(bundle.regions, bundle.facilities, {
      kindsFilter: ['hospital', 'clinic', 'pharmacy'],
    });
    const classification = classifyMetric(metrics, 'kecamatan', 'density', 'quantile', 5);
    expect(classification.classes.length).toBeGreaterThan(0);
    for (const cls of classification.classes) {
      expect(Number.isFinite(cls.min)).toBe(true);
      expect(Number.isFinite(cls.max)).toBe(true);
    }
  });

  it('tidak menumpuk wilayah demo pada level yang sama', () => {
    const bundle = demoBundle();
    for (const level of ['kecamatan', 'kelurahan'] as const) {
      const regions = bundle.regions.filter((region) => region.level === level);
      for (let i = 0; i < regions.length; i += 1) {
        for (let j = i + 1; j < regions.length; j += 1) {
          expect(
            bboxIntersects(regions[i].bbox, regions[j].bbox),
            `${regions[i].name} bertumpuk dengan ${regions[j].name}`,
          ).toBe(false);
        }
      }
    }
  });

  it('menempatkan setiap fasilitas demo di dalam wilayah yang dirujuknya', () => {
    const bundle = demoBundle();
    const byId = new Map(bundle.regions.map((region) => [region.id, region]));
    for (const facility of bundle.facilities) {
      const region = facility.regionId ? byId.get(facility.regionId) : undefined;
      expect(region, `Wilayah ${facility.regionName} tidak ada`).toBeDefined();
      expect(
        pointInGeometry({ lat: facility.lat, lon: facility.lon }, region!.geometry),
        `${facility.name} berada di luar ${region!.name}`,
      ).toBe(true);
    }
  });
});
