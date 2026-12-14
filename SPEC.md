# Shopping Intelligence — System Specification (SPEC)

> **Document Type:** Spec-Driven Development (SDD) Master Specification  
> **Target System:** Shopping Intelligence Chrome Extension (Manifest V3)  
> **Source Baseline:** SRS 11241018 IPPL B (FR-01 to FR-27, NFR-01 to NFR-23) & Phase 1–4 Pivot (CR-007)  
> **Current Version:** 1.8.0 (CR-20261209-v1-8-0 Direct Extension <-> Supabase Dynamic Cloud Sync, Zero Sample Data on Auth & Web UI Polish)

---

## 1. Vision & Problem Statement

Shopping Intelligence adalah ekstensi peramban Google Chrome berbasis Manifest V3 yang menyajikan transparansi data transaksi e-commerce secara langsung di sisi pengguna saat menavigasi marketplace Indonesia. Di ekosistem belanja daring, pembeli kerap mengalami kerugian akibat diskon semu, penamaan varian menyesatkan yang menyamarkan aksesoris sebagai produk utama, serta ketidaksesuaian antara klaim garansi pada deskripsi penjual dengan data resmi sistem. Sistem ini mengurai state internal halaman produk, mengaudit ulasan pembeli, memverifikasi klaim garansi, dan menemukan penawaran alternatif lintas platform e-commerce secara deterministik. Melalui evaluasi terstruktur, ekstensi memberikan klasifikasi rekomendasi objektif (BUY, CHECK, atau WAIT) sebelum transaksi pembayaran diselesaikan. Seluruh proses penemuan dan perbandingan berjalan tanpa modifikasi DOM marketplace atau pengelakan mekanisme keamanan platform pihak ketiga.

## 2. Non-Goals

1. **Automated Checkout & Payment Execution:** Sistem tidak menyediakan otomasi transaksi, penambahan saldo, integrasi dompet digital, atau pengisian kredensial perbankan pengguna.
2. **Seller Account & Inventory Management:** Sistem tidak mengelola etalase, pembaruan stok, pemrosesan pesanan, atau interaksi dasbor penjual toko e-commerce.
3. **Automated Review Generation:** Sistem tidak memfasilitasi pembuatan, manipulasi, ataupun pengunggahan ulasan palsu/otomatis ke platform marketplace mana pun.
4. **Aggressive Mass Crawling & Bot Farm:** Sistem tidak menjalankan distributed web crawler berkala berskala massal yang membebani server marketplace di luar batas penggunaan wajar tab aktif peramban pengguna.
5. **Security Evasion & CAPTCHA Bypassing:** Sistem tidak meretas proteksi anti-bot, tidak membobol Cloudflare Turnstile/GeeTest/reCAPTCHA, dan tidak mengeksploitasi endpoint privat tanpa otorisasi.
6. **Defamatory Legal Verdicts:** Sistem tidak memberikan vonis hukum mutlak seperti tuduhan "toko penipu" atau "barang palsu", melainkan hanya menghitung indikator risiko probabilitas dan sinyal anomali berbasis data empiris.

## 3. Personas & Jobs-to-be-Done

### Persona 1: Pembeli Online Rasional (Value-Conscious Shopper)
- **Profil:** Konsumen yang aktif berbelanja barang kebutuhan harian dan perangkat konsumsi di Shopee, Tokopedia, dan Lazada dengan sensitivitas tinggi terhadap harga dan diskon riil.
- **Job-to-be-Done (JTBD):** Saat saya menemukan produk yang menarik di Shopee, saya ingin memeriksa apakah harga tersebut benar-benar penawaran terbaik di seluruh marketplace tanpa harus membuka banyak tab secara manual, sehingga saya dapat menghemat uang tanpa risiko membeli varian yang salah.

### Persona 2: Pembeli Perangkat Teknis (Spec & Warranty Sensitive Buyer)
- **Profil:** Pembeli laptop, komponen komputer (RAM, SSD), smartphone, dan furnitur rumah yang membutuhkan kecocokan spesifikasi presisi serta kepastian garansi resmi distributor.
- **Job-to-be-Done (JTBD):** Saat saya melihat listing barang elektronik, saya ingin memverifikasi bahwa spesifikasi kandidat alternatif benar-benar identik (bukan aksesoris pelengkap seperti tas atau caddy) dan klaim garansi penjual cocok dengan catatan sistem e-commerce, sehingga saya terhindar dari klaim garansi fiktif dan kerugian purnajual.

### Persona 3: Extension System Maintainer (Platform & Rule Engineer)
- **Profil:** Perekayasa perangkat lunak yang bertugas memperbarui selektor DOM, mengelola kuota API pihak ketiga (Groq LLM, Exa Neural Search), dan memperluas adapter marketplace baru.
- **Job-to-be-Done (JTBD):** Saat tata letak HTML marketplace berubah, saya ingin memperbarui konfigurasi deklaratif manifest dan aturan ekstraksi secara modular tanpa menulis ulang logika orkestrasi perbandingan, sehingga ekstensi tetap beroperasi stabil dengan tingkat regresi nol.

## 4. Functional Requirements

### Domain 1: Ekstraksi & Identitas Produk (Product Extraction & Canonical Identity)

#### FR-01: Chrome Extension Manifest V3 dengan Side Panel Interface
- **Deskripsi:** Sistem menyediakan ekstensi Chrome berbasis arsitektur Manifest V3 yang membuka panel pendamping vertikal persisten (Chrome Side Panel API) saat ikon ekstensi diklik oleh pengguna.
- **Acceptance Test:**
  - Given pengguna telah memasang ekstensi Shopping Intelligence pada Google Chrome versi 110+,
  - When pengguna mengklik ikon aksi ekstensi pada toolbar peramban,
  - Then antarmuka Side Panel terbuka secara vertikal di sisi kanan jendela peramban tanpa menutup atau menginterupsi konten halaman web aktif.

#### FR-02: Deteksi Halaman Detail Produk (PDP Validation)
- **Deskripsi:** Sistem memvalidasi apakah tab aktif peramban merupakan halaman detail produk (Product Detail Page / PDP) yang valid pada marketplace yang didukung (Shopee, Tokopedia, Lazada).
- **Acceptance Test:**
  - Given pengguna berada pada tab peramban dengan URL `https://shopee.co.id/Product-Name-i.12345.67890`,
  - When Side Panel dibuka atau halaman selesai dimuat,
  - Then sistem mendeteksi marketplace sebagai "shopee", menetapkan status halaman sebagai PDP valid, dan mengaktifkan tombol analisis produk.

#### FR-03: Ekstraksi Data Produk Inti
- **Deskripsi:** Sistem mengekstrak atribut dasar produk dari halaman web aktif: judul produk, harga nominal, persentase diskon, rating rata-rata, jumlah ulasan, identitas penjual, URL produk, dan badge verifikasi toko.
- **Acceptance Test:**
  - Given tab aktif memuat halaman produk Shopee yang valid,
  - When sistem menjalankan prosedur ekstraksi data produk,
  - Then dihasilkan objek data terstruktur yang memuat field `title` non-kosong, `price` bertipe integer numerik positif (IDR), `rating` berada pada rentang 0.0 s/d 5.0, serta `url` kanonikal.

#### FR-04: Ekstraksi Bertingkat (Cascade Merge Extraction Pattern)
- **Deskripsi:** Sistem mengekstrak data menggunakan arsitektur bertingkat: Layer 1 Micro-Frontend JSON State (`<script type="text/mfe-initial-data">` atau `__INITIAL_STATE__`), Layer 2 Schema.org JSON-LD (`<script type="application/ld+json">`), dan Layer 3 Direct DOM / OpenGraph Meta Heuristics sebagai fallback.
- **Acceptance Test:**
  - Given halaman Shopee me-render nama kelas CSS dinamis acak namun menyertakan script state internal `text/mfe-initial-data`,
  - When fungsi ekstraksi produk dipanggil,
  - Then sistem mengurai JSON internal tersebut sebagai sumber data utama sebelum beralih ke selector DOM fisik.

#### FR-05: Pembentukan Canonical Product Identity
- **Deskripsi:** Sistem merangkum atribut produk mentah menjadi identitas produk terstandarisasi yang terdiri atas: merk (brand), model, nomor seri/tipe, kapasitas/varian, kategori teknis, dan spesifikasi kunci.
- **Acceptance Test:**
  - Given data mentah produk laptop dengan judul "ASUS Vivobook 14 A1404ZA Intel Core i3-1215U RAM 8GB SSD 512GB",
  - When modul pembentukan identitas produk memproses data tersebut,
  - Then dihasilkan Canonical Product Identity dengan `brand: "ASUS"`, `model: "Vivobook 14 A1404ZA"`, `category: "laptop"`, dan spesifikasi terpetakan (`processor: "i3-1215U"`, `ram: "8GB"`, `storage: "512GB"`).

#### FR-06: Ekstraksi Spesifikasi Hibrida (Rule-Based & LLM Fallback)
- **Deskripsi:** Sistem menggunakan parser aturan deterministik untuk mengekstrak field terstruktur; jika atribut teknis ambigu atau tidak terpetakan dalam tabel spesifikasi, sistem mengalihkan ekstraksi ke modul LLM (Groq API).
- **Acceptance Test:**
  - Given tabel spesifikasi HTML tidak memuat field kapasitas RAM secara eksplisit namun tercantum di dalam teks deskripsi bebas penjual,
  - When rule-based parser mengembalikan nilai null pada atribut RAM,
  - Then sistem mengirimkan prompt ringkas ke Groq API untuk mengekstrak kapasitas memori dari deskripsi dan mengembalikan nilai integer tervalidasi.

#### FR-07: Resilient Extraction Error Isolation
- **Deskripsi:** Sistem membungkus pembacaan setiap atribut dalam blok penanganan kesalahan terisolasi; kegagalan ekstraksi pada satu field (misalnya badge toko atau dimensi barang) menandai field tersebut sebagai unknown/null tanpa menggagalkan proses ekstraksi keseluruhan.
- **Acceptance Test:**
  - Given elemen DOM untuk badge penjual tidak ditemukan pada halaman produk yang dibuka,
  - When proses ekstraksi produk berlangsung,
  - Then field `badges` diisi array kosong `[]`, field lainnya tetap terisi lengkap, dan status ekstraksi dilaporkan berhasil.

---

### Domain 2: Penemuan Alternatif Lintas Marketplace (Cross-Market Discovery)

#### FR-08: Penyusunan Query Pencarian Bertingkat (Tiered Query Builder)
- **Deskripsi:** Sistem menyusun 2 hingga 3 variasi query pencarian dari identitas produk: Tier 1 (Brand + Model + Varian Spesifik), Tier 2 (Brand + Model + Kategori), dan Tier 3 (Pembersihan Stop Words), dilengkapi istilah negatif per kategori untuk menyaring aksesoris.
- **Acceptance Test:**
  - Given identitas produk berupa RAM laptop DDR4 8GB SODIMM 3200MHz merk Corsair,
  - When modul query builder dipanggil,
  - Then sistem menghasilkan query Tier 1 `"Corsair DDR4 8GB 3200MHz SODIMM"`, query Tier 2 `"Corsair RAM Laptop 8GB"`, serta menyertakan daftar filter negatif `["-caddy", "-enclosure", "-baut"]`.

#### FR-09: Pencarian Kandidat Lintas Marketplace
- **Deskripsi:** Sistem mencari kandidat produk alternatif di 4 marketplace e-commerce utama (Shopee, Tokopedia, Lazada, dan Blibli) menggunakan Provider Registry yang terdaftar dan NativeSearchProtocol generik.
- **Acceptance Test:**
  - Given query pencarian valid telah dibentuk untuk produk laptop Asus,
  - When modul discovery mengeksekusi pencarian,
  - Then sistem mengembalikan daftar kandidat produk yang berasal dari 4 marketplace yang didukung dengan tautan produk aktif.

#### FR-10: Normalisasi Kandidat ke Unified Candidate Schema
- **Deskripsi:** Sistem menormalkan seluruh item hasil pencarian dari berbagai provider ke dalam skema seragam (NormalizedCandidate) yang memuat field: `source`, `provenance`, `url`, `title`, `price` (integer IDR), `rating`, `shopName`, `imageUrl`, dan `observedAt`.
- **Acceptance Test:**
  - Given hasil pencarian mentah dari Exa API memuat string harga `"Rp 8.499.000,-"`,
  - When fungsi normalisasi kandidat dijalankan,
  - Then atribut `price` dikonversi menjadi integer numerik `8499000` dan `observedAt` diisi timestamp ISO 8601 yang valid.

#### FR-11: Penyaringan Relevansi Kandidat (Gatekeeper Filtering)
- **Deskripsi:** Sistem menyaring kandidat produk menggunakan Strict Category & Spec Gatekeeper 3 Lapis (Banned Terms, Dominance Check, Price Plausibility Guard) dan mengambil maksimal top-N kandidat relevan (default 5).
- **Acceptance Test:**
  - Given produk acuan adalah kasur springbed seharga Rp 3.000.000 dan ditemukan kandidat "Sprei Kasur Motif Polos Rp 120.000",
  - When gatekeeper mengevaluasi kandidat tersebut,
  - Then kandidat ditolak pada Layer 1.5 (Aksesoris Murni) dan Layer 3 (Harga < 20% produk acuan), sehingga tidak dimasukkan ke dalam daftar perbandingan.

---

### Domain 3: Pencocokan Spesifikasi (Product Matching Engine)

#### FR-12: Komparasi Spesifikasi Atribut Demi Atribut
- **Deskripsi:** Sistem membandingkan nilai spesifikasi kunci (prosesor, RAM, storage, kapasitas, ukuran) antara produk acuan dan masing-masing kandidat produk yang lolos seleksi.
- **Acceptance Test:**
  - Given produk acuan memiliki RAM 8GB dan kandidat A memiliki RAM 8GB sedangkan kandidat B memiliki RAM 16GB,
  - When fungsi pencocokan atribut dieksekusi,
  - Then kandidat A ditandai cocok pada atribut RAM, sedangkan kandidat B ditandai memiliki atribut lebih tinggi (upgrade).

#### FR-13: Kalkulasi Skor Kecocokan (Match Score)
- **Deskripsi:** Sistem menghitung skor kecocokan numerik (0.00 s/d 1.00 atau 0 s/d 100) berdasarkan rata-rata terbobot antara kecocokan atribut terstruktur dan kemiripan token semantik.
- **Acceptance Test:**
  - Given kandidat produk memiliki merk yang sama, tipe model yang sama, dan seluruh spesifikasi kunci cocok persis,
  - When skor kecocokan dihitung,
  - Then sistem menghasilkan nilai Match Score >= 0.90 (90%).

#### FR-14: Klasifikasi Tingkat Kesesuaian Produk
- **Deskripsi:** Sistem mengklasifikasikan status kecocokan setiap kandidat ke dalam 4 kategori diskret: EXACT (spesifikasi dan model identik), EQUIVALENT (varian sekelas dengan performa seimbang), SIMILAR (produk sejenis namun terdapat deviasi spesifikasi), atau DIFFERENT (produk berbeda kategori/tipe).
- **Acceptance Test:**
  - Given hasil evaluasi kecocokan kandidat menghasilkan Match Score 0.95,
  - When klasifikasi kesesuaian ditentukan,
  - Then sistem menetapkan label klasifikasi sebagai "EXACT".

---

### Domain 4: Analisis Harga & Evaluasi Ulasan (Price Analysis & Review Intelligence)

#### FR-15: Tabel Komparasi Harga Lintas Marketplace
- **Deskripsi:** Sistem menyusun tabel perbandingan harga terstruktur yang menampilkan nama marketplace, judul listing, nama toko, nominal harga, status kecocokan spesifikasi, dan timestamp observasi.
- **Acceptance Test:**
  - Given proses pencarian dan normalisasi menghasilkan 3 kandidat valid dari Shopee dan Tokopedia,
  - When data dirender pada antarmuka Side Panel,
  - Then tabel perbandingan harga menyajikan rincian ketiga kandidat lengkap dengan kolom marketplace sumber dan selisih terhadap produk acuan.

#### FR-16: Kalkulasi Selisih Harga dan Estimasi Penghematan
- **Deskripsi:** Sistem menghitung selisih harga absolut dan nilai potensi penghematan (dalam mata uang IDR) terhadap kandidat termurah yang memenuhi klasifikasi EXACT atau EQUIVALENT.
- **Acceptance Test:**
  - Given harga produk acuan adalah Rp 5.000.000 dan ditemukan kandidat EXACT di marketplace lain seharga Rp 4.600.000,
  - When kalkulasi penghematan dieksekusi,
  - Then sistem menampilkan potensi penghematan sebesar "Rp 400.000" dengan status "Lebih Murah 8%".

#### FR-17: Ekstraksi Tema Ulasan Multidimensi
- **Deskripsi:** Sistem mengumpulkan teks ulasan pembeli dari DOM dan mengklasifikasikannya ke dalam tiga kategori ulasan menggunakan LLM: Kelebihan (Pros), Kekurangan (Cons), dan Sinyal Risiko Kritis (Red Flags seperti cacat barang atau pengemasan rusak).
- **Acceptance Test:**
  - Given DOM halaman memuat sekumpulan ulasan pembeli,
  - When modul Review Intelligence memproses daftar komentar tersebut,
  - Then sistem menghasilkan output terstruktur JSON yang memuat daftar pros, cons, dan red flags dalam Bahasa Indonesia.

#### FR-18: Visualisasi Ringkasan Tema Ulasan Utama
- **Deskripsi:** Sistem menampilkan ringkasan 3 hingga 5 butir poin ulasan terpenting per kategori pada antarmuka pengguna, dilengkapi referensi indeks komentar untuk transparansi.
- **Acceptance Test:**
  - Given modul review selesai mengekstrak tema ulasan,
  - When tampilan ringkasan ulasan dirender di Side Panel,
  - Then pengguna melihat maksimal 5 kartu ringkasan poin per kategori (Kelebihan, Kekurangan, Risiko).

#### FR-19: Penanganan Data Ulasan Minim
- **Deskripsi:** Sistem menampilkan indikator eksplisit "Review evidence unavailable" jika total ulasan pembeli pada listing produk kurang dari 10 ulasan teks, guna mencegah bias ringkasan AI.
- **Acceptance Test:**
  - Given listing produk baru memiliki 3 ulasan teks pembeli,
  - When modul Review Intelligence dijalankan,
  - Then sistem tidak memicu analisis sentimen LLM dan menampilkan label "Review evidence unavailable (kurang dari 10 ulasan)".

---

### Domain 5: Analisis Risiko & Audit Garansi (Risk Signals & Warranty Audit)

#### FR-20: Analisis Sinyal Risiko Listing Penjual
- **Deskripsi:** Sistem menganalisis indikator risiko profil penjual berdasarkan metrik rating toko, usia toko, volume transaksi, dan konsistensi informasi, lalu memetakannya ke status risiko diskret: LOW, MEDIUM, atau HIGH.
- **Acceptance Test:**
  - Given toko penjual berstatus Official Store dengan rating 4.9 dari 10.000 ulasan transaksi,
  - When modul analisis risiko mengevaluasi parameter penjual,
  - Then tingkat risiko penjual ditetapkan sebagai "LOW".

#### FR-21: Deteksi Anomali Harga Listing
- **Deskripsi:** Sistem mendeteksi potensi anomali harga dengan membandingkan harga listing terhadap nilai median harga pasar dari kandidat tervalidasi; harga yang menyimpang di bawah 40% dari median ditandai sebagai anomali harga mencurigakan.
- **Acceptance Test:**
  - Given median harga pasar laptop baru adalah Rp 10.000.000 dan ditemukan listing baru seharga Rp 2.500.000,
  - When fungsi deteksi anomali harga memvalidasi listing tersebut,
  - Then sistem memicu peringatan visual "Anomali Harga Terlalu Murah (>70% di bawah median pasar)".

#### FR-22: Visualisasi Sinyal Risiko Tanpa Vonis Mutlak
- **Deskripsi:** Sistem menampilkan sinyal risiko dan peringatan anomali secara faktual berbasis data tanpa menggunakan istilah tuduhan mutlak seperti "scam", "penipuan", atau "barang palsu", serta selalu menyertakan teks penafian (disclaimer).
- **Acceptance Test:**
  - Given listing terdeteksi memiliki deskripsi garansi yang tidak konsisten,
  - When sistem menampilkan kartu risiko di UI,
  - Then teks menampilkan "Peringatan: Diskrepansi Garansi Terdeteksi" tanpa frasa tuduhan mutlak, disertai teks disclaimer penilaian mandiri pembeli.

#### FR-23: Verifikasi dan Audit Klaim Garansi
- **Deskripsi:** Sistem mengaudit klaim garansi dengan membandingkan teks klaim pada deskripsi produk (misal: "Garansi Resmi 1 Tahun") terhadap atribut metadata resmi pada sistem marketplace (misal: Jenis Garansi: "Garansi Toko 7 Hari"), serta menghitung confidence score (0 s/d 100%).
- **Acceptance Test:**
  - Given deskripsi toko mengklaim "Garansi Resmi Asus Indonesia 2 Tahun" namun atribut sistem Shopee mencatat "Tidak Ada Garansi",
  - When modul audit garansi memproses kedua sumber data tersebut,
  - Then sistem menghasilkan status diskrepansi garansi tinggi dengan confidence score >= 80%.

#### FR-24: Klasifikasi Status Garansi Terstandarisasi
- **Deskripsi:** Sistem menetapkan status garansi produk ke dalam salah satu dari tiga nilai terstandarisasi: OK (klaim sinkron dan resmi), CHECK (terdapat diskrepansi klaim vs sistem), atau UNCLEAR (informasi garansi tidak dicantumkan oleh penjual).
- **Acceptance Test:**
  - Given terdapat ketidakcocokan antara teks deskripsi dan metadata spesifikasi sistem,
  - When status garansi dipetakan,
  - Then sistem menetapkan label status garansi sebagai "CHECK".

---

### Domain 6: Keputusan Pembelian & Transparansi Bukti (Decision & Evidence Engine)

#### FR-25: Kalkulasi Deal Score Terbobot
- **Deskripsi:** Sistem menghitung skor kelayakan transaksi terpadu (Deal Score 0 s/d 100) menggunakan formula deterministik terbobot tetap: Komponen Harga (25%), Kecocokan Spesifikasi (25%), Reputasi Penjual (20%), Kualitas Ulasan (15%), dan Validitas Garansi (15%).
- **Acceptance Test:**
  - Given skor parsial Price=80, Match=90, Seller=85, Review=70, Warranty=60,
  - When formula Deal Score dieksekusi: `(80*0.25) + (90*0.25) + (85*0.20) + (70*0.15) + (60*0.15)`,
  - Then sistem menghasilkan Deal Score bulat sebesar 79 dari skala 100.

#### FR-26: Klasifikasi Rekomendasi Keputusan Akhir
- **Deskripsi:** Sistem memetakan nilai Deal Score ke dalam salah satu dari tiga status rekomendasi tindakan: BUY (Deal Score >= 75), CHECK (Deal Score 50 s/d 74), atau WAIT (Deal Score < 50), disertai narasi penjelasan rasional singkat yang dihasilkan oleh AI atau modul fallback deterministik.
- **Acceptance Test:**
  - Given kalkulasi menghasilkan Deal Score 82,
  - When pemetaan rekomendasi dijalankan,
  - Then sistem menampilkan lencana keputusan "BUY" berwarna hijau dan narasi alasan kesesuaian penawaran.

#### FR-27: Panel Transparansi Bukti Keputusan (Evidence Trail)
- **Deskripsi:** Sistem menyediakan panel rincian "Lihat Bukti" yang menyajikan audit trail dari seluruh sumber data analisis, mencakup URL sumber kandidat, timestamp ekstraksi, confidence level, dan kutipan elemen DOM pendukung.
- **Acceptance Test:**
  - Given pengguna mengklik tombol "Lihat Bukti" pada kartu rekomendasi Side Panel,
  - When panel bukti dirender,
  - Then antarmuka menampilkan daftar audit log lengkap dengan tautan sumber eksternal, waktu pengambilan data, dan penanda DOM yang dianalisis.

---

### Domain 7: Web App Command Center & Extension Sync (Phase 6)

#### FR-28: AI Conversational Bundler & Multi-Item Orchestration
- **Deskripsi:** Sistem menyediakan asisten percakapan berbasis Groq (`openai/gpt-oss-120b` dengan fallback `llama-3.1-70b-versatile`) melalui `POST /api/assistant/chat` yang menjalankan fase klarifikasi (*dynamic slot-filling* maksimal 2 pertanyaan singkat beserta opsi `quickChips`) dan fase rakitan paket (*bundle synthesis*). Sistem memecah kebutuhan menjadi `CanonicalProductIdentity`, mencari kandidat riil lintas marketplace melalui Discovery Router (`magpie-provider` TTL 6 jam $\rightarrow$ `ruangapi-provider` $\rightarrow$ scraper lokal `p-limit`), menyaring aksesoris nyasar menggunakan aturan Gatekeeper, menyusun kombinasi dalam batas `budget_limit`, serta menyimpannya ke tabel `bundles` dan `bundle_items`.
- **Acceptance Test:**
  - Given pengguna meminta rakitan paket produk dengan anggaran maksimal Rp 5.000.000 namun belum menentukan kategori atau preferensi spek,
  - When `POST /api/assistant/chat` dipanggil,
  - Then sistem mengembalikan paling banyak 2 pertanyaan klarifikasi beserta `quickChips`, dan setelah konteks lengkap sistem menyimpan paket kandidat valid lintas marketplace dalam batas anggaran ke tabel `bundles` & `bundle_items`.

