# SIG Sebaran & Aksesibilitas Fasilitas Kesehatan Kota Surabaya

Aplikasi web untuk memetakan sebaran fasilitas kesehatan terhadap kepadatan
penduduk Kota Surabaya, lalu memeringkat wilayah menurut kepadatan, kelangkaan
fasilitas, dan jarak ke fasilitas terdekat. Aplikasi punya dua layar: peta
interaktif dan dashboard analisis.

## Yang berjalan pada versi ini

Peta (`#peta`):

- Choropleth 31 kecamatan atau 154 kelurahan, dengan enam metrik: kepadatan
  penduduk, fasilitas per 1.000 penduduk, jarak ke fasilitas terdekat, cakupan
  radius 3 km, skor prioritas, dan jumlah fasilitas.
- Pengelompokan kelas kuantil atau Jenks, 3 sampai 7 kelas.
- Pilihan peta dasar: OpenStreetMap standar, Esri terang, Esri gelap.
- Radius cakupan 1, 3, atau 5 km di sekitar wilayah terpilih, sakelar penanda
  fasilitas, dan legenda.
- Panel rincian wilayah dengan angka penyusun skor, lima fasilitas terdekat, dan
  tautan yang membuka baris wilayah itu di dashboard.

Dashboard (`#dashboard`):

- KPI jumlah wilayah, fasilitas aktif menurut filter jenis, cakupan data
  penduduk, dan nilai metrik terendah.
- Peringkat wilayah sebagai grafik batang 15 besar atau tabel seluruh wilayah,
  dengan unduh CSV.
- Histogram sebaran nilai antarkelas dan diagram sebar kepadatan penduduk
  terhadap rasio fasilitas.
- Tiga slider bobot skor prioritas (kepadatan 40%, kelangkaan 35%, jarak 25%)
  yang dinormalisasi otomatis, beserta peringkat hasilnya.

Keduanya punya tema terang dan gelap, perutean lewat hash tanpa server, dan
navigasi keyboard penuh. Tidak ada backend; halaman dan filter tinggal di
peramban.

Tiga halaman lain ada di `src/pages/` tetapi belum tersambung ke navigasi:
`FacilitiesPage` (pencarian dan penyaringan fasilitas), `DataPage` (impor/ekspor
CSV dan mutu data), dan `MethodologyPage`. Fungsinya sudah ditulis dan diuji di
`src/lib/io.ts`, tetapi `src/App.tsx` hanya merutekan `peta` dan `dashboard`.
Sebelum itu selesai, angka penduduk hanya bisa diperbarui lewat berkas di
`data/raw/` seperti dijelaskan di bawah.

## Status data

Data diambil dari OpenStreetMap pada **28 September 2026** dan ikut disimpan di
`public/data/`, jadi aplikasi dapat dijalankan tanpa jaringan.

| | |
|---|---|
| Kecamatan | 31, cocok dengan jumlah resmi Kota Surabaya |
| Kelurahan | 154, sedangkan jumlah resmi 153; selisih satu wajar untuk data komunitas |
| Fasilitas kesehatan | 515: klinik 327, rumah sakit 96, apotek 57, praktik dokter 17, klinik gigi 12, laboratorium 6 |
| Fasilitas tanpa nama di sumber asal | 14, diberi label "(tanpa nama)" |
| Fasilitas di luar semua poligon wilayah | 40 dari 515 (7,8%), tetap disimpan dan dilaporkan |
| Angka penduduk | 31 kecamatan, total 2.971.300 jiwa (BPS 2025) |

Sebagian fasilitas bukan berasal dari pengambilan 28 September. Snapshot itu
tidak memuat klinik gigi dan laboratorium, jadi 31 fasilitas dari snapshot OSM
18 September 2026 ditambahkan dan diperiksa terhadap batas wilayah: 12 klinik
gigi, 6 laboratorium, 9 praktik dokter, 3 klinik/puskesmas, dan 1 rumah sakit.

Tiga hal yang perlu diketahui sebelum membaca angkanya:

