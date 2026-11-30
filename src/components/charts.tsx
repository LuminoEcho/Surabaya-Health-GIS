/**
 * Komponen grafik SVG.
 *
 * Aturan yang dipegang seluruh berkas ini:
 * - Satu sumbu nilai saja. Tidak pernah ada dua skala tegak pada satu plot.
 * - Grafik mengikuti lebar kartu (ResizeObserver), tanpa lebar minimum tetap.
 *   Di layar sempit batang disusun bertumpuk: nama di atas, batang di bawah,
 *   nilai di kolom kanan — tidak ada nilai yang terpotong.
 * - Label nilai selalu terlihat; tabel padanan tetap tersedia.
 * - Batang tipis (maksimum 24 px), ujung data membulat 4 px, pangkal rata.
 * - Teks memakai warna teks, bukan warna seri. Identitas dibawa oleh penanda
 *   berwarna di sebelah teks.
 * - SVG interaktif memakai role="group"; setiap sasaran bernama sendiri.
 *   Grafik non-interaktif tetap role="img" dan nilainya ada di tabel.
 * - Fokus keyboard memberi keterangan yang sama dengan hover.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { IconTable, IconChart } from './icons';
import { formatNumber } from '../lib/format';

/* -------------------------------------------------------------------------- */
/* Tooltip bersama                                                             */
/* -------------------------------------------------------------------------- */

interface TooltipState {
  x: number;
  y: number;
  content: ReactNode;
}

/**
 * Keterangan mengikuti penunjuk. Karena posisinya tetap (fixed), ia tidak
 * terpotong oleh kontainer yang menggulir.
 */
function Tooltip({ state }: { state: TooltipState | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0, ready: false });

  // Jangan biarkan keterangan terpotong tepi jendela: pada 360 px, tooltip
  // batang terakhir tadinya melewati sisi kanan layar. Posisi diukur setelah
  // render lalu dibalik ke kiri/atas bila perlu.
  useLayoutEffect(() => {
    if (!state) {
      setPosition((current) => (current.ready ? { ...current, ready: false } : current));
      return;
    }
    const element = ref.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const margin = 8;
    let left = state.x + 14;
    let top = state.y + 14;
    if (left + box.width > window.innerWidth - margin) {
      left = Math.max(margin, state.x - box.width - 14);
    }
    if (top + box.height > window.innerHeight - margin) {
      top = Math.max(margin, state.y - box.height - 14);
    }
    setPosition({ left, top, ready: true });
  }, [state]);

  if (!state) return null;

  return (
    <div
      ref={ref}
      className="tooltip"
      style={{
        left: position.left,
        top: position.top,
        visibility: position.ready ? 'visible' : 'hidden',
      }}
      role="presentation"
    >
      {state.content}
    </div>
  );
}