#### FR-29: Adaptive Context-Aware Try-On & "My Gear" Compatibility Guard *(Web UI: DEFERRED pada v1.3.0)*
- **Deskripsi:** Sistem menyediakan router polimorfik (`tryon-router.js`) dan halaman studio Try-On yang menyesuaikan mode berdasarkan kategori produk: (1) Mode Wajah & Skincare (`skincare`, `makeup`, `kacamata`) untuk analisis kondisi kulit dan bahan aktif via Groq/adapter eksternal opsional dengan simulasi ilustratif *before-after*; (2) Mode Pakaian & Furnitur (`fashion`, `kasur`, `furnitur`) untuk komposisi pratinjau beserta panduan skala dimensi; dan (3) Mode "My Gear" Compatibility Guard (`laptop`, `ram`, `komponen`, `aksesoris`) yang menormalkan spesifikasi dan mencocokkan secara deterministik terhadap tabel `user_gear`. Foto unggahan pengguna disimpan di bucket privat dengan fitur hapus permanen instan dan penafian ilustratif. *(Catatan `CR-20261207-v1-3-0`: Tautan menu `/try-on` dan `/gear` disembunyikan sementara dari navigasi utama Web App agar fokus pada 3 modul inti `v1.3.0`; berkas rute dan test backend tetap dipertahankan secara non-destruktif.)*
- **Acceptance Test:**
  - Given pengguna menyimpan RAM/laptop DDR4 pada `user_gear` atau kasur ukuran `160x200` lalu menguji produk RAM DDR5 atau sprei `180 x 200`,
  - When `tryon-router.js` menormalisasi atribut dan mengevaluasi kompatibilitas,
  - Then sistem mengembalikan status `INCOMPATIBLE` secara deterministik beserta rincian atribut yang tidak cocok.

#### FR-30: Smart Watchlist, Factual Price Ledger & Multi-Channel Alerts *(Web UI: DEFERRED pada v1.3.0)*
- **Deskripsi:** Sistem mencatat riwayat harga faktual terobservasi pada tabel `price_history`, mengelola daftar pantauan pada tabel `watchlists`, dan menyajikan dasbor grafik tren harga secara langsung via **Supabase Realtime**. Worker terjadwal (`watchlist-checker.js`) memeriksa harga item aktif melalui Discovery Router dan memicu notifikasi Email / Web Push ketika `current_price <= target_price`. *(Catatan `CR-20261207-v1-3-0`: Tautan menu `/watchlist` disembunyikan sementara dari navigasi utama Web App `v1.3.0`; Watchlist lokal pada Chrome Extension `FR-34` dan test backend tetap aktif.)*
- **Acceptance Test:**
  - Given pengguna memantau produk dengan `target_price` Rp 2.500.000 dan worker mendeteksi harga terbaru Rp 2.350.000,
  - When `watchlist-checker.js` dijalankan,
  - Then sistem mencatat titik harga baru ke `price_history`, memicu adaptor notifikasi, dan memperbarui `last_notified_at`.

#### FR-31: Supabase Realtime Sync & Assistive Cart Handoff
- **Deskripsi:** Sistem menyediakan jembatan sinkronisasi dua arah antara Web App Command Center (`web/`), Backend (`backend/`), dan Chrome Extension (`extension/`). Penekanan tombol **"Siapkan Keranjang"** mengubah status bundle menjadi `READY_FOR_CHECKOUT` dan memicu ekstensi (melalui Realtime listener di Side Panel dan fallback `chrome.alarms` + `GET /api/bundles/pending-checkout` di Service Worker) untuk membuka tab produk terkait serta menampilkan daftar periksa varian secara asistif tanpa otomasi pembayaran atau klik checkout (*Zero Auto-Checkout*).
- **Acceptance Test:**
  - Given pengguna menekan "Siapkan Keranjang" pada Web App sehingga status bundle menjadi `READY_FOR_CHECKOUT`,
  - When ekstensi menerima pembaruan status via Realtime atau polling alarm Service Worker,
  - Then ekstensi membuka tab produk anggota paket, menampilkan daftar periksa varian di Side Panel, dan tidak mengeksekusi aksi checkout atau pembayaran otomatis.

#### FR-32: Pinned Analysis Session & Progressive SRP Candidate Collector
- **Deskripsi:** Side Panel mempertahankan sesi analisis produk aktif (*Pinned Analysis Session*) ketika tab pencarian sementara background (`si_ephemeral_tabs` / `si_ephemeral_pending`) terbuka maupun saat pengguna berpindah tab secara manual, dengan menampilkan banner non-destruktif *"Tab lain aktif"* dan tombol *"Analisis Tab Ini"*. Ketika pengguna membuka halaman hasil pencarian (SRP) Shopee, Tokopedia, Lazada, atau Blibli, sistem mendeteksi `pageType: 'SRP'` dan menyediakan mode *"Kumpulkan Kandidat Produk"* secara bertahap langsung di halaman aktif (batch +30, jeda/lanjut/restart/berhenti, statistik Min/Median/Max, filter cepat, ekspor CSV/JSON, serta chip riwayat kata kunci `si_srp_history` dengan konfirmasi hapus 2 langkah) tanpa membuka tab baru dan tanpa memutasi DOM host (`NFR-09`).
- **Acceptance Test:**
  - Given pengguna sedang menjalankan atau telah menyelesaikan analisis PDP lalu tab pencarian sementara atau tab baru dibuka,
  - When event `chrome.tabs.onActivated` diterima oleh Side Panel,
  - Then tab sementara diabaikan penuh dan perpindahan tab manual menampilkan banner *"Tab lain aktif"* tanpa menghapus hasil atau membatalkan proses berjalan; serta pada halaman SRP, `SrpCollector` mengumpulkan kandidat bertahap dalam batch +30 dan berhenti seketika saat tantangan keamanan `BLOCKED` terdeteksi.

#### FR-33: Auto Multi-Star & Variant Review Harvester (Shopee)
- **Deskripsi:** Pada halaman detail produk Shopee, `shopee-adapter.js` mengekstrak ulasan secara otomatis lintas filter bintang (`Semua` -> `1 bintang` -> `2 bintang` -> kembalikan ke `Semua` di blok `finally`), mem-parse metadata varian (`Variasi: <nama>`), melewati tab bintang berjumlah `(0)`, mematuhi batas anti-bot (`ADR-08`), serta mendukung *Click-to-Scroll* lintas filter bintang (`SCROLL_TO_REVIEW` dengan `starRating`) sambil menjaga `0` mutasi tata letak permanen (`NFR-09`).
- **Acceptance Test:**
  - Given halaman PDP Shopee memuat kontainer `.product-rating-overview__filters` dengan tombol `1 bintang (N)` dan `2 bintang (M)` dimana `N > 0`,
  - When `harvestMultiStarReviews()` dipanggil,
  - Then sistem memanen ulasan dari tab `Semua`, `1 bintang`, dan `2 bintang` lengkap dengan `variant`, `starRating`, dan `cmtId`, lalu mengembalikan filter aktif ke tab `Semua` pada blok `finally`.

#### FR-34: Local Buyer Intelligence Suite (Phase 5 Lokal `T5.1`–`T5.4` & Project Basket)
- **Deskripsi:** Mode Pembeli menyajikan bedah *pain point* per varian (`variant-review-analyzer.js`), pencatatan riwayat harga lokal (`si_price_history_v1`), grafik tren mini SVG, *Fake Discount Detector* deterministik (`price-history-store.js`), Watchlist target harga lokal (`si_local_watchlist_v1`) dengan pemeriksaan periodik `chrome.alarms` + notifikasi penurunan harga `chrome.notifications`, serta *Project Basket* lintas marketplace (`project-basket.js`) dengan ekspor CSV/JSON.
- **Acceptance Test:**
  - Given produk memiliki minimal 2 observasi harga historis dengan harga coret >= 125% median sementara harga aktif >= 97% median,
  - When `PriceHistoryStore.detectFakeDiscount()` dijalankan,
  - Then sistem menetapkan status `SUSPICIOUS_MARKUP` secara faktual tanpa tuduhan hukum mutlak (`NFR-14`), dan memicu notifikasi lokal saat harga terbaru <= `targetPrice`.

#### FR-35: Seller & Market Intelligence Mode
- **Deskripsi:** Mode Penjual menyediakan peta sebaran harga pasar (`min`, `P25`, `median`, `P75`, `max`) dan rasio toko Official/Mall lintas 4 marketplace, simulator Margin Bersih & *Break-Even ROAS* deterministik lokal (`seller-calculator.js`, 0 panggilan API), serta audit kelemahan kompetitor berbasis ulasan bintang 1–2 dan draf optimasi listing opsional via `AIClient.generateSellerListingDraft()`.
- **Acceptance Test:**
  - Given daftar kandidat pasar dan input harga jual, HPP, biaya admin, biaya promo, dan kemasan,
  - When `SellerCalculator.calculateSellerUnitEconomics()` dan `computeMarketSpread()` dijalankan,
  - Then seluruh metrik kuartil, rasio Official/Mall, margin bersih, dan *Break-Even ROAS* dihitung secara deterministik lokal tanpa panggilan jaringan eksternal.

#### FR-36: Shared Dual-Mode Copilot & Enhanced Progressive SRP Collector
- **Deskripsi:** Side Panel menyediakan sakelar instan `[ Mode Pembeli | Mode Penjual ]`, *Pinned Analysis Session*, bilah tanya-jawab kontekstual (*"Tanya Produk Ini"*) berbasis bukti ekstraksi (`AIClient.answerProductQuestion()` dengan fallback deterministik lokal `NFR-06`), serta penguatan `srp-collector.js` dengan jeda acak sopan `800–1200 ms`, jeda otomatis saat indikasi *rate-limit* (`rate_limited_paused`), dan pengiriman kandidat ke Mode Penjual maupun *Project Basket*.
- **Acceptance Test:**
  - Given pengguna mengganti mode antara Pembeli dan Penjual atau mengajukan pertanyaan pada bilah *"Tanya Produk Ini"*,
  - When sakelar diklik atau pertanyaan dikirim (termasuk tanpa API key),
  - Then tampilan berpindah instan tanpa mengulang ekstraksi, pertanyaan dijawab berdasarkan data ekstraksi yang tersedia, dan `SrpCollector` menjaga jeda scroll 800–1200 ms serta berhenti sementara bila indikasi *rate-limit* terdeteksi.

#### FR-37: Lean Dual-Persona Web App Command Center (`v1.3.0`)
- **Deskripsi:** Web App Command Center (`web/` @ port `3001`) bergaya Playful Geometric menyediakan sakelar peran global `[ Mode Pembeli | Mode Penjual ]` pada `Navbar.tsx` yang menampilkan 3 modul inti: (1) **Mode Penjual — `/seller/market-research`** (8 kartu KPI, 2 diagram batang analitik Recharts 8 rentang *Umur Listing* `<1 bln` s/d `5 thn+` dan 8 rentang *Harga* `<10rb` s/d `200rb+` lengkap dengan kesimpulan deterministik *"Artinya buat kamu"*, komparasi 2 keyword berdampingan, ekspor CSV 16 kolom, salin Prompt AI, serta tabel peringkat `200+` produk dengan filter, pengecualian produk, dan tautan `Bedah di Competitor Lab`); (2) **Mode Penjual — `/seller/competitor-lab`** (peta keluhan ulasan bintang 1–2 per varian, simulator Margin Bersih & *Break-Even ROAS* terhadap Median Pasar, serta generator judul & poin jualan SEO); dan (3) **Mode Pembeli — `/assistant`** (tampilan audit produk PDP dari ekstensi berdampingan dengan AI Conversational Bundler lintas marketplace & *Assistive Cart Handoff* tanpa auto-checkout). Menu `/try-on`, `/gear`, dan `/watchlist` disembunyikan dari navigasi utama tanpa penghapusan destruktif.
- **Acceptance Test:**
  - Given pengguna membuka Web App (`http://localhost:3001`) dalam Mode Tamu lokal tanpa login,
  - When pengguna beralih antara Mode Penjual (`/seller/market-research`, `/seller/competitor-lab`) dan Mode Pembeli (`/assistant`),
  - Then seluruh 8 KPI, 2×8 diagram analitik, simulator margin/ROAS, dan bundler dapat dioperasikan tanpa redirect paksa `/login` dan tanpa tautan modul deferred pada navbar.

#### FR-38: Extension $\leftrightarrow$ Web Live Bridge, 3 Server-Side AI Agents & Optional Supabase Cloud Sync (`v1.3.0`)
- **Deskripsi:** Chrome Extension (`service-worker.js`) menyediakan aksi `OPEN_DASHBOARD_WITH_SESSION` (menyertakan `?source=extension&extId=<runtime.id>&session=<id>`) serta listener `onMessageExternal` (`GET_LATEST_KEYWORD_SESSION`, `GET_ALL_KEYWORD_SESSIONS`, `GET_LATEST_PDP_AUDIT`, `PREPARE_ASSISTIVE_CART`). Web App (`web/src/app/api/*`) menampung seluruh kunci API secara eksklusif di server (`NFR-11`) melalui 3 agen AI (`POST /api/ai/market-strategist` Gemini 2.5 Flash + Exa, `POST /api/ai/review-auditor` Groq `openai/gpt-oss-120b` + Gemini failover, `POST /api/ai/copilot-chat` Data-Grounded Copilot) serta rute bundler mandiri (`/api/assistant/chat`, `/api/bundles/[id]/prepare-cart`) dengan fallback deterministik (`NFR-06`). Sinkronisasi cloud opsional menggunakan tabel `public.keyword_sessions` (`002_seller_keyword_sessions.sql`) dengan kebijakan RLS `auth.uid() = user_id`.
- **Acceptance Test:**
  - Given pengguna mengklik `Buka Dashboard →` dari ekstensi atau memanggil rute `/api/ai/*` tanpa API key cloud,
  - When `extension-bridge.ts` melakukan handshake atau API route dijalankan,
  - Then data sesi keyword/PDP termuat ke Web App tanpa login wajib, dan setiap endpoint `/api/ai/*` mengembalikan keluaran terstruktur deterministik (`NFR-06`) tanpa mengekspose kunci rahasia ke klien (`NFR-11`).

#### FR-39: In-Page Multi-Context Shadow-DOM Suite (SRP Shopee/Tokopedia + PDP Action Bar + Shop Research) (`v1.4.0`)
- **Deskripsi:** Chrome Extension menyediakan tiga antarmuka Shadow DOM (`attachShadow({ mode: 'open' })`, 0 inline handler CSP, gaya terpadu [DESIGN.md](DESIGN.md) Warm-Paper Editorial Ledger, dan tombol Sembunyikan satu klik): (1) **In-Page SRP Overlay (`#si-srp-market-host` + `#si-srp-floating-pill`)** pada Shopee (`fieldset.shopee-sort-bar`) dan Tokopedia PCRV4 (`[data-testid="result-header-wrapper"]` + `MutationObserver` re-anchor) lengkap dengan tombol hover ke-4 **`+ Riset Produk`** menuju folder project `si_seller_projects_v1`; (2) **In-Page PDP Action Bar (`#si-pdp-seller-bar`)** di dekat judul/harga PDP Shopee & Tokopedia dengan 3 tombol instan (`+ Tambahkan ke Riset Produk`, `Audit Deal & Ulasan`, `Bandingkan 4 Marketplace`); dan (3) **In-Page Shop Research Bar (`#si-shop-research-bar`)** pada halaman toko (`pageType: 'SHOP'`) Shopee & Tokopedia dengan aksi **`Analisa Toko Ini & Kirim ke Dashboard`** ke `si_shop_research_v1` (jeda sopan `800–1200 ms`, berhenti seketika saat CAPTCHA `ADR-08`).
- **Acceptance Test:**
  - Given pengguna membuka halaman SRP, PDP, atau Toko pada Shopee maupun Tokopedia,
  - When Shadow DOM overlay terpasang dan pengguna mengklik `+ Riset Produk` atau `Analisa Toko Ini & Kirim ke Dashboard`,
  - Then data terstruktur tersimpan ke `si_seller_projects_v1` atau `si_shop_research_v1` dan dapat ditarik oleh Web App Command Center melalui `service-worker.js` tanpa memodifikasi gaya CSS halaman host (`NFR-09`).

#### FR-40: Unified Web App Command Center (`AppShell` Sidebar), Project/Shop Stores & 4 Kapabilitas AI Terpadu (`v1.4.0`)
- **Deskripsi:** Web App (`web/` @ port `3001`) mengusung sistem visual [DESIGN.md](DESIGN.md) (`#F4F4F2`, `#FFFFFF`, `1px #E6E6E0`, 1 kartu fokus vermilion `#D44318`, arsir diagonal `45deg`, `Plus Jakarta Sans` weight `400` `tabular-nums` untuk angka metrik besar) dengan `AppShell` Sidebar Kiri (`Dashboard` `/`, kelompok **RISET PENJUAL**: `Riset Produk` `/riset-produk`, `Riset Pasar` `/riset-pasar` berbagi komponen dengan `/seller/market-research`, `Riset Toko` `/riset-toko`; kelompok **INTELIJEN PEMBELI**: `Audit & Bandingkan` `/assistant`; kelompok **AI & KONFIGURASI**: `Insight AI` `/insight-ai`, `Kelola API` `/settings/api`), Global Copilot Drawer (`Tanya AI`), serta 4 kapabilitas AI server-side (`POST /api/ai/arbitrage-finder`, perluasan `POST /api/ai/review-auditor` dengan 5 USP + Judul SEO + Saran Kemasan/Spek, `ProfitRoasModal` deterministik, dan `POST /api/ai/copilot-chat` 5 konteks layar) serta diagnostik 4 API (`GET/POST /api/settings/diagnostics`, 0 plaintext key di klien `NFR-11`).
- **Acceptance Test:**
  - Given pengguna membuka Web App Command Center pada port `3001` dalam Mode Tamu lokal,
  - When pengguna menavigasi seluruh 7 menu Sidebar, membuka Kalkulator HPP/ROAS, menjalankan Arbitrase/Weakness-to-Listing/Copilot, atau menguji koneksi di `/settings/api`,
  - Then seluruh fitur beroperasi dengan fallback deterministik (`NFR-06`), kompatibel dengan tautan `/seller/market-research` & `/seller/competitor-lab`, dan tidak mengekspose rahasia API ke klien (`NFR-11`).

#### FR-41: 4-Marketplace In-Page Shadow-DOM Parity (Lazada & Blibli) & Guard Ekstraksi Empiris (`v1.5.0`)
- **Deskripsi:** Ekstensi menyediakan paritas penuh in-page Shadow DOM (`#si-srp-market-host`, `#si-srp-floating-pill`, `#si-pdp-seller-bar`, `#si-shop-research-bar`) pada **Shopee**, **Tokopedia**, **Lazada** (`/catalog*`, `/tag/*`, PDP `-i\d+-s\d+` / `/products/`, dan toko `/shop/<slug>`), serta **Blibli** (`/cari*`, PDP `/p/`, dan toko `/merchant/<slug>` / `/brand/<slug>`) menggunakan warna identitas [DESIGN.md](DESIGN.md) (`#0F146D` Lazada, `#0086CA` Blibli). Selektor SRP diverifikasi secara empiris dari snapshot offline `pencarian-Lazada.html` (`[data-qa-locator="product-item"]`, harga aktif `span.ooOxS`, sold `"29.8K sold"` -> `29800`, JSON-LD + rating star class, paginasi `ant-pagination-next`) dan `pencarian-blibli.html` (`#productContentDiv a.elf-product-card[href*="/p/"]`, filter iklan `b-ads` & `.store-ads`, harga `.els-product__fixed-price-label`, 2 span `.els-product__seller-name` untuk toko & lokasi, `.blu-rating` koma, `.blu-pagination`), penolakan `^data:image/` sebelum pembacaan atribut gambar, jeda paginasi sopan `800–1200 ms`, dan kepatuhan penuh penghentian CAPTCHA (`ADR-08`).
- **Acceptance Test:**
  - Given snapshot offline `pencarian-Lazada.html` (40 kartu) dan `pencarian-blibli.html` (36 kartu organik + 9 `b-ads` + 15 carousel),
  - When `SrpCollector.extractSrpCards()` dan modul Shadow DOM dijalankan serta `classifyPageType()` memeriksa URL toko/SRP/PDP keempat marketplace,
  - Then Lazada mengembalikan 40 kartu valid (`29.8K sold` = `29800`) dan Blibli mengembalikan 36 kartu organik bersih tanpa iklan atau carousel serta tanpa URL `data:image/`, sedangkan overlay Shadow DOM terpasang pada anchor halaman dan memancarkan strip delta historis 1-baris bila $\ge 2$ snapshot lokal tersedia.

#### FR-42: Deterministic Seller Product-Research Intelligence (`/riset-produk`) (`v1.5.0`)
- **Deskripsi:** Halaman `/riset-produk` menyediakan analisis kelayakan produk deterministik (`0` panggilan API wajib) yang menghitung Auto-Verdict (`GO` / `CAUTION` / `SKIP`) beserta skor alasan, matriks Unit-Economics (HPP editable inline, Margin Bersih Rp & %, Break-Even ROAS, estimasi laba bersih per bulan), Seller Risk Flags (`MONOPOLI_MALL`, `PERANG_HARGA`, `MARGIN_TIPIS`, `DATA_HPP_ESTIMASI`), rasio **Variant Demand vs Complaint Signal** dari ulasan bintang 4–5 vs bintang 1–2 (juga dikombinasikan dengan `/api/ai/review-auditor`), serta indikator **Cross-Market Price Spread** lintas 4 marketplace yang menyimpan hasil `Cek 4 MP` ke `crossMarketSpread`.
- **Acceptance Test:**
  - Given item pada proyek `/riset-produk` memiliki harga jual, daftar ulasan bintang 4–5/1–2, dan input HPP opsional,
  - When fungsi analitik deterministik dijalankan dan pengguna mengubah HPP inline atau menekan `Cek 4 MP`,
  - Then UI menampilkan lencana Auto-Verdict, flag risiko, Break-Even ROAS, sinyal permintaan vs komplain per varian, dan selisih harga lintas marketplace tanpa bergantung pada panggilan LLM eksternal.

#### FR-43: Multi-Session Historical Trend & Snapshot Diff (`/riset-pasar` & `/riset-toko`) (`v1.5.0`)
- **Deskripsi:** Ekstensi menyimpan snapshot historis deterministik lokal di `chrome.storage.local` melalui UMD-Lite store `si_keyword_history_v1` dan `si_shop_history_v1` (retensi maksimal 20 snapshot per kunci, maksimal 30 `topItems` per snapshot, deduplikasi interval 5 menit yang dapat di-override via `forceSnapshot: true` atau `capturedAt` eksplisit). Data tersinkronisasi dua arah melalui `service-worker.js` (`GET_KEYWORD_HISTORY`, `UPSERT_KEYWORD_HISTORY`, `GET_SHOP_HISTORY`, `UPSERT_SHOP_HISTORY`) dan `extension-bridge.ts` ke `localStorage` Mode Tamu serta menyelesaikan deep-link Extension->Web (`?session=` / `?sessionId=`, `?project=`, `?shop=`). Komponen `HistoricalTrendDiffPanel` menampilkan 4 Delta Cards, grafik tren dual-axis Recharts, dan tabel Snapshot Diff Top 20 (`▲`, `▼`, `BARU`, `Rising Stars`), atau *empty state* bersih sesuai `DESIGN.md` ketika snapshot `< 2`.
- **Acceptance Test:**
  - Given pengguna atau suite pengujian merekam $\ge 2$ snapshot untuk kata kunci atau toko yang sama (atau hanya `1` snapshot),
  - When panel tren historis dibuka pada `/riset-pasar`, `/riset-toko`, atau `#si-srp-market-host`,
  - Then kondisi $\ge 2$ snapshot menampilkan delta KPI, grafik Recharts dua sumbu, dan diff peringkat produk (`▲`/`▼`/`BARU`), sedangkan kondisi `< 2` snapshot menampilkan *empty state* terstruktur tanpa merender container Recharts.