1. Angka penduduk hanya ada sampai tingkat kecamatan. Kepadatan, rasio
   fasilitas, dan skor prioritas dihitung pada 31 kecamatan. Di tingkat
   kelurahan aplikasi menyembunyikan metrik yang butuh penduduk dan memberi
   label "skor akses jarak" untuk skor yang hanya bersisa komponen jarak.
2. Angka apotek 57 hampir pasti jauh di bawah kenyataan. Ini
   ketidaklengkapan OpenStreetMap, bukan kesalahan skrip. Bacalah sebagai
   "apotek yang sudah dipetakan di OSM", bukan "apotek yang ada".
3. 40 fasilitas tidak masuk poligon kelurahan mana pun. Lokasinya masih di
   dalam kotak pembatas kota, jadi fasilitas itu tampil di peta dan dihitung di
   tingkat kecamatan, tetapi tidak punya `region_id` kelurahan.

## Teknologi

React 18, TypeScript 5.6, Vite 5 (build statis), Leaflet 1.9, dan Overpass API
untuk pengambilan data awal. Tes memakai Vitest 2.

## Memulai

Kebutuhan: Node.js 20 atau lebih baru (diuji pada 24.14) dan npm 10 atau lebih
baru (diuji pada 11.9).

```bash
npm install
```

### Menyiapkan data

Dataset akhir sudah ada di `public/data/`. Langkah ini hanya perlu bila ingin
mengambil data baru dari OpenStreetMap.

```bash
npm run data:boundaries   # batas kecamatan dan kelurahan
npm run data:facilities   # fasilitas kesehatan
npm run data:population   # template angka penduduk
npm run data:build        # rakit ke public/data/
npm run data:validate     # periksa konsistensi
```

`npm run data:all` menjalankan empat perintah pertama saja, tanpa `data:validate`.

Hal yang mudah menjebak:

- `data:population` menimpa template dengan angka kosong. Skripnya menulis
  ulang `data/templates/penduduk-template.csv` berisi nama 31 kecamatan dengan
  kolom penduduk kosong, karena angka penduduk tidak boleh dikarang. Template
  yang sekarang ikut tersimpan sudah terisi angka BPS 2025. Salin dulu bila
  nilainya masih dibutuhkan.
- Angka penduduk dibaca dari `data/raw/population-values.json`, dan folder
  `data/raw/` dikecualikan dari git. Setelah `data:facilities` dan `data:build`,
  aplikasi memerlukan berkas itu untuk mengisi penduduk. Tanpa berkas tersebut
  hasil rakitan tidak berisi angka penduduk meski template CSV terisi.
- Cache Overpass ada di `data/raw/`. Pengambilan ulang tidak memanggil
  jaringan selama berkas cache masih ada; hapus berkasnya untuk mengambil versi
  terbaru. Pada klon baru cache belum ada, jadi pengambilan pertama tetap
  memanggil Overpass.
- 31 fasilitas tambahan tidak ikut terambil ulang. Klinik gigi dan
  laboratorium berasal dari `data/raw/facilities-supplement.json`, yang menempel
  pada berkas mentah `data/raw/osm-facilities.json`. Tidak ada skrip yang
  membacanya, jadi pengambilan ulang dari Overpass menghasilkan 484 fasilitas
  tanpa dua kategori itu. Gabungkan berkasnya sendiri bila ingin kategori
  tersebut tetap ada.
- Kegagalan Overpass bukan alasan mengarang data. Bila HTTP 504, jalankan
  ulang perintahnya setelah beberapa saat. Aplikasi menampilkan panduan
  penyiapan, bukan dataset palsu.

### Menjalankan dan membangun

```bash
npm run dev     # bawaannya http://localhost:5173/
npm run build   # tsc --noEmit && vite build, hasil di dist/
```

`dist/` dapat di-hosting sebagai berkas statis (GitHub Pages, Netlify, Vercel,
atau server berkas biasa) karena Vite memakai path relatif.

### Tes dan pemeriksaan tipe

```bash
npm test            # 274 tes di 12 berkas
npm run test:watch
npx tsc --noEmit
```

