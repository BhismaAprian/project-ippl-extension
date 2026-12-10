# DESIGN.md: Shopping Intelligence Visual System (v1.12.0)

> **Design Read:** Reading this as: E-commerce intelligence workspace for Indonesian sellers and buyers, in a sculpted warm-editorial top-nav style inspired by the user's reference, dial `ENERGY 2 / RHYTHM 3 / MOTION 1`.

Dokumen ini menjadi arah desain tunggal untuk Web Command Center (`web/`) dan referensi keselarasan ekstensi (`extension/`), menggantikan tata letak sidebar kiri generik dan strip kartu seragam dengan kanvas tenang berbasis keputusan pengguna (*decision-led layout*).

---

## 1. Brand Identity & Dial Liveliness (`R-20`, `R-37`)

- **Identitas Visual & Logo Resmi (`web/public/logo.jpeg`):** Tag harga geometris tegas berwarna karbon (`#161615`) dengan satu titik aksen vermilion (`#E8531D`) di atas kertas hangat (`#F3F3F1`).
- **Dials:**
  - `ENERGY 2` (Tegas namun seimbang: angka KPI besar tenang, permukaan matte rapi, aksen vermilion terukur).
  - `RHYTHM 3` (Asimetris & bervariasi antar bagian: rasio 8:4 pada `/`, komposisi ringkas 1-layar dengan tab terfokus di `/riset-toko`, grid 2-kolom kompak dengan detail lipat di `/riset-produk`).
  - `MOTION 1` (Tenang: hanya transisi hover/focus singkat `150ms`, nol animasi berulang tanpa henti, menghormati `prefers-reduced-motion`).
- **Pola Anti-Slop yang Dilarang Keras:**
  1. **Tanpa Sidebar Kiri pada Desktop:** Navigasi dipindahkan ke *Floating Top Pill Navigation Rail* (`AppShell.tsx`) agar lebar konten maksimal dan nol pemotongan label.
  2. **Tanpa Strip Kiri Dekoratif (`border-left: 3px solid`):** Dilarang memasang garis warna di tepi kiri kartu bila tidak menandai status fungsional.
  3. **Tanpa Template "How It Works 3 Langkah" & Eyebrow Pill di atas H1:** Tidak ada blok tutorial generik di atas dasbor atau kapsul kecil pengulang judul di atas H1.
  4. **Tanpa Kartu Full-Blok Oranye / Gradien AI (`#D44318` block bg):** Kartu utama tetap putih matte `#FFFFFF` di atas kanvas `#F3F3F1`; blok gelap karbon (`#161615`) digunakan tepat satu kali sebagai jangkar fokus kesiapan/kesehatan (`carbon-focus-card`).
  5. **Nol Em-Dash (`—`) & Nol Buzzword Promosi:** Seluruh salinan antarmuka memakai Bahasa Indonesia langsung dan faktual.

---

## 2. Palette & Restraint (`R-01`, `R-25`, `R-29`)

Batas aktif palet dijaga ketat pada **2 netral inti + 1 aksen utama**:

| Token | Nilai Hex | Peran | Aturan Pemakaian |
|---|---|---|---|
| `--bg-canvas` | `#F3F3F1` | Kanvas Kertas Hangat | Latar belakang utama ruang kerja. |
| `--bg-surface` | `#FFFFFF` | Kartu Permukaan Matte | Kontainer utama (`1px solid #E7E6E1`, tanpa bayangan berat). |
| `--bg-subcard` | `#F7F7F5` | Sub-Permukaan Dalam | Panel metrik bersarang, kartu folder dalam, dan header tabel. |
| `--ink-primary` | `#161615` | Karbon Utama & Focus Surface | Teks angka/judul, pill aktif navigasi, dan kartu jangkar `.carbon-focus-card`. |
| `--ink-secondary` | `#52524C` | Tinta Sekunder | Subjudul fungsional 1 baris, label kolom, dan keterangan metrik (`>= 4.5:1` di atas `#FFFFFF`). |
| `--ink-muted` | `#787871` | Tinta Halus | Placeholder dan keterangan sekunder tersier. |
| `--accent-vermilion` | `#E8531D` / `#D44318` | Aksen Tunggal Terukur | Titik logo, puncak grafik batang/area, segmen aktif *pill meter*, dan tombol fokus utama. |
| `--border-hairline` | `#E7E6E1` | Garis Pemisah Halus | Border `1px` konsisten di seluruh permukaan. |

**Identitas Brand Marketplace (Khusus Label/Grafik Provenance):**
- Shopee `#EE4D2D` (`#FFF1EE` / `#C9381B`)
- Tokopedia `#00AA5B` (`#EBF7EE` / `#166534`)
- Lazada `#0F146D` (`#EEF0FA` / `#0F146D`)
- Blibli `#0086CA` (`#EAF5FC` / `#00689E`)
- TikTok Shop `#111111` (`#FFF0F3` / `#FE2C55`)

---

## 3. Typography & Radius Hierarchy (`R-06`, `R-11`, `R-12`)