#### FR-44: Panen Katalog Toko Penuh (`SHOP`) Shopee & Tokopedia serta Filter Stok Habis (`v1.6.0`)
- **Deskripsi:** Memperbaiki `pdp-url-classifier.js` agar sub-tab toko Tokopedia (`/<slug>/product`, `/<slug>/product/page/<n>`, `/review`, `/info`, `/feed`) diklasifikasikan sebagai `SHOP` (`shopSlug: segments[0]`, `isPdp: false`) dan memperluas `shop-research-bar.js` + `shop-research-store.js` agar membaca total produk profil toko (mis. Shopee `produk: 140`), mengaktifkan tab **Semua Produk** / `Produk`, memanen katalog utuh hingga 250 SKU melalui *incremental scroll* + *auto-pagination* (`800–1200 ms`, persistensi `si_active_shop_job_v1`), mendeteksi label stok habis (`.shop-sold-out-items-view .shop-collection-view__item` pada Shopee dan teks `Habis`/`Terjual Habis`/`Stok Habis`), serta menampilkan kontrol **`X dari Y Produk dianalisis`**, **`Mengumpulkan... klik untuk berhenti`** (menghapus job seketika), **`+ Muat lebih banyak`** (hilang saat 100% lengkap), dan kotak centang **`Sertakan produk habis`** (default mati).
- **Acceptance Test:**
  - Given pengguna membuka `Contoh-Toko-Shopee.html` (`produk: 140`) atau `contoh-toko-tokopedia.html` (`/yythome/product`),
  - When ekstensi memasang `#si-shop-research-bar` dan mengekstrak kartu aktif serta item `.shop-sold-out-items-view .shop-collection-view__item`,
  - Then halaman `/yythome/product` terklasifikasi `SHOP` dengan `shopSlug === 'yythome'`, item highlight non-OOS di luar `.shop-sold-out-items-view` tidak ikut tercampur, dan klik batal menghapus `si_active_shop_job_v1`.

#### FR-45: Stabilisasi Panen `Riset 200++` Lintas Halaman & SPA di SRP (`v1.6.0`)
- **Deskripsi:** Menyimpan state panen aktif `si_active_srp_job_v1` (`chrome.storage.local`) dan `si_active_srp_harvest_v1` (`sessionStorage`) secara kontinu sepanjang sesi dengan verifikasi ketat kecocokan `(marketplace, normalizedKeyword)` agar tidak terbawa ke pencarian lain. Sebelum memicu klik *Next Page*, `srp-collector.js` menjalankan penyapuan *incremental scroll* sampai dasar halaman (`reachedBottom`) agar seluruh kartu *virtualized* Shopee (hingga 60 kartu/halaman) & Tokopedia ter-render penuh, menunggu kesiapan halaman berikutnya melalui `MutationObserver` + polling (maks `8000 ms`, ditambah jeda sopan `800–1200 ms`), menjaga state `srp-inpage-overlay.js` tetap utuh saat URL `?page=` berpindah untuk kata kunci yang sama, serta menyediakan tombol hentikan aktif **`Mengumpulkan... klik untuk berhenti`** (`ADR-08` tetap aktif).
- **Acceptance Test:**
  - Given pengguna menekan `+ Muat lebih banyak (+200)` pada SRP Shopee atau Tokopedia dan berpindah ke `?page=2`,
  - When viewport disapu hingga dasar halaman, mutasi DOM halaman berikutnya ditunggu, atau tombol hentikan ditekan,
  - Then overlay tidak mereset status panen saat kata kunci tetap sama, job hanya dipulihkan untuk `(marketplace, normalizedKeyword)` yang cocok, dan tombol hentikan segera menghapus kedua penyimpanan job aktif.

#### FR-46: Intelijen Toko Lanjutan — Out-of-Stock Sniper, Cross-Platform Store Mirroring & Pareto 80/20 Health Score (`v1.6.0`)
- **Deskripsi:** Web Command Center `/riset-toko` dan `market-analytics.ts` menyediakan tiga fitur analitik toko: (1) **Out-of-Stock Opportunity Sniper** (`extractOutOfStockOpportunities`) yang menghitung estimasi omzet terlewat/bulan dari SKU habis kompetitor dan urgensi (`TINGGI`/`SEDANG`/`RENDAH`) dengan aksi 1-klik `+ Simpan ke Riset Produk` & `Cek Harga 4 Marketplace`; (2) **Cross-Platform Store Mirroring** (`matchLocalCrossPlatformStores` 0-API + endpoint server `POST /api/ai/store-mirror` memakai **Exa API** + **Gemini 2.5 Flash** dan fallback deterministik `NFR-06`) untuk memetakan kehadiran toko di 4 marketplace, selisih harga %, dan *Catalog Gap*; (3) **Pareto 80/20 & Catalog Health Score** (`analyzeStoreParetoAndHealth`) yang menghitung `paretoTop1Pct`, `paretoTop3Pct`, `paretoTop5Pct`, skor kesehatan 0–100 (4 faktor), status `HIGH_DEPENDENCY` ("Rentan / High Dependency - Terjebak 80/20") saat Top-3 > 75%, serta lencana `Health Score: XX/100 · Top-3: YY%` pada `#si-shop-research-bar`.
- **Acceptance Test:**
  - Given snapshot toko memuat SKU `isOutOfStock: true`, toko pembanding lintas marketplace, dan kontribusi omzet Top-3 > 75%,
  - When `/riset-toko` memuat analitik deterministik atau memanggil `POST /api/ai/store-mirror` tanpa API key (fallback offline `NFR-06`),
  - Then UI menampilkan daftar OOS Sniper beserta tombol aksi project, status `HIGH_DEPENDENCY` dengan sorotan vermilion `#D44318`, serta hasil mirror 4 marketplace tanpa membocorkan rahasia server ke klien (`NFR-11`).

#### FR-47: Persistensi Cloud Supabase Penuh, Google OAuth & Sinkronisasi Sesi Dua Arah Web ↔ Ekstensi (`v1.7.0`)
- **Deskripsi:** Memperluas penyimpanan cloud Supabase PostgreSQL via migrasi idempoten `002_seller_keyword_sessions.sql` (`public.keyword_sessions`) dan `003_seller_projects_shops_history.sql` (`public.seller_projects`, `public.shop_research_snapshots`, `public.market_history_snapshots`) dengan Row Level Security (`auth.uid() = user_id` pada `SELECT`, `INSERT`, `UPDATE`, `DELETE`) dan trigger `updated_at`. Alur autentikasi mendukung **Google OAuth** (`/login` bergaya `DESIGN.md`, `/auth/callback` tervalidasi anti-*open redirect* + upsert profil `public.users`), indikator status akun & sinkronisasi di `AppShell.tsx` (`Mode Tamu (Lokal)` + `Masuk Google` vs avatar/email Google + `Cloud Tersinkron`/`Menyinkronkan…` + `Keluar`), sinkronisasi sesi Web ↔ Extension (`SYNC_AUTH_SESSION` & `CLEAR_AUTH_SESSION`), serta mesin **Pull-Merge-Upsert** berbasis timestamp terbaru dengan aturan **Anti-Polusi Data Contoh** (*seed* `source === 'sample'` / `kw_sample_*` / `sh_sample_*` dilarang ikut ter-upsert ke Supabase saat login pertama).
- **Acceptance Test:**
  - Given pengguna Mode Tamu hanya memiliki data *seed* contoh di `localStorage` lalu masuk via Google OAuth, atau memiliki 1 project nyata hasil panen dengan `updatedAt` lebih baru daripada cloud,
  - When `pullAndMergeCloudWorkspace()` dijalankan saat login dan callback memvalidasi parameter `next`,
  - Then callback menolak URL eksternal (`https://evil.com`, `//evil.com`), data contoh tidak diunggah ke Supabase (`0` upsert contoh), versi data nyata dengan timestamp terbaru dipertahankan & disinkronkan dua arah, dan penghapusan sesi/project/toko terpantul ke cloud secara non-blocking (`NFR-15`).

#### FR-48: Direct Extension ↔ Supabase Dynamic Cloud Engine, PDP Audit & Watchlist Sync, Zero Sample Data on Auth & UI Polish (`v1.8.0`)
- **Deskripsi:** Menambahkan klien Supabase native berpola UMD-Lite di ekstensi (`extension/shared/supabase-cloud-client.js`, nol dependensi NPM eksternal, hanya memakai `SUPABASE_URL` & `SUPABASE_ANON_KEY` publik sesuai `NFR-11`) dengan *auto-refresh JWT* (`/auth/v1/token?grant_type=refresh_token`), operasi PostgREST langsung untuk 7 domain (`keyword_sessions`, `seller_projects`, `shop_research_snapshots`, `market_history_snapshots`, `pdp_audit_snapshots`, serta `products`/`price_history`/`watchlists`), antrean *offline retry* `si_cloud_sync_queue_v1` via `chrome.alarms`, dan *initial sync* otomatis saat `SYNC_AUTH_SESSION` tiba dari Web App. Memperluas database via migrasi `004_extension_pdp_audits_and_watchlist.sql` (`public.pdp_audit_snapshots` dengan RLS `(SELECT auth.uid()) = user_id` + 2 indeks FK), menambahkan kartu status akun Google + tombol sinkronisasi di Chrome Side Panel (`sidepanel.html` / `sidepanel.js`), membersihkan total data contoh (`source === 'sample'`, `kw_sample_*`, `sh_sample_*`) saat `authUser != null`, serta merapikan ergonomika `DESIGN.md` pada `AppShell.tsx`, *sticky table headers* di `MarketResearchWorkspace.tsx`, *handshake* `/login?source=extension&extId=...`, dan *empty states* terarah.
- **Acceptance Test:**
  - Given token JWT ekstensi mendekati kedaluwarsa (`expiresAt < now + 60s`), jaringan gagal sementara, atau pengguna login Google dengan tabel akun Supabase yang masih kosong,
  - When ekstensi melakukan mutasi via `SupabaseCloudClient` / `service-worker.js` atau `WorkspaceContext` memuat sesi `authUser != null`,
  - Then ekstensi melakukan refresh token otomatis, mengantrekan dan mengirim ulang mutasi gagal lewat `si_cloud_sync_queue_v1`, menyinkronkan data nyata saat `SYNC_AUTH_SESSION`, dan Web App menampilkan `0` item contoh (`empty state` terarah).

#### FR-49: Unified Light Editorial Bento UI, Layperson Indonesian Microcopy, Universal Pagination & Buyer Watchlist/Price History Removal (`v1.9.0`)
- **Deskripsi:** Menyeragamkan seluruh antarmuka Web Command Center (`web/`) dan Chrome Extension (`extension/`) ke sistem **Clean Light Editorial Bento Ledger** mengacu pada `DESIGN.md` v1.9.0: (1) Menghapus seluruh kartu utama berlatar full-blok oranye (`#D44318 -> #C73B12` dengan teks putih) serta gradien penuh hijau `#00AA5B`, menggantinya menjadi kartu putih `#FFFFFF` (`border: 1px solid #E6E6E0`, `border-radius: 18px`) dengan teks karbon `#1A1918`, subteks `#52524C`, dan aksen Vermilion `#D44318`/`#E85324` terukur hanya pada *Semi-Donut Gauge 180°*, batang progres arsir diagonal 45°, grafik tren halus, garis aksen kiri `3px`, dan indikator status; (2) Menambahkan judul dan 1 baris penjelasan bahasa Indonesia sehari-hari pada setiap metrik (dengan 0 em-dash `—` pada string UI) serta *progressive disclosure* untuk kontrol teknis; (3) Menyediakan komponen paginasi standar `<LedgerPagination />` (`< Sebelumnya`, `1 2 3 ... N`, `Berikutnya >`, `Menampilkan X-Y dari Z item`, opsi `10 / 25 / 50`, auto-reset ke halaman `1` saat filter/pencarian berubah) di seluruh tabel/daftar Web serta paginasi ringkas `< 1 2 3 >` di Side Panel dan SRP In-Page Overlay; (4) Menghapus total UI, tab, tombol, `price-history-store.js`, key lokal `si_local_watchlist_v1` & `si_price_history_v1`, alarm/handler Watchlist & Price History di Ekstensi, serta rute `/watchlist` di Web App, dan memfokuskan Mode Pembeli pada 3 pilar: Kelayakan Beli (`LAYAK BELI`/`PERLU CEK`/`TUNDA`), Perbandingan Harga 4 Marketplace, dan Ringkasan Ulasan & Garansi.
- **Acceptance Test:**
  - Given seluruh halaman Web (`/` s/d `/insight-ai`), Side Panel, Shadow DOM overlay, dan daftar/tabel `> 10` baris,
  - When pengguna membuka halaman atau berpindah ke halaman `2` lalu mengubah filter/kata kunci,
  - Then tidak ada kartu utama full-blok oranye ataupun gradien hijau `#00AA5B`, halaman tabel kembali otomatis ke `1` dengan kontrol paginasi akurat, fitur Watchlist/Price History tidak tampil di UI maupun kode runtime aktif, dan Mode Pembeli menyajikan 3 pilar inti dengan bahasa awam.