function useTooltip() {
  const [state, setState] = useState<TooltipState | null>(null);

  const show = useCallback((event: { clientX: number; clientY: number }, content: ReactNode) => {
    setState({ x: event.clientX, y: event.clientY, content });
  }, []);

  const hide = useCallback(() => setState(null), []);

  useEffect(() => {
    if (!state) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setState(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state]);

  return { tooltip: state, show, hide };
}

/** Satu baris keterangan: nilainya menonjol, namanya sekunder. */
function TooltipRow({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="tooltip__row">
      {color ? <span className="tooltip__key" style={{ background: color }} /> : null}
      <span>{label}</span>
      <span className="tooltip__value">{value}</span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Bingkai grafik: sakelar grafik / tabel                                      */
/* -------------------------------------------------------------------------- */

type ChartView = 'chart' | 'table';

interface ChartCardProps {
  title: string;
  subtitle?: string;
  /** Isi grafik. */
  children: ReactNode;
  /** Tabel padanan grafik — wajib, supaya tidak ada nilai yang terkunci di balik hover. */
  table: ReactNode;
  /** Keterangan legenda, bila serinya lebih dari satu. */
  legend?: ReactNode;
  actions?: ReactNode;
  /** Tinggi area grafik; tabel mengabaikannya. */
  height?: number;
  /** Paksa tampilan awal, mis. saat datang dari "Lihat di tabel peringkat". */
  defaultView?: ChartView;
  /** Baris tabel yang harus disorot dan difokuskan setelah tampilan dibuka. */
  tableTargetId?: string | null;
}

/**
 * Pembungkus grafik dengan pintu masuk tabel.
 *
 * Kolom dan tabel dirender dari data yang sama, jadi keduanya tidak mungkin
 * menampilkan angka yang berbeda.
 */
export function ChartCard({
  title,
  subtitle,
  children,
  table,
  legend,
  actions,
  height,
  defaultView,
  tableTargetId,
}: ChartCardProps) {
  const [mode, setMode] = useState<ChartView>(defaultView ?? 'chart');

  useEffect(() => {
    if (defaultView) setMode(defaultView);
  }, [defaultView]);

  useEffect(() => {
    if (tableTargetId) setMode('table');
  }, [tableTargetId]);

  return (
    <section className="card">
      <div className="card__header chart-card__header">
        <div className="chart-card__heading">
          <h2 className="card__title">{title}</h2>
          {subtitle ? <div className="card__subtitle">{subtitle}</div> : null}
        </div>
        <div className="chart-card__actions">
          {actions}
          <div className="segmented no-print" role="group" aria-label={`Pilihan tampilan ${title}`}>
            <button
              type="button"
              className="segmented__option"
              aria-pressed={mode === 'chart'}
              onClick={() => setMode('chart')}
              title="Tampilkan grafik"
            >
              <IconChart size={14} />
              <span>Grafik</span>
            </button>
            <button
              type="button"
              className="segmented__option"
              aria-pressed={mode === 'table'}
              onClick={() => setMode('table')}
              title="Tampilkan tabel"
            >
              <IconTable size={14} />
              <span>Tabel</span>
            </button>
          </div>
        </div>
      </div>

      <div className="card__body">
        {mode === 'chart' ? (
          <div
            className="chart-frame"
            role="group"
            aria-label={`Grafik ${title}`}
            style={height ? { minHeight: height } : undefined}
          >
            {legend}
            {children}
          </div>
        ) : (
          table
        )}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Bagan batang peringkat (horizontal)                                         */
/* -------------------------------------------------------------------------- */

export interface BarDatum {
  id: string;
  label: string;
  value: number;
  /** Sub-label opsional, mis. nama kecamatan induk. */
  note?: string;
}

interface BarRankChartProps {
  data: BarDatum[];
  /** Satuan untuk keterangan. */
  unit: string;
  /** Format nilai yang ditampilkan di ujung batang. */
  format: (value: number) => string;
  /** Warna batang; satu seri, jadi satu warna. */
  color?: string;
  onSelect?: (id: string) => void;
  /** Label baris tambahan di keterangan. */
  noteLabel?: string;
}

/**
 * Peringkat wilayah sebagai batang horizontal.
 *
 * Satu seri, jadi tidak ada legenda: judul kartu sudah menyebut yang digambar.
 * Nilai ditempatkan pada kolom kanan yang tetap, sehingga tidak pernah
 * terpotong meskipun batang memenuhi lebar kartu.
 */
export function BarRankChart({
  data,
  unit,
  format,
  color = 'var(--series-1)',
  onSelect,
  noteLabel,
}: BarRankChartProps) {
  const { tooltip, show, hide } = useTooltip();
  const [frameRef, frameWidth] = useElementWidth<HTMLDivElement>();
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef<(SVGGElement | null)[]>([]);

  const max = useMemo(() => Math.max(...data.map((d) => d.value), 0), [data]);

  if (data.length === 0 || max <= 0) {
    return (
      <div className="empty">
        <div className="empty__body">Tidak ada nilai untuk digambar.</div>
      </div>
    );
  }

  const safeActiveIndex = Math.min(activeIndex, data.length - 1);

  const renderTooltip = (datum: BarDatum) => (
    <>
      <div className="tooltip__title">{datum.label}</div>
      {datum.note ? (
        <TooltipRow label={noteLabel ?? 'Wilayah induk'} value={datum.note} />
      ) : null}
      <TooltipRow label={unit} value={format(datum.value)} color={color} />
    </>
  );

  const width = Math.max(240, frameWidth || 320);
  const compact = width < 440;
  const RANK_WIDTH = compact ? 0 : 26;
  const VALUE_WIDTH = compact ? 56 : 68;
  const LABEL_WIDTH = compact ? 0 : Math.min(180, Math.max(100, Math.round(width * 0.22)));
  const barStartX = compact ? 0 : RANK_WIDTH + LABEL_WIDTH;
  const plotWidth = Math.max(48, width - barStartX - VALUE_WIDTH - 8);
  const rowHeight = compact ? 32 : 28;
  const barHeight = compact ? 14 : 18;
  const height = data.length * rowHeight + 8;
  const maxLabelChars = compact
    ? Math.max(12, Math.floor(width / 6.8))
    : Math.max(8, Math.floor((LABEL_WIDTH - 10) / 6.4));

  return (
    <div ref={frameRef} className="chart-responsive">
      <svg
        className="chart"
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={`Bagan batang peringkat, ${data.length} wilayah teratas, satuan ${unit}`}
        onMouseLeave={hide}
      >
        {data.map((datum, index) => {
          const y = index * rowHeight + 4;
          const barWidth = max > 0 ? (datum.value / max) * plotWidth : 0;
          const safeBarWidth = Math.max(3, barWidth);
          const label = datum.label.length > maxLabelChars
            ? `${datum.label.slice(0, maxLabelChars - 1)}…`
            : datum.label;
          const labelX = compact ? 0 : RANK_WIDTH + LABEL_WIDTH - 8;
          const labelY = compact ? y + 10 : y + barHeight / 2;
          const barY = compact ? y + 15 : y;
          const valueY = compact ? y + 22 : y + barHeight / 2;
          const interactive = Boolean(onSelect);

          return (
            <g
              key={datum.id}
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              className={interactive ? 'chart__row chart__row--interactive' : 'chart__row'}
              tabIndex={interactive ? (index === safeActiveIndex ? 0 : -1) : undefined}
              role={interactive ? 'button' : undefined}
              aria-label={
                interactive
                  ? `${datum.label}: ${format(datum.value)} ${unit}. Tekan Enter untuk membuka di peta.`
                  : undefined
              }
              onMouseMove={(event) => {
                show(event, renderTooltip(datum));
              }}
              onFocus={
                interactive
                  ? (event) => {
                      setActiveIndex(index);
                      const box = (event.currentTarget as SVGGElement).getBoundingClientRect();
                      show({ clientX: box.right, clientY: box.top }, renderTooltip(datum));
                    }
                  : undefined
              }
              onBlur={hide}
              onMouseLeave={hide}
              onKeyDown={
                interactive
                  ? (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onSelect?.(datum.id);
                        return;
                      }
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        hide();
                        return;
                      }
                      let next = -1;
                      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
                        next = (index + 1) % data.length;
                      } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
                        next = (index - 1 + data.length) % data.length;
                      } else if (event.key === 'Home') {
                        next = 0;
                      } else if (event.key === 'End') {
                        next = data.length - 1;
                      }
                      if (next >= 0 && next !== index) {
                        event.preventDefault();
                        setActiveIndex(next);
                        itemRefs.current[next]?.focus();
                      }
                    }
                  : undefined
              }
              onClick={onSelect ? () => onSelect(datum.id) : undefined}
              style={onSelect ? { cursor: 'pointer' } : undefined}
            >
              {/* Sasaran penuh setinggi baris */}
              {interactive ? (
                <rect
                  className="chart__row-hit"
                  x={0}
                  y={y}
                  width={width}
                  height={rowHeight}
                  rx={4}
                />
              ) : null}

              {/* Nomor urut peringkat */}
              {!compact ? (
                <text
                  x={RANK_WIDTH - 8}
                  y={labelY}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="chart__label-rank"
                >
                  {(index + 1).toString().padStart(2, '0')}
                </text>
              ) : null}

              {/* Nama wilayah */}
              <text
                x={labelX}
                y={labelY}
                textAnchor={compact ? 'start' : 'end'}
                dominantBaseline="middle"
                className="chart__label"
                style={{ fontVariantNumeric: 'normal', pointerEvents: 'none' }}
              >
                {label}
              </text>

              {/* Track latar batang */}
              <rect
                className="chart__bar-track"
                x={barStartX}
                y={barY}
                width={plotWidth}
                height={barHeight}
                rx={3}
                style={{ pointerEvents: 'none' }}
              />

              {/* Batang data */}
              <path
                className="chart__bar"
                d={roundedRightBar(barStartX, barY, safeBarWidth, barHeight, 3)}
                fill={color}
                style={{ pointerEvents: 'none' }}
              >
                <title>{`${datum.label}: ${format(datum.value)} ${unit}`}</title>
              </path>

              {/* Nilai di kolom kanan yang tetap */}
              <text
                x={width - 2}
                y={valueY}
                textAnchor="end"
                dominantBaseline="middle"
                className="chart__label-value"
                style={{ pointerEvents: 'none' }}
              >
                {format(datum.value)}
              </text>
            </g>
          );
        })}
      </svg>
      {onSelect ? (
        <p className="chart-hint">
          Klik baris atau tekan Enter untuk membuka wilayah di peta.
        </p>
      ) : null}
      <Tooltip state={tooltip} />
    </div>
  );
}

/** Batang dengan ujung kanan membulat dan pangkal kiri rata. */
function roundedRightBar(x: number, y: number, width: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2);
  return [
    `M ${x} ${y}`,
    `H ${x + width - r}`,
    `A ${r} ${r} 0 0 1 ${x + width} ${y + r}`,
    `V ${y + height - r}`,
    `A ${r} ${r} 0 0 1 ${x + width - r} ${y + height}`,
    `H ${x}`,
    'Z',
  ].join(' ');
}

