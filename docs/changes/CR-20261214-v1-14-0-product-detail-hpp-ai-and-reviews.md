# Change Request: Halaman Detail Produk Terpadu (`/riset-produk/detail`) dengan HPP + AI Margin Lab & Panel Catatan Keluhan Ulasan Nyata di Riset Produk (`v1.14.0`)

- **CR ID:** `CR-20261214-v1-14-0-product-detail-hpp-ai-and-reviews`
- **Tanggal:** 2026-12-14
- **Status:** Disetujui Pengguna (Execution Ready)
- **Target Rilis:** `v1.14.0`

---

## 1. Latar Belakang & Konteks

Pengguna melaporkan dua kendala utama saat menggunakan halaman **Riset Produk (`/riset-produk`)**:
1. Belum tersedia halaman **Detail Produk** khusus yang menampilkan informasi SKU secara menyeluruh sekaligus menyediakan **Kalkulator HPP**, **Evaluator Harga & Margin AI**, dan **Pusat Ulasan Nyata** dalam satu tempat yang jelas.
2. Statistik **Catatan Keluhan Nyata** di `/riset-produk` hanya menghitung `lowStarReviews` lokal pada objek SKU (belum menggabungkan data ulasan nyata dari `reviewIntelligenceMap` / Supabase `public.review_intelligence`) dan tidak menyediakan panel baca untuk meninjau teks keluhan/ulasan pembeli secara langsung di halaman Riset Produk.

---

## 2. Bagian SPEC yang Terdampak

- **`SPEC.md §4 Functional Requirements`:** Penambahan **FR-54** (Halaman Detail Produk Terpadu `/riset-produk/detail`, Komponen Reusable `<ProductHppAiPanel />`, Unified Review Matcher, dan Sub-Tab `Catatan Keluhan & Ulasan Nyata` di `/riset-produk`). Jumlah heading level-2 (`## `) tetap tepat **14**.
- **`ARCHITECTURE.md §12.7`:** Dokumentasi topologi rute aman `/riset-produk/detail?project=<id>&product=<encodedId>&tab=<hpp|reviews|compare>` (menghindari error `%2F` pada `product.id` berbentuk URL penuh) serta agregasi lintas-sumber `review_intelligence` + SKU lokal.
- **`TASKS.md`:** Penambahan Phase 17 (`T18.1`–`T18.6`).

---

## 3. Usulan Perubahan Spesifik

1. **Unified Review Matching (`web/src/lib/review-intelligence-store.ts` & `ReviewAuditStudio.tsx`):**
   - Menambahkan `matchProductReviewIntelligence()` dan `collectProjectFolderReviews()` untuk menggabungkan & mendeduplikasi ulasan dari `reviewIntelligenceMap` (Supabase `public.review_intelligence` + ekstensi) dan `lowStarReviews`/`positiveReviews` SKU.
   - Menggabungkan `storedRecord.reviews` + `seedReviews` di `ReviewAuditStudio.tsx` serta menampilkan bedah 5 aspek ulasan untuk entitas `product` juga.
2. **Reusable HPP & AI Margin Lab (`web/src/components/ProductHppAiPanel.tsx`):**
   - Preset biaya 4 marketplace berwarna brand resmi, input HPP/biaya lengkap + tombol 1-klik `Simpan HPP ke Project`, Stacked Cost Breakdown Bar visual, lencana peringatan harga tegas (`OVERPRICED` / `TERLALU RENDAH` / `KOMPETITIF`), evaluasi AI (`/api/ai/margin-advisor`), dan cek 4 marketplace (`/api/ai/arbitrage-finder`).
3. **Halaman Detail Produk (`/riset-produk/detail/page.tsx`):**
   - Breadcrumb, Hero Produk (`ProductThumbnail`, `MarketplaceBadge`, Verdict `GO/CAUTION/SKIP`, catatan pemasok auto-save), 4 KPI teranimasi, dan 3 tab terfokus (`HPP, Profit & Evaluasi AI`, `Ulasan Nyata & Audit AI`, `Banding 4 Marketplace & Judul SEO`).
4. **Upgrade `/riset-produk/page.tsx`:**
   - Memperbaiki akurasi KPI `Catatan Keluhan Nyata` menggunakan `collectProjectFolderReviews()` dan menjadikannya tombol interaktif ke sub-tab **`Catatan Keluhan & Ulasan Nyata`**.
   - Menambahkan sub-tab **`Daftar Produk`** vs **`Catatan Keluhan & Ulasan Nyata`** (ringkasan 5 aspek keluhan folder, filter bintang, filter per produk, daftar ulasan berpaginasi) serta badge ulasan & tombol **`Buka Detail Produk`** pada tiap kartu SKU.

---

## 4. Analisis Dampak (*Blast Radius*)

- **Tanpa Migrasi Database Baru:** Seluruh tabel (`public.seller_projects`, `public.review_intelligence`) dan Mode Tamu lokal (`localStorage`) sudah tersedia dan kompatibel penuh (`NFR-15`).
- **Non-Breaking pada Rute & Test Eksisting:** Grid 2 kolom (`xl:grid-cols-2`), `<SegmentedCapsuleMeter />`, `Detail & HPP` quick drawer, dan `<TitleGeneratorModal />` tetap dipertahankan.

---

## 5. Dampak terhadap Test Suite yang Ada

- Seluruh 147 test eksisting (`test/*.test.js`), 35 `verify-fixes.test.js`, dan 25 `backend/test/*.test.js` wajib tetap lulus 100%.
- Menambahkan suite baru `test/v1-14-product-detail-hpp-ai-reviews.test.js`.