Tes mencakup geometri, agregasi kelurahan ke kecamatan, aksesibilitas,
klasifikasi choropleth, skor prioritas, pemformatan angka, perutean hash,
kontras warna tema, dan impor CSV yang tidak valid.

## Struktur proyek

```
src/
├── App.tsx                  # Cangkang aplikasi, navigasi, tema, perutean
├── main.tsx                 # Titik masuk
├── types.ts                 # Model data dan metadata metrik
├── styles.css               # Seluruh gaya, token tema terang dan gelap
├── components/
│   ├── MapCanvas.tsx        # Peta Leaflet, choropleth, penanda, radius
│   ├── RegionPanel.tsx      # Panel rincian wilayah
│   ├── FilterBar.tsx        # Penyaring metrik, level, jenis fasilitas
│   ├── charts.tsx           # Diagram batang, histogram, sebar
│   ├── ui.tsx               # Dialog, kartu, tabel, meter
│   ├── ErrorBoundary.tsx    # Penangkap galat render
│   └── icons.tsx            # Ikon SVG
├── pages/
│   ├── MapPage.tsx          # Halaman peta (dirutekan)
│   ├── AnalysisPage.tsx     # Halaman dashboard (dirutekan)
│   ├── FacilitiesPage.tsx   # Daftar fasilitas, belum dirutekan
│   ├── DataPage.tsx         # Mutu data dan impor/ekspor, belum dirutekan
│   └── MethodologyPage.tsx  # Penjelasan metode, belum dirutekan
├── lib/
│   ├── geo.ts               # Haversine, point-in-polygon, luas poligon
│   ├── aggregate.ts         # Agregasi kelurahan ke kecamatan
│   ├── access.ts            # Jarak dan cakupan radius
│   ├── classify.ts          # Kuantil dan Jenks
│   ├── priority.ts          # Skor prioritas berbobot
│   ├── metrics.ts           # Penghitung metrik utama
│   ├── dataset.ts           # Pemuatan dan validasi dataset
│   ├── io.ts                # Impor/ekspor CSV dan GeoJSON
│   ├── palette.ts           # Palet warna
│   ├── format.ts            # Angka, tanggal, jarak
│   ├── routes.ts            # Hash halaman dan level
│   ├── scroll.ts            # Gulir ke dalam konten
│   ├── theme.ts             # Nilai tema
│   └── constants.ts         # Kota, bbox, jarak grid, versi skema
└── store/
    └── DataProvider.tsx     # State global: data, pengaturan, metrik

scripts/
├── fetch-boundaries.mjs        # Batas dari Overpass
├── fetch-facilities.mjs        # Fasilitas dari Overpass
├── fetch-population.mjs        # Template penduduk
├── build-data.mjs              # Rakit dataset ke public/data/
├── validate-data.mjs           # Periksa konsistensi
├── find-boundary-relation.mjs  # Cari relasi batas kota di OSM
└── lib/                        # Pembantu bersama skrip

public/data/                # Dataset akhir
data/raw/                   # Cache mentah (dikecualikan dari git)
data/templates/             # Template CSV untuk impor
docs/metodologi.md          # Penjelasan metode selengkapnya
```

## Metodologi

| Metrik | Rumus | Satuan |
|---|---|---|
| Kepadatan penduduk | penduduk ÷ luas | jiwa/km² |
| Rasio fasilitas | (fasilitas ÷ penduduk) × 1.000 | per 1.000 jiwa |
| Jarak terdekat | haversine ke fasilitas terdekat | km |
| Cakupan radius | titik grid dalam 3 km ÷ total titik | % |
| Skor prioritas | gabungan berbobot skor-z tiga komponen | 0 sampai 100 |

Skor prioritas bukan keputusan otomatis. Bobotnya ditampilkan dan bisa diubah,
dan nilai mentah penyusunnya ikut tampil agar setiap angka bisa ditelusuri.

Keterbatasan yang harus disebut bila hasilnya dipakai:

1. Jarak diukur garis lurus, bukan jarak tempuh. Jalan, hambatan, dan moda
   transportasi tidak dihitung.
