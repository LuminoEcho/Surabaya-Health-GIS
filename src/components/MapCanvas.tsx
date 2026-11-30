/**
 * Peta utama (Leaflet).
 *
 * Catatan penting tentang batas tiga jenis di peta:
 * Peta adalah bentuk "semua pasangan" — dua penanda jenis apa pun dapat
 * bersebelahan. Pada uji buta warna semua-pasangan, hanya tiga slot warna
 * pertama yang lolos ambang. Karena itu peta hanya menggambar tiga jenis yang
 * diminta pengguna (rumah sakit, klinik, apotek), dan tiap jenis tetap
 * dibedakan lewat **bentuk penanda** di samping warna, sehingga identitas
 * tidak pernah bergantung pada warna saja.
 *
 * Jenis tambahan (praktik dokter, pos kesehatan) tetap ada di data dan dapat
 * ditelusuri di halaman Fasilitas, tempat identitasnya berupa teks — bukan
 * warna.
 *
 * Peta dasar memakai sumber tanpa kunci API. CARTO light/dark sebelumnya
 * menghasilkan ubin "API KEY REQUIRED" sehingga dua dari tiga pilihan peta
 * tidak dapat dipakai; sekarang peta terang/gelap memakai Esri Gray Canvas
 * yang keyless dan diatribusikan.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import type { Facility, FacilityKind, MetricId, Region } from '../types';
import { FACILITY_KIND_META, METRIC_META } from '../types';
import type { Classification } from '../lib/classify';
import type { MetricsResult } from '../lib/metrics';
import {
  MAP_PRIMARY_KINDS,
  colorsFor,
  metricNote,
  sequentialStep,
  KIND_SHAPE,
} from '../lib/palette';
import { formatNumber } from '../lib/format';
import type { ThemeMode } from '../store/DataProvider';

/** Sumber dasar peta. Atribusi wajib disertakan sesuai lisensi masing-masing. */
const BASEMAPS = {
  standar: {
    label: 'Peta standar',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    maxNativeZoom: 19,
  },
  terang: {
    label: 'Peta terang',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
    maxZoom: 19,
    maxNativeZoom: 16,
  },
  gelap: {
    label: 'Peta gelap',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
    maxZoom: 19,
    maxNativeZoom: 16,
  },
} as const;

export type BasemapId = keyof typeof BASEMAPS;

/** Fasilitas yang menjadi tujuan saat pengguna datang dari halaman Fasilitas. */
export interface MapFocusFacility {
  id: string;
  lat: number;
  lon: number;
}

interface MapCanvasProps {
  regions: Region[];
  metrics: MetricsResult;
  classification: Classification | null;
  metric: MetricId;
  facilities: Facility[];
  activeKinds: FacilityKind[];
  selectedId: string | null;
  /** Apakah panel detail wilayah benar-benar terbuka (bisa ditahan di sheet). */
  panelOpen: boolean;
  onSelect: (regionId: string | null) => void;
  theme: ThemeMode;
  basemap: BasemapId;
  showFacilities: boolean;
  /** Sakelar layer penanda fasilitas; ditampilkan sebagai kontrol di atas peta. */
  onToggleFacilities?: () => void;
  /** Radius cakupan yang digambar sebagai lingkaran (km), bila diaktifkan. */
  coverageRadius: number | null;
  /** Fasilitas yang lingkarannya digambar; dibatasi ke wilayah terpilih. */
  coverageFacilities?: Facility[];
  /** Fasilitas tujuan dari alur "Lihat wilayahnya di peta". */
  focusFacility?: MapFocusFacility | null;
}

/** Penanda peta yang dipakai untuk mengubah fokus tanpa membangun ulang peta. */
const EMPTY_FACILITIES: Facility[] = [];

/** Geometri GeoJSON dari data wilayah, dalam bentuk yang diterima Leaflet. */
function toFeatureCollection(regions: Region[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: regions.map((region) => ({
      type: 'Feature',
      id: region.id,
      properties: { id: region.id, name: region.name },
      geometry: region.geometry as unknown as GeoJSON.Geometry,
    })),
  };
}

/**
 * Penanda fasilitas.
 *
 * Warna dan bentuk sama-sama dipakai. Elemen dibuat lewat DOM, bukan string
 * HTML, sehingga nama fasilitas dari luar tidak pernah dapat menyisipkan
 * markup.
 */