- **Keluarga Font Utama:** `DM Sans` (`400`, `500`, `600`, `700`) untuk judul dan antarmuka Web, dengan fallback `Plus Jakarta Sans`, `system-ui`, `sans-serif`. Seluruh nominal Rupiah, jumlah produk, dan persentase memakai `font-variant-numeric: tabular-nums`.
- **Skala Radius Terstruktur (`R-11`):**
  - `24px`: Kartu kontainer luar (`.ledger-card`, `.carbon-focus-card`).
  - `16px`: Sub-kartu dalam, kotak input, dan panel detail lipat.
  - `8px`: Lencana status (`GO`, `CAUTION`, `SKIP`, skor peluang) agar berbeda jelas dari tombol.
  - `9999px`: Rail navigasi pill atas, tombol aksi utama/sekunder, dan paginasi.
- **Disiplin Bayangan (`R-12`):** Kartu konten bersifat matte datar (`border: 1px solid #E7E6E1`). Bayangan halus (`0 6px 24px rgba(22, 22, 21, 0.06)`) hanya digunakan pada bar navigasi atas mengambang, popover akun, dan modal dialog.

---

## 4. Widget Baku & Komposisi Layar (`v1.12.0`)

1. **Floating Top Pill Navigation Shell (`web/src/components/AppShell.tsx`):**
   - Kiri: Pil logo `/logo.jpeg` + nama produk `Shopping Intelligence`.
   - Tengah: Pil navigasi horizontal (`Ringkasan`, `Riset Pasar`, `Riset Produk`, `Riset Toko`, `HPP & AI`, `Cek Pembeli`) plus menu `Lainnya` (`Tren Historis`, `Insight AI`, `Pengaturan API`).
   - Kanan: Tombol bulat utilitas (`42px`) untuk sinkronisasi ekstensi dan asisten AI, serta pil akun (`Mode Tamu (Lokal)` / `Cloud Tersinkron` + popover `Masuk Google` / `Keluar`).
   - Mobile (`< 1024px`): Tombol menu `44px x 44px` membuka drawer responsif dengan dukungan tombol `Escape`.
2. **Widget Grafis Non-Generic (`web/src/components/BentoCharts.tsx`):**
   - `<AnalyticsPillBarChart />`: Batang vertikal kapsul dengan puncak tertinggi disorot vermilion `#E8531D` plus kurva tren halus dan angka sorotan riil di sisi kiri.
   - `<MarketplaceSegmentedRing />`: Cincin 360 derajat bersegmen berjarak (`strokeLinecap="round"`) berdasarkan data riil 4 marketplace.
   - `<SegmentedCapsuleMeter />`: Meteran kapsul vertikal tersegmentasi (`14` segmen) untuk rasio kelayakan SKU dan distribusi kategori.
3. **Arsitektur Tanpa Scroll Berlebih (`/riset-toko` & `/riset-produk`):**
   - `/riset-toko`: 1 bar ringkas header toko + 4 metrik horizontal dalam satu kartu, diikuti 5 tab bersih (`Ringkasan & Grafik`, `Katalog & Stok Habis`, `Cermin 4 Marketplace`, `Ulasan Toko`, `Tren Historis`). Tab pertama menampilkan grafik pita harga + kartu gelap Pareto Health dalam rasio 8:4.
   - `/riset-produk`: Grid 2-kolom kartu SKU ringkas menampilkan thumbnail, badge verdict, 3 metrik kunci, `<SegmentedCapsuleMeter />`, dan kontrol `Detail & HPP` yang melipat input teknis HPP/catatan/SEO/Bedah agar tidak menumpuk.
   - `<LedgerPagination />` wajib tetap hadir di seluruh daftar data.

---

## 5. Decision Ledger (`R-31`: Alasan Satu Baris per Keputusan)

- **Mengapa palet `#F3F3F1` + `#161615` + `#E8531D`:** Menurunkan kelelahan mata pada layar analisis angka padat dan menyambungkan antarmuka langsung ke karakter logo `logo.jpeg`.
- **Mengapa `DM Sans` + `tabular-nums`:** Bobot medium dengan tracking rapat `-0.03em` menjaga judul tenang seperti jurnal analitik sementara `tabular-nums` meluruskan perbandingan harga Rupiah.
- **Mengapa Top Floating Pill Nav menggantikan Sidebar Kiri:** Menghilangkan pemotongan label di sidebar sempit dan memberi ruang horizontal penuh bagi tabel/grid 2-kolom riset tanpa mendorong konten ke bawah.
- **Mengapa asimetri 8:4 + satu `.carbon-focus-card` per layar:** Mengarahkan perhatian ke satu titik aksi terpenting (kesiapan riset di `/` dan skor kesehatan Pareto di `/riset-toko`) alih-alih menyebar 4 kartu statistik identik.
- **Mengapa kartu SKU 2-kolom dengan laci `Detail & HPP`:** Mengurangi tinggi scroll `/riset-produk` secara drastis namun tetap menjaga kontrol input HPP, catatan, AI SEO, dan Cek 4 Marketplace tersedia dalam 1 klik.
- **Mengapa ikon fungsional selektif (`R-04`):** Setiap ikon (keranjang, toko, kalkulator, grafik) merujuk langsung ke tindakan nyata tanpa ikon dekoratif acak di kartu fitur.