2. Fasilitas berasal dari OpenStreetMap, jadi tidak resmi dan tidak lengkap.
   Tidak ada data kapasitas, jam buka, atau jenis layanan.
3. Ketiga jenis fasilitas disamakan bobotnya. Rumah sakit, klinik, dan
   apotek dihitung setara meski perannya berbeda.
4. Jarak dihitung dari satu titik pusat per wilayah, sehingga wilayah yang
   memanjang kurang terwakili.
5. Cakupan memakai sampel grid berjarak 0,5 km, jadi angkanya mendekati
   persentase luas, bukan persentase warga.
6. Batas wilayah dari OSM dapat berbeda tipis dari batas resmi, sehingga
   luas dan pemetaan fasilitas ikut berbeda tipis.
7. Angka penduduk hanya sampai kecamatan, jadi tidak ada kepadatan per
   kelurahan dan rasio fasilitas di tingkat itu.

Penjelasan lengkap ada di `docs/metodologi.md`, termasuk verifikasi level
administratif 5/6/7 dan perlakuan nama kelurahan kembar.

## Verifikasi level administratif

Tingkat relasi OSM berbeda antarprovinsi, jadi angka ini tidak boleh disalin ke
proyek lain tanpa diperiksa ulang. Untuk Kota Surabaya: kota level 5, kecamatan
level 6, kelurahan level 7.

Kueri mengembalikan 1583 relasi. Sebanyak 1398 berlevel 9 dan bukan kelurahan:
namanya berbentuk "RW 01" sampai "RW 11", yaitu Rukun Warga. Skrip hanya memakai
level 7, jadi kolom kelurahan tidak diam-diam berisi RW.

## Lisensi

Kode aplikasi berlisensi MIT, lihat `LICENSE`. Lisensi ini tidak berlaku untuk
berkas data.

Hak cipta kode dipegang bersama LuminoEcho dan Frederickus Juan Albert Saputra
([@jujushessh](https://github.com/jujushessh)).

Proyek ini tugas kelompok. Versi awalnya dirilis di
[jujushessh/Surabaya-health-GIS](https://github.com/jujushessh/Surabaya-health-GIS)
pada 29 September 2026, dan repositori ini dibuat 30 November 2026 karena akses
ke repositori itu hilang. Sembilan commit pertama di sini memuat ulang snapshot
29 September tersebut sebagai titik awal, bukan melanjutkan riwayat git lamanya.

Pekerjaan yang ditambahkan setelah snapshot itu: 31 fasilitas pelengkap (klinik
gigi dan laboratorium dari snapshot 18 September), angka penduduk BPS 2025 untuk
31 kecamatan, perluasan peta dan dashboard, serta berkas lisensi ini.

Berkas di `public/data/`, `data/raw/`, dan `data/templates/` adalah basis data
turunan OpenStreetMap dan tetap berlisensi ODbL 1.0. Berkas angka penduduk
berasal dari BPS Kota Surabaya dan mengikuti ketentuan penggunaan BPS.

## Sitasi dan atribusi

Kalau angka, peta, atau tabel dari aplikasi ini dipakai di laporan atau
publikasi, cantumkan:

> Data peta dan fasilitas berasal dari © kontributor OpenStreetMap, berlisensi
> ODbL 1.0, diakses 28 September 2026 melalui Overpass API. Aksesibilitas
> dihitung berdasarkan jarak garis lurus.

Sebutkan juga jenis fasilitas yang aktif pada filter saat angka diambil, karena
filter mengubah jumlah fasilitas yang dihitung, dan sumber angka penduduk
beserta tahunnya (BPS Kota Surabaya, 2025). Kedua hal itu tidak diwajibkan
lisensi, tetapi tanpa keduanya angkanya tidak dapat direproduksi.

Kalau yang disebarkan bukan hasil turunannya melainkan berkas datanya sendiri
(`public/data/*.geojson`), ODbL 4.2 mewajibkan salinan lisensi atau tautannya
(https://opendatacommons.org/licenses/odbl/1-0/) ikut bersama berkas, dan
turunan basis data itu tetap berlisensi ODbL.
