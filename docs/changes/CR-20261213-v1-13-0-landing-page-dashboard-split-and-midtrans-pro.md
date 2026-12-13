# Change Request: CR-20261213-v1-13-0 — Public Landing Page (`/`), Executive Dashboard Route (`/dashboard`), Privacy Policy (`/privacy`) & Midtrans Snap Sandbox Subscription (Free vs Pro)

- **Tanggal:** 13 Desember 2026
- **Status:** APPROVED
- **Target Versi:** `v1.13.0`
- **Otoritas:** `SPEC.md > ARCHITECTURE.md > TASKS.md > Codebase` (`AGENTS.md §1`)

---

## 1. Latar Belakang & Konteks

Menjelang deployment publik dalam satu proyek Vercel (`web/` + Supabase Cloud + Chrome Extension MV3), aplikasi perlu memisahkan halaman publik dari ruang kerja internal serta menyediakan sistem paket langganan **Free vs Pro** menggunakan **Midtrans Snap Sandbox**:

1. Rute `/` sebelumnya langsung merender Executive Dashboard sehingga pengunjung baru belum memiliki Landing Page penjelasan produk, cara kerja 3 langkah, perbandingan harga Free vs Pro, maupun FAQ.
2. Chrome Web Store mensyaratkan tautan Kebijakan Privasi publik (`/privacy`) yang jelas dan mudah diakses tanpa login.
3. Belum ada tabel database langganan (`public.user_subscriptions`) dan transaksi pembayaran (`public.payment_transactions`), endpoint checkout & webhook SHA-512 Midtrans Snap Sandbox, maupun pembatasan kuota Free vs Pro yang ramah Mode Tamu (`NFR-15`).
4. Rute API AI serverless (`web/src/app/api/ai/*/route.ts`) belum mengekspor `export const maxDuration = 60;` untuk kebutuhan batas waktu eksekusi Vercel saat menjalankan Exa Deep Search dan Dual-LLM.

---

## 2. Bagian `SPEC.md` yang Terdampak

- **§4 Functional Requirements:** Penambahan **`FR-53`** (Public Landing Page `/`, Pemisahan Executive Dashboard `/dashboard`, Kebijakan Privasi `/privacy`, dan Paket Free vs Pro via Midtrans Snap Sandbox).
- **§6 Architecture Decision Records:** Penambahan **`ADR-34`** (Single-Vercel Public/Workspace Route Split, Midtrans Snap Sandbox SHA-512 Verification & Fair Free-vs-Pro Quota Guard).
- **§7 Data Contracts:** Penambahan kontrak data `UserSubscriptionRow`, `PaymentTransactionRow`, dan `SubscriptionState`.
- **§10 Phases & Definition of Done:** Penambahan **Phase 16 (`T17.1`–`T17.7` / `v1.13.0`)**.
- **Invarian Struktur:** Jumlah heading level-2 (`grep -c '^## ' SPEC.md`) wajib tetap tepat **14**.

---

## 3. Usulan Perubahan Spesifik

1. **Pemisahan Rute Publik vs Workspace:**
   - Memindahkan Executive Dashboard eksisting dari `web/src/app/page.tsx` ke `web/src/app/dashboard/page.tsx`.
   - Menambahkan deteksi rute publik (`pathname === '/' || pathname === '/privacy'`) pada `web/src/components/AppShell.tsx` agar halaman publik tampil full-width tanpa header/navigasi workspace internal.
   - Memperbarui menu pertama `Ringkasan` menjadi `/dashboard`, default redirect `/auth/callback` & `/login` ke `/dashboard`, dan default `openDashboardWithSession()` ekstensi ke `/dashboard`.
2. **Halaman Depan Publik (`/`) & Kebijakan Privasi (`/privacy`):**
   - Membangun `web/src/app/page.tsx` bergaya `DESIGN.md` (*Warm-Paper Editorial Ledger*, `#F4F4F2`, `#FFFFFF`, `1px solid #E6E6E0`, `#1A1918`, aksen `#D44318`, `Plus Jakarta Sans`, 0 kartu full-oranye, 0 em-dash).
   - Membangun `web/src/app/privacy/page.tsx` yang merinci penanganan data publik marketplace, penyimpanan lokal Mode Tamu, sinkronisasi opsional Google + Supabase RLS, dan daftar izin MV3 sesuai Chrome Web Store.
