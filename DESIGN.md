# DESIGN.md: Shopping Intelligence Visual System (v1.9.0)

> **Design Read:** Clean Light Editorial Bento Ledger across Web App Command Center (`web/`) and Chrome Extension (`extension/`), dial `ENERGY 2 / RHYTHM 2 / MOTION 1`.

Dokumen ini menetapkan sistem visual tunggal untuk **Shopping Intelligence** (*"Pahami produk dan peluang pasar sebelum bertindak"*), mengacu pada rancangan Bento editorial terang agar antarmuka terasa tenang, lapang, dan mudah dibaca pengguna awam tanpa kelelahan mata.

---

## 1. Identity & Aturan Inti Permukaan

- **Produk apa ini:** Ekstensi Chrome Side Panel, in-page Shadow DOM overlays, dan Web Command Center untuk membantu **Penjual** (riset pasar, riset produk, riset toko, margin) dan **Pembeli** (kelayakan beli, perbandingan harga 4 marketplace, ringkasan ulasan dan garansi).
- **Karakter Visual:** Kanvas kertas hangat (`#F4F4F2`) yang lapang dengan kartu putih bersih (`#FFFFFF`) berbatas garis tipis (`1px solid #E6E6E0`), angka metrik berukuran besar dalam tinta karbon (`#1A1918`), serta penjelasan singkat bahasa sehari-hari (`#52524C`).
- **Aturan Keras Larangan Kartu Full-Blok Warna (v1.9.0):**
  1. **Dilarang keras** menggunakan kartu utama berlatar blok penuh oranye (`#D44318` / `#C73B12` dengan teks putih `#FFFFFF`).
  2. **Dilarang keras** menggunakan gradien penuh hijau emerald (`#00AA5B` / `#047857`) pada Side Panel Mode Pembeli.
  3. Aksen **Vermilion (`#D44318` / `#E85324`)** dan **Karbon (`#1A1918`)** digunakan **secara terukur hanya sebagai aksen grafis**:
     - segmen aktif pada *Semi-Donut Gauge 180°*,
     - isi batang progres berarsir diagonal 45° (`repeating-linear-gradient(45deg, #E85324 0 4px, #D44318 4px 8px)`),
     - garis & titik puncak grafik tren,
     - garis aksen vertikal tipis `3px` di samping kiri label kategori atau sisi kiri kartu sorotan (`border-left: 3px solid #D44318`), dan
     - titik indikator status aktif.

---

## 2. Palette & Token Warna Resmi

Seluruh pasangan teks dan latar belakang memenuhi standar kontras WCAG AA (`>= 4.5:1` teks normal, `>= 3.0:1` elemen grafis):

| Token CSS | Nilai Hex | Peran | Aturan Pemakaian |
|---|---|---|---|
| `--bg-canvas` | `#F4F4F2` | Kanvas Dasar Hangat | Latar belakang utama halaman Web dan Chrome Side Panel. |
| `--bg-surface` | `#FFFFFF` | Permukaan Kartu Bento | Seluruh kartu utama (`border: 1px solid #E6E6E0`, `border-radius: 18px`). |
| `--bg-subsurface` | `#F9F9F7` | Sub-Kartu & Panel Dalam | Kontainer bersarang, baris tabel alternatif, dan panel input (`border-radius: 12px`). |
| `--border-hairline` | `#E6E6E0` | Garis Pemisah Halus | Border `1px` untuk memisahkan kartu tanpa bayangan berat. |
| `--ink-primary` | `#1A1918` | Tinta Karbon Utama | Judul kartu, angka KPI besar, tombol primer, dan halaman aktif paginasi. |
| `--ink-secondary` | `#52524C` | Tinta Sekunder | Penjelasan 1 baris bahasa awam, label kolom tabel, dan metadata. |
| `--ink-muted` | `#787871` | Tinta Halus | Placeholder input, label sumbu sekunder, dan keterangan bantu tersier. |
| `--accent-vermilion` | `#D44318` / `#E85324` | Aksen Grafis Terukur | Segmen gauge/chart, arsir progres 45°, garis aksen kiri `3px`, dan titik puncak. |
| `--hatch-track` | `#EAEAE4` | Trek Sisa Progress | Latar arsir netral `45deg` di belakang progress bar aktif. |
| `--sem-buy-fg` / `--sem-buy-bg` | `#166534` / `#EBF7EE` | Semantik Layak / Sehat | Chip `LAYAK BELI`, status `Layak Jual (GO)`, dan delta positif. |
| `--sem-warn-fg` / `--sem-warn-bg` | `#92400E` / `#FEF3C7` | Semantik Perhatian | Chip `PERLU CEK`, `Perlu Cek Margin (CAUTION)`, dan peringatan varian. |
| `--sem-risk-fg` / `--sem-risk-bg` | `#B91C1C` / `#FDECEC` | Semantik Risiko | Chip `TUNDA`, `Risiko Tinggi (SKIP)`, dan indikasi stok/diskrepansi. |