/* -------------------------------------------------------------------------- */
/* Histogram sebaran nilai                                                     */
/* -------------------------------------------------------------------------- */

export interface HistogramBin {
  label: string;
  count: number;
  min: number;
  max: number;
}

interface HistogramProps {
  bins: HistogramBin[];
  unit: string;
  format: (value: number) => string;
  /** Jumlah angka desimal metrik untuk label ringkas sumbu. */
  decimals?: number;
  /** Nama hal yang dihitung, mis. "wilayah". */
  countNoun?: string;
}

/** Format angka ringkas gaya Indonesia (`,` / `rb` / `jt`) untuk label sumbu histogram. */
function formatCompactBinValue(val: number, decimals = 0): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) {
    const num = val / 1_000_000;
    return `${formatNumber(num, Number.isInteger(num) ? 0 : 1)} jt`;
  }
  if (abs >= 1_000) {
    const num = val / 1_000;
    return `${formatNumber(num, Number.isInteger(num) ? 0 : abs < 10_000 ? 1 : 0)} rb`;
  }
  return formatNumber(val, decimals);
}

/**
 * Sebaran nilai antarwilayah.
 *
 * Jumlah setiap kelas selalu dicetak di atas kolom; rentang kelas ditampilkan
 * secara horizontal dan rapi dengan label kelas dan nilai ringkas.
 */
