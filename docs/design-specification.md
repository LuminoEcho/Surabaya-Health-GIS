# Spesifikasi Desain UI/UX: SIG Kesehatan Kota Surabaya

> Standar desain antarmuka berbasis anti-ai-ui-ux-design-rules.md, antislop-ui (ultra), dan antislop-copy (ultra).

---

## 1. Arah Estetika (Aesthetic Direction)

- **Nama Gerakan**: **Nordic Marine / Technical Precision GIS Console**
- **Karakter Visual**: Presisi arsitektural, minimalis, bersih, konsol geospasial modern dengan animasi lentur (*fluent motion*). Tata letak berakar pada fungsi analisis spasial, bukan sekadar etalase grafis.
- **Tiga Situs Rujukan**:
  1. `playerzero.ai` / `evilrabbit.com` (disiplin tipografi teknis, hierarki data densitas tinggi, status instrumen presisi)
  2. `minimal.gallery` GIS / Carto technical showcases (HUD peta mengambang dengan batas rambut 1px, keterbacaan tinggi)
  3. `recent.design` spatial dashboards (transisi pegas halus `cubic-bezier(0.16, 1, 0.3, 1)`, perlakuan kontras WCAG AA)

---

## 2. Token Desain (Design Tokens)

### 2.1 Tipografi
- **Muka Fon Primer (Antarmuka)**: `Plus Jakarta Sans` (grotesk geometris kontemporer berkarakter kuat, bukan Inter atau Geist generik).
- **Muka Fon Monospace (Data & Spasial)**: `JetBrains Mono` (koordinat EPSG, angka metrik tabular, kode wilayah, tag tipe).
- **Fitur Fon**: `font-feature-settings: 'tnum' 1, 'cv02' 1, 'cv03' 1;` untuk keselarasan angka tabel.
- **Skala Modular (rem fluid)**:
  - `--text-2xs: 0.6875rem` (11px): label all-caps teknis, kode koordinat
  - `--text-xs: 0.75rem` (12px): legenda sumbu, tag metadata
  - `--text-sm: 0.84375rem` (13.5px): teks isi sekunder, kontrol tabel
  - `--text-base: 0.9375rem` (15px): teks isi standar antarmuka
  - `--text-md: 1.0625rem` (17px): subjudul kartu, tajuk modal
  - `--text-lg: 1.25rem` (20px): tajuk kartu utama, nama wilayah
  - `--text-xl: 1.5rem` (24px): tajuk halaman
  - `--text-2xl: 1.875rem` (30px): metrik statistik
  - `--text-3xl: 2.25rem` (36px): hero rank & KPI utama

### 2.2 Palet Warna (Referensi: Baltic Deep Marine / Arctic Cyan-Teal)
*Brand hue off-median: ~174° (bebas dari zona ungu AI 255-280° dan bukan kombo cream/serif/forest).*

#### Tema Terang (Light Mode):
- `--ui-plane: #f4f6f8` (mineral sejuk bersih)
- `--ui-surface: #ffffff` (putih solid)
- `--ui-surface-raised: #ffffff` (elevasi kartu)
- `--ui-surface-sunken: #edf1f4` (jalur meter, latar input)
- `--ui-sidebar: #0a1917` (obsidian marine berkarakter)
- `--ui-text: #0e171b` (tinta gelap berbobot, kontras 14:1)
- `--ui-text-secondary: #485660` (kontras 5.8:1)
- `--ui-text-muted: #64748b` (kontras 4.6:1)
- `--ui-accent: #0d766e` (baltic teal, kontras 5.48:1 terhadap putih)
- `--ui-accent-hover: #0b5e58` (kontras 7.62:1 terhadap putih)
- `--ui-accent-contrast: #ffffff`
- `--ui-accent-soft: rgba(13, 118, 110, 0.08)`
- `--ui-focus: #0d766e` (kontras 5.48:1 terhadap permukaan)
- `--ui-control-border: #627271` (kontras 5.04:1 terhadap permukaan)
- `--ui-border: rgba(14, 23, 27, 0.08)`
- `--ui-border-strong: rgba(14, 23, 27, 0.16)`

