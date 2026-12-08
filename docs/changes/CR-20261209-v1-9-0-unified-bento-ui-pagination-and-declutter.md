# Change Request: CR-20261209-v1-9-0-unified-bento-ui-pagination-and-declutter

- **Tanggal:** 2026-12-09
- **Versi Target:** `v1.9.0` (Phase 12 / F12)
- **Status:** IMPLEMENTED (T13.1-T13.7 Verified)
- **Otoritas Terkait:** [SPEC.md](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md), [DESIGN.md](file:///home/bhisma/Documents/GitHub/project-ippl-extension/DESIGN.md), [ARCHITECTURE.md](file:///home/bhisma/Documents/GitHub/project-ippl-extension/ARCHITECTURE.md), [TASKS.md](file:///home/bhisma/Documents/GitHub/project-ippl-extension/TASKS.md)

---

## 1. Latar Belakang & Konteks

Pada rilis `v1.8.0`, seluruh fitur sinkronisasi cloud Supabase telah berjalan dinamis, tetapi antarmuka pengguna masih menghadapi empat kendala keterbacaan dan beban kognitif (*cognitive load*):
1. Penggunaan kartu full-blok oranye (`#D44318` -> `#C73B12` dengan teks putih) pada enam halaman Web (`/` Executive Dashboard, `/riset-pasar`, `/riset-produk`, `/riset-toko`, `/seller/competitor-lab`, `/assistant`) dan dua permukaan Ekstensi (`.deal-focal-hero`, `.si-opp-wrap`) serta gradien hijau lama (`#00AA5B` pada Side Panel Mode Pembeli) menyebabkan kelelahan mata dan ketidaksamaan gaya antar-permukaan.
2. Istilah metrik analitik masih padat tanpa penjelasan 1 baris dalam bahasa sehari-hari yang langsung dipahami pengguna awam, serta penataan kartu belum seragam mengikuti ritme Bento tiga tingkat.
3. Sebagian besar tabel dan daftar produk/toko pada Web App dan Chrome Extension belum dilengkapi paginasi standar sehingga halaman memanjang tanpa batas.
4. Fitur Watchlist khusus Pembeli dan Riwayat Harga (`si_local_watchlist_v1`, `si_price_history_v1`, `price-history-store.js`, serta `/watchlist`) menambah kompleksitas navigasi bagi pengguna awam yang sebenarnya hanya membutuhkan keputusan kelayakan beli cepat, perbandingan harga 4 marketplace, dan ringkasan ulasan serta garansi.

---

## 2. Bagian SPEC yang Terdampak

Pembaruan menjaga invarian ketat `grep -c '^## ' SPEC.md == 14`:
1. **Functional Requirements (`SPEC.md §4` / daftar FR hingga FR-49):** Penambahan **FR-49** (*Unified Clean Light Editorial Bento UI, Layperson Indonesian Microcopy, Universal Pagination & Buyer Mode Simplification*).
2. **Data Contracts & Storage (`SPEC.md §7`):** Memperbarui kontrak `CloudSyncQueueItem` dan menghapus ketergantungan runtime ekstensi terhadap `si_local_watchlist_v1` dan `si_price_history_v1` serta menambahkan aturan kontrak komponen `<LedgerPagination />` dan paginasi ringkas ekstensi (`< 1 2 3 >`).
3. **Architecture Decision Records (`SPEC.md §6`):** Penambahan **ADR-30** (*Clean Light Editorial Bento Ledger tanpa Kartu Full-Blok Oranye, Paginasi Universal & Penghentian Buyer Watchlist / Price History*).
4. **Phases & Definition of Done (`SPEC.md §10`):** Penambahan Phase 12 (`v1.9.0`).
5. **Dokumen Turunan:**
   - [DESIGN.md](file:///home/bhisma/Documents/GitHub/project-ippl-extension/DESIGN.md): Diperbarui penuh ke sistem **Clean Light Editorial Bento Ledger (v1.9.0)**.
   - [ARCHITECTURE.md](file:///home/bhisma/Documents/GitHub/project-ippl-extension/ARCHITECTURE.md): Penambahan catatan topologi UI v1.9.0 & referensi ADR-30.
   - [TASKS.md](file:///home/bhisma/Documents/GitHub/project-ippl-extension/TASKS.md): Penambahan Phase 12 (`F12`) beserta tugas atomik `T13.1` sampai `T13.7`.

---

## 3. Usulan Perubahan Spesifik

1. **Penyeragaman Visual Clean Light Editorial Bento (Zero Full-Orange & Zero Green Gradient):**
   - Kanvas dasar `#F4F4F2`, seluruh kartu utama `#FFFFFF` dengan border `1px solid #E6E6E0` (`border-radius: 18px`), sub-kartu `#F9F9F7` (`border-radius: 12px`), chip status `8px`, tombol & paginasi `9999px`.
   - Teks utama `#1A1918`, sekunder `#52524C`, halus `#787871`.
   - Warna aksen Vermilion (`#D44318` / `#E85324`) **hanya** digunakan secara terukur sebagai aksen grafis: segmen aktif *Semi-Donut Gauge 180°*, isi batang progres berarsir diagonal 45° (`repeating-linear-gradient(45deg, #E85324 0 4px, #D44318 4px 8px)` di atas trek `#EAEAE4`), garis & titik puncak grafik tren, garis aksen vertikal `3px` di sisi kiri label kategori, serta titik indikator aktif.
   - Menghapus `.ledger-focus-card` full-oranye, `.deal-focal-hero` full-oranye, `.si-opp-wrap` full-oranye, dan seluruh gradien hijau `#00AA5B` pada Side Panel Pembeli.
2. **Ramah Orang Awam & Minim Cognitive Load:**
   - Setiap kartu metrik utama di Web App dan Ekstensi memakai judul bahasa Indonesia lugas disertai maksimal **1 baris penjelasan awam** pendek di bawahnya, tanpa em-dash (`—`) pada string UI.
   - Penataan Bento 3 tingkat *(KPI Ringkas -> Visual/Grafik -> Tabel Berpaginasi)* dengan jarak `16px-20px` dan *progressive disclosure* untuk kontrol lanjutan/teknis.
   - Komponen grafis terpadu `<BentoCharts />`: *MarketplaceSemiDonut*, *StripedProgressList*, dan *SmoothTrendLineCard* (`Harian | Mingguan | Bulanan` + tooltip gelap `#1A1918`).
3. **Paginasi Universal (`<LedgerPagination />` & Paginasi Ringkas Ekstensi):**
   - Komponen Web `<LedgerPagination />` (`< Sebelumnya`, nomor halaman `1 2 3 4 5 ... N`, `Berikutnya >`, teks `Menampilkan X-Y dari Z item`, dan opsi `10 / 25 / 50`) terpasang pada seluruh tabel/daftar di `/`, `/riset-pasar`, `/riset-produk`, `/riset-toko`, `HistoricalTrendDiffPanel`, `/assistant`, dan `/insight-ai` dengan auto-reset ke halaman `1` saat filter/pencarian berubah.
   - Side Panel (`#srpResultsList`, daftar alternatif marketplace) dan SRP In-Page Overlay menggunakan paginasi ringkas `< 1 2 3 >`.
4. **Penghapusan Total Buyer Watchlist & Riwayat Harga (`Price History`):**
   - Menghapus `extension/shared/price-history-store.js`, `web/src/app/watchlist/page.tsx`, `#quickWatchlistBtn`, `#saveToWatchlistBtn`, `#buyerTabSaved`, `#priceHistoryWatchlistSection`, key penyimpanan `si_local_watchlist_v1` dan `si_price_history_v1`, alarm watchlist di `service-worker.js`, serta `syncWatchlistItem` di `supabase-cloud-client.js`.
   - Memfokuskan Mode Pembeli pada 2 sub-tab bersih & 3 pilar inti: (1) Kelayakan Produk (`LAYAK BELI` / `PERLU CEK` / `TUNDA`), (2) Perbandingan Harga 4 Marketplace, dan (3) Ringkasan Ulasan & Garansi.
   - Tabel SQL lama (`watchlists`, `price_history`) tetap dibiarkan di Supabase PostgreSQL tanpa mutasi `DROP TABLE` yang destruktif.

---

## 4. Analisis Dampak (*Blast Radius*)

- **Web App (`web/src/`):** `app/globals.css`, `components/LedgerPagination.tsx` (`[NEW]`), `components/BentoCharts.tsx` (`[NEW]`), `components/AppShell.tsx`, `app/page.tsx`, `components/MarketResearchWorkspace.tsx`, `app/riset-produk/page.tsx`, `app/riset-toko/page.tsx`, `app/seller/competitor-lab/page.tsx`, `components/HistoricalTrendDiffPanel.tsx`, `app/assistant/page.tsx`, `app/insight-ai/page.tsx`, dan penghapusan `app/watchlist/page.tsx`.
- **Chrome Extension (`extension/`):** `sidepanel/sidepanel.html`, `sidepanel/sidepanel.css`, `sidepanel/sidepanel.js`, `content/srp-inpage-overlay.js`, `content/pdp-action-bar.js`, `content/shop-research-bar.js`, `background/service-worker.js`, `shared/supabase-cloud-client.js`, `manifest.json` (`1.9.0`), dan penghapusan `shared/price-history-store.js`.
- **Supabase & Backend:** Tidak ada migrasi DDL baru dan tidak ada penghapusan tabel PostgreSQL. Seluruh sinkronisasi cloud 5 domain aktif (`keyword_sessions`, `seller_projects`, `shop_research_snapshots`, `market_history_snapshots`, `pdp_audit_snapshots`) tetap berjalan normal.

---

## 5. Dampak terhadap Test Suite & Acceptance Tests (`Given/When/Then`)

- Suite uji baru: `test/v1-9-unified-bento-and-pagination.test.js`.
- Pembaruan kompatibilitas assertion Watchlist/UI lama pada: `test/v1-1-three-pillars.test.js`, `test/extension-sync-bridge.test.js`, `test/v1-8-extension-cloud-and-ui.test.js`, `test/web-dashboard-v1-3.test.js`, serta `scripts/verify-chrome-e2e.js`.

### Skenario Acceptance Tests
1. **AT-13.1 (Zero Full-Block Orange Card, Zero Legacy Green Gradient & Zero Em-Dash):**
   - *Given* seluruh berkas stylesheet, TSX, Side Panel, dan Shadow DOM overlay pada `web/src/` dan `extension/`
   - *When* dilakukan pemindaian gaya dan string UI
   - *Then* tidak terdapat kartu utama berlatar gradien/blok penuh `#D44318`/`#C73B12` teks putih maupun gradien hijau `#00AA5B`, dan terdapat `0` karakter em-dash (`—`) pada string antarmuka yang diperbarui.
2. **AT-13.2 (Universal Pagination & Auto-Reset):**
   - *Given* daftar/tabel yang memuat lebih dari `10` item di Web App dan Chrome Extension
   - *When* pengguna berpindah ke halaman `2`, lalu mengubah filter, kata kunci pencarian, atau ukuran halaman (`10/25/50`)
   - *Then* halaman otomatis kembali ke `1`, irisan data dan label `Menampilkan X-Y dari Z item` terbarui akurat, dan tombol `< Sebelumnya` / `Berikutnya >` mematuhi batas halaman.
3. **AT-13.3 (Penghapusan Total Buyer Watchlist & Riwayat Harga):**
   - *Given* direktori `extension/` dan `web/src/`
   - *When* berkas dan bundel kode diuji secara statis maupun di Chromium E2E
   - *Then* `extension/shared/price-history-store.js` dan `web/src/app/watchlist/page.tsx` tidak ada, referensi `#quickWatchlistBtn`, `#saveToWatchlistBtn`, `#buyerTabSaved`, `si_local_watchlist_v1`, `si_price_history_v1`, dan tautan `/watchlist` bernilai `0`, sedangkan sinkronisasi cloud 5 domain riset aktif + Audit PDP tetap lulus 100%.
4. **AT-13.4 (Fokus 3 Pilar Mode Pembeli & Bahasa Awam):**
   - *Given* produk marketplace aktif dibuka pada Chrome Side Panel atau `/assistant`
   - *When* evaluasi selesai ditampilkan
   - *Then* kartu putih `#FFFFFF` menyajikan verdict (`LAYAK BELI` / `PERLU CEK` / `TUNDA`) dengan penjelasan awam 1 baris, perbandingan harga 4 marketplace, dan ringkasan ulasan serta audit garansi.