function makeFacilityIcon(kind: FacilityKind, color: string, selected: boolean): L.DivIcon {
  const shape = KIND_SHAPE[kind];
  // Penanda diperkecil pada zoom kota: 480 penanda 12 px menutupi choropleth.
  // Wadah luar tetap 24x24 px agar memenuhi sasaran sentuh minimum WCAG 2.2 SC 2.5.8.
  const dotSize = selected ? 16 : 9;

  const wrapper = document.createElement('span');
  wrapper.style.display = 'flex';
  wrapper.style.alignItems = 'center';
  wrapper.style.justifyContent = 'center';
  wrapper.style.width = '24px';
  wrapper.style.height = '24px';

  const element = document.createElement('span');
  element.style.display = 'block';
  element.style.width = `${dotSize}px`;
  element.style.height = `${dotSize}px`;
  element.style.background = color;
  element.style.opacity = '0.9';
  element.style.boxShadow = `0 0 0 ${selected ? 2 : 1.4}px ${
    selected ? '#ffffff' : 'rgba(255,255,255,0.8)'
  }`;

  if (shape === 'circle') {
    element.style.borderRadius = '50%';
  } else if (shape === 'square') {
    element.style.borderRadius = '2px';
  } else if (shape === 'diamond') {
    element.style.transform = 'rotate(45deg)';
    element.style.borderRadius = '1px';
  } else if (shape === 'triangle') {
    element.style.clipPath = 'polygon(50% 0, 100% 100%, 0 100%)';
  } else if (shape === 'hexagon') {
    element.style.clipPath = 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)';
  } else if (shape === 'star') {
    element.style.clipPath =
      'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)';
  } else {
    element.style.clipPath =
      'polygon(38% 0, 62% 0, 62% 38%, 100% 38%, 100% 62%, 62% 62%, 62% 100%, 38% 100%, 38% 62%, 0 62%, 0 38%, 38% 38%)';
  }

  wrapper.appendChild(element);

  return L.divIcon({
    html: wrapper,
    className: 'facility-marker',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

export function MapCanvas({
  regions,
  metrics,
  classification,
  metric,
  facilities,
  activeKinds,
  selectedId,
  panelOpen,
  onSelect,
  theme,
  basemap,
  showFacilities,
  onToggleFacilities,
  coverageRadius,
  coverageFacilities = EMPTY_FACILITIES,
  focusFacility = null,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const choroplethRef = useRef<L.GeoJSON | null>(null);
  const facilityLayerRef = useRef<L.LayerGroup | null>(null);
  const radiusLayerRef = useRef<L.LayerGroup | null>(null);
  const selectedIdRef = useRef<string | null>(selectedId);
  const panelOpenRef = useRef(panelOpen);
  const fittedRegionsRef = useRef<Region[] | null>(null);
  const focusAppliedRef = useRef(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [legendMinimized, setLegendMinimized] = useState(false);
  const [tileError, setTileError] = useState(false);

  const palette = colorsFor(theme);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    panelOpenRef.current = panelOpen;
  }, [selectedId, panelOpen]);

  /**
   * Gaya dasar satu wilayah.
   *
   * Rampa terang dimulai dari biru yang cukup gelap agar kelas terendah tetap
   * lolos 3:1 terhadap peta dasar. Batas wilayah memakai goresan yang
   * berlawanan dengan isian (terang di tema terang, gelap di tema gelap),
   * sehingga tidak ada lagi batas putih di atas isian putih.
   */
  const styleForRegion = useCallback(
    (regionId: string | undefined): L.PathOptions => {
      const entry = regionId ? metrics.byId.get(regionId) : undefined;
      const value = regionId && entry ? entry.values[metric] : null;
      const classes = classification?.classes ?? [];
      const boundary = theme === 'dark' ? '#0b0b0b' : palette.surface;

      // Wilayah tanpa nilai diberi arsir abu, bukan warna kelas terendah,
      // supaya "belum ada data" tidak terbaca sebagai "nilai rendah".
      if (value === null || value === undefined || classes.length === 0) {
        return {
          fillColor: palette.textMuted,
          fillOpacity: 0.3,
          color: palette.textMuted,
          weight: 1.4,
          dashArray: '4 3',
        };
      }

      const index = classIndexFor(value, classes);
      return {
        fillColor: sequentialStep(index, classes.length, theme),
        fillOpacity: 0.92,
        color: boundary,
        weight: 1.25,
      };
    },
    [metrics, metric, classification, theme, palette.textMuted, palette.surface],
  );

  // --- Inisialisasi peta (sekali) -----------------------------------------
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [-7.2575, 112.7521],
      zoom: 12,
      zoomControl: true,
      attributionControl: true,
      // Peta memakai kanvas sendiri; gulir zoom dimatikan agar halaman dapat
      // digulir tanpa peta ikut memperbesar.
      scrollWheelZoom: true,
    });

    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);

    mapRef.current = map;
    facilityLayerRef.current = L.layerGroup().addTo(map);
    radiusLayerRef.current = L.layerGroup().addTo(map);

    // Klik pada area kosong menghapus pilihan wilayah.
    map.on('click', () => onSelect(null));

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize({ pan: false });
          })
        : null;
    observer?.observe(container);

    return () => {
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // Sengaja hanya sekali; pilihan wilayah ditangani lewat handler terbaru
    // di bawah agar peta tidak dibangun ulang setiap kali pilihan berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Simpan handler terbaru tanpa membangun ulang peta.
  const selectRef = useRef(onSelect);
  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);

  // --- Ganti peta dasar ----------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileRef.current) map.removeLayer(tileRef.current);

    setTileError(false);
    const config = BASEMAPS[basemap];
    const layer = L.tileLayer(config.url, {
      attribution: config.attribution,
      maxZoom: config.maxZoom,
      maxNativeZoom: config.maxNativeZoom,
    });
    // Kegagalan ubin saat ini hanya muncul di konsol. Beri tahu pengguna
    // sekali saja, tanpa menghalangi peta tematik yang tetap dapat dipakai.
    layer.on('tileerror', () => setTileError(true));
    layer.addTo(map);
    tileRef.current = layer;
  }, [basemap]);

  // --- Layer choropleth ----------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (choroplethRef.current) map.removeLayer(choroplethRef.current);

    const layer = L.geoJSON(toFeatureCollection(regions), {
      style: (feature) => styleForRegion(feature?.properties?.id as string | undefined),
      onEachFeature: (feature, featureLayer) => {
        const id = feature.properties?.id as string;
        const name = feature.properties?.name as string;
        const entry = metrics.byId.get(id);
        const value = entry?.values[metric] ?? null;
        const meta = METRIC_META[metric];

        const valueText =
          value === null
            ? 'Data tidak tersedia'
            : `${formatNumber(value, meta.decimals)} ${meta.unit}`;

        featureLayer.bindTooltip(`${name}: ${valueText}`, { sticky: true, direction: 'top' });

        featureLayer.on({
          mouseover: (event) => {
            const target = event.target as L.Path;
            target.setStyle({ weight: 2.4, color: palette.textPrimary, fillOpacity: 0.97 });
            target.bringToFront();
          },
          mouseout: (event) => {
            if (id === selectedIdRef.current) return;
            const target = event.target as L.Path;
            target.setStyle(styleForRegion(id));
          },
          click: (event) => {
            L.DomEvent.stopPropagation(event);
            selectRef.current(id);
          },
        });

        // Choropleth juga harus dapat dipilih tanpa penunjuk: setiap wilayah
        // menjadi tombol yang dapat difokuskan, dengan Enter/Space.
        featureLayer.on('add', () => {
          const path = featureLayer as L.Path;
          const element = path.getElement();
          if (!element) return;

          // tabindex diatur sebagai roving tabindex setelah seluruh poligon
          // dibuat: satu poligon menjadi titik masuk Tab, panah berpindah
          // wilayah. Dengan begitu 154 kelurahan tidak menjadi 154 tab stop.
          element.setAttribute('tabindex', '-1');
          element.setAttribute('role', 'button');
          element.setAttribute('data-region-id', id);
          const isExpanded = panelOpenRef.current && selectedIdRef.current === id;
          if (isExpanded) {
            element.setAttribute('aria-controls', 'region-panel');
          } else {
            element.removeAttribute('aria-controls');
          }
          element.setAttribute('aria-expanded', String(isExpanded));
          element.setAttribute('aria-pressed', String(selectedIdRef.current === id));
          element.setAttribute(
            'aria-label',
            `${name}: ${valueText}. Tekan Enter untuk membuka detail wilayah; panah untuk berpindah wilayah.`,
          );

          element.addEventListener('focus', () => {
            // Jangan panggil bringToFront() di sini: memindahkan elemen SVG
            // saat menerima fokus membuat Chrome melepas fokus ke <body>.
            path.setStyle({ weight: 2.4, color: palette.textPrimary, fillOpacity: 0.97 });
          });
          element.addEventListener('blur', () => {
            if (id === selectedIdRef.current) return;
            path.setStyle(styleForRegion(id));
          });
          element.addEventListener('keydown', (event) => {
            const key = (event as KeyboardEvent).key;
            if (key === 'Enter' || key === ' ') {
              event.preventDefault();
              selectRef.current(id);
            }
          });
        });
      },
    }).addTo(map);

    choroplethRef.current = layer;

    // Roving tabindex: satu titik masuk Tab, panah kiri/kanan/atas/bawah
    // berpindah antarpoligon, Home/End ke ujung daftar.
    const regionPaths = Array.from(
      map.getContainer().querySelectorAll<SVGElement>('path[data-region-id]'),
    );
    regionPaths.forEach((element, index) => {
      element.setAttribute('tabindex', index === 0 ? '0' : '-1');
      element.addEventListener('keydown', (event) => {
        const key = (event as KeyboardEvent).key;
        const current = regionPaths.indexOf(element as SVGElement);
        let next = -1;
        if (key === 'ArrowRight' || key === 'ArrowDown') next = (current + 1) % regionPaths.length;
        else if (key === 'ArrowLeft' || key === 'ArrowUp')
          next = (current - 1 + regionPaths.length) % regionPaths.length;
        else if (key === 'Home') next = 0;
        else if (key === 'End') next = regionPaths.length - 1;
        if (next < 0 || next === current) return;
        event.preventDefault();
        event.stopPropagation();
        regionPaths.forEach((path, pathIndex) => {
          path.setAttribute('tabindex', pathIndex === next ? '0' : '-1');
        });
        regionPaths[next].focus();
      });
    });

    // Bila datang dari halaman Fasilitas, pusatkan ke fasilitas itu. Jangan
    // panggil fitBounds setelahnya: animasi fitBounds dapat menimpa zoom 14
    // dan membuat "Lihat wilayahnya di peta" mendarat di zoom kota. Setelah
    // fokus pertama diterapkan, perubahan metrik/tema tidak boleh menggeser
    // pusat dan zoom yang sedang dipakai pengguna; fitBounds hanya diulang
    // ketika daftar wilayah berubah (mis. level atau data impor).
    if (focusFacility && !focusAppliedRef.current) {
      focusAppliedRef.current = true;
      map.setView([focusFacility.lat, focusFacility.lon], 14, { animate: false });
    } else if (!focusFacility && fittedRegionsRef.current !== regions) {
      const bounds = layer.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24] });
    }
    fittedRegionsRef.current = regions;
  }, [
    regions,
    metrics,
    classification,
    metric,
    theme,
    styleForRegion,
    palette.textPrimary,
    focusFacility,
  ]);

  // --- Sorot wilayah terpilih ---------------------------------------------
  useEffect(() => {
    const layer = choroplethRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    layer.eachLayer((featureLayer) => {
      const path = featureLayer as L.Path & { feature?: { properties?: { id?: string } } };
      const id = path.feature?.properties?.id;
      const element = path.getElement?.();

      if (id === selectedId) {
        path.setStyle({ weight: 3, color: palette.textPrimary, fillOpacity: 0.98 });
        path.bringToFront();
      } else {
        // Wilayah yang tadinya terpilih harus dikembalikan ke gaya dasarnya,
        // bukan dibiarkan tebal. Tanpa cabang ini, wilayah yang batal dipilih
        // tetap terlihat tersorot meskipun pilihan sudah berpindah.
        path.setStyle(styleForRegion(id));
      }

      if (element) {
        const isExpanded = panelOpen && id === selectedId;
        element.setAttribute('aria-expanded', String(isExpanded));
        element.setAttribute('aria-pressed', String(id === selectedId));
        if (isExpanded) {
          element.setAttribute('aria-controls', 'region-panel');
        } else {
          element.removeAttribute('aria-controls');
        }
      }
    });
  }, [selectedId, panelOpen, styleForRegion, palette.textPrimary]);

  // --- Layer fasilitas -----------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    const group = facilityLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (!showFacilities) return;

    // Hanya tiga jenis utama yang aktif yang digambar di peta; lihat catatan di
    // kepala berkas. Fasilitas yang dituju dari halaman Fasilitas selalu
    // digambar, termasuk bila jenisnya sedang nonaktif atau bukan jenis utama.
    const drawable = facilities.filter(
      (facility) =>
        (MAP_PRIMARY_KINDS.includes(facility.kind) && activeKinds.includes(facility.kind)) ||
        facility.id === focusFacility?.id,
    );

    for (const facility of drawable) {
      const meta = FACILITY_KIND_META[facility.kind];
      const color = palette.series[meta.slot];
      const isFocus = facility.id === focusFacility?.id;
      const marker = L.marker([facility.lat, facility.lon], {
        icon: makeFacilityIcon(facility.kind, color, isFocus),
        title: facility.name,
        alt: `${meta.label}: ${facility.name}`,
        // Leaflet memberi tabIndex=0 dan role=button; nama aksesibel dan
        // popup diisi di bawah supaya penanda tidak lagi hanya bisa hover.
        keyboard: true,
        riseOnHover: true,
      });

      const accessibleName = `${meta.label}: ${facility.name}${
        facility.address ? `, ${facility.address}` : ''
      }`;

      marker.bindTooltip(
        `<strong>${escapeHtml(facility.name)}</strong><br>${escapeHtml(meta.label)}${
          facility.address ? `<br>${escapeHtml(facility.address)}` : ''
        }`,
        { direction: 'top', offset: [0, -8] },
      );

      marker.bindPopup(
        `<strong>${escapeHtml(facility.name)}</strong><br>${escapeHtml(meta.label)}${
          facility.address ? `<br>${escapeHtml(facility.address)}` : ''
        }${facility.phone ? `<br>${escapeHtml(facility.phone)}` : ''}`,
        { maxWidth: 260, className: 'facility-popup' },
      );

      marker.on('add', () => {
        const element = marker.getElement();
        if (!element) return;
        element.setAttribute('aria-label', `${accessibleName}. Tekan Enter untuk membuka rincian.`);
        element.setAttribute('aria-haspopup', 'dialog');
        element.setAttribute('aria-expanded', 'false');
        element.classList.toggle('facility-marker--focus', isFocus);
        marker.on('popupopen', () => element.setAttribute('aria-expanded', 'true'));
        marker.on('popupclose', () => element.setAttribute('aria-expanded', 'false'));
      });

      marker.on('popupopen', (event) => {
        const popup = (event as L.PopupEvent).popup.getElement();
        popup?.setAttribute('role', 'dialog');
        popup?.setAttribute('aria-label', accessibleName);
      });

      group.addLayer(marker);

      if (isFocus) {
        window.requestAnimationFrame(() => marker.openPopup());
      }
    }

    // Roving tabindex untuk penanda: satu titik masuk Tab, panah berpindah
    // penanda, spasi membuka popup. Tanpa ini 480 penanda menjadi 480 tab
    // stop yang tidak praktis.
    const pairs: { element: HTMLElement; marker: L.Marker }[] = [];
    group.eachLayer((layer) => {
      const marker = layer as L.Marker;
      const element = marker.getElement();
      if (element) pairs.push({ element, marker });
    });
    pairs.forEach(({ element, marker }, index) => {
      element.setAttribute('tabindex', index === 0 ? '0' : '-1');
      element.addEventListener('keydown', (event) => {
        const key = (event as KeyboardEvent).key;
        const current = pairs.findIndex((pair) => pair.element === element);
        let next = -1;
        if (key === 'ArrowRight' || key === 'ArrowDown') next = (current + 1) % pairs.length;
        else if (key === 'ArrowLeft' || key === 'ArrowUp')
          next = (current - 1 + pairs.length) % pairs.length;
        else if (key === 'Home') next = 0;
        else if (key === 'End') next = pairs.length - 1;
        else if (key === ' ') {
          event.preventDefault();
          marker.openPopup();
          return;
        }
        if (next < 0 || next === current) return;
        event.preventDefault();
        event.stopPropagation();
        pairs.forEach((pair, pairIndex) => {
          pair.element.setAttribute('tabindex', pairIndex === next ? '0' : '-1');
        });
        pairs[next].element.focus();
      });
    });
  }, [facilities, activeKinds, palette.series, showFacilities, focusFacility]);

  // --- Fokus ke fasilitas dari halaman Fasilitas ---------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusFacility) return;
    const frame = window.requestAnimationFrame(() => {
      map.setView([focusFacility.lat, focusFacility.lon], 14, { animate: false });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusFacility]);

  // --- Lingkaran radius cakupan -------------------------------------------
  useEffect(() => {
    const group = radiusLayerRef.current;
    if (!group) return;

    group.clearLayers();
    if (!coverageRadius || !selectedId) return;

    // Hanya fasilitas di wilayah terpilih (dan kelurahannya) yang digambar,
    // supaya lingkaran yang bertumpuk tidak menutupi choropleth kota.
    for (const facility of coverageFacilities) {
      L.circle([facility.lat, facility.lon], {
        radius: coverageRadius * 1000,
        color: palette.series[FACILITY_KIND_META[facility.kind].slot],
        weight: 1,
        opacity: 0.45,
        fillColor: palette.series[FACILITY_KIND_META[facility.kind].slot],
        fillOpacity: 0.045,
        interactive: false,
      }).addTo(group);
    }
  }, [coverageRadius, selectedId, coverageFacilities, palette.series]);

  const note = metricNote(metric, theme);

  return (
    <div
      className="map-canvas"
      ref={containerRef}
      role="region"
      aria-label="Peta sebaran fasilitas kesehatan"
    >
      {onToggleFacilities ? (
        <button
          type="button"
          className="map-facility-toggle"
          aria-pressed={showFacilities}
          onClick={onToggleFacilities}
          title={
            showFacilities
              ? 'Sembunyikan penanda fasilitas di peta'
              : 'Tampilkan penanda fasilitas di peta'
          }
        >
          <span
            className="chip__mark chip__mark--square"
            style={{ background: showFacilities ? 'var(--series-2)' : 'var(--ui-text-muted)' }}
          />
          Penanda fasilitas
        </button>
      ) : null}

      <button
        type="button"
        className="map-legend-toggle"
        aria-expanded={legendOpen}
        aria-controls="map-legends"
        onClick={() => setLegendOpen((value) => !value)}
      >
        {legendOpen ? 'Tutup legenda' : 'Legenda'}
      </button>

      {tileError ? (
        <div className="map-tile-error" role="status">
          Peta dasar tidak dapat dimuat. Batas wilayah dan data tematik tetap dapat dipakai.
        </div>
      ) : null}

      <div
        id="map-legends"
        className={`map-legends${legendOpen ? ' map-legends--open' : ''}`}
      >
        {/* Keterangan skala warna */}
        <div className={`map-overlay map-overlay--legend${legendMinimized ? ' map-overlay--legend-minimized' : ''}`}>
          <div className="legend__header">
            <div className="legend__title">{METRIC_META[metric].label}</div>
            <button
              type="button"
              className="legend__toggle-btn"
              onClick={() => setLegendMinimized((v) => !v)}
              aria-expanded={!legendMinimized}
              aria-label={legendMinimized ? 'Buka legenda skala warna' : 'Ciutkan legenda skala warna'}
              title={legendMinimized ? 'Buka legenda' : 'Ciutkan legenda'}
            >
              {legendMinimized ? 'Buka ▴' : 'Ciutkan ▾'}
            </button>
          </div>
          {!legendMinimized ? (
            <>
              {classification && classification.classes.length > 0 ? (
                <>
                  {classification.classes
                    .map((cls, index) => ({ cls, index }))
                    .slice()
                    .reverse()
                    .map(({ cls, index }) => (
                      <div className="legend__row" key={`${cls.min}-${cls.max}`}>
                        <span
                          className="legend__swatch"
                          style={{
                            background: sequentialStep(index, classification.classes.length, theme),
                          }}
                        />
                        <span>
                          {formatNumber(cls.min, METRIC_META[metric].decimals)} –{' '}
                          {formatNumber(cls.max, METRIC_META[metric].decimals)}
                        </span>
                        <span className="legend__value">{formatNumber(cls.count)}</span>
                      </div>
                    ))}
                  <div className="legend__row" style={{ marginTop: 2 }}>
                    <span
                      className="legend__swatch"
                      style={{
                        background:
                          theme === 'dark' ? 'rgba(139, 156, 179, 0.25)' : 'rgba(82, 96, 113, 0.25)',
                        border: `1px dashed ${palette.textMuted}`,
                      }}
                    />
                    <span>Data tidak tersedia</span>
                  </div>
                </>
              ) : (
                <div className="legend__note">Belum ada kelas nilai untuk metrik ini.</div>
              )}
              {coverageRadius !== null ? (
                <div className="legend__row" style={{ marginTop: 2 }}>
                  <span className="legend__swatch legend__swatch--radius" />
                  <span>Radius {coverageRadius} km</span>
                  <span className="legend__value">{formatNumber(coverageFacilities.length)}</span>
                </div>
              ) : null}
              <div className="legend__note">{note}</div>
              <details className="legend__details">
                <summary className="legend__summary">Catatan &amp; navigasi ▾</summary>
                <div className="legend__details-content">
                  {activeKinds.some((k) => !MAP_PRIMARY_KINDS.includes(k)) ? (
                    <div>Praktik dokter, pos, gigi, dan lab ikut dihitung di data tetapi tidak digambar titiknya di peta.</div>
                  ) : null}
                  {coverageRadius !== null ? (
                    <div>
                      {selectedId
                        ? `Lingkaran digambar untuk fasilitas di wilayah terpilih (${formatNumber(coverageFacilities.length)}).`
                        : `Pilih wilayah untuk melihat radius ${coverageRadius} km.`}
                    </div>
                  ) : null}
                  <div>Navigasi keyboard: Tab untuk fokus wilayah, panah untuk berpindah, Enter untuk detail.</div>
                </div>
              </details>
            </>
          ) : null}
        </div>

        {/* Legenda jenis fasilitas, hanya muncul bila fasilitas digambar. */}
        {showFacilities ? (
          <div className="map-overlay map-overlay--layers">
            <div className="legend__title">Jenis fasilitas</div>
            {MAP_PRIMARY_KINDS.filter((kind) => activeKinds.includes(kind)).map((kind) => {
              const meta = FACILITY_KIND_META[kind];
              const count = facilities.filter(
                (facility) => facility.kind === kind && activeKinds.includes(facility.kind),
              ).length;
              return (
                <div className="legend__row" key={kind}>
                  <span
                    className="chip__mark"
                    style={{
                      background: palette.series[meta.slot],
                      clipPath: shapeClip(KIND_SHAPE[kind]),
                      borderRadius: KIND_SHAPE[kind] === 'circle' ? '50%' : undefined,
                    }}
                  />
                  <span>{meta.label}</span>
                  <span className="legend__value">{formatNumber(count)}</span>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Indeks kelas untuk sebuah nilai; dipakai mewarnai poligon. */
function classIndexFor(value: number, classes: { min: number; max: number }[]): number {
  if (classes.length === 0) return -1;
  for (let i = 0; i < classes.length; i += 1) {
    const cls = classes[i];
    if (i === 0 ? value >= cls.min && value <= cls.max : value > cls.min && value <= cls.max) {
      return i;
    }
  }
  return value <= classes[0].min ? 0 : classes.length - 1;
}

function shapeClip(shape: string): string | undefined {
  if (shape === 'triangle') return 'polygon(50% 0, 100% 100%, 0 100%)';
  if (shape === 'hexagon') return 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)';
  if (shape === 'star')
    return 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)';
  if (shape === 'diamond') return 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)';
  if (shape === 'cross')
    return 'polygon(38% 0, 62% 0, 62% 38%, 100% 38%, 100% 62%, 62% 62%, 62% 100%, 38% 100%, 38% 62%, 0 62%, 0 38%, 38% 38%)';
  return undefined;
}

/**
 * Nama fasilitas berasal dari data luar, jadi harus dilolosikan sebelum masuk
 * ke tooltip Leaflet yang menerima string HTML.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
