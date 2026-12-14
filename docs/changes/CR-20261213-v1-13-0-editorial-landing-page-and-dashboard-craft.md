# Change Request: CR-20261213-v1-13-0 — Anti-AI-Slop Editorial Landing Page (`/`), Upgraded Executive Dashboard (`/dashboard`) & Tactile Motion System

- **Tanggal:** 13 Desember 2026
- **Status:** APPROVED
- **Target Versi:** `v1.13.0`
- **Otoritas:** `SPEC.md > ARCHITECTURE.md > TASKS.md > Codebase` (`AGENTS.md §1`)

---

## 1. Latar Belakang & Konteks

Menjelang deployment publik 1 proyek Next.js (`web/`), tim memfokuskan `v1.13.0` pada peningkatan kualitas visual editorial (*Warm-Paper Editorial Ledger*, strict `DESIGN.md` + `antislop-ui`), arsitektur informasi asimetris (`7:5` & `4:8`), serta sistem gerak taktil tanpa ketergantungan pustaka animasi eksternal berat:

1. Landing Page publik (`/`) perlu membuktikan kapabilitas nyata `v1.12.0` secara interaktif lewat **Live Sandbox** (sakelar `Mode Penjual` vs `Mode Pembeli` dan 3 skenario produk nyata) serta alur 3 langkah yang dapat diklik, bukan sekadar kartu fitur statis.
2. Executive Dashboard (`/dashboard`) perlu memiliki strip sapaan + status koneksi Ekstensi/Cloud, 3 tombol aksi cepat, panduan alur 1-2-3 yang dapat dilipat, dan kartu KPI beranimasi halus dengan garis aksen kiri vermilion `3px solid #D44318`.
3. Seluruh animasi wajib mematuhi `@media (prefers-reduced-motion: reduce)` dan tetap 100% *offline-safe*.

---

## 2. Bagian `SPEC.md` yang Terdampak

- **§4 Functional Requirements (`FR-53`):** Menambahkan spesifikasi Tactile Motion System (`<EditorialReveal />`, `<AnimatedMetricNumber />`, `<AnimatedOpportunityArc />`), `<HeroInteractiveSandbox />`, ritme Bento asimetris (`7:5` & `4:8`) pada `/`, serta penyempurnaan `/dashboard`.
- **§6 Architecture Decision Records (`ADR-34`):** Mendokumentasikan keputusan *Zero-Dependency Tactile Motion System* berbasis CSS transitions, `IntersectionObserver`, dan `requestAnimationFrame`.
- **Invarian Struktur:** `grep -c '^## ' SPEC.md` wajib tetap tepat **14**.

---

## 3. Usulan Perubahan Spesifik

1. **Tactile Motion System (`web/src/components/EditorialMotion.tsx` & `web/src/app/globals.css`):**
   - `<EditorialReveal />`: entrance `translateY(14px) -> 0` + `opacity 0 -> 1` (`420ms cubic-bezier(0.22, 1, 0.36, 1)`) dengan staggered delay (`0ms`, `80ms`, `160ms`, `240ms`).
   - `<AnimatedMetricNumber />`: count-up halus `requestAnimationFrame` dengan `tabular-nums` (`font-weight: 400`).
   - `<AnimatedOpportunityArc />`: animasi `stroke-dashoffset` halus pada busur semi-lingkaran `0–100`.
2. **Hero Interactive Sandbox (`web/src/components/HeroInteractiveSandbox.tsx`):**
   - Sakelar geser `Mode Penjual` vs `Mode Pembeli` dengan 3 skenario nyata (*Tas Selempang Anti Air*, *Kursi Kerja Ergonomis*, *Earbuds TWS*), animasi busur Skor Peluang, pita harga P25-Median, serta vonis pembeli & perbandingan 4 marketplace.
3. **Asymmetric Editorial Landing Page (`web/src/app/page.tsx`):**
   - Sticky Editorial Navbar (`Simulasi`, `Cara Kerja`, `Fitur Penjual & Pembeli`, `Paket`, `Buka Dashboard`, `Pasang Ekstensi Chrome`).
   - Hero `7:5` + Interactive 3-Step Cara Kerja `4:8` + Asymmetric Bento Grid Kapabilitas `7:5` (Penjual 7 col vs Pembeli 5 col) + Paket Gratis vs Pro Preview (`Segera Hadir / Sandbox`) + FAQ Accordion + Footer publik (`/privacy`, `/dashboard`, `/login`).
4. **Upgraded Executive Dashboard (`web/src/app/dashboard/page.tsx`):**
   - Strip Greeting + Status Ekstensi & Cloud + 3 tombol aksi cepat (`Buka Riset Pasar`, `Bedah Toko Pesaing`, `Hitung HPP & Margin`) + panduan lipat `Alur Riset 3 Langkah`.
   - 4 Kartu KPI beranimasi (`<EditorialReveal />` + `<AnimatedMetricNumber />`) dengan kartu fokus putih beraksen `border-l-[3px] border-l-[#D44318]`, diikuti widget Bento & tabel sesi berpaginasi.

---

## 4. Analisis Dampak (*Blast Radius*)

- **Zero External Dependencies:** Tidak ada paket npm baru; waktu build Next.js dan sifat offline-safe tetap terjaga.
- **Kepatuhan Visual & Tata Kelola:** 0 em-dash (`—`), 0 kartu full-blok oranye, 0 gradasi ungu/neon, 0 kata promosi klise, dan 100% kompatibel dengan `prefers-reduced-motion: reduce`.
- **Kompatibilitas Rute & Test:** Rute `/`, `/dashboard`, `/privacy`, `/api/payments/*`, serta seluruh widget sculpted yang diuji suite eksisting tetap utuh.

---

## 5. Dampak terhadap Test Suite & Acceptance Tests

- Penambahan suite pengujian `test/v1-13-editorial-landing-and-motion.test.js` dan pemeliharaan 100% kelulusan seluruh suite test eksisting.

### Acceptance Tests (`Given / When / Then`)
1. **Given** pengunjung membuka `/`, **When** mengganti peran `Mode Penjual` / `Mode Pembeli` atau memilih 3 skenario di `<HeroInteractiveSandbox />`, **Then** busur `<AnimatedOpportunityArc />` dan angka `<AnimatedMetricNumber />` bertransisi halus tanpa layout shift.
2. **Given** pengunjung mengklik Langkah 1, 2, atau 3 pada `#cara-kerja`, **When** langkah aktif berganti, **Then** panel pratinjau alur di kolom kanan (`8` kolom) menampilkan pratinjau nyata tahapan tersebut.
3. **Given** pengguna mengaktifkan `prefers-reduced-motion: reduce`, **When** membuka `/` atau `/dashboard`, **Then** seluruh angka dan reveal langsung tampil pada kondisi akhir tanpa penundaan.
4. **Given** pengguna membuka `/dashboard`, **When** halaman dimuat, **Then** tampil strip status Ekstensi + Cloud, 3 tombol aksi cepat, panduan alur lipat, 4 kartu KPI beranimasi dengan kartu fokus `border-l-[3px] border-l-[#D44318]`, grafik Bento, dan tabel sesi berpaginasi.