#### Tema Gelap (Dark Mode):
- `--ui-plane: #070c0e` (abyssal marine)
- `--ui-surface: #11191f` (petrol slate padat)
- `--ui-surface-raised: #182329` (elevasi kartu)
- `--ui-surface-sunken: #0c1317`
- `--ui-sidebar: #06090b`
- `--ui-text: #f0f4f6` (putih es lembut, kontras 13.8:1)
- `--ui-text-secondary: #94a3b8` (kontras 6.2:1)
- `--ui-text-muted: #64748b` (kontras 3.6:1)
- `--ui-accent: #2dd4bf` (arctic mint-cyan)
- `--ui-accent-hover: #5eead4`
- `--ui-accent-contrast: #071714` (kontras 9.88:1 pada default, 12.4:1 pada hover)
- `--ui-accent-soft: rgba(45, 212, 191, 0.12)`
- `--ui-focus: #2dd4bf` (kontras 9.54:1 terhadap permukaan)
- `--ui-control-border: #7e9290` (kontras 5.41:1 terhadap permukaan)
- `--ui-border: rgba(255, 255, 255, 0.08)`
- `--ui-border-strong: rgba(255, 255, 255, 0.16)`

### 2.3 Sistem Radius & Spasi
- Hierarki radius terencana:
  - Kontainer / Kartu / Panel: `8px` (`--radius: 8px`)
  - Kontrol input / Tombol: `6px` (`--radius-sm: 6px`)
  - Badge / Tag kecil: `4px` (`--radius-xs: 4px`)
  - Pil filter / Chip jenis: `9999px` (`--radius-pill: 9999px`)
- Grid spasi berbasis 4/8pt token ramp:
  `4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `32px`, `48px`, `64px`.

### 2.4 Sistem Gerak & Animasi Lentur (Fluent Motion)
- **Kurva Easing**:
  - Fluida / Pegas: `cubic-bezier(0.16, 1, 0.3, 1)` (deselerasi lembut responsif)
  - Transisi mikro interaktif: 140ms - 240ms
- **Properti yang Dianimasi**: Eksklusif `transform` dan `opacity` (bebas jank reflow).
- **Aksesibilitas**: Dukungan penuh `@media (prefers-reduced-motion: reduce)` dengan durasi 0.01ms.

---

## 3. Matriks Kepatuhan Anti-AI-Slop

| No | Aturan | Status | Implementasi |
|:---|:---|:---:|:---|
| H1 | Larangan Ungu AI (hue 255-280°) | PASS | Brand hue 174° (Baltic Deep Marine `#0d766e` / `#2dd4bf`) |
| H2 | Larangan Cream + Serif + Forest | PASS | Cool mineral base `#f4f6f8`, sans geometris + mono |
| H3 | Muka fon beridentitas (bukan Inter/Geist sendiri) | PASS | Plus Jakarta Sans + JetBrains Mono |
| H4 | Larangan kerangka hero 3-kartu klise | PASS | Tata letak konsol spasial instrumen penuh |
| H5 | Kustomisasi total (bukan default shadcn) | PASS | Sistem CSS murni arsitektural |
| H6 | Larangan teks gradien | PASS | Nol teks gradien; kontras warna solid |
| H7 | Gerak bervariasi dan bermakna | PASS | Animasi fluida `cubic-bezier(0.16, 1, 0.3, 1)` pada panel & kontrol |
| H8 | Radius variatif terstruktur | PASS | 4px / 6px / 8px / 9999px (bukan blob 16/24px seragam) |
| H9 | Tanpa glow neon, tanpa emoji ikon | PASS | SVG murni dengan label semantik |
| H10| Bahasa konkret tanpa klise AI | PASS | Kosakata geospasial presisi, tanpa karakter em dash |
| H11| Tanpa metrik palsu | PASS | Data asli dari kalkulasi spasial OSM & BPS |
| H12| Status lengkap (error, loading, empty, a11y) | PASS | Fokus ring 2px, live region, navigasi keyboard penuh |