#### FR-50: Upgraded 264px Collapsible Sidebar, Mandatory Project Picker, Smart HPP Price Warning, Exa Deep Search 4-MP Engine, Context-Aware Copilot Memory, Brand Colors & Real Complaint Map (`v1.10.0`)
- **Deskripsi:** Menyempurnakan kejelasan antarmuka, ketahanan React, akurasi pencarian lintas marketplace, dan kecerdasan AI pada `v1.10.0`: (1) Perbaikan hook deterministik `HistoricalTrendDiffPanel.tsx` (zero React Error #310) dan `minWidth={0}` Recharts; (2) Sidebar desktop `264px` (*collapsible*, 0 pemotongan teks `...`, dengan 1 baris penjelasan fungsi awam di bawah setiap menu) serta panduan alur kerja 3 langkah di Dashboard; (3) Komponen wajib `<AddToProjectModal />` (pilih folder yang ada beserta jumlah SKU atau buat folder baru) pada seluruh tombol `+ Riset Produk` / `+ Simpan ke Riset Produk` tanpa penyimpanan diam-diam, disertai perapian hierarki tombol di `/riset-produk`; (4) Kalkulator HPP cerdas dengan pencocokan median pasar sesuai produk (`findRelevantMarketMedian`), tombol cek harga 4 marketplace langsung, dan endpoint `POST /api/ai/margin-advisor` (`PERINGATAN: HARGA OVERPRICED`, `PERINGATAN: HARGA TERLALU RENDAH`, atau `HARGA KOMPETITIF & MARGIN SEHAT`); (5) Mesin **Exa Deep Search 4 Marketplace** (`web/src/lib/exa-marketplace-search.ts` patuh spesifikasi `Exa.txt`: `Authorization: Bearer`, paralel 4 domain via `includeDomains`, `type: "deep-lite"`/`"deep"` + failover `"auto"`, `contents: { highlights: true }`, `outputSchema` `<= 10` properti & `<= 2` level nesting, `0` field usang) dengan progres loading 3 tahap (`<MarketplaceSearchProgress />`) & grid Bento 4 kolom (`<FourMarketResultsGrid />`); (6) **Context-Aware Seller Copilot** (`web/src/lib/copilot-context-builder.ts` menyertakan Top 15 SKU, OOS, Pareto, mirroring, unit ekonomi) dengan memori percakapan persisten per entitas di `GlobalCopilotDrawer` + chip indikator konteks aktif; (7) Pewarnaan brand resmi 4 marketplace konsisten (Shopee `#EE4D2D`, Tokopedia `#00AA5B`, Lazada `#0F146D`, Blibli `#0086CA`) lintas Web & Ekstensi serta pembersihan total teks keluhan dummy diganti bukti keluhan nyata dari panen ekstensi maupun Exa + AI.
- **Acceptance Test:**
  - Given user berpindah jumlah snapshot `< 2` <-> `>= 2`, menekan tombol `+ Riset Produk`, menghitung HPP produk lintas kategori, memanggil pencarian 4 marketplace Exa, atau bertanya ke Copilot Penjual,
  - When aksi dieksekusi di Web App maupun Ekstensi,
  - Then tidak terjadi React Error #310, modal pemilihan project selalu muncul sebelum menyimpan, `marketMedianPrice` tidak tertukar kategori lain & menampilkan lencana peringatan harga yang akurat, Exa mematuhi batas skema `Exa.txt`, Copilot mengingat riwayat per entitas dengan Top 15 SKU, warna brand 4 marketplace konsisten, dan `0` keluhan hijab dummy hardcoded tampil di UI.

#### FR-51: Review Intelligence Database & Auto-Harvester (Shopee + TikTok Shop/Tokopedia), Production-Ready Media Persistence, 4-MP Product Photos, Dedicated Trend Tab, Floating Bento Shell & Review Audit Studio (`v1.11.0`)
- **Deskripsi:** Menyediakan infrastruktur persisten untuk suara pembeli dan media produk serta merombak tata letak antarmuka dashboard dan studio audit ulasan pada `v1.11.0`: (1) Migrasi `005_review_intelligence_and_media_persistence.sql` (`public.review_intelligence` ber-RLS `(SELECT auth.uid()) = user_id`, kolom `stored_image_url` di 4 tabel riset, dan Storage bucket `product-images` dengan policy pemilik folder); (2) Endpoint server-side `POST /api/media/persist-image` dengan validasi SSRF ketat (`media-guard.ts`: `https:` saja, tolak IP privat/loopback/link-local/DNS privat & setiap hop redirect, MIME `image/*`, maks `2 MB`, deduplikasi SHA-256) beserta komponen `<ProductThumbnail />` yang bebas ikon gambar rusak; (3) Auto-harvester ulasan bintang 1–5 pasif di Ekstensi (`pdp-action-bar.js`, `shop-research-bar.js`, `tokopedia-adapter.js`, `pdp-url-classifier.js`, `manifest.json`) mencakup **Shopee** dan **TikTok Shop / Shop|Tokopedia** (`ADR-08` & `ADR-02`) serta auto-save ulasan + AI summary ke `public.review_intelligence` (dan cache lokal Mode Tamu `si_review_intelligence_v1`, `NFR-15`); (4) Ekstraksi & tampilan foto produk pada hasil 4 marketplace (`exa-marketplace-search.ts`, `<FourMarketResultsGrid />`, serta propagasi ke `<AddToProjectModal />`); (5) **Floating Editorial Bento Shell** (`AppShell.tsx` & `globals.css`), sub-tab anti-scroll pada `/riset-pasar` & `/riset-toko`, halaman khusus **`/tren-historis`**, serta komponen **`<ReviewAuditStudio />`** pada `/seller/competitor-lab` dan `/riset-toko`.
- **Acceptance Test:**
  - Given user menyimpan produk dengan ulasan & URL foto ke project, memanen toko/PDP di Shopee atau TikTok Shop/Tokopedia, atau mengirim URL SSRF ke `/api/media/persist-image`,
  - When pipeline penyimpanan media, auto-summary AI, dan rendering dashboard dijalankan,
  - Then URL berbahaya (`127.0.0.1`, `169.254.169.254`, `file://`, atau redirect privat) ditolak `400`, gambar sah diunggah terdeduplikasi ke `product-images`, `review_intelligence` menyimpan distribusi bintang 1–5 + AI summary tanpa mengganggu Mode Tamu (`NFR-15`), hasil 4-MP menampilkan foto produk, halaman utama bebas scroll panjang berkat sub-tab & `/tren-historis`, dan `<ReviewAuditStudio />` menampilkan audit ulasan nyata berpaginasi.

#### FR-52: Tahap 1 Single-Server Deployment Readiness, Layperson Market Opportunity Diagnostics, Interactive SEO Title & P25-Median Pricing Builder, dan Head-to-Head Entity Comparison VS (`v1.12.0`)
- **Deskripsi:** Menyiapkan kesiapan deploy satu server penuh tanpa ketergantungan server Express port `3000` serta menyederhanakan bacaan riset bagi pengguna awam pada `v1.12.0`: (1) Pengisian konfigurasi Supabase Web App, fallback unggah bucket `product-images` terautentikasi per user (`${user.id}/${scope}/${sha256}.${ext}`, `upsert: true`) saat `SUPABASE_SERVICE_ROLE_KEY` kosong, rute same-origin Next.js `/api/gear` & `/api/tryon/*`, URL Web App dinamis di ekstensi (`si_web_app_base_url_v1`), serta migrasi `006_rls_initplan_optimization.sql`; (2) Peningkatan chart & kartu diagnostik pasar di `srp-inpage-overlay.js` dan `MarketResearchWorkspace.tsx` (`DESIGN.md`) dengan gauge semi-lingkaran `0–100`, 4 zona skala, 1 kalimat kesimpulan awam, 4 kartu diagnostik ramah awam (Besar Pasar, Tingkat Monopoli, Peluang Toko Baru, Sebaran Harga Laku) beserta patokan praktis & bar mini, accordion panduan, 6 KPI strip, serta label nilai nominal di atas tiap batang; (3) Modal interaktif **`<TitleGeneratorModal />`** (*"Pengaturan Generate Judul"*) beserta `web/src/lib/title-builder.ts` & `POST /api/ai/title-builder` (preview `HASIL GENERATE JUDUL`, tombol `Analisis dengan AI` & `Tulis dengan Gemini`, tabel `Daftar Kata Kunci` dengan `PAKAI`, `FREQ`, pill `UTAMA` posisi terdepan, penghitung `95 - 255`, `Kata Awalan`/`Kata Sisipan`/`Kata Akhiran`, serta rekomendasi harga P25 - Median); (4) Sub-tab **`Bandingkan 2 Toko (VS)`** di `/riset-toko` dan komponen **`<EntityComparisonVsPanel />`** untuk duel 2 toko maupun 2 kata kunci dengan kartu duel `VS` dan matriks 7 baris adil.

#### FR-53: Public Landing Page (`/`), Pemisahan Rute Executive Dashboard (`/dashboard`), Halaman Kebijakan Privasi (`/privacy`), Tactile Motion System & Paket Free vs Pro (`v1.13.0`)
- **Deskripsi:** Menyiapkan 1 deployment Vercel yang melayani publik, workspace, kepatuhan Chrome Web Store, dan sistem gerak editorial ringan: (1) Memindahkan Executive Dashboard ke `/dashboard` (`web/src/app/dashboard/page.tsx`) dengan Greeting & Quick-Action Strip (status Ekstensi + Cloud, 3 aksi cepat, panduan alur lipat), 4 kartu KPI beranimasi dengan kartu fokus `border-l-[3px] border-l-[#D44318]`, dan menyembunyikan navigasi workspace di `AppShell.tsx` pada rute publik `/` & `/privacy`, serta mengarahkan default redirect autentikasi dan tautan dashboard ekstensi ke `/dashboard`; (2) Membangun Tactile Motion System zero-dependency (`EditorialMotion.tsx`: `<EditorialReveal />`, `<AnimatedMetricNumber />`, `<AnimatedOpportunityArc />`) yang menghormati `prefers-reduced-motion: reduce`; (3) Membangun Landing Page publik `/` bergaya `DESIGN.md` dengan ritme Bento asimetris (`7:5` Hero + `<HeroInteractiveSandbox />` 3 skenario & sakelar Mode Penjual/Pembeli, `4:8` Cara Kerja 3 Langkah Interaktif, `7:5` Kapabilitas Nyata Penjual vs Pembeli, Paket Gratis vs Pro Preview, FAQ, Footer) serta Kebijakan Privasi `/privacy` dengan 0 kartu full-oranye dan 0 em-dash; (4) Menyiapkan migrasi `007_subscriptions_and_payments.sql`, endpoint pembayaran Midtrans Snap Sandbox (`/api/payments/*`), dan `export const maxDuration = 60;` di seluruh rute API AI.

#### FR-54: Halaman Detail Produk Terpadu (`/riset-produk/detail`) dengan Kalkulator HPP + Evaluasi AI & Panel Catatan Keluhan Ulasan Nyata di Riset Produk (`v1.14.0`)
- **Deskripsi:** Menghadirkan pengalaman bedah produk end-to-end langsung dari folder Riset Produk bergaya `DESIGN.md` (0 kartu full-oranye, 0 em-dash): (1) Menambahkan rute statis aman `/riset-produk/detail?project=<id>&product=<encodedId>&tab=<hpp|reviews|compare>` (bebas error `%2F` pada `product.id` berbentuk URL penuh) yang menampilkan Hero Produk, catatan pemasok auto-save, 4 KPI teranimasi, dan 3 tab terfokus: **HPP, Profit & Evaluasi AI** (`<ProductHppAiPanel />` + preset 4 marketplace + Stacked Cost Breakdown Bar + Simpan HPP ke Project + `POST /api/ai/margin-advisor`), **Ulasan Nyata & Audit AI** (`<ReviewAuditStudio entityType="product" />` + peta 5 aspek + sinyal varian + daftar ulasan berpaginasi), serta **Banding 4 Marketplace & Judul SEO** (`<FourMarketResultsGrid />` + `<TitleGeneratorModal />`); (2) Menambahkan helper `matchProductReviewIntelligence()` dan `collectProjectFolderReviews()` di `review-intelligence-store.ts` agar ulasan dari `public.review_intelligence` (Supabase + ekstensi) dan ulasan SKU lokal selalu tergabung dan terdeduplikasi; (3) Menambahkan sub-tab **`Catatan Keluhan & Ulasan Nyata`** langsung di `/riset-produk` beserta KPI interaktif, ringkasan 5 aspek keluhan folder, filter bintang/produk, serta badge ulasan & tombol `Buka Detail Produk` pada tiap kartu SKU.

#### FR-55: SRP `+ Riset Produk` Auto-Review Enrichment 3 Lapis & Sequential Brief Active Window Review Queue (`CR-20261214-srp-review-queue`)
- **Deskripsi:** Mengatasi ketiadaan teks ulasan & varian saat pengguna menyimpan produk dari halaman pencarian (SRP) melalui arsitektur 3 lapis: (1) **Lapis 1 (Silent Background Enrichment):** Produk tersimpan instan dengan `reviewHarvestStatus: 'pending'`, lalu memanggil `POST /api/ai/review-auditor` (`autoFetchReviews: true`) secara non-blocking (resolusi origin dinamis dari `chrome.storage.local` tanpa literal `localhost` baru) untuk mengisi keluhan publik terindeks ke `public.review_intelligence` dan menandai status `'exa_enriched'`; (2) **Lapis 2 (Sequential Brief Active Window Queue — `ADR-04` + `ADR-08`):** Modul UMD-Lite `extension/shared/review-harvest-queue.js` + `service-worker.js` mengelola antrean persisten (`si_review_harvest_queue_v1`), cache 24 jam (`si_review_cache_v1`), eksekusi ketat 1 tab aktif per waktu dengan penyimpanan & pemulihan fokus `originTabId` + penutupan tab di blok `finally`, panen multi-bintang Shopee (`Semua -> 1 bintang -> 2 bintang -> Semua`) dan ekstraksi ulasan Tokopedia/Lazada/Blibli, jeda acak sopan `1.500-2.500 ms`, sinkronisasi `review_intelligence` via `supabase-cloud-client.js`, serta penghentian seketika berstatus `BLOCKED` bila terdeteksi CAPTCHA; disertai toggle opsional `Auto-panen ulasan saat simpan` (default nonaktif) dan indikator progres `#si-srp-floating-pill`; (3) **Lapis 3 (`/riset-produk` Status & On-Demand/Batch Harvest):** Lencana `Ulasan: Siap (N ulasan)` vs `Ulasan: Belum dipanen`, tombol `Panen Ulasan Semua Produk` dengan bilah progres & tombol `Hentikan`, serta *on-demand harvest* otomatis saat menjalankan Audit Keluhan AI atau Generate Judul & 5 USP.

#### FR-56: Direct Marketplace PDP Review Harvest Button & Automatic Database Sync (`CR-20261214-pdp-direct-review-harvest`)
- **Deskripsi:** Menyediakan alur panen ulasan berbasis tab kerja pengguna (*User-Guided Direct Marketplace Harvest*) yang tahan *login wall* dan *lazy-load* marketplace: (1) Setiap kartu SKU di `/riset-produk` dan header `/riset-produk/detail` menampilkan tombol **`Ke Marketplace & Ambil Ulasan`** (atau **`Perbarui Ulasan di Marketplace`** jika sudah siap) yang mengirim `OPEN_PDP_AND_HARVEST_REVIEWS` ke `service-worker.js` (dengan fallback URL hash `#si_harvest_review=1&projectId=...&productId=...` saat `extId` belum terpasang); (2) `service-worker.js` menyimpan *intent* `si_pending_pdp_harvest_v1` (TTL 15 menit) dan membuka tab PDP secara langsung (`active: true`, non-ephemeral, tidak ditutup paksa); (3) `#si-pdp-seller-bar` (`extension/content/pdp-action-bar.js`) otomatis mendeteksi *intent* / hash, melakukan *Progressive Deep Scroll* hingga `4.500 ms`, memanen ulasan lintas bintang (`harvestMultiStarReviews` / `extractReviews`), menampilkan panduan ramah + tombol manual **`Panen Ulasan Sekarang`** bila terdeteksi *login wall*/CAPTCHA (`ADR-08`), serta menampilkan banner sukses + tombol **`← Kembali ke Riset Produk`** (`FOCUS_OR_OPEN_DASHBOARD_RISET_PRODUK`); (4) `SellerProjectStore.extractCanonicalProductKey()` & `attachHarvestedReviewsToProject()` mencocokkan ID Shopee (`-i.<shopId>.<itemId>` $\equiv$ `/product/<shopId>/<itemId>`) dan URL marketplace lain lalu menyinkronkan dual-layer via `SYNC_HARVESTED_PDP_REVIEWS` ke `public.review_intelligence` & `public.seller_projects`, sementara `WorkspaceContext.tsx` otomatis menyegarkan data pada `window.focus` / `visibilitychange`.

#### FR-57: Midtrans Snap Sandbox Subscription, Active Local Status Verification & `/pricing` Flow (`CR-20261214-midtrans-sandbox`)
- **Deskripsi:** Melengkapi integrasi pembayaran **Midtrans Snap Sandbox** (Free Rp 0 vs Pro Rp 49.000/bulan) agar dapat diuji end-to-end di `http://localhost:3001` tanpa *tunneling* (`ngrok`) maupun backend terpisah: (1) Migrasi idempoten `008_midtrans_sandbox_verify_and_guest.sql` menambahkan kolom `last_order_id` + status `'cancelled'` pada `public.user_subscriptions`, serta mendukung transaksi uji coba Mode Tamu (`user_id` nullable `ON DELETE SET NULL`, `gross_amount bigint`) dengan RLS ketat `(SELECT auth.uid()) = user_id`; (2) Modul server-only `web/src/lib/server/midtrans.ts` menyediakan `createMidtransSnapTransaction`, `getMidtransTransactionStatus` (`GET https://api.sandbox.midtrans.com/v2/{orderId}/status`), dan `verifyMidtransSignature` (SHA-512 + `timingSafeEqual`) tanpa kebocoran `MIDTRANS_SERVER_KEY` ke klien (`NFR-11`); (3) 4 rute API (`/api/payments/subscription`, `/api/payments/create-checkout`, `/api/payments/verify-status`, `/api/payments/webhook`) mengaktifkan paket `pro` (30 hari) baik lewat callback `onSuccess`/`onPending` -> `verify-status` di lokal maupun lewat webhook SHA-512 di produksi; (4) Halaman `/pricing` bergaya `DESIGN.md` memuat `snap.js` via `next/script`, membuka popup `window.snap.pay(snapToken, ...)`, menampilkan riwayat transaksi uji coba + tombol `Cek Status Pembayaran`, serta memperbarui lencana `FREE`/`PRO` di `WorkspaceContext` & `AppShell`.
- **Acceptance Test:**
  - Given user login Supabase saat `SUPABASE_SERVICE_ROLE_KEY` kosong, memanggil API same-origin Web, membuka overlay SRP Shopee, menyusun judul SEO di `<TitleGeneratorModal />`, atau membandingkan 2 toko (`VS`) di `/riset-toko`,
  - When alur upload gambar, pembacaan chart in-page, klik `UTAMA`/`PAKAI`/input judul, dan duel `VS` dijalankan,
  - Then gambar terunggah aman ke `${user.id}/${scope}/${sha256}.${ext}` (`upsert: true`), `getBackendApiUrl()` memakai same-origin `''`, overlay menjaga `#siOppScore` + 4 `.si-subcard` + label nilai di atas batang tanpa overflow/em-dash, kata `UTAMA` langsung menempati posisi terdepan dengan penghitung `95 - 255` sinkron, dan panel `VS` menyorot pemenang per baris secara akurat.

## 5. Non-Functional Requirements

| ID | Parameter | Deskripsi Kebutuhan | Target Numerik | Harness Command Name |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-01** | DOM Extraction Latency | Durasi ekstraksi data produk dari DOM halaman marketplace target hingga objek siap diproses | <= 2000 ms | `node --test test/shopee-manifest.test.js` |
| **NFR-02** | End-to-End Pipeline Latency | Durasi pemrosesan lengkap dari pemicu pengguna hingga rekomendasi final tampil di UI | <= 15000 ms | `node --test test/native-search-protocol.test.js` |
| **NFR-03** | Side Panel Ready Time | Durasi pemuatan file HTML, stylesheet, dan inisialisasi script Side Panel saat ikon diklik | <= 1000 ms | `node test/verify-fixes.test.js` |
| **NFR-04** | Extension Package Size | Ukuran arsip total direktori ekstensi `extension/` tanpa artefak temporary/testing | <= 5.0 MB (5,242,880 B) | `du -sb extension \| awk '{print $1}'` |
| **NFR-05** | Error Resilience Isolation | Ketahanan sistem terhadap kegagalan parsial modul (0 crash aplikasi, status parsial tetap tampil) | 100% Graceful (0 Crash) | `node test/verify-fixes.test.js` |
| **NFR-06** | Rule-Based Fallback Guarantee | Ketersediaan fallback otomatis deterministik saat layanan LLM atau Exa API offline/429/404 | 100% Non-Empty UI | `node test/verify-fixes.test.js` |
| **NFR-07** | Network Retry & Exponential Backoff | Batas percobaan ulang pemanggilan API jaringan eksternal saat koneksi terputus/gagal | Maksimal 3 kali percobaan | `node --test test/exa-provider.test.js` |
| **NFR-08** | Offline Cache Availability | Aksesibilitas data analisis historis pada `chrome.storage.local` saat koneksi internet terputus | 100% Cache Read Success | `node test/verify-fixes.test.js` |
| **NFR-09** | Scoped Multi-Page Shadow-DOM Overlay Policy | Seluruh injeksi UI in-page wajib terisolasi di dalam Shadow DOM (`attachShadow({ mode: 'open' })`), `0` inline event handler CSP, memiliki tombol Sembunyikan satu klik, dan `0` perubahan CSS host: maks 2 host pada SRP (`#si-srp-market-host`, `#si-srp-floating-pill`), maks 1 host ringkas pada PDP (`#si-pdp-seller-bar`), dan maks 1 host ringkas pada Shop (`#si-shop-research-bar`) | 0 Mutasi CSS Host / Maks 2 SRP, 1 PDP, 1 Shop | `node --test test/v1-4-unified-platform.test.js && node scripts/verify-chrome-e2e.js` |
| **NFR-10** | Explicit User Action Data Flow | Penjaminan transmisi data ke API backend hanya berlangsung atas interaksi eksplisit pengguna | 0 Transmisi Tanpa Aksi | `node --test test/native-search-protocol.test.js` |
| **NFR-11** | API Key Security Boundary | Pencegahan pengeksposan kunci API pihak ketiga secara plaintext dalam paket publik | 0 Plaintext Key di Public Pack | `node test/verify-fixes.test.js` |
| **NFR-12** | Transmission Protocol Encryption | Kewajiban enkripsi pada seluruh lalu lintas komunikasi eksternal menggunakan TLS 1.3 | 100% HTTPS / TLS 1.3 | `node --test test/exa-provider.test.js` |
| **NFR-13** | Crawling & ToS Safety | Larangan aktivitas mass crawling otomatis atau scraping tanpa batas yang melanggar ToS | 0 Mass Crawling Threads | `node --test test/native-search-protocol.test.js` |
| **NFR-14** | Defamation Risk Prevention | Penghapusan istilah vonis mutlak pencemaran nama baik ("scam", "palsu") pada UI | 0 Frasa Mutlak di UI | `node test/verify-fixes.test.js` |
| **NFR-15** | PII Privacy Compliance | Kepatuhan terhadap UU PDP tanpa pengumpulan data pribadi (kredensial, cookies sesi akun) | 0 PII Stored / Processed | `node test/verify-fixes.test.js` |
| **NFR-16** | Linguistic Ergonomy | Antarmuka pengguna menyajikan teks dan instruksi dalam Bahasa Indonesia baku | 100% Bahasa Indonesia Baku | `node test/verify-fixes.test.js` |
| **NFR-17** | Workflow Click Efficiency | Jumlah interaksi klik pengguna untuk menuntaskan siklus analisis hingga rekomendasi muncul | Maksimal 3 kali klik | `node test/verify-fixes.test.js` |
| **NFR-18** | Actionable Error Guidance | Kualitas pesan kesalahan dengan menyertakan solusi tindakan pemulihan pengguna | 100% Actionable Error Msg | `node test/verify-fixes.test.js` |
| **NFR-19** | Selector Isolation Maintainability | Pemisahan 100% selektor DOM ke dalam file konfigurasi adapter/manifest modular | 100% Isolated Selectors | `node --test test/shopee-manifest.test.js` |
| **NFR-20** | Plugin Architecture Compliance | Kepatuhan adapter baru terhadap interface `BaseSearchProvider` / `BaseAdapter` | 100% Interface Compliance | `node --test test/provider-registry.test.js` |
| **NFR-21** | LLM Token Cost Efficiency | Estimasi biaya komputasi inferensi LLM per analisis produk pengguna | <= Rp 500 / Analisis (<= $0.031) | `node test/verify-fixes.test.js` |
| **NFR-22** | Cache Retention & Hit Rate | Durasi masa simpan tembolok URL 24 jam dengan target efisiensi cache hit | TTL 24 Jam, Hit Rate >= 30% | `node test/verify-fixes.test.js` |
| **NFR-23** | Local Backend Dependency | Ekstensi harus dapat mendeteksi jika backend lokal (`http://localhost:3000`) tidak aktif/mati dan menampilkan pesan error yang ramah pengguna beserta panduan tindakan tanpa membuat UI Side Panel crash | 100% Graceful Detection (0 Crash) | `node --test backend/test/server.test.js` |

## 6. Architecture Decisions

### ADR-01: Migrasi Arsitektur Antarmuka ke Chrome Side Panel API (Bukan Popup Window)
- **Context:** Pada implementasi awal, ekstensi menggunakan antarmuka Popup window standar Chrome (lebar maksimal 600px). Popup otomatis tertutup dan seluruh state analisis musnah seketika pengguna mengeklik elemen di tab utama (misalnya saat membaca ulasan atau deskripsi produk).
- **Options Considered:**
  1. Mempertahankan Chrome Popup standar dengan penyimpanan state lokal sementara.
  2. Menginjeksi floating modal / iframe overlay langsung ke dalam DOM halaman marketplace.
  3. Mengadopsi Chrome Side Panel API resmi pada Manifest V3.
- **Decision:** Mengadopsi **Chrome Side Panel API** (`chrome.sidePanel`) sebagai kanvas antarmuka utama ekstensi.
- **Consequences:** Antarmuka berjalan persisten di sisi kanan peramban, memungkinkan interaksi dua arah antara ringkasan AI dan halaman marketplace aktif tanpa kehilangan state. Memerlukan izin `"sidePanel"` pada `manifest.json`.

### ADR-02: Penerapan Format Modul UMD-Lite (Bukan ECMAScript Module / ESM)
- **Context:** Chrome Extension Manifest V3 melarang deklarasi `"type": "module"` pada file `content_scripts` yang dideklarasikan secara statis di `manifest.json`. Content scripts diinjeksi ke dalam konteks global tab peramban.
- **Options Considered:**
  1. Menggunakan bundler eksternal (Webpack / Rollup / Vite) untuk mengkompilasi file sebelum dijalankan.
  2. Menggunakan dynamic `import()` di dalam content scripts.
  3. Menggunakan pola modular UMD-Lite (Universal Module Definition versi ringan) tanpa build step.
- **Decision:** Menerapkan pola **IIFE UMD-Lite** pada seluruh modul bersama (`extension/shared/` dan `extension/adapters/`) agar tidak terjadi tabrakan deklarasi global `const`/`class` ketika beberapa file dimuat bersamaan di Side Panel maupun `content_scripts`:
  ```javascript
  (function (root) {
    'use strict';
    // definisi modul
    if (typeof module !== 'undefined' && module.exports) { module.exports = { Component }; }
    const win = typeof window !== 'undefined' ? window : root;
    if (win) { win.Component = Component; }
  })(typeof globalThis !== 'undefined' ? globalThis : this);
  ```
- **Consequences:** Modul dapat dieksekusi secara native baik oleh lingkungan Node.js (untuk pengujian otomatis `node --test`) maupun oleh peramban tanpa memerlukan runtime bundling tambahan.

### ADR-03: Pola String Pattern untuk Parameter Antar Proses (Bukan Objek RegExp)
- **Context:** Komunikasi antar proses (IPC) di Chrome Extension menggunakan `chrome.runtime.sendMessage` dan `chrome.tabs.sendMessage`. Mekanisme serialisasi pesan Chrome mengimplementasikan Structured Clone Algorithm yang mengonversi objek `RegExp` menjadi objek kosong `{}` saat melintasi batas runtime.
- **Options Considered:**
  1. Mengirim objek RegExp langsung melalui message passing (mengakibatkan bug serialisasi `{}`).
  2. Mengirim string pattern regex dan mengonversinya kembali menjadi RegExp di sisi penerima via helper `toRegExp()`.
- **Decision:** Seluruh ekspresi pola penolakan (`rejectPattern`) dan pola pencocokan PDP (`pdpPattern`) pada manifest dikirimkan dalam bentuk **string pattern**, lalu dikompilasi secara dinamis menggunakan helper defensif:
  ```javascript
  function toRegExp(val) {
      if (val instanceof RegExp) return val;
      if (typeof val === 'string') {
          const cleaned = val.replace(/^\/|\/[gimsuy]*$/g, '');
          try { return new RegExp(cleaned); } catch(e) { return null; }
      }
      return null;
  }
  ```
- **Consequences:** Integritas penyaringan URL dan kartu produk di content script terjamin tanpa risiko kegagalan akibat serialisasi pesan kosong.

### ADR-04: Protokol Eksekusi Tab "Brief Active Window" (Bukan Background Silent Tab)
- **Context:** Aplikasi web marketplace modern (seperti Shopee React MFE) menghentikan hidrasi DOM dan pemuatan API katalog produk jika tab dibuka dalam kondisi tidak aktif (`active: false`), akibat optimalisasi penghematan memori Chromium dan IntersectionObserver.
- **Options Considered:**
  1. Membuka tab pencarian dengan `active: false` di latar belakang (hidrasi gagal / kartu produk tidak muncul).
  2. Melakukan direct HTTP fetch ke endpoint pencarian Shopee (dicegat Cloudflare / bot protection).
  3. Membuka tab sementara secara aktif (`active: true`), menunggu hidrasi DOM, mengekstrak data, dan menutup tab seketika di dalam blok `finally`.
- **Decision:** Mengimplementasikan protokol **Brief Active Window** yang diorkestrasi oleh Service Worker:
  1. Membuat tab pencarian dengan `active: true`.
  2. Menampilkan indikator progres di Side Panel.
  3. Menunggu hidrasi kartu produk via active polling di content script.
  4. Mengekstrak kandidat terhidrasi.
  5. Menutup tab secara deterministik di blok `finally`.
- **Consequences:** Ekstraksi data pencarian native berhasil 100% tanpa kendala lazy-load, dengan pengalaman interupsi pengguna diminimalkan di bawah 5 detik.

### ADR-05: Selektor Semantik `:has()` dan Strategi Ekstraksi Hibrida untuk Tailwind CSS
- **Context:** Shopee menyusun markup antarmuka menggunakan Tailwind CSS utility classes dengan hashing dinamis dan tanpa nama kelas semantik (seperti `.price` atau `.title`). Kartu produk iklan dan kartu skeleton berbaur dalam tag penampung yang sama.
- **Options Considered:**
  1. Mengandalkan nama kelas acak (misal `.NtG0vm` atau `.L6zW27`) yang rentan patah setiap rilis build Shopee.
  2. Menggunakan selektor pseudo-class `:has()` yang dikombinasikan dengan atribut semantik `aria-label`, selector link PDP `a[href*="-i."]`, dan ekstraksi regex pada `innerText`.
- **Decision:** Menerapkan strategi **Hybrid Extraction** dengan selektor utama:
  `[data-sqe="item"]:has(a[href*="-i."])`
  Judul diambil dari `aria-label` (membersihkan prefix `"Product card: "`), harga dan rating diekstrak via regex terhadap `innerText`, dan atribut `shopName` secara eksplisit ditetapkan bernilai `null` karena tidak tersedia pada kartu pencarian Shopee.
- **Consequences:** Ekstraksi kebal terhadap pembaruan kelas utilitas Tailwind dan kartu skeleton atau iklan non-PDP otomatis tereliminasi.

### ADR-06: NativeSearchProtocol Generik dan Arsitektur Manifest Deklaratif
- **Context:** Menambahkan dukungan pencarian untuk marketplace baru (seperti Tokopedia, Lazada, Blibli) rentan menciptakan duplikasi logika komunikasi tab dan manipulasi lifecycle browser jika ditulis berulang.
- **Options Considered:**
  1. Menulis script service worker dan parser terpisah untuk setiap marketplace.
  2. Membangun orchestrator protokol generik (`NativeSearchProtocol`) yang dikendalikan oleh file konfigurasi manifest deklaratif (`MarketplaceManifest`).
- **Decision:** Memisahkan mekanisme protokol dari konfigurasi platform:
  - Protokol generik mengelola validasi query, message passing ke service worker, timeout hidrasi, deteksi CAPTCHA, dan normalisasi.
  - Setiap marketplace didefinisikan dalam manifest deklaratif (`extension/manifest/marketplace-manifest/{id}.js`) yang memuat template URL, pola regex, selektor kartu, dan batasan hidrasi.
- **Consequences:** Penambahan marketplace baru hanya memerlukan pembuatan file manifest tanpa menyentuh logika inti runtime.

### ADR-07: Provider Registry dengan Hierarki Prioritas 1 sampai 5 (Standalone Four-API)
- **Context:** Ekstensi Chrome membutuhkan strategi penemuan lintas marketplace yang mandiri di peramban pengguna dengan prioritas cloud-first berlatensi rendah ($\le 15$ detik sesuai `NFR-02`) serta fallback berlapis saat layanan tertentu tidak tersedia atau kekurangan kuota.
- **Options Considered:**
  1. Menghubungkan langsung Side Panel ke satu penyedia pencarian atau server backend lokal.
  2. Mengimplementasikan registry terpusat (`ProviderRegistry`) dengan hierarki prioritas terstandarisasi 1 sampai 5 yang memadukan Exa (`auto`), Magpie (non-gated Scraping API), Native Tab, dan Scoped Fallback.
- **Decision:** Menetapkan arsitektur **Provider Registry** berbasis interface `BaseSearchProvider` (format UMD-Lite sesuai ADR-02) dengan 5 tingkatan prioritas:
  - **Prioritas 1 (`official-api`):** Official Marketplace Partner API (masa depan, terotentikasi resmi).
  - **Prioritas 2 (`exa-primary`):** `ExaProvider` — Primary Semantic Cross-Market Discovery (`POST https://api.exa.ai/search`, `type: "auto"`, partisi `includeDomains`, `contents: { highlights: true }`, `objective`).
  - **Prioritas 3 (`magpie-scraping-api`):** `MagpieProvider` — Pencarian pendamping & hydrator PDP non-gated 24/7 (Lazada `product-search`, Tokopedia `search/bulk`, Shopee `get_pc`) dengan hard polling cap $\le 8$ detik.
  - **Prioritas 4 (`native-assisted`):** Native-Assisted Browser Search (`ShopeeNativeProvider`, `TokopediaNativeProvider`, `LazadaNativeProvider`, `BlibliNativeProvider` via `NativeSearchProtocol` / Brief Active Window).
  - **Prioritas 5 (`google-shopping-serp` / `exa-fallback`):** Scoped Domain Fallback / SERP cadangan saat kuota kandidat per marketplace kurang dari 2 item.
- **Consequences:** Ekstensi selalu memprioritaskan sumber cloud tercepat yang tersedia (`isAvailable() === true`), menghindari endpoint yang memerlukan approval manual, dan tetap berfungsi pada kondisi kegagalan parsial.

### ADR-08: Kebijakan Non-Evasion dan Batas Etis Akses Endpoint Publik
- **Context:** Ekstensi dan backend pendamping beroperasi di ekosistem pengguna dan wajib mematuhi kebijakan Google Chrome Web Store, prinsip keamanan perangkat lunak, serta menghindari rekayasa balik kriptografi privat.
- **Options Considered:**
  1. Melakukan injeksi script untuk membobol proteksi anti-bot (CAPTCHA bypass) dan membongkar enkripsi/signature privat marketplace.
  2. Memisahkan secara tegas antara akses endpoint web publik tak-terenkripsi dengan rekayasa balik signature privat, serta menghentikan proses saat mendeteksi tantangan keamanan.
- **Decision:** Menerapkan kebijakan **No Evasion & Zero Private-Signature Reverse Engineering**:
  - Mengakses endpoint JSON/GraphQL publik (seperti `gql.tokopedia.com/graphql`, `lazada.co.id/catalog/?ajax=true`, dan `blibli.com/backend/search/products`) **tanpa** melakukan reverse engineering signature privat dan **tanpa** bypass CAPTCHA adalah **DIIZINKAN**.
  - Jika halaman atau endpoint mendeteksi tantangan keamanan (`.shopee-captcha`, `.geetest_holder`, HTTP 403/429 challenge), sistem wajib menghentikan proses pada provider tersebut, menetapkan status `BLOCKED`, dan mengalihkan pencarian ke provider prioritas berikutnya tanpa upaya bypass.
- **Consequences:** Menjaga kepatuhan etika dan teknis dengan menembak API web publik secara transparan tanpa membongkar enkripsi internal maupun menerobos anti-bot.

### ADR-09: Deep Enrichment & Smart Fallback untuk Mengatasi Data Sparsity pada Hasil Pencarian
- **Context:** Pada halaman hasil pencarian (*Search Result Page* / SRP), marketplace sering kali merender kartu produk tanpa nilai harga atau rating yang lengkap (*sparse data*). Hal ini menyebabkan kandidat produk relevan berstatus `EXACT` atau `EQUIVALENT` berisiko terbuang dari pipeline evaluasi deal score.
- **Options Considered:**
  1. Membuka tab PDP untuk seluruh kartu hasil pencarian secara paralel tanpa batasan.
  2. Mengabaikan seluruh kandidat tanpa harga dan hanya mengandalkan Exa fallback.
  3. Menerapkan strategi hibrida: Smart Fallback pada parser pencarian (ekstraksi JSON-LD di SRP) dan Deep Enrichment selektif via Service Worker untuk maksimal 3 kandidat relevan (`EXACT`/`EQUIVALENT`) secara sekuensial menggunakan tab tersembunyi (`active: false`).
- **Decision:** Memilih opsi 3. Service Worker memfilter kandidat yang memiliki `price === null` dan `matchType` bernilai `EXACT` atau `EQUIVALENT`, membatasi maksimal 3 kandidat per siklus pencarian, dan membuka tab `active: false` secara sekuensial. Tab diinjeksi skrip pembacaan Adapter PDP terkait, mengekstrak data harga dan rating, dan tab WAJIB segera ditutup di dalam blok `finally { chrome.tabs.remove() }`.
- **Consequences:** Mengeliminasi data sparsity tanpa membebani memori peramban pengguna dan tanpa mengganggu fokus navigasi aktif pengguna.

### ADR-10: In-House Resilient Scraping Engine — DEPRECATED / REMOVED (by CR-20261130)
> **Status:** **DEPRECATED / REMOVED (by CR-20261130).** Implementasi scraping engine, fallback browser, dan scraper marketplace lokal dihapus. Discovery cloud menggunakan Magpie sebagai prioritas pertama dan Exa Neural Search API sebagai fallback; ekstraksi halaman aktif tetap menggunakan NativeSearchProtocol di ekstensi.

### ADR-11: Ekstraksi Gambar Multi-Lapis (Multi-Layer Image Extraction & Enrichment)
- **Context:** Kartu produk alternatif di Side Panel membutuhkan visual gambar produk (`imageUrl`) agar pengguna dapat memverifikasi kesesuaian fisik secara instan. Hasil pencarian dari SRP sering kali menggunakan lazy-loading (`data-src`, `data-lazy-src`, `srcset`) atau placeholder 1x1 / data-URI kosong.
- **Decision:**
  - Manifest deklaratif menyertakan konfigurasi `fields.image` berisi selektor `img`, daftar atribut cadangan (`src`, `data-src`, `data-lazy-src`, `srcset`), dan `rejectPatterns` untuk menolak gambar dummy.
  - Parser generic mengekstrak URL gambar pertama yang valid dan terdefinisi dengan protokol `http://` atau `https://`.
  - Provider fallback (`ExaProvider`) mengekstrak properti `image` atau OpenGraph dari metadata hasil pencarian.
  - Mekanisme *Deep Enrichment* diperluas untuk memperkaya kandidat relevan (`EXACT`/`EQUIVALENT`) yang memiliki harga atau gambar kosong (`price === null || !imageUrl`).
- **Consequences:** Seluruh kandidat produk alternatif memiliki representasi visual yang reliabel tanpa mengorbankan performa browser.

### ADR-12: Pencarian Bertingkat Terstratifikasi Lintas Marketplace dan Query Expansion
- **Context:** Hasil pencarian produk alternatif kerap didominasi oleh satu marketplace tertentu atau gagal menemukan hasil di platform seperti Lazada/Blibli akibat perbedaan konvensi penamaan (misal: istilah ukuran kasur `160x200` vs `Queen` vs `No 2`, atau penamaan tipe laptop).
- **Decision:**
  - `QueryBuilder` menghasilkan variasi kueri semantik (`searchQueries.semanticVariants`) memanfaatkan `AIClient` (Groq `openai/gpt-oss-120b`) dengan fallback kamus sinonim lokal deterministik.
  - `SearchClient` mengorkestrasi pencarian secara **Stratified per Marketplace** (`shopee`, `tokopedia`, `lazada`, `blibli`) dengan target kuota minimal 4 kandidat mentah per platform.
  - Jika native provider suatu marketplace mengalami `BLOCKED`, `TIMEOUT`, atau menghasilkan kurang dari 2 kandidat, sistem menjalankan *Scoped Fallback* memanggil `ExaProvider` dengan `includeDomains` dikunci khusus ke domain marketplace tersebut, bukan pencarian global.
- **Consequences:** Distribusi kandidat produk alternatif menjadi seimbang antar marketplace dan jangkauan penemuan produk lebih luas.

### ADR-13: Gatekeeper v2 & Multi-Layer Hard Negative Filtering
- **Context:** Pencarian produk utama (seperti kasur atau laptop) sering kali dibanjiri oleh aksesoris bertarif murah (sprei, bed cover, sarung bantal, tas laptop, charger) yang meniru kata kunci judul produk utama sehingga mengaburkan penemuan harga terbaik.
- **Decision:** Menerapkan filter 5-lapis terstruktur pada `Gatekeeper`:
  - **Layer 0 (Promo Stripping & Head-Noun Lock):** Membersihkan token promosi awal (`promo`, `diskon`, `murah`, tag kurung) serta klausa bonus awalan (`"cod gratis bantal ..."`, `"free pouch ..."`) apabila badan judul memuat kata benda entitas utama produk, lalu memeriksa 3 token bermakna pertama. Jika memuat kata benda aksesoris (`sprei`, `sarung`, `bantal`, `tas`, `charger`, `kabel`), kandidat ditolak mutlak.
  - **Layer 1 & 1.5 (Prepositional Guard & Banned Terms):** Menolak frasa preposisi pelengkap (`untuk kasur`, `buat laptop`) dengan pengecualian untuk produk utama yang memberikan bonus aksesoris (`Kasur ... Gratis 2 Bantal`).
  - **Layer 2 & 3 (Core Keywords & Price Floor):** Memvalidasi token entitas utama dan menaikkan batas minimum harga wajar dari 20% menjadi 30% dari harga produk acuan (untuk produk acuan >= Rp 100.000).
  - **Layer 4 (Batch LLM Adjudication):** Untuk kandidat di zona ambiguitas (skor kemiripan 0.40 - 0.69), lakukan verifikasi batch ringkas via `AIClient` dengan *Hard Negative Prompt*.
- **Consequences:** Eliminasi aksesoris palsu secara deterministik tanpa menolak produk utama yang menyertakan bonus.

### ADR-14: In-House JSON/GraphQL Extraction — DEPRECATED / REMOVED (by CR-20261130)
> **Status:** **DEPRECATED / REMOVED (by CR-20261130).** Implementasi backend proxy dan client JSON/GraphQL marketplace lokal dihapus. Discovery pada backend Phase 6 menggunakan Magpie Data API lalu Exa Neural Search Cloud API; ekstensi memakai native extraction dan ExaProvider.

### ADR-15: Neru Scrapper Python Microservice Fallback (FastAPI) — DEPRECATED / REMOVED (by CR-20261130)
> **Status:** **DEPRECATED / REMOVED (by CR-20261130).** Microservice Python Neru dan client integrasinya dihapus; tidak ada fallback scraper lokal.

### ADR-17: Magpie Scraping API Non-Gated Integration & Hard Polling Cap (CR-20261204)
- **Context:** Discovery dan hidrasi PDP pada jalur real-time ekstensi ($\le 15$ detik) tidak dapat menunggu antrean approval manual yang hanya diproses Senin–Jumat 08:00–17:00 WIB.
- **Decision:** `MagpieProvider` di ekstensi hanya memanggil endpoint Scraping API non-gated 24/7 (`https://api.magpieiq.com/scraping`) dengan `Authorization: Bearer <magpieKey>`: Lazada (`POST /v1/lazada/product-search?waitForCompletion=true&autoCancelAfterSec=15`), Tokopedia (`POST /v1/tokopedia/search/bulk/submit` $\rightarrow$ `GET /v1/tokopedia/search/bulk/retrieve/{job_id}`), dan hidrasi PDP Shopee (`POST /v1/shopee/get_pc/submit` $\rightarrow$ `GET /v1/shopee/get_pc/retrieve/{task_id}`). Endpoint approval-gated (`/v1/shopee/search-items`, `/v1/shopee/merchant-items`, `/v1/shopee/app/search-items`, `/v1/shopee/variant_sold_*`) dilarang keras. Seluruh polling dibatasi maksimum **8 detik** (interval 1,5 detik) dan berhenti seketika pada HTTP `401`/`402`/`403`/`422`/`502`/`503`.
- **Consequences:** Hidrasi dan pencarian pendamping berjalan 24/7 tanpa memblokir hasil utama Exa ketika kuota Magpie habis atau latensi melebihi 8 detik.

### ADR-18: Web App Command Center, Supabase RLS & Ketahanan Realtime MV3
- **Context:** Chrome Side Panel memiliki ruang layar terbatas untuk percakapan rakitan multi-item, simulasi Try-On visual, dan grafik riwayat harga jangka panjang. Selain itu, Service Worker Manifest V3 bersifat *ephemeral* dan dapat tertidur saat idle sehingga koneksi WebSocket tunggal di background berisiko terputus.
- **Options Considered:**
  1. Menumpuk seluruh fitur Web App ke dalam Chrome Side Panel tanpa database cloud.
  2. Membangun Web App Command Center (`web/` Next.js di port `3001`) terhubung ke Supabase (PostgreSQL + RLS + Storage privat + Realtime) dan menggunakan kombinasi listener Realtime aktif di Side Panel serta fallback `chrome.alarms` pada Service Worker.
- **Decision:** Memilih opsi 2. Seluruh tabel milik pengguna dilindungi kebijakan Row Level Security (`auth.uid() = user_id`), serta sinkronisasi ekstensi menggunakan `externally_connectable` dan `GET /api/bundles/pending-checkout` sebagai jalur pasif opsional saat Web App aktif.
- **Consequences:** Chrome Extension tetap dapat beroperasi mandiri (*standalone*) secara lokal tanpa server web aktif sementara komponen sinkronisasi tetap non-blocking.

### ADR-19: Dual-LLM Engine (Groq + Gemini Bidirectional Failover) & Exa Deep-Lite Structured Retrieval
- **Context:** Pemahaman produk dan ekstraksi ulasan memerlukan latensi rendah, sedangkan penalaran komparasi kesesuaian spesifikasi dan narasi keputusan membutuhkan kapasitas penalaran terstruktur; di samping itu, ketergantungan pada satu penyedia LLM berisiko gagal saat kuota habis (`429`) atau kunci kosong, dan pencarian `type: "auto"` dengan `highlights` saja sering melewatkan nominal harga IDR di halaman marketplace.
- **Decision:**
  - `AIClient` mengintegrasikan **Groq API** (`openai/gpt-oss-120b`, fallback `llama-3.1-70b-versatile`) sebagai mesin utama untuk `understandProduct()` (memakai prompt *few-shot* 4–5 kata berformat `Brand + Model + Spek Inti`, serta cache per URL produk di Side Panel) dan `summarizeReviews()`, serta **Gemini API** (`gemini-3.5-flash-lite` dengan fallback berantai ke `gemini-2.5-flash` saat HTTP `404`, `responseMimeType: "application/json"`) sebagai mesin utama untuk `evaluateDeals()`, disertai aturan anti-halusinasi (*No evidence = no claim*).
  - Jika salah satu penyedia gagal, terkena `429`, atau kuncinya kosong, `AIClient` mengeksekusi **Bidirectional Cross-LLM Failover** (Groq $\leftrightarrow$ Gemini) sebelum jatuh ke mode deterministik rule-based (`NFR-06`).
  - `ExaProvider` memakai `contents: { highlights: true, text: { maxCharacters: 1500 } }` pada `type: "auto"`, `excludeDomains` (`siplah.blibli.com`, `sv.shopee.co.id`, `brandwiki.lazada.co.id`), parser `extractPriceExtended()` (`rb`/`jt`, `IDR`, JSON-LD `lowPrice`/`offered`, anti-cicilan), serta `searchDeep()` (`type: "deep-lite"`, mendukung partisi paralel x2 dengan `outputSchema` 7 properti, $\le 10$ properti total, $\le 2$ tingkat nested, dan `output.grounding`) dan `verifyWarranty()` tanpa jalur `POST /contents`.
  - `ProviderRegistry.discoverCrossMarketCandidates()` menjalankan Cascade Union (Resep H): paralel **Partitioned `deep-lite` x2** + **Wide `auto`** + **Magpie 24/7**, dilanjutkan penyelamatan harga paralel via **Passive HTML `<head>` & JSON-LD Fetcher** ($\le 2500$ ms untuk Blibli/Lazada/Tokopedia) dan **Magpie `shopee/get_pc`** (maksimal 3 URL Shopee, cap polling $\le 8000$ ms), serta **Native Tab Fallback** selektif untuk marketplace yang kandidat berharga validnya $< 2$ dalam anggaran total $\le 15000$ ms (`NFR-02`) dengan batas tampilan `maxCandidates = 15`.
- **Consequences:** Pipeline analisis tetap menghasilkan harga kandidat dan rekomendasi terstruktur tanpa *blank screen* meski salah satu atau kedua layanan LLM mengalami gangguan.

### ADR-20: Pinned Session Guard & Progressive In-Tab SRP Extraction (`CR-20261205`)
- **Context:** Aktivasi tab pencarian sementara oleh Service Worker maupun perpindahan tab manual sebelumnya memicu `resetPanelState()` di Side Panel sehingga analisis aktif hilang. Di sisi lain, halaman hasil pencarian (SRP) belum memiliki mekanisme pengumpulan kandidat bertahap tanpa membuka tab baru.
- **Decision:** Service Worker mendaftarkan tab sementara di `chrome.storage.session` (`si_ephemeral_tabs` & `si_ephemeral_pending`), sedangkan Side Panel memberlakukan kebijakan `shouldKeepPinnedSessionOnTabSwitch()` agar tab internal diabaikan dan tab baru pengguna hanya menampilkan banner *"Tab lain aktif"*. Pada halaman SRP (`PdpUrlClassifier.classifyPageType(url)`), `srp-collector.js` mengekstrak kartu terhidrasi secara bertahap (batch 30, jeda scroll 950ms, berhenti seketika saat `BLOCKED`) dan seluruh antarmuka berada di dalam Side Panel tanpa mutasi DOM host (`NFR-09`) dan tanpa inline event handler (`MV3 CSP`).
- **Consequences:** Sesi analisis PDP tetap utuh selama pencarian background berjalan, dan halaman SRP marketplace dapat dimanfaatkan sebagai sumber kandidat terstruktur secara legal dan etis (`ADR-08`).

### ADR-21: Auto Multi-Star Review State Machine, Local-First Phase 5, Anti-Loop Buyer Side Panel & DeepSearch v1.1.3 (`CR-20261207` / `v1.1.3`)
- **Context:** Tampilan default ulasan Shopee didominasi bintang 5 sehingga keluhan cacat per varian tersembunyi, fitur Phase 5 (`T5.1`–`T5.4`) perlu berjalan mandiri secara lokal, event tab/SPA sempat memicu loop loading berulang, judul SEO panjang menurunkan akurasi pencarian di Blibli/Lazada, batas waktu 8 detik terlalu singkat untuk DeepSearch lintas marketplace, parser rekomendasi native rentan terhadap angka micro-unit/penggabungan digit, dan skala tipografi Side Panel perlu ditingkatkan.
- **Decision:** Menambahkan state machine panen ulasan multi-bintang (`Semua -> 1 bintang -> 2 bintang -> Semua` di blok `finally`, total `<= 2500 ms`, per filter `<= 800 ms`) pada `shopee-adapter.js`, ekstraksi ulasan DOM pasif pada Tokopedia/Lazada/Blibli, *Click-to-Scroll* lintas filter bintang di `marketplace-detector.js`, 5 pengaman anti-loop loading (`isAnalyzing`/`currentRunId`/`lastAnalyzedUrl`, debounce tab `>= 500 ms`, `sendTabMessageWithTimeout`, hard cap `2500 ms` ulasan, force-hide spinner + `[hidden], .hidden, .is-hidden`), General Query Distiller bertingkat (`stripSeoNoise`, `buildGeneralQueries` Tier 1 3–5 kata & Tier 2 2–3 kata) pada `query-builder.js`, DeepSearch Multi-Marketplace berbatas `30.000 ms` (Jalur A Exa 4 domain + Jalur B Native Tab Blibli/Lazada berurutan dengan progress bar 4 tahap + tombol Hentikan), perbaikan normalisasi harga micro-unit (`> 100.000.000 / 100.000`) & rentang harga pada rekomendasi native, kartu Compact Horizontal List (`64x64 px`), serta skala tipografi Side Panel berbasis `14px` (minimum `12px`).
- **Consequences:** Seluruh fitur `v1.1.3` tetap 100% patuh UMD-Lite (`ADR-02`), String-Pattern IPC (`ADR-03`), MV3 CSP, Non-Evasion (`ADR-08`), Non-Destructive Host DOM (`NFR-09`), bebas *infinite loading loop*, dan ukuran paket bundel CWS `<= 5.0 MB` (`NFR-04`).

### ADR-22: Risetika-Style SRP Keyword Research Mode, Auto-Pagination 200+ & Market Size Analytics (`CR-20261207-v1-2-0` / `v1.2.0`)
- **Context:** Pengguna membutuhkan alur riset pasar di halaman hasil pencarian (*Search Results Page / SRP*) secara langsung di Chrome Side Panel tanpa menyuntikkan elemen ke DOM marketplace host (`NFR-09`), tanpa login akun toko (`NFR-15`), dan tanpa *crawling* agresif (`NFR-13`, `ADR-08`).
- **Decision:** Menambahkan modul UMD-Lite `KeywordResearchStore` (`si_keyword_research_v1` & `si_seller_keyword_research_v1` di `chrome.storage.local`), memperbarui `srp-collector.js` & `native-search-parser.js` dengan `parseSrpPriceRange()` (anti-diskon/voucher/cicilan/ongkir + kalibrasi rasio `>= 5`), *job state* `si_active_srp_job_v1`, dan Auto Next-Page hingga `200+` produk unik (jeda sopan `800–1200 ms`, *backoff* `paused_rate_limit` `2.500–4.000 ms`, berhenti seketika saat `BLOCKED`), menerapkan *Dual-Context Router* (`SRP` vs `PDP` vs Beranda `Keyword Terakhir (N)`), **Bagian 5** (Skor Peluang `0–100` deterministik + 4 sub-kartu + 6 metrik `~ (est.)`), **Bagian 6** (2 diagram batang interaktif + tooltip CSP-safe + dropdown 4 metrik), serta **Validasi Lintas Market (Exa + Gemini)** via `analyzeMarketEntryStrategy()`.
- **Consequences:** Seluruh alur riset keyword SRP dan audit PDP terintegrasi dalam satu Chrome Side Panel yang patuh `UMD-Lite`, `MV3 CSP`, `NFR-09`, `NFR-13`, dan `NFR-15`.

### ADR-23: Scoped Shadow-DOM In-Page SRP Market Research UI, 8–10 Bar Interactive Charts, CSV 16-Column Export & Service Worker API Relay (`CR-20261207-v1-2-0-inpage`)
- **Context:** Pengguna membutuhkan tampilan Riset Market lengkap (Skor Peluang, 6 angka ringkasan, 2 diagram batang 8–10 batang dengan filter klik-batang, kontrol Urutkan/Filter/Ekspor CSV 16 kolom/Prompt AI, grid peringkat produk lintas halaman dengan `Kecualikan Produk`, dan Floating Mini-Panel) langsung pada halaman hasil pencarian Shopee sambil menjaga isolasi CSS penuh serta keamanan CORS MV3 untuk panggilan Exa dan Gemini.
- **Decision:** Mengamandemen `NFR-09` untuk mengizinkan maksimal 2 host **Shadow DOM** terisolasi (`#si-srp-market-host` tepat di bawah bar `Urutkan` dan `#si-srp-floating-pill` di pojok kanan bawah) via `extension/content/srp-inpage-overlay.js` dengan `0` inline event handler dan tombol Sembunyikan satu klik. Seluruh analitik (8–10 bucket, filter rentang, `excludedIds`, `buildMarketCsv` 16 kolom, `buildAiMarketPrompt`) dipusatkan pada modul UMD-Lite `extension/shared/keyword-research-store.js`. Panggilan cloud lintas origin dari content script dirutekan melalui Service Worker (`OPEN_SIDE_PANEL`, `RUN_EXA_GEMINI_MARKET_VALIDATION`, `TEST_EXA_CONNECTION`) dan disinkronkan ke Side Panel lewat `chrome.storage.local` (`si_seller_keyword_research_v1`).
- **Consequences:** Antarmuka in-page bebas konflik CSS dengan Shopee, 100% patuh MV3 CSP & CORS, tetap tanpa login toko (`NFR-15`) dan tanpa bypass anti-bot (`ADR-08`), serta siap dibaca halaman Dashboard penuh pada `v1.3.0`.

### ADR-24: Lean Dual-Persona Web Dashboard, Server-Side Multi-Agent AI Routes & Guest-First Extension Bridge (`CR-20261207-v1-3-0`)
- **Context:** Antarmuka Web Command Center (`web/` @ port `3001`) sebelumnya masih membutuhkan server Express terpisah di port `3000`, memaksa redirect `/login` pada `middleware.ts`, dan menyebarkan fokus ke modul sekunder (`/try-on`, `/gear`, `/watchlist`), sementara pengguna riset pasar penjual dan pembeli membutuhkan dashboard analitik cepat yang langsung membaca sesi dari Chrome Extension tanpa login wajib.
- **Decision:** (1) Merampingkan navigasi utama Web App ke 2 persona dan 3 modul inti (`/seller/market-research`, `/seller/competitor-lab`, `/assistant`) sambil menunda menu `/try-on`, `/gear`, dan `/watchlist` secara non-destruktif; (2) Memindahkan orkestrasi 3 agen AI (`market-strategist`, `review-auditor`, `copilot-chat`) dan bundler mandiri ke Next.js server-side API routes (`web/src/app/api/*`) agar kunci API tetap tertutup di server (`NFR-11`) dengan fallback deterministik (`NFR-06`); (3) Membuka Mode Tamu lokal (`localStorage`) pada `middleware.ts`, melampirkan auto-discovery `?extId=` pada `OPEN_DASHBOARD_WITH_SESSION`, dan menambahkan migrasi Supabase opsional `002_seller_keyword_sessions.sql` dengan RLS `auth.uid() = user_id`.
- **Consequences:** Web App berfungsi penuh pada port `3001` baik secara lokal tanpa login maupun dengan sinkronisasi cloud Supabase, tetap offline-safe saat `next build`, dan mematuhi *Zero Auto-Checkout* (`Non-Goal 1`).

### ADR-25: Unified `DESIGN.md` Visual System, Verified Offline SRP Selectors (Shopee & Tokopedia PCRV4), Multi-Context Shadow-DOM Suite & Project/Shop Local Stores (`CR-20261207-v1-4-0`)
- **Context:** Side Panel (`sidepanel.css`) telah mengadopsi sistem visual [DESIGN.md](DESIGN.md) (*Warm-Paper Editorial Ledger*), sedangkan `srp-inpage-overlay.js` dan `web/` masih memakai gaya Neo-Brutalism lama. Selain itu, inspeksi snapshot offline `pencarian-shopee.html` dan `pencarian-tookped.html` membuktikan Tokopedia memakai kartu modern PCRV4 (`a[data-theme="default"]` di dalam `[data-testid="divSRPContentProducts"]`) dengan hidrasi SPA asinkron, dan pengguna memerlukan titik masuk in-page pada PDP (`#si-pdp-seller-bar`) serta halaman Toko (`#si-shop-research-bar`) yang tersinkronisasi ke `AppShell` Sidebar Command Center.
- **Decision:** (1) Mengadopsi Opsi A (**Strict `DESIGN.md` Warm-Paper Editorial Ledger**) di seluruh `web/`, `sidepanel/`, dan Shadow DOM overlay (`#F4F4F2`, `#FFFFFF`, `1px #E6E6E0`, 1 kartu fokus vermilion `#D44318`, arsir diagonal `45deg #E85324`, tipografi tunggal `Plus Jakarta Sans` dengan angka KPI weight `400` `tabular-nums`, tombol kapsul `#1A1918`, dan chip warna 4 marketplace); (2) Memperbarui manifest & parser SRP untuk mendukung selektor terverifikasi Shopee & Tokopedia PCRV4 (`MutationObserver` re-anchor); (3) Menambahkan store UMD-Lite `si_seller_projects_v1` dan `si_shop_research_v1`, Shadow DOM `#si-pdp-seller-bar` & `#si-shop-research-bar` (amandemen `NFR-09`), `AppShell` Sidebar + `GlobalCopilotDrawer`, serta 4 kapabilitas AI server-side & diagnostik 4 API (`NFR-11`).
- **Consequences:** Ekosistem Extension + Web App memiliki kesatuan visual, bekerja akurat pada SRP Shopee dan Tokopedia modern, serta mendukung siklus riset produk per folder project dan riset toko secara lokal tanpa wajib login.

### ADR-26: Unified Cross-Marketplace Sold Parser, Empirical Lazada/Blibli Extraction Guards & Deterministic Local Snapshot Retention (`CR-20261208-v1-5-0`)
- **Context:** Audit empiris terhadap snapshot offline `pencarian-Lazada.html` dan `pencarian-blibli.html` memperlihatkan bahwa: (a) angka terjual desimal Inggris seperti `"29.8K sold"` salah ditafsirkan menjadi `298000` oleh parser lama yang menghapus titik sebelum mendeteksi pengali `rb`/`k`/`jt`; (b) Blibli menyisipkan kartu iklan `b-ads` dan carousel luar di dalam halaman yang harus disaring dengan cakupan `#productContentDiv`, serta mencampur label harga coret `.els-product__discount-price` dan dua span `.els-product__seller-name`; (c) placeholder `data:image/` wajib ditolak sebelum membaca atribut gambar apa pun; (d) `native-search-parser.js` harus dibungkus IIFE agar injeksi berulang tidak memicu `SyntaxError: Identifier has already been declared`; dan (e) pelacakan tren historis serta keputusan seller (`GO`/`CAUTION`/`SKIP`) perlu beroperasi deterministik tanpa panggilan API wajib dan tanpa blokir uji multi-sesi oleh deduplikasi 5 menit.
- **Decision:** (1) Menyeragamkan `parseSoldText()` / `parseSoldNumber()` agar mengekstrak angka desimal Inggris (`29.8K` -> `29800`) dan Indonesia (`3,4 rb` -> `3400`) secara identik di seluruh ekstensi; (2) Memperbarui manifest, classifier `SHOP`, dan parser Lazada/Blibli sesuai bukti DOM empiris (termasuk penolakan `^data:image/` terlebih dahulu dan pembungkusan IIFE `native-search-parser.js`) serta membuka Shadow-DOM parity pada keempat marketplace; (3) Menerapkan penyimpanan histori lokal UMD-Lite (`si_keyword_history_v1`, `si_shop_history_v1`, batas 20 snapshot/kunci & 30 `topItems`/snapshot dengan `forceSnapshot: true` & `capturedAt`), kalkulator Verdict/Unit-Economics deterministik di `/riset-produk`, penyelarasan deep-link `?session=`/`?project=`/`?shop=`, dan strip delta 1-baris in-page.
- **Consequences:** Seluruh 4 marketplace Indonesia (Shopee, Tokopedia, Lazada, Blibli) memiliki paritas in-page dan akurasi angka terjual/harga/gambar yang terukur oleh test offline snapshot, sementara seller memperoleh sinyal tren historis dan evaluasi profitabilitas tanpa biaya token LLM wajib.

### ADR-27: Self-Contained Shop Catalog Harvester, Full-Viewport Virtualized Sweep, Dual-Layer Harvest Persistence & Hybrid Store Mirroring (`CR-20261209-v1-6-0`)
- **Context:** Audit terhadap `Contoh-Toko-Shopee.html` dan `contoh-toko-tokopedia.html` membuktikan bahwa: (a) URL `/<slug>/product` Tokopedia sebelumnya diklasifikasikan sebagai PDP sehingga `#si-shop-research-bar` gagal terpasang; (b) `SrpCollector` tidak dimuat pada konteks `content_scripts[0]` di halaman toko, sementara ekstraktor toko lama membatasi 40 item, mencampur `.shop-collection-view__item` highlight beranda Shopee, dan tidak mendeteksi item habis (`.shop-sold-out-items-view .shop-collection-view__item`); serta (c) `Riset 200++` di SRP memicu klik Next Page terlalu dini sebelum scroll menyapu seluruh item *virtualized* dan kehilangan state ketika SPA mengubah parameter `?page=`.
- **Decision:** (1) Menambahkan himpunan sub-tab toko Tokopedia (`product`, `etalase`, `review`, `info`, `feed`, `home`) di `pdp-url-classifier.js` dengan penjaminan `shopSlug: segments[0]`; (2) Membangun ekstraktor & paginator mandiri pada `shop-research-bar.js` dengan isolasi ketat `.shop-sold-out-items-view .shop-collection-view__item`, batas 250 SKU, dan persistensi `si_active_shop_job_v1`; (3) Menegakkan penyapuan viewport penuh + `waitForNextPageReady()` (`MutationObserver` maks `8000 ms` + `800–1200 ms`) + sinkronisasi `(marketplace, normalizedKeyword)` di `srp-collector.js` & `srp-inpage-overlay.js`; (4) Menambahkan mesin analitik toko **Out-of-Stock Sniper**, **Pareto 80/20 Health Score**, dan **Cross-Platform Store Mirroring** (`POST /api/ai/store-mirror` memakai Exa + Gemini 2.5 Flash dengan fallback deterministik `NFR-06`).
- **Consequences:** Panen katalog toko berjalan menyeluruh tanpa kehilangan state lintas halaman maupun salah klasifikasi URL, panen SRP `Riset 200++` mengumpulkan 58–60 kartu per halaman secara konsisten, dan `/riset-toko` menghasilkan sinyal intelijen produk habis, dependensi 80/20, serta mirroring 4 marketplace secara deterministik maupun berbasis AI.

### ADR-28: Two-Way Timestamp-Merged Cloud Persistence with Anti-Sample-Pollution & Guest-First Resilience (`CR-20261209-v1-7-0`)
- **Context:** Seluruh data Riset Pasar, Riset Produk, Riset Toko, dan Riwayat Snapshot sebelumnya hanya tersimpan di `chrome.storage.local` dan `localStorage` sehingga tidak sinkron lintas perangkat maupun tersimpan jangka panjang ke akun Supabase pengguna.
- **Decision:** (1) Menerapkan migrasi idempoten `002_seller_keyword_sessions.sql` dan `003_seller_projects_shops_history.sql` dengan RLS `auth.uid() = user_id`; (2) Membangun `cloud-sync.ts` dengan aturan **Anti-Sample-Pollution** (`source === 'sample'` dan ID `kw_sample_*`/`sh_sample_*` dikecualikan sebelum merge/upsert) dan strategi *timestamp wins* (`updatedAt`/`capturedAt` terbaru dipertahankan serta unggahan lokal dibatasi hanya pada record nyata yang lebih baru); (3) Menjalankan debounced auto-upsert 800 ms + penghapusan sinkron non-blocking pada `WorkspaceContext.tsx`, menjaga `middleware.ts` pasif agar Mode Tamu (`NFR-15`) tetap utuh, serta menambahkan `CLEAR_AUTH_SESSION` di `service-worker.js` & `AppShell.tsx`.
- **Consequences:** Pengguna Mode Tamu tetap bekerja 100% tanpa akun, pengguna Google OAuth mendapat sinkronisasi dua arah yang aman tanpa mengotori tabel akun dengan data demo bawaan, dan seluruh kunci rahasia tetap berada di server (`NFR-11`).

### ADR-29: Supabase as Primary Source of Truth with Extension L1 Cache, Auto-Refresh JWT & Offline Retry Queue (`CR-20261209-v1-8-0`)
- **Context:** Ekstensi Chrome perlu menulis dan menarik data cloud langsung dari/ke Supabase PostgREST tanpa menunggu tab Web App dibuka, termasuk Audit PDP & Watchlist Side Panel, serta menjamin pengguna login Google tidak melihat data contoh bawaan Mode Tamu saat akun baru masih kosong.
- **Decision:** (1) Menerapkan migrasi `004_extension_pdp_audits_and_watchlist.sql` (`pdp_audit_snapshots` dengan RLS `(SELECT auth.uid()) = user_id` + 2 indeks FK); (2) Membangun modul UMD-Lite IIFE `extension/shared/supabase-cloud-client.js` (0 dependensi NPM) dengan *auto-refresh* `/auth/v1/token?grant_type=refresh_token`, operasi PostgREST 7 domain, `si_cloud_sync_queue_v1` via `chrome.alarms`, dan `syncAllExtensionData()` saat `SYNC_AUTH_SESSION`; (3) Membersihkan seluruh item `source === 'sample'` saat `authUser != null` di `WorkspaceContext.tsx` serta merapikan layout `DESIGN.md` pada Side Panel & Web App.
- **Consequences:** Seluruh alur ekstensi (SRP, PDP, Project, Shop, History, PDP Audit, Watchlist) tersinkronisasi dinamis dan tahan *offline*, Web App bebas polusi data contoh saat login, dan kompatibilitas Mode Tamu (`NFR-15`) tetap terjaga penuh.

### ADR-30: Clean Light Editorial Bento Ledger, Universal Pagination & Retirement of Buyer Watchlist / Price History (`CR-20261209-v1-9-0`)
- **Context:** Pada rilis `v1.8.0`, kartu blok penuh oranye (`#D44318 -> #C73B12` dengan teks putih), gradien hijau lama di Side Panel Pembeli, daftar tabel panjang tanpa paginasi, istilah analitik padat, serta fitur Buyer Watchlist & Riwayat Harga membuat antarmuka terasa melelahkan dan membingungkan bagi pengguna awam.
- **Decision:** (1) Mengadopsi **Clean Light Editorial Bento Ledger** (`DESIGN.md` v1.9.0) di Web dan Ekstensi: seluruh kartu utama berlatar `#FFFFFF` di atas kanvas `#F4F4F2` dengan border `1px solid #E6E6E0`, teks `#1A1918`/`#52524C`, dan aksen Vermilion terukur hanya pada *Semi-Donut 180°*, batang progres berarsir diagonal 45°, garis tren halus, garis kiri `3px`, dan titik indikator; (2) Memberlakukan komponen `<LedgerPagination />` pada 100% tabel/daftar Web serta paginasi ringkas `< 1 2 3 >` pada Side Panel & SRP Overlay; (3) Menghentikan Buyer Watchlist & Riwayat Harga pada sisi klien/UI (`price-history-store.js`, `si_local_watchlist_v1`, `si_price_history_v1`, tombol/tab Watchlist, dan `/watchlist`) sambil membiarkan tabel historis database Supabase tidak tersentuh (*non-destructive*) dan menjaga penuh sinkronisasi cloud 5 domain riset aktif (`keyword_sessions`, `seller_projects`, `shop_research_snapshots`, `market_history_snapshots`, `pdp_audit_snapshots`).
- **Consequences:** Antarmuka Web dan Ekstensi konsisten, ramah bagi pengguna awam dengan 1 baris penjelasan per KPI dan 0 em-dash (`—`), seluruh daftar panjang terpaginasi, dan Mode Pembeli berfokus tajam pada Kelayakan Beli, Perbandingan 4 Marketplace, serta Ringkasan Ulasan & Garansi.

### ADR-31: Exa Deep Search Parallel 4-Domain Synthesis (`Exa.txt`), Persistent Per-Entity Copilot Memory & Product-Matched HPP Guard (`CR-20261210-v1-10-0`)
- **Context:** Audit teknis pada `v1.9.0` menemukan bahwa panggilan Exa di sisi Web (`ai-providers.ts`) belum memakai mode `deep-lite`/`deep` dengan `outputSchema` terstruktur per spesifikasi resmi `Exa.txt`, Copilot Penjual belum menyimpan memori per entitas maupun menyertakan Top 15 SKU toko aktif, sidebar memotong label menu, penyimpanan `+ Riset Produk` berjalan diam-diam, Kalkulator HPP berisiko mengambil median kategori lain, dan `DEFAULT_SAMPLE_REVIEWS` masih mengotori form keluhan.
- **Decision:** (1) Membangun `web/src/lib/exa-marketplace-search.ts` yang menjalankan 4 panggilan paralel berbasis `includeDomains` (Shopee, Tokopedia, Lazada, Blibli) memakai `Authorization: Bearer`, `type: "deep-lite"`/`"deep"` (+ fallback `"auto"`), `contents: { highlights: true }`, `objective`, `systemPrompt`, `outputSchema` maksimal 10 properti & maksimal 2 level nesting, serta logging `warnings` & penerusan `notices`; (2) Membangun `web/src/lib/copilot-context-builder.ts` dan menyimpan memori chat terpisah per `memoryKey` di `sessionStorage` (`si_copilot_memory_v1`) dengan payload konteks `<= 12000` karakter + 12 pesan terakhir; (3) Mewajibkan `<AddToProjectModal />` di seluruh tombol `+ Riset Produk`, menambahkan `findRelevantMarketMedian()` + `POST /api/ai/margin-advisor`, menerapkan token brand resmi 4 marketplace (`web/src/lib/marketplace-brand.ts`), serta mengganti keluhan dummy dengan ekstraksi nyata dan pencarian keluhan Exa.
- **Consequences:** Pencarian 4 marketplace menjadi seimbang, terstruktur, dan mudah dibaca melalui progres 3 tahap & grid Bento berwarna brand; Copilot mengingat konteks toko/pasar/produk secara mendalam; dan pengguna awam terlindungi dari kesalahan median HPP lintas kategori serta data keluhan fiktif.

### ADR-32: Server-Side SSRF-Guarded Media Mirroring (`product-images`), Unified `review_intelligence` Persistence & Floating Editorial Bento Architecture (`CR-20261210-v1-11-0`)
- **Context:** Foto produk langsung dari URL CDN marketplace rentan gagal dimuat akibat pembatasan hotlink atau perubahan URL, sementara data ulasan bintang 1–5 beserta ringkasan AI belum disimpan ke tabel cloud khusus, halaman Riset Pasar/Toko memanjang akibat panel tren historis di bagian bawah, dan antarmuka Web perlu ditingkatkan ke Floating Shell dan Review Audit Studio yang rapi.
- **Decision:** (1) Menambahkan tabel `public.review_intelligence` (RLS per `user_id`) serta bucket Storage `product-images` (`public: true`, `2 MB`, owner-scoped write policies untuk klien) melalui migrasi `005`; (2) Membangun `media-guard.ts` + `POST /api/media/persist-image` di sisi server dengan validasi protokol HTTPS, pengecekan DNS anti-IP-privat, pemeriksaan hop redirect (`redirect: 'manual'`), verifikasi MIME `image/*`, dan deduplikasi SHA-256 memakai `SUPABASE_SERVICE_ROLE_KEY` server-only (`NFR-11`), disertai `<ProductThumbnail />`; (3) Memperluas ekstensi untuk panen ulasan pasif **Shopee** + **TikTok Shop / Shop|Tokopedia** (`ADR-08`) ke `review_intelligence`, menambahkan `imageUrl` dari Exa pada UI 4-MP, memisahkan `HistoricalTrendDiffPanel` ke sub-tab & rute `/tren-historis`, dan membangun Floating Shell + `<ReviewAuditStudio />`.
- **Consequences:** Foto produk tersimpan persisten dan aman dari SSRF, ulasan pembeli + AI summary tersedia konsisten lintas perangkat dan di Mode Tamu, navigasi lebih ringkas bebas scroll panjang, dan panel audit ulasan mudah dipahami awam.

### ADR-33: Dual-Mode Storage Upload `product-images`, Same-Origin Next.js Consolidation & Deterministic Title/VS Engine (`CR-20261211-v1-12-0`)
- **Context:** Audit menjelang Tahap 1 Deployment menunjukkan `/api/media/persist-image` mengembalikan `STORAGE_UNAVAILABLE` bila `SUPABASE_SERVICE_ROLE_KEY` tidak diatur pada deployment Web, rute `/gear` dan `/try-on` masih menunjuk `localhost:3000`, ekstensi masih memakai URL Web App statis `localhost:3001`, 20 policy RLS migrasi `001`–`004` memicu warning `auth_rls_initplan`, dan antarmuka riset pasar/judul/toko membutuhkan penyederhanaan visual serta perbandingan adil bagi penjual pemula.
- **Decision:** (1) Menerapkan **dual-mode storage upload** di `/api/media/persist-image`: memakai path global terdeduplikasi `shared/${scope}/${sha256}.${ext}` saat `SUPABASE_SERVICE_ROLE_KEY` aktif, dan jatuh ke sesi user terautentikasi (`${user.id}/${scope}/${sha256}.${ext}`, opsi `{ contentType, upsert: true }`) saat hanya kredensial publik + sesi user yang tersedia; (2) Mengonsolidasikan `getBackendApiUrl()` ke same-origin `''` dengan route `/api/gear` dan `/api/tryon/*`, menyimpan `si_web_app_base_url_v1` dinamis di ekstensi, dan mengoptimalkan seluruh policy `001`–`004` melalui migrasi `006_rls_initplan_optimization.sql` (`(SELECT auth.uid())`); (3) Merilis visualisasi market layperson (`computeMarketOpportunity` + SVG semi-gauge + label nilai di atas batang), builder judul SEO (`title-builder.ts` + `/api/ai/title-builder` + `<TitleGeneratorModal />`), serta perbandingan adil 7 baris (`buildStoreHeadToHeadComparison` + `<EntityComparisonVsPanel />`).
- **Consequences:** Aplikasi berjalan mandiri pada 1 server Next.js + Supabase Cloud tanpa ketergantungan port `3000`, upload `product-images` & `review_intelligence` berfungsi penuh dengan proteksi RLS ketat, dan penjual awam memperoleh diagnostik pasar, builder judul-harga, serta perbandingan `VS` yang langsung siap pakai.

### ADR-34: Single-Vercel Public/Workspace Route Split, Zero-Dependency Tactile Motion System & Midtrans Snap Sandbox Readiness (`CR-20261213-v1-13-0`)
- **Context:** Deployment satu proyek Vercel membutuhkan halaman depan publik (`/`) yang anti-AI-slop dengan simulasi produk nyata dan gerak editorial ringan tanpa bloat dependensi eksternal, Kebijakan Privasi Chrome Web Store (`/privacy`), pemisahan workspace di `/dashboard` yang terasa hidup, kesiapan langganan Free vs Pro Sandbox, serta batas waktu eksekusi serverless 60 detik untuk rute AI.
- **Decision:** (1) Memisahkan `/` dan `/privacy` sebagai rute publik full-width pada `AppShell.tsx` sementara Executive Dashboard berada di `/dashboard` dan menjadi target default redirect `/auth/callback`, `/login`, serta ekstensi; (2) Membangun `EditorialMotion.tsx` (`<EditorialReveal />`, `<AnimatedMetricNumber />`, `<AnimatedOpportunityArc />`) murni berbasis CSS transitions, `IntersectionObserver`, dan `requestAnimationFrame` dengan kepatuhan penuh `@media (prefers-reduced-motion: reduce)`, serta `<HeroInteractiveSandbox />` dengan 3 skenario nyata & sakelar geser `Mode Penjual`/`Mode Pembeli`; (3) Menyiapkan tabel `public.user_subscriptions` dan `public.payment_transactions` (migrasi `007`, RLS `(SELECT auth.uid()) = user_id`), verifikasi SHA-512 webhook Midtrans server-only (`NFR-11`), Mode Tamu bebas hambatan (`NFR-15`), dan `maxDuration = 60` di seluruh 7 rute AI.
- **Consequences:** Satu proyek Vercel menyajikan pengalaman editorial berkarakter tinggi tanpa dependensi animasi berat, aksesibel bagi pengguna reduced-motion, siap untuk Chrome Web Store, dan siap mengaktifkan pembayaran Sandbox kapan pun dibutuhkan.

### ADR-35: Sequential 1-Tab Brief Active Window Review Queue with 24h Cache, Origin Tab Restoration & Immediate CAPTCHA Halt (`CR-20261214-srp-review-queue`)
- **Context:** Kartu produk di halaman SRP tidak menyediakan teks ulasan pembeli maupun metadata varian, sedangkan pembukaan banyak tab PDP secara paralel berisiko memicu rate-limit/CAPTCHA, mengganggu fokus tab kerja pengguna, dan menurunkan kinerja browser.
- **Decision:** (1) Memisahkan logika antrean persisten (`si_review_harvest_queue_v1`) dan cache 24 jam (`si_review_cache_v1`) ke modul UMD-Lite IIFE `extension/shared/review-harvest-queue.js`; (2) Menjalankan antrean di `service-worker.js` secara ketat **1 tab per waktu** (`active: true`, terdaftar di `si_ephemeral_tabs`), menyimpan `originTabId` sebelum membuka tab sementara, menutup tab dan memulihkan fokus `originTabId` secara deterministik di blok `finally`, serta menyisipkan jeda acak sopan `1.500-2.500 ms`; (3) Menghentikan seluruh antrean seketika dengan status `BLOCKED` saat tantangan keamanan/CAPTCHA terdeteksi (`ADR-08`), menyinkronkan ulasan melalui `upsertReviewIntelligenceForExtension()` (`supabase-cloud-client.js`), dan menyelesaikan origin Lapis 1 secara dinamis dari `chrome.storage.local` tanpa literal `localhost` baru.
- **Consequences:** Penjual dapat memanen ulasan multi-bintang lintas produk secara aman, tidak mengulang panen URL dalam 24 jam, bebas dari pembukaan tab paralel agresif, dan tetap 100% patuh CWS & `ADR-08`.

### ADR-36: User-Guided Direct PDP Tab Harvest with Persistent Intent TTL, Hash Fallback & Canonical Product Key Binding (`CR-20261214-pdp-direct-review-harvest`)
- **Context:** Pembukaan tab sementara otomatis sering tertahan oleh *login wall* (`/buyer/login`) atau *lazy-load* marketplace sehingga pengguna perlu memiliki kontrol langsung di halaman PDP marketplace sembari tetap mendapat otomatisasi panen & sinkronisasi database.
- **Decision:** (1) Membuka tab PDP nyata secara langsung di depan pengguna melalui `OPEN_PDP_AND_HARVEST_REVIEWS` dengan penyimpanan *intent* `si_pending_pdp_harvest_v1` (TTL 15 menit, tab non-ephemeral, tanpa penutupan paksa) dan fallback URL hash `#si_harvest_review=1&projectId=...&productId=...`; (2) Memusatkan normalisasi kunci produk (`extractCanonicalProductKey`: Shopee `-i.<shopId>.<itemId>` $\equiv$ `/product/<shopId>/<itemId>`) dan pengikatan ulasan (`attachHarvestedReviewsToProject`) pada `extension/shared/seller-project-store.js`; (3) Menjalankan *Progressive Deep Scroll* (`<= 4.500 ms`) & panen multi-bintang di `#si-pdp-seller-bar` dengan pemulihan manual (`Panen Ulasan Sekarang`) saat login/CAPTCHA (`ADR-08`), sinkronisasi dual-layer via `SYNC_HARVESTED_PDP_REVIEWS`, tombol balik tab `FOCUS_OR_OPEN_DASHBOARD_RISET_PRODUK`, serta auto-refresh `focus`/`visibilitychange` di `WorkspaceContext.tsx`.
- **Consequences:** Pengguna selalu memperoleh teks komentar bintang 1-5 & varian asli langsung dari sesi browser mereka sendiri dengan nol bypass anti-bot dan pembaruan instan di `/riset-produk`.

### ADR-37: Dual-Mode Midtrans Snap Verification (Active Status API for Localhost + SHA-512 Webhook for Production) (`CR-20261214-midtrans-sandbox`)
- **Context:** Pengujian pembayaran Midtrans Snap Sandbox di lingkungan lokal (`http://localhost:3001`) tidak dapat menerima callback webhook HTTP dari server Midtrans secara langsung tanpa *tunneling* (`ngrok`), sedangkan di lingkungan produksi Vercel webhook otomatis tetap wajib diamankan dengan validasi tanda tangan kriptografis.
- **Decision:** Menerapkan mekanisme verifikasi ganda berbasis server: (1) `POST /api/payments/verify-status` memanggil langsung `GET https://api.sandbox.midtrans.com/v2/{orderId}/status` menggunakan `MIDTRANS_SERVER_KEY` (server-side only, `NFR-11`) begitu callback `onSuccess`/`onPending` dari popup `window.snap.pay(...)` terpanggil atau tombol `Cek Status Pembayaran` ditekan; (2) `POST /api/payments/webhook` tetap aktif untuk produksi dengan validasi `SHA-512(order_id + status_code + gross_amount + MIDTRANS_SERVER_KEY)` memakai `crypto.timingSafeEqual`; (3) Keduanya memperbarui `public.payment_transactions` dan mengaktifkan `public.user_subscriptions` (`plan = 'pro'`, `current_period_end = now + 30 hari`, `last_order_id`) secara idempoten.
- **Consequences:** Pengembang dan pengguna dapat menguji alur penuh Midtrans Snap Sandbox di `localhost:3001` tanpa ngrok, tetap mendukung Mode Tamu (`NFR-15`), dan langsung siap produksi di Vercel tanpa perubahan arsitektur.

## 7. Data Contracts

```typescript
/**
 * Data mentah hasil ekstraksi halaman detail produk (PDP)
 */
export interface ProductRawData {
  /** Marketplace sumber ('shopee' | 'tokopedia' | 'lazada') */
  source: 'shopee' | 'tokopedia' | 'lazada';
  /** URL kanonikal produk */
  url: string;
  /** Judul listing produk */
  title: string;
  /** Harga nominal produk dalam integer Rupiah murni */
  price: number;
  /** Simbol mata uang, baku 'IDR' */
  currency: 'IDR';
  /** Rating rata-rata (0.0 s/d 5.0) atau null jika belum ada ulasan */
  rating: number | null;
  /** Total kuantitas ulasan terverifikasi */
  reviewCount: number;
  /** Nama penjual / toko resmi */
  seller: string | null;
  /** Daftar lencana toko (misal: 'Star+', 'Mall', 'Official Store') */
  badges: string[];
  /** Teks deskripsi lengkap produk */
  description: string;
  /** Tautan URL gambar utama produk */
  imageUrl: string | null;
  /** ID unik toko pada platform asal */
  shopId: string | null;
  /** ID unik item produk pada platform asal */
  itemId: string | null;
  /** Timestamp waktu observasi dalam ISO 8601 UTC */
  observedAt: string;
  /** Metadata garansi mentah dari atribut spesifikasi sistem */
  systemWarranty?: {
    type: string | null;
    period: string | null;
  };
}

/**
 * Identitas terstandarisasi produk (Canonical Identity) hasil normalisasi
 */
export interface CanonicalProductIdentity {
  /** Merek terverifikasi (misal: 'Asus', 'Corsair', 'Central') */
  brand: string;
  /** Nama lini model atau tipe produk */
  model: string;
  /** Kategori taksonomi produk */
  category: 'laptop' | 'ram' | 'kasur' | 'smartphone' | 'elektronik' | 'general';
  /** Peta spesifikasi kunci (key-value normal) */
  specifications: Record<string, string>;
  /** Kata kunci entitas utama wajib ada */
  coreKeywords: string[];
  /** Daftar istilah terlarang/negatif untuk menyaring aksesoris */
  bannedTerms: string[];
  /** Query pencarian rekomendasi per tingkatan */
  searchQueries: {
    tier1: string; // Brand + Model + Specs
    tier2: string; // Brand + Model
    tier3: string; // Fallback sanitized title
    semanticVariants?: string[]; // 2-3 variasi kueri sinonim lokal / penamaan marketplace
  };
}

/**
 * Kontrak seragam objek kandidat produk alternatif (Unified Candidate Schema)
 */
export interface NormalizedCandidate {
  /** Marketplace sumber kandidat */
  source: 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
  /** Asal usul metode perolehan kandidat */
  provenance: 'official-api' | 'exa-primary' | 'magpie-scraping-api' | 'native-assisted' | 'google-shopping-serp' | 'exa-fallback';
  /** URL tautan langsung ke halaman produk kandidat (wajib PDP valid) */
  url: string;
  /** Judul listing kandidat */
  title: string;
  /** Harga dalam integer IDR (atau null sebelum enrichment, < 100 ditolak) */
  price: number | null;
  /** Rating rata-rata 0.0 s/d 5.0 */
  rating: number | null;
  /** Nama toko penjual (bisa bernilai null pada pencarian native Shopee) */
  shopName: string | null;
  /** ID unik produk */
  itemId: string | null;
  /** Tautan gambar pratinjau produk (WAJIB terisi URL valid http/https untuk provenance 'in-house-backend-api') */
  imageUrl: string | null;
  /** Timestamp waktu data dicatat (ISO 8601) */
  observedAt: string;
  /** Skor kecocokan spesifikasi (0 s/d 100) */
  matchScore: number;
  /** Label klasifikasi kesesuaian produk */
  matchType: 'EXACT' | 'EQUIVALENT' | 'SIMILAR' | 'DIFFERENT' | 'UNKNOWN';
  /** Flag penanda apakah kandidat telah melalui proses deep enrichment */
  enriched?: boolean;
  /** Sumber enrichment jika dilakukan ('deep-pdp-adapter' | 'search-ld-json') */
  enrichmentSource?: string;
  /** Data mentah dari provider asal untuk kebutuhan debugging / evidence */
  raw?: unknown;
}

/**
 * Struktur konfigurasi deklaratif manifest marketplace
 */
export interface MarketplaceManifest {
  /** Identifier unik marketplace */
  id: string;
  /** Nama tampilan formal */
  name: string;
  /** Versi spesifikasi manifest */
  version: string;
  /** Template URL pencarian dengan placeholder {q} */
  searchUrlTemplate: string;
  /** Pola string regex pengenal URL PDP */
  pdpPattern: string | RegExp;
  /** Pola string regex penolakan URL non-PDP */
  rejectPattern: string | RegExp;
  /** Selektor CSS kartu produk terhidrasi */
  cardSelector: string;
  /** Selektor fallback kartu produk */
  cardSelectorFallback: string;
  /** Peta selektor ekstraksi field individual */
  fields: {
    link: { selector: string; attribute: string };
    title: { fromAriaLabel?: RegExp | string; fallbackSelector?: string };
    price: { regex: RegExp | string; group: number; parse: 'rupiah' };
    priceOrig?: { selector: string; extractRegex: RegExp | string };
    discount?: { regex: RegExp | string; group: number };
    rating?: { afterSelector?: string; fallbackRegex?: RegExp | string };
    sold?: { regex: RegExp | string; group: number };
    location?: { selector: string };
    shopName: null | { selector: string };
    image?: { selector: string; attributes: string[]; rejectPatterns?: string[] };
  };
  /** Parameter validasi hidrasi */
  hydrationCheck: {
    minValidCards: number;
    minTextLength: number;
    timeout: number;
    pollingInterval: number;
  };
  /** Strategi pembukaan jendela tab */
  activationStrategy: 'brief-active';
  /** Daftar selektor tantangan keamanan / CAPTCHA */
  blockedSelectors: string[];
  /** Pesan notifikasi pengguna */
  userMessages: {
    opening: string;
    warning: string;
    blocked: string;
    timeout: string;
  };
}

/**
 * Rincian kalkulasi Deal Score akhir
 */
export interface DealScoreBreakdown {
  /** Nilai Deal Score bulat (0 s/d 100) */
  totalScore: number;
  /** Rekomendasi tindakan final */
  verdict: 'BUY' | 'CHECK' | 'WAIT';
  /** Bobot kontribusi masing-masing pilar penilaian */
  components: {
    priceScore: number;    // Bobot 25%
    matchScore: number;    // Bobot 25%
    sellerScore: number;   // Bobot 20%
    reviewScore: number;   // Bobot 15%
    warrantyScore: number; // Bobot 15%
  };
  /** Narasi penjelasan keputusan dalam Bahasa Indonesia */
  explanation: string;
  /** Estimasi potensi penghematan nominal terhadap harga acuan */
  potentialSavingsIdr: number;
  /** Timestamp evaluasi skor */
  evaluatedAt: string;
}

/**
 * Hasil analisis Review Intelligence
 */
export interface ReviewIntelligenceResult {
  /** Status ketersediaan data ulasan */
  status: 'AVAILABLE' | 'INSUFFICIENT_DATA' | 'FALLBACK_RAW';
  /** Total sampel komentar yang dianalisis */
  sampleCount: number;
  /** Butir-butir kelebihan produk terverifikasi */
  pros: Array<{ text: string; cmtId?: string; index?: number }>;
  /** Butir-butir kekurangan produk */
  cons: Array<{ text: string; cmtId?: string; index?: number }>;
  /** Indikasi bendera merah / risiko kritis */
  redFlags: Array<{ text: string; cmtId?: string; index?: number }>;
}

/**
 * Hasil audit keaslian garansi produk
 */
export interface WarrantyAuditResult {
  /** Status kepastian garansi */
  status: 'OK' | 'CHECK' | 'UNCLEAR';
  /** Tingkat keyakinan evaluasi (0 s/d 100%) */
  confidence: number;
  /** Klaim penjual pada deskripsi */
  claimedWarranty: string | null;
  /** Catatan resmi pada spesifikasi sistem */
  systemWarranty: string | null;
  /** Rincian diskrepansi jika ditemukan */
  discrepancyNote: string | null;
}

/**
 * Perangkat atau ukuran milik pengguna untuk Compatibility Guard (FR-29)
 */
export interface UserGear {
  id: string;
  userId: string;
  gearName: string;
  category: string;
  specifications: Record<string, string | number>;
  createdAt: string;
}

/**
 * Titik riwayat harga faktual terobservasi (FR-30)
 */
export interface PriceHistoryPoint {
  id: number;
  productId: string;
  price: number;
  originalPrice: number | null;
  observedAt: string;
}

/**
 * Item pantauan harga pengguna (FR-30)
 */
export interface WatchlistEntry {
  id: string;
  userId: string;
  productId: string;
  targetPrice: number;
  alertEnabled: boolean;
  lastNotifiedAt: string | null;
  createdAt: string;
}

/**
 * Paket rakitan AI Conversational Bundler & Assistive Cart (FR-28, FR-31)
 */
export interface Bundle {
  id: string;
  userId: string;
  title: string;
  promptContext: string;
  budgetLimit: number | null;
  totalEstimatedPrice: number;
  status: 'DRAFT' | 'READY_FOR_CHECKOUT';
  items: BundleItem[];
}

export interface BundleItem {
  id: string;
  bundleId: string;
  productId: string | null;
  marketplace: 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
  productUrl: string;
  title: string;
  price: number;
  imageUrl: string | null;
  roleLabel: string;
  selectedVariant: string | null;
  aiRationale: string;
  cartPrepStatus: 'PENDING' | 'OPENED' | 'CHECKED';
}

/**
 * Produk kompetitor tersimpan di dalam folder project Penjual (v1.4.0)
 */
export interface SellerProjectProduct {
  id: string;
  url: string;
  marketplace: 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
  title: string;
  price: number;
  originalPrice?: number | null;
  rating?: number | null;
  reviewCount?: number;
  soldCount?: number;
  monthlySoldEst?: number;
  monthlyRevenueEst?: number;
  listingAgeMonths?: number;
  shopName?: string | null;
  location?: string | null;
  imageUrl?: string | null;
  sourceKeyword?: string;
  cogsEstimate?: number | null;
  notes?: string;
  lowStarReviews?: Array<{ text: string; starRating?: number; variant?: string | null }>;
  addedAt: string;
}

export interface SellerResearchProject {
  id: string;
  name: string;
  description?: string;
  products: SellerProjectProduct[];
  aiAnalysis?: {
    suggestedSeoTitle?: string;
    sellingPoints5?: string[];
    packagingAndSpecAdvice?: string[];
    updatedAt?: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Snapshot performa toko kompetitor (v1.4.0)
 */
export interface ShopResearchSnapshot {
  id: string;
  marketplace: 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
  shopSlug: string;
  shopName: string;
  shopUrl: string;
  location?: string | null;
  badge?: string | null;
  rating?: number | null;
  totalActiveProducts: number;
  reportedTotalProducts?: number | null;
  outOfStockCount?: number;
  catalogComplete?: boolean;
  lastHarvestedPage?: number;
  includeOutOfStock?: boolean;
  paretoTop1Pct?: number;
  paretoTop3Pct?: number;
  paretoTop5Pct?: number;
  healthScore?: number;
  healthStatus?: 'SEHAT' | 'MODERAT' | 'HIGH_DEPENDENCY';
  estMonthlySold: number;
  estMonthlyRevenueIdr: number;
  priceDistribution: Array<{ label: string; count: number; revenue30d: number }>;
  categoryDistribution: Array<{ category: string; count: number; sharePct: number }>;
  topProducts: Array<SellerProjectProduct & { isOutOfStock?: boolean }>;
  lowStarComplaints?: Array<{ text: string; starRating?: number; variant?: string | null; productTitle?: string }>;
  updatedAt: string;
}

export interface OutOfStockOpportunity {
  id: string;
  url: string;
  title: string;
  price: number;
  monthlySoldEst: number;
  missedMonthlyRevenueIdr: number;
  urgency: 'TINGGI' | 'SEDANG' | 'RENDAH';
}

export interface StoreParetoHealthResult {
  paretoTop1Pct: number;
  paretoTop3Pct: number;
  paretoTop5Pct: number;
  healthScore: number;
  healthStatus: 'SEHAT' | 'MODERAT' | 'HIGH_DEPENDENCY';
  dependencyLabel: string;
  entryGapSummary: string;
}

export interface StoreMirrorResponse {
  ok: boolean;
  provider: 'gemini' | 'groq' | 'deterministic';
  exaStatus: string;
  exaLatencyMs: number;
  platforms: Array<{
    marketplace: 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
    found: boolean;
    source: 'local' | 'exa' | 'none';
    matchedName: string | null;
    storeUrl: string | null;
    avgPrice: number | null;
    priceDiffPct: number | null;
    sampleCount: number;
  }>;
  catalogGaps: Array<{
    title: string;
    primaryPrice: number;
    missingOn: string[];
    opportunityNote: string;
  }>;
  summaryNote: string;
}

export interface KeywordHistorySnapshot {
  snapshotId: string;
  keywordKey: string;
  keyword: string;
  marketplace: 'all' | 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
  capturedAt: string;
  totalProducts: number;
  medianPrice: number;
  avgPrice: number;
  estMonthlySold: number;
  estMonthlyRevenueIdr: number;
  officialSharePct: number;
  topItems: Array<{
    itemKey: string;
    rank: number;
    title: string;
    price: number;
    sold: number;
    rating?: number | null;
    marketplace: string;
    productUrl?: string;
    isOfficial?: boolean;
  }>;
}

export interface ShopHistorySnapshot {
  snapshotId: string;
  shopKey: string;
  marketplace: 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
  shopSlug: string;
  shopName: string;
  capturedAt: string;
  totalActiveProducts: number;
  estMonthlySold: number;
  estMonthlyRevenueIdr: number;
  avgPrice: number;
  topItems: Array<{
    itemKey: string;
    rank: number;
    title: string;
    price: number;
    sold: number;
    rating?: number | null;
    productUrl?: string;
  }>;
}

export interface SellerVerdictResult {
  verdict: 'GO' | 'CAUTION' | 'SKIP';
  score: number;
  reasons: string[];
  riskFlags: Array<'MONOPOLI_MALL' | 'PERANG_HARGA' | 'MARGIN_TIPIS' | 'DATA_HPP_ESTIMASI'>;
  unitEconomics: {
    sellingPrice: number;
    hpp: number;
    feePct: number;
    netProfitIdr: number;
    netMarginPct: number;
    breakEvenRoas: number;
    estMonthlyProfitIdr: number;
  };
}

export interface WorkspaceAuthUser {
  id: string;
  email: string;
  fullName?: string | null;
  avatarUrl?: string | null;
}

export type CloudSyncStatus = 'guest' | 'syncing' | 'synced' | 'offline';

export interface ExtensionCloudAuthSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number | null;
  userId: string;
  userEmail?: string;
  fullName?: string | null;
  avatarUrl?: string | null;
  supabaseUrl: string;
  supabaseAnonKey: string;
  updatedAt: string;
}

export interface CloudSyncQueueItem {
  opKey: string;
  opType: 'keyword_session' | 'seller_project' | 'shop_snapshot' | 'history_snapshot' | 'pdp_audit';
  payload: Record<string, unknown>;
  attempts: number;
  createdAt: string;
}

export interface UniversalPaginationState {
  currentPage: number;
  pageSize: 10 | 25 | 50;
  totalItems: number;
  totalPages: number;
  itemLabel: string;
}

export interface ExaFourMarketResponse {
  ok: boolean;
  provider: 'gemini' | 'groq' | 'deterministic';
  exaMode: 'deep' | 'deep-lite' | 'auto' | 'none';
  exaStatus: string;
  exaLatencyMs: number;
  groundingCount: number;
  query: string;
  marketplaceSummary: Array<{
    key: 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
    marketplace: string;
    count: number;
    minPrice: number | null;
    medianPrice: number | null;
    topUrl: string | null;
    topTitle: string | null;
    shopName: string | null;
    diffFromRefIdr: number | null;
    diffFromRefPct: number | null;
  }>;
  matches: Array<{
    title: string;
    url: string;
    marketplace: string;
    price: number | null;
    shopName?: string | null;
    snippet: string;
  }>;
  summaryNote: string;
  recommendedAction: string;
}

export interface MarginAdvisorResponse {
  ok: boolean;
  provider: 'gemini' | 'groq' | 'deterministic';
  priceStatus: 'OVERPRICED' | 'UNDERPRICED' | 'COMPETITIVE' | 'NO_MARKET_DATA';
  diffPct: number;
  warningLabel: string;
  optimalPriceRange: { min: number; max: number };
  maxAdSpendPerUnit: number;
  rationale: string;
  bundlingStrategies: string[];
}

export interface RealComplaintItem {
  productTitle?: string;
  variant?: string | null;
  issue: string;
  rating: number;
  sourceUrl?: string | null;
  source?: 'extension_harvest' | 'exa_verified';
}

export interface CopilotEntityContext {
  entityKey: string;
  entityLabel: string;
  detailText: string;
  pageType: string;
  payload: Record<string, unknown>;
}

export interface ReviewIntelligenceRecord {
  id?: string;
  entityType: 'product' | 'shop';
  entityKey: string;
  entityTitle: string;
  marketplace: string;
  sourceUrl?: string | null;
  storedImageUrl?: string | null;
  reviews: Array<{
    author?: string | null;
    rating: number;
    variant?: string | null;
    comment: string;
    createdAt?: string | null;
    source?: string;
  }>;
  ratingDistribution: Record<'1' | '2' | '3' | '4' | '5', number>;
  totalReviewsCaptured: number;
  aiSummary?: {
    executiveSummary?: string;
    sentimentScore?: number;
    topComplaints?: string[];
    topPraises?: string[];
    fiveUsp?: string[];
    seoTitle?: string;
    packagingAdvice?: string[];
  };
  evidenceSources?: Array<{ title: string; url: string; marketplace: string }>;
  updatedAt: string;
}

export interface PersistImageResponse {
  ok: boolean;
  storedImageUrl: string | null;
  deduplicated?: boolean;
  fallbackUrl?: string | null;
  status?: string;
}

export interface LaypersonOpportunitySubCard {
  id: 'market_size' | 'concentration' | 'new_listing' | 'price_spread';
  label: string;
  sublabel: string;
  benchmarkHint: string;
  valueText: string;
  valueShort: string;
  score: number;
  barPct: number;
  status: 'green' | 'yellow' | 'red';
}

export interface TitleBuilderKeywordRow {
  keyword: string;
  freq: number;
  selected: boolean;
  isPrimary: boolean;
}

export interface TitleBuilderPricingBand {
  p25: number;
  median: number;
  min: number;
  max: number;
  sampleCount: number;
  recommendationText: string;
}

export interface HeadToHeadComparisonRow {
  id: string;
  label: string;
  description: string;
  valueA: string;
  valueB: string;
  winner: 'A' | 'B' | 'tie';
}

export interface UserSubscriptionContract {
  userId: string;
  plan: 'free' | 'pro';
  status: 'active' | 'expired' | 'pending';
  currentPeriodEnd: string | null;
  updatedAt: string;
}

export interface PaymentTransactionContract {
  orderId: string;
  userId: string;
  snapToken: string | null;
  snapRedirectUrl: string | null;
  grossAmount: number;
  paymentType: string | null;
  transactionStatus: string;
  updatedAt: string;
}
```

## 8. Core Invariants

1. **Non-Destructive Host DOM Rule:** Ekstensi dilarang keras mengubah, menyisipkan elemen tata letak permanen, menyamarkan, atau merusak fungsionalitas visual halaman marketplace asal. Operasi scroll halus dan efek highlight ulasan bersifat sementara dan harus pulih otomatis.
2. **Zero Financial Transaction Authority:** Ekstensi tidak memiliki hak akses atau mekanisme eksekusi terhadap proses checkout, pemotongan dana dompet digital, atau pengisian otomatis formulir pembayaran.
3. **No Anti-Bot Evasion & Zero Private-Signature Reverse Engineering:** Ekstensi dan backend dilarang membobol tantangan anti-bot (CAPTCHA, puzzle slider, Cloudflare) atau melakukan dekripsi/reverse engineering signature privat marketplace. Mengakses endpoint JSON/GraphQL publik tanpa dekripsi signature privat dan tanpa bypass CAPTCHA diizinkan sesuai ADR-08 & ADR-14; saat proteksi terdeteksi, sistem wajib berhenti dengan status `BLOCKED`.
4. **String-Pattern IPC Serialization Invariant:** Seluruh regex filter dan pola pencocokan yang melintasi runtime message passing (`chrome.runtime.sendMessage`) wajib berupa tipe data `string`, bukan objek `RegExp`, guna menjamin integritas deserialisasi.
5. **UMD-Lite Strict Compliance:** Seluruh berkas pustaka bersama diwajibkan menggunakan pola ekspor ganda UMD-Lite tanpa kata kunci native ES module (`import`/`export`), sehingga kompatibel langsung dengan Node.js runner dan Content Script Chrome MV3.
6. **Zero Plaintext Secrets in Client Bundle:** Berkas distribusi ekstensi publik tidak boleh memuat API key secara hardcode. Kunci API wajib diinjeksi via konfigurasi lokal pengguna atau proxy terenkripsi.
7. **Strict Provenance Tracking:** Setiap entitas kandidat wajib mencantumkan label `source` dan `provenance` valid secara eksplisit; manipulasi atau percampuran kandidat sintetis tanpa sumber dilarang.
8. **Deterministic Tab Resource Cleanup:** Tab browser yang dibuka untuk keperluan pencarian native wajib ditutup secara deterministik pada blok `finally` dalam kondisi apa pun (berhasil, timeout, diblokir, ataupun crash).

## 9. Technology Mapping

| Peran Sistem | Pustaka / Teknologi Terpilih | Justifikasi & Peran Teknis |
| :--- | :--- | :--- |
| **Extension Runtime** | Google Chrome Extensions **Manifest V3** | Standar ekstensi browser modern dengan Service Worker lifecycle dan izin keamanan ketat |
| **Antarmuka Utama** | **Chrome Side Panel API** (`chrome.sidePanel`) | Kanvas UI vertikal persisten yang tidak hilang saat tab utama diinteraksi oleh pengguna |
| **Sistem Desain UI** | **Warm-Paper Editorial Ledger** (`DESIGN.md`) | Kanvas hangat `#F4F4F2`, permukaan `#FFFFFF` (`1px #E6E6E0`), tepat 1 kartu fokus vermilion `#D44318`, arsir diagonal `45deg`, tipografi tunggal `Plus Jakarta Sans` (angka KPI weight `400` `tabular-nums`), dan chip warna 4 marketplace |
| **Bahasa Pemrograman** | **Vanilla JavaScript (ECMAScript 2022)** | Eksekusi native tanpa overhead framework, menerapkan pola UMD-Lite ganda (Node.js & Browser) |
| **Kognitif AI / LLM (Ekstraksi Cepat)** | **Groq Cloud API** (`openai/gpt-oss-120b`) | Inferensi berkecepatan tinggi dengan skema output JSON untuk pemahaman produk dan audit ulasan |
| **Kognitif AI / LLM (Penalaran Deal)** | **Gemini API** (`gemini-2.5-flash`) | Penalaran komparasi kandidat dan narasi BUY / CHECK / WAIT dengan `responseMimeType: "application/json"` serta failover dua arah ke Groq |
| **LLM Backup Fallback**| Groq API (`llama-3.1-70b-versatile`) & Cross-LLM Failover | Penyedia inferensi cadangan lintas layanan (Groq $\leftrightarrow$ Gemini) sebelum fallback deterministik |
| **Mesin Pencari Semantik & Deep** | **Exa Neural Search API** (`/search`) | Penemuan kandidat lintas domain (`type: "auto"`, `includeDomains`, `highlights: true`, `objective`) dan audit garansi opsional (`type: "deep-lite"`) |
| **Hidrasi & Pencarian Cloud 24/7** | **Magpie Scraping API** (`/scraping/v1/*`) | Pencarian Lazada/Tokopedia dan hidrasi PDP Shopee (`get_pc`) tanpa approval dengan cap polling 8 detik |
| **Penyimpanan Lokal** | **`chrome.storage.local`** & **`session`** | Caching hasil analisis berbasis URL tab dan pelacakan tab pencarian aktif untuk cleanup |
| **Web App & Server API** | **Next.js 14 App Router + Recharts** (`web/` @ `:3001`) | Unified Command Center (`AppShell` Sidebar) bergaya `DESIGN.md`, grafik analitik Recharts arsir diagonal, dan rute API AI server-side (`web/src/app/api/*`) |
| **Test Runner & Harness** | **Node.js Built-in Test Runner** (`node --test`) | Eksekusi pengujian unit dan integrasi tanpa ketergantungan library testing pihak ketiga |


## 10. Phases & Definition of Done

```
[Phase 0: Spec Retrofit] ──> [Phase 1: Foundation] ──> [Phase 2: Review & Warranty] 
                                                               │
[Phase 5: Autonomous]    <── [Phase 4: Adapter Parity] <───────┴──> [Phase 3: Native Search]
```

### Phase 0: Spec-Driven Development Retrofit (Saat Ini)
- **Lingkup:** Rekonstruksi spesifikasi teknis lengkap dari implementasi Phase 1–3 dan dokumen SRS menjadi 5 dokumen acuan SDD master.
- **Falsifiable Exit Gate:**
  1. 5 berkas spesifikasi (`SPEC.md`, `ARCHITECTURE.md`, `TASKS.md`, `AGENTS.md`, `README.md`) tersedia di root direktori.
  2. `grep -c '^## ' SPEC.md` bernilai tepat 14.
  3. Pemindaian ekspresi reguler kata promosi terlarang pada SPEC.md bernilai 0 temuan.
  4. 22/22 pengujian pada `test/verify-fixes.test.js` lulus 100%.

### Phase 1: Core Scraper & Side Panel Foundation (Selesai — DONE)
- **Lingkup:** Migrasi ekstensi ke Manifest V3 Side Panel, God-Level Scraper Shopee 3 lapis, penanganan micro-units harga, deteksi PDP.
- **Falsifiable Exit Gate:**
  1. Side panel terbuka otomatis saat action icon diklik pada browser.
  2. Ekstraksi data produk Shopee berhasil mengonversi format harga micro-unit dan mata uang Indonesia.
  3. Pengujian `test/candidate-normalizer.test.js` dan `test/pdp-classifier.test.js` lulus 100%.

### Phase 2: Review Intelligence, Warranty Audit & Resilience (Selesai — DONE)
- **Lingkup:** Ekstraksi ulasan interaktif dengan atribut `data-cmtid` dan click-to-scroll, audit diskrepansi garansi, Gatekeeper 3 lapis, fallback offline.
- **Falsifiable Exit Gate:**
  1. Klik pada ringkasan ulasan di Side Panel memicu scroll halus dan animasi highlight pada komentar halaman asli.
  2. Gatekeeper membuang produk aksesoris murni (bantal, bed cover) saat produk acuan kasur springbed.
  3. Pengujian `test/exa-provider.test.js` dan `test/verify-fixes.test.js` lulus 22/22 test cases.

### Phase 3: Native Search Protocol & Provider Registry (Selesai — DONE)
- **Lingkup:** Generic Native Search Protocol, Brief Active Window tab lifecycle, Shopee Manifest deklaratif, Provider Registry prioritas 1–5, serialization string patterns.
- **Falsifiable Exit Gate:**
  1. Tab pencarian native terbuka, mengekstrak minimal 5 kartu produk terhidrasi, dan tertutup deterministik.
  2. Provider Registry mengurutkan provider berdasarkan prioritas numerik ascending (1 s/d 5).
  3. Pengujian `test/native-search-protocol.test.js`, `test/shopee-manifest.test.js`, dan `test/provider-registry.test.js` lulus 100%.

### Phase 4: Full Adapter Parity & Backend Synchronization (Mendatang — TODO)
- **Lingkup:** Paritas kedalaman ekstraksi Tokopedia (`tokopedia-adapter.js`) dan Lazada (`lazada-adapter.js`), normalisasi spesifikasi lintas platform, integrasi backend serverless untuk otentikasi.
- **Falsifiable Exit Gate:**
  1. TokopediaAdapter dan LazadaAdapter berhasil mengekstrak field produk lengkap dengan akurasi >= 95% pada snapshot HTML offline.
  2. Komunikasi ekstensi ke backend service terenkripsi TLS 1.3 berhasil memvalidasi sesi tanpa kegagalan koneksi.

### Phase 5: Price History Graph, Watchlist, Autonomous Monitoring & Three Pillars (`CR-20261207` — DONE)
- **Lingkup:** Auto Multi-Star & Variant Review Harvester (Shopee), riwayat harga lokal + grafik tren mini SVG, *Fake Discount Detector*, Watchlist lokal + alarm `chrome.notifications`, *Project Basket*, Mode Penjual (peta sebaran harga, simulator Margin & Break-Even ROAS, audit kelemahan kompetitor), Copilot *"Tanya Produk Ini"*, penguatan `srp-collector.js` (`800–1200 ms` + *rate-limit auto-pause*), serta verifikasi Playwright Chromium nyata (`scripts/verify-chrome-e2e.js`).
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-1-three-pillars.test.js`) lulus 100%.
  3. `node scripts/build-cws-zip.js` menghasilkan paket `v1.1.0` `<= 5.0 MB` dengan `0` localhost dan `0` plaintext secret.
  4. `node scripts/verify-chrome-e2e.js` memverifikasi pemuatan ekstensi dan alur Side Panel / SRP pada Chromium nyata.

### Phase 6: Web App Command Center & Extension Sync (CR-20261129 & CR-20261207-v1-3-0)
- **Lingkup:** Monorepo Web App Next.js (`web/` @ port `3001`) dengan 3 modul inti Dual-Persona (`/seller/market-research`, `/seller/competitor-lab`, `/assistant`), jembatan live Extension $\leftrightarrow$ Web (`?extId=` + `externally_connectable`), 3 rute API AI server-side (`market-strategist`, `review-auditor`, `copilot-chat`) + bundler mandiri, Mode Tamu lokal (`localStorage`), dan migrasi Supabase opsional (`002_seller_keyword_sessions.sql` dengan RLS `auth.uid() = user_id`). Modul Web App `/try-on`, `/gear`, dan `/watchlist` ditunda (`DEFERRED`) dari navigasi utama tanpa penghapusan destruktif.
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` lulus 100% tanpa regresi.
  3. `node --test backend/test/*.test.js` lulus 100% mencakup seluruh test suite backend eksisting.
  4. `npm --prefix web run build` berhasil dengan exit code `0` secara offline-safe.
  5. `node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` lulus 100%.

### Phase 7: `DESIGN.md` Visual Overhaul, Multi-Context Shadow-DOM Suite & Unified Command Center (`CR-20261207-v1-4-0`)
- **Lingkup:** Penyeragaman visual Strict `DESIGN.md` (*Warm-Paper Editorial Ledger*) lintas Side Panel, Shadow DOM overlay, dan Web App Command Center; pembaruan selektor terverifikasi dari snapshot offline (`pencarian-shopee.html` & `pencarian-tookped.html` PCRV4); penambahan `SellerProjectStore` (`si_seller_projects_v1`), `ShopResearchStore` (`si_shop_research_v1`), `#si-pdp-seller-bar`, dan `#si-shop-research-bar`; serta tata letak `AppShell` Sidebar Kiri + `GlobalCopilotDrawer` + `ProfitRoasModal` + 4 kapabilitas AI server-side + diagnostik 4 API (`/settings/api`).
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-4-unified-platform.test.js`) lulus 100%.
  3. `node --test backend/test/*.test.js` lulus 100%.
  4. `npm --prefix web run build` berhasil dengan exit code `0` secara offline-safe.
  5. `node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` lulus 100%.

### Phase 8: 4-Marketplace Shadow-DOM Parity, Seller Verdict & Historical Snapshot Diff (`CR-20261208-v1-5-0`)
- **Lingkup:** Paritas in-page Shadow DOM (`#si-srp-market-host`, `#si-srp-floating-pill`, `#si-pdp-seller-bar`, `#si-shop-research-bar`) serta paginasi sopan dan klasifikasi URL toko (`SHOP`) untuk Lazada & Blibli berbasis audit empiris snapshot offline (`pencarian-Lazada.html` & `pencarian-blibli.html`); penyeragaman parser sold desimal (`"29.8K sold"` -> `29800`) dan deep-link Extension->Web (`?session=`/`?project=`/`?shop=`); Auto-Verdict deterministik (`GO`/`CAUTION`/`SKIP`) & Unit-Economics di `/riset-produk`; serta multi-session Historical Trend & Snapshot Diff (`si_keyword_history_v1`, `si_shop_history_v1`, `HistoricalTrendDiffPanel.tsx`, strip delta in-page).
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-5-parity-and-diff.test.js`) lulus 100%.
  3. `node --test backend/test/*.test.js` lulus 100%.
  4. `npm --prefix web run build` berhasil dengan exit code `0` secara offline-safe.
  5. `node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` lulus 100% dan menghasilkan paket `v1.5.0`.

### Phase 9: Full Shop Catalog Harvest, `Riset 200++` Stabilization & Store Intelligence Suite (`CR-20261209-v1-6-0`)
- **Lingkup:** Perbaikan klasifikasi URL sub-tab toko Tokopedia (`/<slug>/product` -> `SHOP`), ekstensi panen katalog toko penuh (`shop-research-bar.js` & `shop-research-store.js`) hingga 250 SKU dengan auto-tab **Semua Produk**, deteksi & filter centang **`Sertakan produk habis`**, penyapuan viewport penuh & waiter `MutationObserver` untuk `Riset 200++` (`srp-collector.js` & `srp-inpage-overlay.js`), serta 3 fitur intelijen toko di `/riset-toko` (**Out-of-Stock Sniper**, **Cross-Platform Store Mirroring** lokal + `POST /api/ai/store-mirror`, dan **Pareto 80/20 Health Score**).
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-6-harvest-and-store-intel.test.js`) lulus 100%.
  3. `node --test backend/test/*.test.js` lulus 100%.
  4. `npm --prefix web run build` berhasil dengan exit code `0` secara offline-safe.
  5. `node scripts/verify-chrome-e2e.js` (termasuk verifikasi `Contoh-Toko-Shopee.html` dan `contoh-toko-tokopedia.html`) serta `node scripts/build-cws-zip.js` (`v1.6.0`) lulus 100%.

### Phase 10: Full Supabase Cloud Persistence, Google OAuth & Two-Way Session Sync (`CR-20261209-v1-7-0`)
- **Lingkup:** Penerapan migrasi idempoten Supabase (`002_seller_keyword_sessions.sql` & `003_seller_projects_shops_history.sql`) dengan RLS `auth.uid() = user_id`, pembaruan Google OAuth (`/login` bergaya `DESIGN.md`, `/auth/callback` anti-*open redirect* + upsert `public.users`), indikator akun & status cloud di `AppShell.tsx`, sinkronisasi sesi Web ↔ Extension (`SYNC_AUTH_SESSION` & `CLEAR_AUTH_SESSION`), serta mesin **Pull-Merge-Upsert** & penghapusan sinkron (`cloud-sync.ts`, `WorkspaceContext.tsx`) dengan penjagaan ketat Anti-Polusi Data Contoh.
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-7-cloud-sync-and-oauth.test.js`) lulus 100%.
  3. `node --test backend/test/*.test.js` lulus 100%.
  4. `npm --prefix web run build` berhasil dengan exit code `0`.
  5. `node scripts/verify-chrome-e2e.js` lulus 100%.

### Phase 11: Direct Extension ↔ Supabase Dynamic Cloud Sync, Zero Sample Data on Auth & Web UI Polish (`CR-20261209-v1-8-0`)
- **Lingkup:** Migrasi `004_extension_pdp_audits_and_watchlist.sql` (`pdp_audit_snapshots` + indeks FK), klien UMD-Lite native `extension/shared/supabase-cloud-client.js` (PostgREST 7 domain + *auto-refresh JWT* + antrean *offline retry* `si_cloud_sync_queue_v1`), integrasi `service-worker.js`, `sidepanel.html`/`sidepanel.js`, serta content scripts (`srp-inpage-overlay.js`, `pdp-action-bar.js`, `shop-research-bar.js`), pembersihan mutlak data contoh saat `authUser != null`, *handshake* `/login?source=extension&extId=...`, dan polish UI `DESIGN.md` Web App.
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-8-extension-cloud-and-ui.test.js`) lulus 100%.
  3. `node --test backend/test/*.test.js` lulus 100%.
  4. `npm --prefix web run build` berhasil dengan exit code `0`.
  5. `node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` lulus 100% (`v1.8.0`).

### Phase 12: Unified Light Editorial Bento UI, Low Cognitive Load, Universal Pagination & Buyer Watchlist/Price History Removal (`CR-20261209-v1-9-0`)
- **Lingkup:** Penyeragaman Web (`web/`) dan Chrome Extension (`extension/`) ke **Clean Light Editorial Bento Ledger** (0 kartu full-blok oranye, 0 gradien hijau lama), penambahan judul & 1 baris penjelasan awam di setiap KPI, `<BentoCharts />` (*Semi-Donut 180°*, *Striped Horizontal Progress Bars*, *Smooth Trend Line Chart*), paginasi universal `<LedgerPagination />` di 100% tabel Web & paginasi ringkas `< 1 2 3 >` di Side Panel + SRP Overlay, serta penghapusan fitur Buyer Watchlist & Riwayat Harga (`price-history-store.js`, `si_local_watchlist_v1`, `si_price_history_v1`, `/watchlist`).
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-9-unified-bento-and-pagination.test.js`) lulus 100%.
  3. `node --test backend/test/*.test.js` lulus 100%.
  4. `npm --prefix web run build` berhasil dengan exit code `0`.
  5. `node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` lulus 100% (`v1.9.0`).

### Phase 13: UX Clarity, Exa Deep Search 4-MP (`Exa.txt`), Context-Aware Copilot, Brand Coloring & Real Complaint Map (`CR-20261210-v1-10-0`)
- **Lingkup:** Perbaikan React Error #310 (`HistoricalTrendDiffPanel.tsx`) & Recharts sizing, sidebar `264px` *collapsible* dengan deskripsi awam 1 baris, modal wajib `<AddToProjectModal />` di seluruh tombol `+ Riset Produk` + perapian `/riset-produk`, Kalkulator HPP anti-salah-kategori + AI price warning (`/api/ai/margin-advisor`), mesin `exa-marketplace-search.ts` patuh `Exa.txt` + progres 3 tahap & grid Bento 4 marketplace, `copilot-context-builder.ts` + memori chat per entitas, warna brand resmi 4 marketplace konsisten (Web & Ekstensi), dan penggantian seluruh data keluhan dummy dengan bukti keluhan nyata.
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-10-ux-exa-deep-and-copilot.test.js`) lulus 100%.
  3. `node --test backend/test/*.test.js` lulus 100%.
  4. `npm --prefix web run build` berhasil dengan exit code `0`.
  5. `node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` lulus 100% (`v1.10.0`).

### Phase 14: Review Intelligence DB & Auto-Harvester, Production Media Storage, 4-MP Photos, Trend Tab & Floating Review Studio (`CR-20261210-v1-11-0`)
- **Lingkup:** Migrasi Supabase `005_review_intelligence_and_media_persistence.sql` (`public.review_intelligence` ber-RLS, `stored_image_url`, bucket `product-images`), endpoint SSRF-guarded `/api/media/persist-image` + `<ProductThumbnail />`, pipeline auto-save ulasan & AI summary (`/api/review-intelligence`, `/api/ai/review-auditor`), auto-harvester ekstensi Shopee + TikTok Shop / Shop|Tokopedia, foto produk pada hasil 4-MP Exa & `<FourMarketResultsGrid />`, Floating Editorial Bento Shell (`AppShell.tsx` & `globals.css`), sub-tab anti-scroll + halaman khusus `/tren-historis`, dan `<ReviewAuditStudio />`.
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-11-review-db-media-floating-ui.test.js`) lulus 100%.
  3. `node --test backend/test/*.test.js` lulus 100%.
  4. `npm --prefix web run build` berhasil dengan exit code `0`.
  5. `node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` lulus 100% (`v1.11.0`).

### Phase 15: Tahap 1 Deployment Readiness, Layperson Shopee Chart, Interactive Title & Pricing Builder, dan Store VS Comparison (`CR-20261211-v1-12-0`)
- **Lingkup:** Optimasi RLS `006_rls_initplan_optimization.sql`, konfigurasi kredensial publik Supabase `web/.env.local`, dual-mode upload `product-images` terautentikasi per user (`upsert: true`), konsolidasi API same-origin Next.js (`/api/gear`, `/api/tryon/*`, hapus ketergantungan port `3000`), origin dinamis `si_web_app_base_url_v1` di ekstensi, peningkatan chart & 4 kartu diagnostik ramah awam di `srp-inpage-overlay.js` + `MarketResearchWorkspace.tsx`, modal interaktif `<TitleGeneratorModal />` + `/api/ai/title-builder`, dan sub-tab `Bandingkan 2 Toko (VS)` (`<EntityComparisonVsPanel />`) di `/riset-toko` & `/riset-pasar`.
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-12-deploy-readiness-layperson-title-vs.test.js`) lulus 100%.
  3. `node --test backend/test/*.test.js` lulus 100%.
  4. `npm --prefix web run build` berhasil dengan exit code `0`.
  5. `node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` lulus 100% (`v1.12.0`).

### Phase 16: Public Landing Page (`/`), Dashboard Route (`/dashboard`), Privacy Policy (`/privacy`) & Midtrans Snap Sandbox Subscription (`CR-20261213-v1-13-0`)
- **Lingkup:** Pemisahan rute publik (`/` Landing Page, `/privacy` Kebijakan Privasi CWS) dari workspace `/dashboard`, migrasi `007_subscriptions_and_payments.sql` (`user_subscriptions`, `payment_transactions` ber-RLS), rute API pembayaran Midtrans Snap Sandbox (`/api/payments/subscription`, `/api/payments/create-checkout`, `/api/payments/webhook` SHA-512), `<UpgradeProModal />`, pembatasan kuota wajar Free vs Pro, pembaruan default rute dashboard ekstensi ke `/dashboard`, dan `maxDuration = 60` di 7 rute API AI.
- **Falsifiable Exit Gate:**
  1. `grep -c '^## ' SPEC.md` bernilai tepat `14`.
  2. `node test/verify-fixes.test.js && node --test test/*.test.js` (termasuk `test/v1-13-landing-dashboard-privacy-and-midtrans.test.js`) lulus 100%.
  3. `node --test backend/test/*.test.js` lulus 100%.
  4. `npm --prefix web run build` berhasil dengan exit code `0`.
  5. `node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` lulus 100%.

## 11. Evaluation Plan

| Metrik Evaluasi | Target Numerik | Dataset / Sumber Uji | Cara Pembuktian (Proof Command) |
| :--- | :--- | :--- | :--- |
| **Extraction Accuracy** | >= 95% Field Valid | Snapshot offline (`contohproduk-shopee.html`, `shopee/`) | `node test/verify-fixes.test.js` |
| **PDP Classification Precision**| 100% Benar (0 False Positives)| Suite URL uji pada `test/pdp-classifier.test.js` | `node --test test/pdp-classifier.test.js` |
| **Gatekeeper Relevance Rate** | >= 90% Lolos Relevan | Dataset kandidat kasur, laptop, dan RAM pada Exa | `node --test test/exa-integration.test.js` |
| **Provider Registry Priority** | 100% Pengurutan Valid | Unit test mock providers 1 s/d 5 | `node --test test/provider-registry.test.js` |
| **Native Search Hydration** | >= 5 Kartu Terhidrasi | Mock DOM parser dengan link PDP valid | `node --test test/native-search-protocol.test.js` |
| **IPC Deserialization Safety** | 0 Kesalahan Serialisasi | Manifest string regex vs RegExp object | `node --test test/native-search-protocol.test.js` |
| **Deal Score Determinism** | 100% Konsisten | Fixed weight calculation test suite | `node test/verify-fixes.test.js` |

## 12. Risks & Mitigations

| Risk ID | Deskripsi Risiko Teknis | Likelihood | Impact | Strategi Mitigasi Terverifikasi |
| :--- | :--- | :--- | :--- | :--- |
| **RSK-01** | **Perubahan Struktur DOM Marketplace:** Pembaruan frontend e-commerce merusak selektor CSS scraping. | High | High | Isolasi selektor ke dalam manifest deklaratif (`MarketplaceManifest`), mengutamakan state JSON MFE sebelum menyentuh DOM fisik. |
| **RSK-02** | **Tantangan Keamanan (CAPTCHA / Anti-Bot):** Pencarian native Shopee atau endpoint API dicegat verifikasi keamanan. | Medium | High | Mengimplementasikan ADR-08 (No Evasion), langsung melempar status `BLOCKED`, dan otomatis mengalihkan penemuan ke provider prioritas berikutnya (`google-shopping-serp` / `exa-fallback`). |
| **RSK-03** | **Kegagalan Serialisasi Pesan IPC:** Parameter RegExp berubah menjadi objek kosong `{}` saat dikirim antar script. | High | High | Menerapkan ADR-03 secara ketat: wajib mengonversi seluruh pola menjadi string sebelum dikirim via `chrome.runtime.sendMessage`. |
| **RSK-04** | **Tab Pencarian Terbengkalai (Orphan Tabs):** Service worker crash atau terhenti saat tab pencarian terbuka. | Medium | Medium | Menerapkan cleanup otomatis pada event bangun service worker (`cleanupLeftoverTabs()`) dan listener `chrome.tabs.onRemoved`. |
| **RSK-05** | **Habisnya Kuota API Pihak Ketiga (Rate Limit 429):** Panggilan ke Groq LLM atau Exa API ditolak penyedia. | Medium | Medium | Menerapkan caching agresif 24 jam berbasis URL pada `chrome.storage.local` dan fallback deterministik rule-based tanpa LLM. |
| **RSK-06** | **Inkompatibilitas Lingkungan Modul (Node.js vs MV3):** Penggunaan ESM native menyebabkan kegagalan injeksi content script. | High | Critical | Menerapkan ADR-02: pembungkusan seluruh modul bersama dengan pola UMD-Lite tanpa build step tambahan. |

## 13. Open Questions

### Q-01: Metode Kalkulasi Match Score di Sisi Klien vs Sisi Server
- **Pertanyaan:** Apakah kalkulasi kesamaan spesifikasi (embedding similarity) akan dijalankan sepenuhnya di sisi client menggunakan pustaka tokenizer lokal (WASM), atau didelegasikan ke AI Backend serverless?
- **Proposed Default:** Pada Phase 1–3, kalkulasi kesamaan dijalankan secara lokal di sisi klien menggunakan weighted token-overlap similarity deterministik; pengalihan ke cloud LLM hanya dilakukan saat nilai berada pada zona abu-abu (ambiguous score 0.40–0.69).

### Q-02: Pemilihan Provider Persistensi Data untuk Phase 4 dan 5
- **Pertanyaan:** Arsitektur database cloud mana yang akan dijadikan standar utama untuk sinkronisasi riwayat harga dan watchlist pengguna?
- **Proposed Default:** Supabase (PostgreSQL berfitur Row Level Security) dikombinasikan dengan Vercel Serverless Functions untuk cron crawler berkala, mengingat efisiensi biaya dan integrasi langsung dengan model otentikasi OAuth.

### Q-03: Mekanisme Pengelolaan Kunci API Pengguna pada Rilis Publik
- **Pertanyaan:** Bagaimana cara mengelola empat kunci API cloud (`exaKey`, `magpieKey`, `groqKey`, `geminiKey`) secara mandiri di ekstensi tanpa mengekspos kunci milik pengembang?
- **Proposed Default:** Menyediakan menu **Settings** di Side Panel untuk memasukkan keempat kunci API (`exaKey`, `magpieKey`, `groqKey`, `geminiKey`) yang disimpan secara lokal di `chrome.storage.local` tanpa hardcoded secret.

### Q-04: Standarisasi Format URL Product Detail Page untuk Marketplace Blibli
- **Pertanyaan:** Format spesifik apa yang harus dijadikan acuan baku pengenalan PDP Blibli pada modul `pdp-url-classifier.js`?
- **Proposed Default:** Menetapkan pola `/p/[a-z0-9-]+/[a-z0-9-]+` sebagai pola resmi PDP Blibli dan menolak seluruh URL yang memuat segmen `/jual/`, `/promosi/`, atau parameter query pencarian `?s=`.

## 14. Glossary

- **Manifest V3:** Spesifikasi ekstensi Google Chrome generasi terbaru yang menerapkan background service worker non-persisten, pembatasan ketat terhadap dynamic code execution, serta pemisahan hak akses deklaratif.
- **Side Panel API:** Fitur browser Google Chrome yang menyediakan antarmuka terintegrasi di sisi kanan jendela peramban yang berjalan persisten sepanjang sesi belanja pengguna.
- **Canonical Product Identity:** Struktur data terstandarisasi yang merepresentasikan entitas fisik produk (merk, tipe, spesifikasi kunci, kategori) hasil ekstraksi dan pembersihan data mentah.
- **Candidate:** Entitas data produk alternatif yang ditemukan dari marketplace eksternal untuk dikomparasikan terhadap produk acuan.
- **Match Score:** Nilai numerik berskala 0.00 s/d 1.00 (atau 0 s/d 100) yang mengukur tingkat kesesuaian atribut dan spesifikasi produk antara produk acuan dan kandidat.
- **Deal Score:** Skor kelayakan transaksi terpadu (skala 0 s/d 100) yang dihitung dari rata-rata terbobot komponen harga, kecocokan produk, reputasi penjual, analisis ulasan, dan audit garansi.
- **DOM Selector:** Ekspresi penunjuk elemen dokumen HTML (seperti CSS selector atau XPath) yang dimanfaatkan oleh content script untuk membaca nilai teks pada halaman web.
- **LLM Fallback:** Mekanisme pengalihan proses evaluasi ke Large Language Model saat aturan deterministik berbasis kode menemui kegagalan atau ambiguitas data.
- **UMD-Lite:** Pola pembungkusan definisi modul JavaScript tanpa dependensi eksternal yang mendukung lingkungan eksekusi Node.js CommonJS (`module.exports`) dan konteks browser global (`window.*`).
- **Brief Active Window:** Pola operasional pembukaan tab peramban secara aktif dalam durasi singkat untuk memastikan terjadinya proses hidrasi DOM React/MFE sebelum data diekstrak dan tab ditutup.
- **NativeSearchProtocol:** Protokol generic Chrome Extension yang mengorkestrasikan siklus hidup pembukaan tab, injeksi content script, ekstraksi kartu produk, dan penanganan tantangan keamanan.
- **Gatekeeper:** Modul penyaring berlapis yang bertugas mengeliminasi kandidat produk yang tidak relevan, anomali harga ekstrem, atau aksesoris murni sebelum masuk ke tahap pencocokan spesifikasi.
- **Provenance:** Catatan asal-usul data kandidat yang mencerminkan metode atau penyedia pencarian yang digunakan (`official-api`, `in-house-backend-api`, `native-assisted`, `google-shopping-serp`, `exa-fallback`).
- **Micro-Unit Price:** Format penyimpanan nilai nominal mata uang pada Shopee di mana harga dikalikan dengan faktor 100.000, sehingga memerlukan normalisasi pembagian sebelum disajikan.