export function Histogram({
  bins,
  unit,
  format,
  decimals = 0,
  countNoun = 'wilayah',
}: HistogramProps) {
  const { tooltip, show, hide } = useTooltip();
  const [frameRef, frameWidth] = useElementWidth<HTMLDivElement>();

  if (bins.length === 0) {
    return (
      <div className="empty">
        <div className="empty__body">Tidak ada nilai untuk digambar.</div>
      </div>
    );
  }

  const width = Math.max(240, frameWidth || 320);
  const compact = width < 440;
  const marginLeft = compact ? 34 : 44;
  const marginRight = 18;
  const approxBandWidth = (width - marginLeft - marginRight) / bins.length;
  const veryDenseLabels = approxBandWidth < 50;
  const denseLabels = !veryDenseLabels && approxBandWidth < 72;
  const height = veryDenseLabels ? 264 : denseLabels ? 294 : 280;
  const margin = {
    top: 26,
    right: marginRight,
    bottom: veryDenseLabels ? 34 : denseLabels ? 62 : 50,
    left: marginLeft,
  };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;

  const maxCount = Math.max(...bins.map((b) => b.count), 1);
  const bandWidth = plotWidth / bins.length;
  const barWidth = Math.min(60, Math.max(16, bandWidth * 0.65));

  const ticks = niceTicks(maxCount, 4);

  return (
    <div ref={frameRef} className="chart-responsive">
      <svg
        className="chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Histogram sebaran nilai, satuan ${unit}. Nilai setiap kelas tercetak di atas kolom.`}
        onMouseLeave={hide}
      >
        {/* Garis kisi */}
        {ticks.map((tick) => {
          const y = margin.top + plotHeight - (tick / maxCount) * plotHeight;
          return (
            <g key={tick}>
              <line
                className="chart__grid"
                x1={margin.left}
                x2={width - margin.right}
                y1={y}
                y2={y}
              />
              <text
                className="chart__tick"
                x={margin.left - 8}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {formatNumber(tick)}
              </text>
            </g>
          );
        })}

        {bins.map((bin, index) => {
          const centerX = margin.left + index * bandWidth + bandWidth / 2;
          const x = centerX - barWidth / 2;
          const barHeight = (bin.count / maxCount) * plotHeight;
          const y = margin.top + plotHeight - barHeight;
          const labelY1 = height - margin.bottom + 16;
          const labelY2 = height - margin.bottom + (denseLabels && index % 2 === 1 ? 44 : 30);

          return (
            <g key={bin.label}>
              {/* Kolom latar (track) */}
              <rect
                className="chart__bar-track"
                x={x}
                y={margin.top}
                width={barWidth}
                height={plotHeight}
                rx={4}
              />

              {/* Batang data */}
              <path
                className="chart__bar"
                d={roundedTopBar(x, y, barWidth, Math.max(barHeight, bin.count > 0 ? 3 : 0), 4)}
                fill="var(--series-1)"
                onMouseMove={(event) =>
                  show(event, (
                    <>
                      <div className="tooltip__title">Kelas {index + 1}</div>
                      <TooltipRow label={countNoun} value={`${formatNumber(bin.count)} ${countNoun}`} />
                      <TooltipRow
                        label="Rentang"
                        value={`${format(bin.min)} – ${format(bin.max)} ${unit}`}
                        color="var(--series-1)"
                      />
                    </>
                  ))
                }
                onMouseLeave={hide}
              >
                <title>{`Kelas ${index + 1}: ${formatNumber(bin.count)} ${countNoun} (${format(bin.min)}–${format(bin.max)} ${unit})`}</title>
              </path>

              {/* Jumlah di atas kolom */}
              <text
                className="chart__tick"
                x={centerX}
                y={Math.max(14, y - 6)}
                textAnchor="middle"
                style={{ fill: 'var(--data-text)', fontWeight: 600 }}
              >
                {formatNumber(bin.count)}
              </text>

              {/* Label kelas dan rentang horizontal yang rapi */}
              <text
                className="chart__axis-label"
                x={centerX}
                y={labelY1}
                textAnchor="middle"
                style={{ fontWeight: 600, fill: 'var(--data-text)' }}
              >
                K{index + 1}
              </text>
              {!veryDenseLabels ? (
                <text
                  className="chart__tick"
                  x={centerX}
                  y={labelY2}
                  textAnchor="middle"
                  style={{ fontSize: denseLabels ? '9px' : '10px' }}
                >
                  {formatCompactBinValue(bin.min, decimals)}–{formatCompactBinValue(bin.max, decimals)}
                </text>
              ) : null}
            </g>
          );
        })}

        {/* Sumbu datar */}
        <line
          className="chart__axis"
          x1={margin.left}
          x2={width - margin.right}
          y1={margin.top + plotHeight}
          y2={margin.top + plotHeight}
        />
      </svg>
      {veryDenseLabels ? (
        <p className="chart-hint">
          Buka tampilan Tabel atau arahkan kursor ke batang untuk rentang nilai K1–K{bins.length}.
        </p>
      ) : null}
      <Tooltip state={tooltip} />
    </div>
  );
}