3. **Database & API Pembayaran Midtrans Snap Sandbox:**
   - Menerapkan migrasi SQL idempoten `web/supabase/migrations/007_subscriptions_and_payments.sql` (`public.user_subscriptions` dan `public.payment_transactions` dengan RLS `(SELECT auth.uid()) = user_id`).
   - Membangun `web/src/lib/midtrans.ts`, `web/src/lib/subscription.ts`, serta 3 rute API: `GET /api/payments/subscription`, `POST /api/payments/create-checkout`, dan `POST /api/payments/webhook` (verifikasi SHA-512 `crypto.timingSafeEqual` + update via server-only admin client).
4. **Kuota Free vs Pro & Kesiapan Serverless Vercel:**
   - Menambahkan state langganan di `WorkspaceContext.tsx`, `<UpgradeProModal />`, badge `FREE`/`PRO` + tombol `Upgrade ke Pro` di `AppShell.tsx`, serta banner kuota non-destruktif di `/riset-produk`, `<AddToProjectModal />`, `MarketResearchWorkspace.tsx`, `/riset-toko`, dan `<TitleGeneratorModal />`.
   - Mengekspor `export const maxDuration = 60;` di seluruh 7 rute `web/src/app/api/ai/*/route.ts`.

---

## 4. Analisis Dampak (*Blast Radius*)

- **Database:** 13 tabel eksisting tidak mengalami perubahan skema destruktif; 2 tabel baru (`user_subscriptions`, `payment_transactions`) sepenuhnya terisolasi dengan RLS ketat.
- **Keamanan (`NFR-11`):** `MIDTRANS_SERVER_KEY` dan `SUPABASE_SERVICE_ROLE_KEY` bersifat server-only dan tidak pernah terekspos ke klien.
- **Mode Tamu (`NFR-15`):** Pengguna belum login tetap mendapatkan paket `free` secara default dan dapat menggunakan seluruh fitur gratis tanpa blokir paksa.
- **Ekstensi Chrome:** Tidak menambah izin baru di `manifest.json`; hanya menyelaraskan rute default dashboard dari `/` ke `/dashboard`.

---

## 5. Dampak terhadap Test Suite yang Ada & Acceptance Tests

### Test Eksisting yang Diselaraskan
- `test/v1-12-antislop-top-nav-and-widgets.test.js`, `test/v1-10-ux-exa-deep-and-copilot.test.js`, dan `test/v1-9-unified-bento-and-pagination.test.js`: assertion widget Executive Dashboard dialihkan dari `web/src/app/page.tsx` ke `web/src/app/dashboard/page.tsx`, sambil tetap memverifikasi 0 em-dash dan 0 kata promosi terlarang pada `/` dan `/privacy`.

### Acceptance Tests (`Given / When / Then`)
1. **Given** pengunjung membuka `/` atau `/privacy`, **When** halaman dimuat, **Then** `AppShell.tsx` menyembunyikan navigasi workspace internal dan menampilkan halaman publik full-width; saat membuka `/dashboard`, Executive Dashboard tampil lengkap dengan menu `Ringkasan` aktif.
2. **Given** pengguna dalam Mode Tamu, **When** `GET /api/payments/subscription` dipanggil, **Then** server mengembalikan `{ ok: true, plan: 'free', status: 'active' }` tanpa error 401/500.
3. **Given** Midtrans mengirimkan `POST /api/payments/webhook` dengan `signature_key` salah, **When** diverifikasi SHA-512, **Then** server menolak dengan HTTP `401`. **Given** `signature_key` valid dan `transaction_status = 'settlement'`, **When** diproses, **Then** `user_subscriptions` aktif ke `plan = 'pro'` selama 30 hari.
4. **Given** pengguna `free` sudah memiliki 2 folder Riset Produk, **When** mencoba membuat folder ke-3, **Then** sistem menampilkan banner/modal Upgrade ke Pro secara non-destruktif tanpa menghapus data lokal.