---

## 3. Typography & Standar Penulisan Awam

- **Keluarga Font Tunggal:** `Plus Jakarta Sans` (`font-variant-numeric: tabular-nums` untuk seluruh angka harga Rupiah, persentase, dan jumlah produk).
- **Angka KPI Besar:** Ukuran `26px-34px`, bobot tenang (`400` atau `500`), warna karbon pekat `#1A1918`, `letter-spacing: -0.025em`.
- **Bahasa Sehari-hari & Bebas Beban Kognitif:**
  - Setiap judul KPI dan bagian wajib menggunakan bahasa Indonesia lugas disertai **maksimal 1 baris penjelasan awam** di bawahnya (misalnya *"Estimasi Omzet Pasar (30 Hari)"* dengan subteks *"Perkiraan total penjualan seluruh toko dalam sebulan"*).
  - **Nol em-dash (`—`)** pada string antarmuka pengguna; gunakan titik, koma, tanda hubung (`-`), atau pemisah tengah (`·`) yang bersih.

---

## 4. Komponen Baku (Unified Web + Extension Bento)

1. **Hierarki 3 Tingkat & Radius Konsisten:**
   - Susunan halaman mengikuti urutan tetap: *(1) Ringkasan Angka Utama (maks 2-3 kartu Bento per baris, jarak `16px-20px`) -> (2) Grafik / Perbandingan Visual -> (3) Tabel Rincian Berpaginasi*.
   - Radius konsisten: `18px` kartu luar (`16px` di Side Panel sempit), `12px` sub-kartu dalam, `8px` chip status (`Terlaris`, `Termurah`, `Sedang Tren`, `Stabil`), dan `9999px` pada tombol aksi & pil paginasi.
   - Kontrol teknis/lanjutan ditempatkan dalam panel lipat (*progressive disclosure*) agar layar utama tetap bersih.
2. **Kartu Semi-Donut Breakdown (180°):**
   - Busur 180 derajat untuk Pangsa Marketplace (Shopee `#E85324`, Tokopedia `#1A1918`, Lazada `#8B8B84`, Blibli `#D6D6CE`) dengan angka total karbon `#1A1918` di tengah dan legenda 4 marketplace rapi di bawahnya.
3. **Kartu Metrik + Striped Horizontal Progress Bars:**
   - Angka besar `#1A1918` + subteks awam 1 baris + daftar bar progres dengan garis aksen vertikal `3px` di sisi kiri label kategori, isi aktif berarsir diagonal 45° (`#E85324`/`#D44318`) atau karbon (`#1A1918`), trek sisa berarsir netral `#EAEAE4`, dan persentase + nominal di bawah batang.
4. **Kartu Smooth Trend Line Chart:**
   - Pemilih periode (`Harian | Mingguan | Bulanan`), garis halus vermilion `#D44318` dengan area gradien lembut, serta tooltip gelap `#1A1918` teks `#FFFFFF`.
5. **Komponen `<LedgerPagination />` Universal & Paginasi Ringkas Ekstensi:**
   - **Web App (`web/src/components/LedgerPagination.tsx`):** Wajib hadir di bawah seluruh tabel dan daftar item: teks kiri `Menampilkan X-Y dari Z <item>`, pemilih baris (`10 / 25 / 50`, default `10`), tombol `< Sebelumnya`, deret nomor halaman dengan elipsis `1 2 3 4 5 ... N` (halaman aktif `#1A1918` teks putih), dan `Berikutnya >`. Wajib reset ke halaman `1` otomatis saat filter/pencarian/tab berubah.
   - **Chrome Extension (Side Panel & SRP Overlay):** Paginasi ringkas `< 1 2 3 >` + keterangan halaman aktif, tanpa daftar panjang tak berujung.
6. **Fokus Mode Pembeli (Tanpa Watchlist & Riwayat Harga):**
   - Mode Pembeli difokuskan ketat pada 3 hal praktis: *(1) Cek Kelayakan Produk (`LAYAK BELI` / `PERLU CEK` / `TUNDA`)*, *(2) Perbandingan Harga 4 Marketplace*, dan *(3) Ringkasan Ulasan & Garansi*. Fitur Watchlist Pembeli dan Riwayat Harga dihentikan dari antarmuka agar pengalaman belanja tetap ringan.