/** Kolom dengan ujung atas membulat dan pangkal rata. */
function roundedTopBar(x: number, y: number, width: number, height: number, radius: number): string {
  if (height <= 0) return '';
  const r = Math.min(radius, width / 2, height);
  return [
    `M ${x} ${y + height}`,
    `V ${y + r}`,
    `A ${r} ${r} 0 0 1 ${x + r} ${y}`,
    `H ${x + width - r}`,
    `A ${r} ${r} 0 0 1 ${x + width} ${y + r}`,
    `V ${y + height}`,
    'Z',
  ].join(' ');
}

/** Titik sumbu yang angkanya bulat, supaya mudah dibaca. */
export function niceTicks(max: number, count: number, forceCoverMax = false): number[] {
  if (max <= 0) return [0];
  const rough = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const candidates = [1, 2, 2.5, 5, 10].map((m) => m * magnitude);
  const step = candidates.find((c) => c >= rough) ?? magnitude * 10;

  const ticks: number[] = [];
  for (let value = 0; value <= max + step * 0.001; value += step) ticks.push(value);
  if (forceCoverMax && ticks.length > 0 && ticks[ticks.length - 1] < max) {
    ticks.push(ticks[ticks.length - 1] + step);
  }
  return ticks;
}

/* -------------------------------------------------------------------------- */
/* Diagram sebar: dua metrik sekaligus                                          */
/* -------------------------------------------------------------------------- */

export interface ScatterDatum {
  id: string;
  label: string;
  x: number;
  y: number;
  /** Ukuran penanda opsional; dipakai untuk jumlah penduduk. */
  size?: number;
}

interface ScatterProps {
  data: ScatterDatum[];
  xLabel: string;
  yLabel: string;
  formatX: (value: number) => string;
  formatY: (value: number) => string;
  onSelect?: (id: string) => void;
}

/**
 * Diagram sebar untuk melihat hubungan dua metrik.
 *
 * Satu seri, jadi tidak ada legenda. Setiap titik punya sasaran sentuh 28 px
 * yang transparan. Titik data ditampilkan presisi dan bersih.
 */
export function ScatterChart({ data, xLabel, yLabel, formatX, formatY, onSelect }: ScatterProps) {
  const { tooltip, show, hide } = useTooltip();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef<(SVGGElement | null)[]>([]);
  const [frameRef, frameWidth] = useElementWidth<HTMLDivElement>();

  if (data.length === 0) {
    return (
      <div className="empty">
        <div className="empty__body">Tidak ada wilayah dengan kedua nilai yang lengkap.</div>
      </div>
    );
  }

  const safeActiveIndex = Math.min(activeIndex, data.length - 1);

  const renderTooltip = (datum: ScatterDatum) => (
    <>
      <div className="tooltip__title">{datum.label}</div>
      <TooltipRow label={xLabel} value={formatX(datum.x)} color="var(--series-1)" />
      <TooltipRow label={yLabel} value={formatY(datum.y)} />
      {datum.size ? (
        <TooltipRow label="Penduduk" value={`${formatNumber(datum.size)} jiwa`} />
      ) : null}
    </>
  );

  const xMax = Math.max(...data.map((d) => d.x), 1);
  const yMax = Math.max(...data.map((d) => d.y), 1);

  const width = Math.max(240, frameWidth || 320);
  const compact = width < 440;
  const height = compact ? 290 : 330;
  const margin = compact
    ? { top: 16, right: 16, bottom: 48, left: 48 }
    : { top: 18, right: 24, bottom: 52, left: 58 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;

  const xTicks = niceTicks(xMax, compact ? 2 : 4, true);
  const xDomain = xTicks[xTicks.length - 1] || xMax;
  const yTicks = niceTicks(yMax, 4, true);
  const yDomain = yTicks[yTicks.length - 1] || yMax;

  const tickDecimals = (ticks: number[]): number => {
    const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 0;
    if (step > 0 && step < 0.1) return 2;
    if (step < 1) return 1;
    return 0;
  };
  const xDecimals = tickDecimals(xTicks);
  const yDecimals = tickDecimals(yTicks);

  const xDisplay = compact ? xLabel.replace(/\s*\(.*\)\s*$/, '') : xLabel;
  const yDisplay = compact ? yLabel.replace(/\s*\(.*\)\s*$/, '') : yLabel;

  return (
    <div ref={frameRef} className="chart-responsive">
      <svg
        className="chart"
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={`Diagram sebar ${yLabel} terhadap ${xLabel}`}
        onMouseLeave={() => {
          setHoveredId(null);
          hide();
        }}
      >
        {yTicks.map((tick) => {
          const y = margin.top + plotHeight - (tick / yDomain) * plotHeight;
          return (
            <g key={`y${tick}`}>
              <line
                className="chart__grid"
                x1={margin.left}
                x2={width - margin.right}
                y1={y}
                y2={y}
              />
              <text
                className="chart__tick"
                x={margin.left - 8}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {formatNumber(tick, yDecimals)}
              </text>
            </g>
          );
        })}

        {xTicks.map((tick, index) => {
          const x = margin.left + (tick / xDomain) * plotWidth;
          const isFirst = index === 0;
          const isLast = index === xTicks.length - 1;
          return (
            <text
              key={`x${tick}`}
              className="chart__tick"
              x={x}
              y={margin.top + plotHeight + 16}
              textAnchor={isFirst ? 'start' : isLast ? 'end' : 'middle'}
            >
              {formatNumber(tick, xDecimals)}
            </text>
          );
        })}

        <line
          className="chart__axis"
          x1={margin.left}
          x2={width - margin.right}
          y1={margin.top + plotHeight}
          y2={margin.top + plotHeight}
        />
        <line
          className="chart__axis"
          x1={margin.left}
          x2={margin.left}
          y1={margin.top}
          y2={margin.top + plotHeight}
        />

        {data.map((datum, index) => {
          const cx = margin.left + (datum.x / xDomain) * plotWidth;
          const cy = margin.top + plotHeight - (datum.y / yDomain) * plotHeight;
          const interactive = Boolean(onSelect);
          const isHovered = datum.id === hoveredId;

          return (
            <g
              key={datum.id}
              className={interactive ? 'chart__point' : undefined}
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              tabIndex={interactive ? (index === safeActiveIndex ? 0 : -1) : undefined}
              role={interactive ? 'button' : undefined}
              aria-label={
                interactive
                  ? `${datum.label}: ${yLabel} ${formatY(datum.y)}, ${xLabel} ${formatX(
                      datum.x,
                    )}. Tekan Enter untuk membuka di peta.`
                  : undefined
              }
              onMouseEnter={() => setHoveredId(datum.id)}
              onMouseLeave={() => {
                setHoveredId(null);
                hide();
              }}
              onMouseMove={(event) => show(event, renderTooltip(datum))}
              onFocus={(event) => {
                setActiveIndex(index);
                setHoveredId(datum.id);
                const box = (event.currentTarget as SVGGElement).getBoundingClientRect();
                show({ clientX: box.left + 10, clientY: box.top }, renderTooltip(datum));
              }}
              onBlur={() => {
                setHoveredId(null);
                hide();
              }}
              onKeyDown={(event) => {
                if (onSelect && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  onSelect(datum.id);
                  return;
                }
                if (event.key === 'Escape') {
                  event.preventDefault();
                  setHoveredId(null);
                  hide();
                  return;
                }
                if (!interactive) return;
                let next = -1;
                if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                  next = (index + 1) % data.length;
                } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                  next = (index - 1 + data.length) % data.length;
                } else if (event.key === 'Home') {
                  next = 0;
                } else if (event.key === 'End') {
                  next = data.length - 1;
                }
                if (next >= 0 && next !== index) {
                  event.preventDefault();
                  setActiveIndex(next);
                  itemRefs.current[next]?.focus();
                }
              }}
              onClick={onSelect ? () => onSelect(datum.id) : undefined}
              style={onSelect ? { cursor: 'pointer' } : undefined}
            >
              {/* Sasaran hit transparan */}
              <circle className="chart__hit" cx={cx} cy={cy} r={14} fill="transparent" />
              {/* Cincin fokus keyboard (2px) */}
              <circle className="chart__dot-focus" cx={cx} cy={cy} r={10} fill="none" />
              {/* Cincin luar saat disorot */}
              {isHovered ? (
                <circle cx={cx} cy={cy} r={9} fill="none" stroke="var(--series-1)" strokeWidth={1.5} opacity={0.6} />
              ) : null}
              {/* Titik data bersih */}
              <circle
                className={`chart__dot ${isHovered ? 'chart__dot--hovered' : ''}`}
                cx={cx}
                cy={cy}
                r={isHovered ? 6 : 4.5}
                fill={isHovered ? 'var(--ui-accent)' : 'var(--series-1)'}
                stroke="var(--ui-surface)"
                strokeWidth={1.5}
              />
            </g>
          );
        })}

        <text
          className="chart__axis-label"
          x={margin.left + plotWidth / 2}
          y={height - 6}
          textAnchor="middle"
        >
          {xDisplay}
        </text>
        <text
          className="chart__axis-label"
          transform={`translate(12 ${margin.top + plotHeight / 2}) rotate(-90)`}
          textAnchor="middle"
        >
          {yDisplay}
        </text>
      </svg>
      <Tooltip state={tooltip} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Legenda                                                                     */
/* -------------------------------------------------------------------------- */

export function ChartLegend({ items }: { items: { label: string; color: string; shape?: string }[] }) {
  // Legenda hanya bermakna bila ada dua seri atau lebih.
  if (items.length < 2) return null;

  return (
    <div className="chart-legend">
      {items.map((item) => (
        <span className="chart-legend__item" key={item.label}>
          <span className="chart-legend__swatch" style={{ background: item.color }} />
          {item.label}
        </span>
      ))}
    </div>
  );
}

/**
 * Ukur lebar kontainer dan ikuti perubahannya.
 *
 * Dipakai grafik agar viewBox selalu sama dengan lebar yang tersedia; tidak ada
 * lagi lebar minimum 440–480 px yang membuat separuh grafik tersembunyi di
 * dalam bingkai 258–298 px.
 */
export function useElementWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    setWidth(element.getBoundingClientRect().width);

    return () => observer.disconnect();
  }, []);

  return [ref, width];
}
