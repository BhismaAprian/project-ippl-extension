# Shopping Intelligence — Technical Architecture Document

> **Document Type:** Spec-Driven Development (SDD) Technical Architecture  
> **Target System:** Shopping Intelligence Chrome Extension (Manifest V3)  
> **Master Reference:** [SPEC.md](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md) (ADR-01 to ADR-18, FR-01 to FR-31, NFR-01 to NFR-23)  
> **Status:** CR-20261204 Standalone Four-API Chrome Extension

---

## 1. Executive Architecture Overview & System Topology

Shopping Intelligence dirancang sebagai asisten keputusan belanja (*decision assistant*) berbasis arsitektur **Chrome Extension Manifest V3**. Sistem mengekstrak informasi produk dari halaman e-commerce aktif, memvalidasi klaim deskripsi terhadap data sistem, mencari penawaran alternatif lintas marketplace, dan menghitung skor kelayakan transaksi terpadu (**Deal Score**) secara deterministik.

Arsitektur sistem dibagi ke dalam empat ruang eksekusi (*execution boundaries*) yang saling terisolasi:

```mermaid
flowchart TD
    subgraph HostPageContext ["1. Tab Marketplace (Host Page Context)"]
        HostDOM["DOM Halaman Produk (Shopee / Tokopedia / Lazada / Blibli)"]
        CS_Detector["Content Script: marketplace-detector.js"]
        CS_Adapters["Marketplace Adapters (UMD-Lite: Shopee / Tokopedia / Lazada / Blibli)"]
        HostDOM <--> CS_Adapters
        CS_Adapters <--> CS_Detector
    end

    subgraph ServiceWorkerContext ["2. Background Runtime (Isolated Service Worker)"]
        SW["service-worker.js (Lifecycle, Tab Orchestration & Cleanup)"]
        SessionStorage[("chrome.storage.session (Active Tab Tracker)")]
        SW <--> SessionStorage
    end

    subgraph SidePanelContext ["3. Chrome Side Panel Runtime (Main Client Canvas - UMD-Lite Shared)"]
        SP_UI["Side Panel Interface: sidepanel.html / sidepanel.js (4-Key Settings)"]
        P_Registry["ProviderRegistry (Prioritas 1-5: Exa -> Magpie -> Native -> Scoped)"]
        P_Exa["ExaProvider (type: auto + deep-lite warranty)"]
        P_Magpie["MagpieProvider (Non-Gated Scraping API, cap 8s)"]
        P_Native["Native Providers (Shopee/Tokopedia/Lazada/Blibli)"]
        NSP["NativeSearchProtocol"]
        Gatekeeper["Gatekeeper"]
        CandidateNorm["CandidateNormalizer"]
        AI_Client["AIClient (Groq <-> Gemini Bidirectional Failover)"]
        LocalStorage[("chrome.storage.local (4 API Keys + URL Cache 24h)")]

        SP_UI <--> P_Registry
        P_Registry --> P_Exa
        P_Registry --> P_Magpie
        P_Registry --> P_Native
        P_Native --> NSP
        NSP --> CandidateNorm
        P_Exa --> Gatekeeper
        P_Magpie --> Gatekeeper
        SP_UI <--> AI_Client
        SP_UI <--> LocalStorage
    end

    subgraph MarketplaceAndCloud ["4. Layanan Cloud Resmi (Direct HTTPS dari Extension)"]
        ExaAPI["Exa API (/search: auto & deep-lite)"]
        MagpieAPI["Magpie Scraping API (/v1/lazada, /tokopedia, /shopee/get_pc)"]
        GroqAPI["Groq API (openai/gpt-oss-120b)"]
        GeminiAPI["Gemini API (gemini-2.5-flash)"]
    end

    %% IPC & HTTP Communication Paths
    SP_UI -- "chrome.tabs.sendMessage (DETECT_PAGE, EXTRACT_PRODUCT, SCROLL_TO_REVIEW)" --> CS_Detector
    CS_Detector -- "ProductRawData, ReviewList" --> SP_UI
    P_Exa -- "HTTPS POST /search (Bearer exaKey)" --> ExaAPI
    P_Magpie -- "HTTPS POST/GET (Bearer magpieKey)" --> MagpieAPI
    NSP -- "chrome.runtime.sendMessage (START_NATIVE_SEARCH)" --> SW
    SW -- "Orkestrasi Brief Active Window (active: true)" --> HostPageContext
    AI_Client -- "HTTPS POST /chat/completions" --> GroqAPI
    AI_Client -- "HTTPS POST :generateContent" --> GeminiAPI
```

---

## 2. Runtime Boundaries & Component Responsibilities

### 2.1 Side Panel Runtime (`extension/sidepanel/`)
- **Peran:** Kanvas antarmuka utama yang beroperasi secara persisten di sisi kanan peramban ([SPEC.md ADR-01](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-01-migrasi-arsitektur-antarmuka-ke-chrome-side-panel-api-bukan-popup-window)).
- **Komponen Kunci:**
  - `sidepanel.js`: Orkestrator alur kerja, penanganan cache lokal, pemanggilan AIClient, pemicu provider pencarian, dan perender komponen antarmuka Playful Geometric.
  - `sidepanel.html` & `sidepanel.css`: Struktur markup semantik dan sistem styling berbasis hard shadow (`4px 4px 0px #000`), border solid 2px, serta kontras tinggi.
- **Isolasi Keamanan:** Berjalan dalam konteks origin ekstensi yang terlindungi (`chrome-extension://<id>/`). Bebas dari batasan Content Security Policy (CSP) halaman web marketplace, sehingga diizinkan memanggil 4 endpoint API eksternal resmi (`api.exa.ai`, `api.magpieiq.com`, `api.groq.com`, dan `generativelanguage.googleapis.com`) secara langsung dengan kunci dari `chrome.storage.local`.

### 2.2 Background Service Worker Runtime (`extension/background/service-worker.js`)
- **Peran:** Pengelola siklus hidup ekstensi dan pengendali manipulasi tab peramban. Service Worker bersifat *event-driven* dan *ephemeral* (dapat dimatikan otomatis oleh browser Chromium saat idle).
- **Tanggung Jawab:**
  1. Mengonfigurasi perilaku Side Panel agar terbuka saat action icon diklik (`chrome.sidePanel.setPanelBehavior`).
  2. Mengorkestrasi protokol **Brief Active Window** ([SPEC.md ADR-04](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-04-protokol-eksekusi-tab-brief-active-window-bukan-background-silent-tab)).
  3. Memantau penutupan tab manual oleh pengguna via `chrome.tabs.onRemoved`.
  4. Menjamin penutupan tab sisa (*orphan tab cleanup*) saat service worker mengalami wake-up via `chrome.storage.session`.

### 2.3 Content Script & Adapter Layer (`extension/content/` & `extension/adapters/`)
- **Peran:** Kode yang diinjeksi ke dalam tab marketplace untuk membaca DOM halaman secara pasif ([SPEC.md ADR-08](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-08-kebijakan-non-evasion-dan-zero-reverse-engineering)).
- **Komponen Kunci:**
  - `marketplace-detector.js`: Router pesan IPC yang menerima sinyal `DETECT_PAGE`, `EXTRACT_PRODUCT`, dan `SCROLL_TO_REVIEW`.
  - `base-adapter.js`, `shopee-adapter.js`, `tokopedia-adapter.js`, `lazada-adapter.js`, `blibli-adapter.js`: Adapter ekstraksi bertingkat berformat **IIFE UMD-Lite** (bebas tabrakan `const BaseClass` antar-script) yang selaras dengan snapshot HTML masing-masing marketplace (`__PAGE_TYPE__` + DOM untuk Tokopedia, JSON-LD + `__moduleData__` + `al:ios:url` untuk Lazada, `__PRODUCT_DETAIL_INITIAL_STATE__` untuk Blibli, dan MFE JSON + JSON-LD untuk Shopee).
  - `native-search-parser.js`: Parser khusus halaman pencarian marketplace untuk mengekstrak kartu produk terhidrasi.

### 2.4 Shared Core Library (`extension/shared/`)
- **Peran:** Pustaka logika bisnis murni yang ditulis dengan pola **UMD-Lite** ([SPEC.md ADR-02](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-02-penerapan-format-modul-umd-lite-bukan-ecmascript-module-esm)), sehingga dapat dijalankan di Node.js (test runner) maupun di konteks ekstensi browser.
- **Komponen Kunci:**
  - `base-search-provider.js` & `provider-registry.js`: Pola registry pencarian bertingkat ([SPEC.md ADR-07](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-07-provider-registry-dengan-hierarki-prioritas-1-sampai-5)).
  - `native-search-protocol.js`: Protokol generik pencarian native ([SPEC.md ADR-06](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-06-nativesearchprotocol-generik-dan-arsitektur-manifest-deklaratif)).
  - `candidate-normalizer.js`: Sanitasi harga, parsing rating, dan transformasi ke skema seragam.
  - `pdp-url-classifier.js`: Klasifikasi URL PDP murni tanpa dependensi DOM.
  - `gatekeeper.js`: Filter 3 lapis anti-aksesoris dan verifikasi relevansi.
  - `query-builder.js`: Pembangun query berjenjang Tier 1, Tier 2, dan Tier 3.

---

## 3. Deep Dive: Cascade Merge Extraction Pattern (Shopee God-Level Scraper)

Shopee menyusun halamannya menggunakan React Micro-Frontend (MFE) dengan hashing nama kelas dinamis. Untuk menjamin ekstraksi data stabil tanpa terpengaruh perubahan kelas CSS, `shopee-adapter.js` menerapkan **Cascade Merge Pattern 3 Lapis**:

```mermaid
flowchart TD
    StartExt["Mulai Ekstraksi Produk: extractProduct()"] --> L1["Layer 1: MFE JSON State Parsing<br/>script[type='text/mfe-initial-data']"]
    L1 -- Sukses --> ParseMFE["Ambil product_attributes, shop_detailed, stock, ratings"]
    L1 -- Gagal / Parsial --> L2["Layer 2: Schema.org JSON-LD<br/>script[type='application/ld+json']"]
    ParseMFE --> L2
    L2 -- Ambil Atribut --> ParseLD["Ambil name, offers.price, ratingValue, seller.name"]
    ParseLD --> L3["Layer 3: Direct DOM & OpenGraph Heuristic Fallback"]
    L2 -- Gagal --> L3
    L3 --> MergeData["Penggabungan Objek (Deep Merge via safe() helper)"]
    MergeData --> MicroUnitCheck{"price > 100,000,000 ?"}
    MicroUnitCheck -- Ya --> DivPrice["Bagi 100,000 (Math.round(val / 100000))"]
    MicroUnitCheck -- Tidak --> RetData["Kembalikan ProductRawData Ternormalisasi"]
    DivPrice --> RetData
```

### 3.1 Rincian Lapisan Ekstraksi
1. **Layer 1 — MFE JSON State (`text/mfe-initial-data`):**
   - Menelusuri seluruh tag `<script type="text/mfe-initial-data">` pada dokumen.
   - Mengurai objek JSON internal untuk memperoleh atribut teknis spesifikasi lengkap (`product_attributes`), data toko resmi (`shop_detailed`), dan status verifikasi toko.
2. **Layer 2 — Schema.org JSON-LD (`application/ld+json`):**
   - Mengambil data semantik terstruktur standar web: nama produk, penawaran harga varian (`offers.price`), mata uang (`priceCurrency`), rating rata-rata (`aggregateRating`), dan total kuantitas ulasan.
3. **Layer 3 — Direct DOM & OpenGraph Heuristics:**
   - Fallback untuk menangkap varian harga yang sedang dipilih aktif oleh pengguna di antarmuka web, serta meta tag OpenGraph (`og:title`, `og:image`, `og:description`).

### 3.2 Penanganan Micro-Unit Harga
Shopee menyimpan nominal harga tertentu dalam format integer mikro (dikalikan 100.000). Contoh: nominal Rp 8.499.000 disimpan sebagai `849900000000`.
- Fungsi `parseCandidatePrice` mendeteksi kondisi jika `price > 100000000`, lalu secara otomatis mengonversinya dengan `Math.round(val / 100000)`.
- Nilai harga di bawah Rp 100 ditolak sebagai data tidak valid (return `null`).

---

## 4. Deep Dive: Generic Native Search Protocol & Tab Lifecycle (ADR-04 & ADR-06)

Protokol pencarian native dirancang untuk mencari produk di marketplace target secara langsung menggunakan peramban pengguna tanpa memicu proteksi bot ([SPEC.md ADR-04](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-04-protokol-eksekusi-tab-brief-active-window-bukan-background-silent-tab) & [ADR-06](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-06-nativesearchprotocol-generik-dan-arsitektur-manifest-deklaratif)).

### 4.1 Sequence Diagram Brief Active Window

```mermaid
sequenceDiagram
    autonumber
    participant UI as Side Panel (sidepanel.js)
    participant NSP as NativeSearchProtocol
    participant SW as Service Worker (service-worker.js)
    participant Tab as Tab Pencarian Sementara (active: true)
    participant CS as Parser Content Script (native-search-parser.js)

    UI->>NSP: search(query, { fingerprint })
    NSP->>NSP: Validasi Query (Anti-Query Kosong)
    NSP->>SW: chrome.runtime.sendMessage(START_NATIVE_SEARCH, { query, manifest })
    
    SW->>SW: registerActiveTab(tabId) di session storage
    SW->>Tab: chrome.tabs.create({ url, active: true })
    
    par Notifikasi Progres
        SW-->>UI: chrome.runtime.sendMessage(SEARCH_PROGRESS, { stage: 'OPENING' })
    and Pemuatan Halaman
        Tab->>Tab: Pemuatan Dokumen HTML Shopee Search
    end

    SW->>Tab: chrome.scripting.executeScript(native-search-parser.js)
    SW-->>UI: chrome.runtime.sendMessage(SEARCH_PROGRESS, { stage: 'WAITING_DOM' })

    SW->>CS: chrome.tabs.sendMessage(EXTRACT_SEARCH_RESULTS, { manifest })
    
    loop Polling Hidrasi DOM (Maks 15 detik)
        CS->>CS: checkBlocked() (Deteksi CAPTCHA / Login Wall)
        alt Terdeteksi Blocked Selector
            CS-->>SW: Return { status: 'BLOCKED' }
        else Kartu Terhidrasi >= minValidCards (5)
            CS->>CS: extractShopeeCard() via [data-sqe="item"]:has(a[href*="-i."])
            CS-->>SW: Return { status: 'OK', candidates: rawCards }
        end
    end

    rect rgb(240, 240, 240)
        Note over SW,Tab: Blok FINALLY: Tab Selalu Ditutup Deterministik
        SW->>Tab: chrome.tabs.remove(tabId)
        SW->>SW: unregisterActiveTab(tabId)
    end

    alt Status == OK
        SW-->>NSP: Return { status: 'OK', candidates }
        NSP->>NSP: CandidateNormalizer.normalizeCandidate()
        NSP-->>UI: Return NormalizedCandidate[]
    else Status == BLOCKED / CANCELLED_BY_USER / TIMEOUT
        SW-->>NSP: Return Error Status
        NSP-->>UI: Throw Error(status) -> Pemicu Fallback ke ExaProvider
    end
```

### 4.2 State Machine Lifecycle Tab Pencarian
1. **OPENING:** Tab baru dibuat dengan `active: true`. ID tab dicatat ke dalam `chrome.storage.session` untuk memastikan cleanup jika browser terhenti mendadak.
2. **WAITING_DOM:** Content script menunggu sinyal `complete` dari browser dan memulai active polling setiap 500ms untuk mendeteksi hidrasi kartu produk.
3. **EXTRACTING:** Mengambil kartu produk yang lolos selektor `:has(a[href*="-i."])` dan `innerText.length > 50`.
4. **CLOSING:** Tab ditutup seketika di dalam blok `finally`, baik ekstraksi berhasil, gagal, maupun terkena interupsi pengguna.

---

## 5. Deep Dive: Provider Registry & Four-API Orchestration (ADR-07 & ADR-17)

`ProviderRegistry` mengorkestrasi penemuan lintas marketplace dengan pola **Cascade Union (Resep H, CR-20261205)** di Side Panel dalam batas waktu total $\le 15$ detik (`NFR-02`):

```mermaid
flowchart TD
    QueryIn["Pemicu Pencarian: discoverCrossMarketCandidates(product, aiData)"] --> P_Exec["Eksekusi Paralel Cascade Union"]
    P_Exec --> ExaDeep["ExaProvider.searchDeep() x2 Partisi<br/>[tokopedia, blibli] + [lazada, shopee] (deep-lite)"]
    P_Exec --> ExaAuto["ExaProvider.search() Wide auto<br/>numResults: 8/domain + excludeDomains + extractPriceExtended"]
    P_Exec --> MagpieP["MagpieProvider (24/7 Non-Gated)<br/>Lazada product-search + Tokopedia search/bulk (cap 8s)"]
    ExaDeep --> Merge["Deduplikasi Kanonikal (Harga Valid Menimpa price=null)"]
    ExaAuto --> Merge
    MagpieP --> Merge
    Merge --> CheckPrice{"Kandidat Lolos GK masih price === null?"}
    CheckPrice -- "Blibli/Lazada/Tokped" --> HtmlMeta["Passive HTML head / JSON-LD Fetch (timeout <= 2500ms)"]
    CheckPrice -- "Shopee (maks 3 URL)" --> GetPc["MagpieProvider.hydrateShopeePdp (/v1/shopee/get_pc, cap 8s)"]
    HtmlMeta --> NativeCheck{"Marketplace berharga < 2 (Blibli/Shopee)?"}
    GetPc --> NativeCheck
    CheckPrice -- "Tidak" --> NativeCheck
    NativeCheck -- "Ya & sisa budget cukup" --> NativeFb["Native Tab Fallback selektif (<= 15s total)"]
    NativeCheck -- "Tidak" --> Done["Kembalikan hingga 15 NormalizedCandidate[]"]
    NativeFb --> Done
```

### 5.1 Spesifikasi Kontrak Interface `BaseSearchProvider`
Setiap provider di `extension/shared/providers/` wajib ditulis dalam format **UMD-Lite (`ADR-02`)** dan mengimplementasikan lima metode abstrak:
```javascript
class BaseSearchProvider {
    getName() { throw new Error('getName() must be implemented'); }
    getProvenance() { throw new Error('getProvenance() must be implemented'); }
    getPriority() { throw new Error('getPriority() must be implemented'); }
    async isAvailable() { throw new Error('isAvailable() must be implemented'); }
    async search(query, options) { throw new Error('search() must be implemented'); }
}
```

### 5.2 Pemetaan Provider Standalone (CR-20261204)
- **Prioritas 2 (`ExaProvider`):** Menjalankan pencarian paralel terpartisi per domain (`tokopedia.com`, `lazada.co.id`, `blibli.com`, `shopee.co.id`) tanpa operator `site:` serta menyediakan `verifyWarranty()` (`type: "deep-lite"`) dengan `outputSchema` ($\le 10$ properti, $\le 2$ level).
- **Prioritas 3 (`MagpieProvider`):** Menjalankan endpoint non-gated 24/7 (Lazada `product-search`, Tokopedia `search/bulk`) dan hidrasi PDP Shopee (`shopee/get_pc`), memblokir seluruh endpoint *approval-gated*, serta berhenti pada batas polling 8 detik atau HTTP `401`/`402`/`403`/`422`/`502`/`503`.
- **Prioritas 4 (`Native Providers`):** `ShopeeNativeProvider`, `TokopediaNativeProvider`, `LazadaNativeProvider`, dan `BlibliNativeProvider` via `NativeSearchProtocol` sebagai jalur pencarian tab interaktif atau fallback.

---

## 6. Deep Dive: IPC Communication & Serialization Safety (ADR-03)

Komunikasi antara Side Panel, Service Worker, dan Content Script memanfaatkan message passing Chrome Extension:

```mermaid
flowchart LR
    subgraph SenderContext ["Pengirim (Side Panel / Protocol)"]
        RawManifest["Manifest Config"]
        Conv["Pola Konversi:<br/>pdpPattern: '-i\\.\\d+\\.\\d+'<br/>rejectPattern: '/find_similar_products/'"]
        RawManifest --> Conv
    end

    subgraph ChromeIPC ["Batas Komunikasi Chrome Runtime (Structured Clone)"]
        Msg["chrome.runtime.sendMessage(payload)"]
        Notice["Objek RegExp murni diubah menjadi {}<br/>Tipe String dipertahankan utuh 100%"]
    end

    subgraph ReceiverContext ["Penerima (native-search-parser.js)"]
        ReceiveMsg["Menerima Payload Manifest"]
        Helper["toRegExp(pattern):<br/>Ubah string kembali ke RegExp operasional"]
        ExecFilter["card.filter(link => pdpRe.test(link))"]
        ReceiveMsg --> Helper --> ExecFilter
    end

    Conv --> Msg --> Notice --> ReceiveMsg
```

### 6.1 Akar Masalah Structured Clone
Saat objek JavaScript dikirimkan melalui `chrome.runtime.sendMessage`, peramban mengeksekusi *Structured Clone Algorithm*. Algoritma ini tidak mendukung serialisasi objek `RegExp`, sehingga ekspresi reguler seperti `/-i\.\d+\.\d+/` tiba di content script dalam bentuk objek kosong `{}`.

### 6.2 Solusi Deserialisasi Defensif
Di content script (`native-search-parser.js`), implementasi helper `toRegExp()` dirancang defensif terhadap tiga variasi input:
```javascript
function toRegExp(value) {
    if (value instanceof RegExp) return value;
    if (typeof value === 'string') {
        const cleaned = value.replace(/^\/|\/[gimsuy]*$/g, '');
        try { return new RegExp(cleaned); }
        catch (e) { return null; }
    }
    // Jika objek kosong {} akibat serialisasi IPC, return null tanpa crash
    return null;
}
```

---

## 7. Deep Dive: Strict Category & Spec Gatekeeper 3 Lapis

Masalah klasik mesin pencari semantik adalah merekomendasikan produk pelengkap atau varian murah yang tidak sebanding (misalnya menyarankan "Matras Angin Tiup Rp 150.000" atau "Sprei Kasur" saat pengguna mencari "Kasur Springbed Rp 3.500.000").

`gatekeeper.js` mengimplementasikan penyaringan disiplin 3 lapis:

```mermaid
flowchart TD
    CandIn["Kandidat Masuk: (candidateTitle, candidatePrice)"] --> L1["Layer 1: Banned Terms Check<br/>Periksa istilah terlarang berdasarkan kategori produk"]
    
    L1 -- Mengandung Kata Terlarang Absolut --> Reject["Tolak Kandidat (return false)"]
    L1 -- Bersih dari Kata Terlarang --> L1_5["Layer 1.5: Smart Dominance & Accessory Guard"]
    
    L1_5 -- Judul Diawali Aksesoris Murni (Bantal Guling, Bed Cover, Sprei) --> Reject
    L1_5 -- Produk Kasur dengan Bonus Aksesoris (+ Gratis 2 Bantal) --> PassL1_5["Loloskan (Entitas Utama Tetap Kasur)"]
    L1_5 -- Bukan Kategori Kasur --> PassL1_5
    
    PassL1_5 --> L2["Layer 2: Core Keywords Check<br/>Wajib memuat kata kunci entitas produk acuan"]
    L2 -- Tidak Memuat Entitas Inti --> Reject
    L2 -- Memuat Entitas Inti --> L3["Layer 3: Price Plausibility Guard"]
    
    L3 -- "Harga Kandidat < 20% Harga Acuan (Anomali Aksesoris)" --> Reject
    L3 -- "Harga Kandidat >= 20% Harga Acuan" --> Accept["Terima Kandidat (return true)"]
```

### 7.1 Kamus Aturan Negatif Bawaan
- **Kategori Kasur / Springbed:** Menolak secara absolut istilah `angin`, `tiup`, `air mattress`, `air bed`, `inflatable`, dan `pompa`.
- **Kategori Laptop:** Menolak `tas`, `sleeve`, `case`, `cooler`, `stand`, `adaptor`, dan `keyboard protector`.
- **Kategori RAM:** Menolak `caddy`, `enclosure`, `baut`, `bracket`, dan `obeng`.
- **Kategori Smartphone:** Menolak `case`, `casing`, `silicone`, `tempered glass`, `antigores`, dan `dus box`.

---

## 8. Deep Dive: Interactive Review Intelligence & DOM Synchronicity

Review Intelligence tidak sekadar merangkum teks ulasan, melainkan menghubungkan hasil analisis AI langsung ke elemen DOM fisik di halaman Shopee melalui mekanisme **Interactive Click-to-Scroll**:

```mermaid
sequenceDiagram
    autonumber
    participant User as Pengguna
    participant SP as Side Panel UI
    participant CS as Content Script (marketplace-detector.js)
    participant DOM as DOM Komentar Shopee

    User->>SP: Klik pada kartu ringkasan ulasan (Pros / Cons / Red Flags)
    SP->>CS: chrome.tabs.sendMessage(SCROLL_TO_REVIEW, { cmtId, index })
    
    CS->>DOM: Cari elemen via selector [data-cmtid="..."] atau [data-si-review-idx="..."]
    
    alt Elemen Ditemukan di Viewport
        CS->>DOM: scrollIntoView({ behavior: 'smooth', block: 'center' })
        CS->>DOM: Sematkan kelas CSS .si-review-highlight
        Note over DOM: Animasi pulsasi highlight kuning aktif selama 3.5 detik
    else Elemen Belum Terhidrasi (Lazy Load)
        CS->>DOM: Eksekusi Progressive Deep Scroll (scrollBy +350px)
        CS->>DOM: Picu synthetic scroll & resize events
        loop Polling DOM (Maksimal 3.5 detik)
            CS->>DOM: Cari ulang elemen komentar
        end
        CS->>DOM: scrollIntoView & sematkan .si-review-highlight
    end
```

---

## 9. Deep Dive: Warranty Audit & Discrepancy Detection

Fitur ini mengaudit integritas informasi penjual dengan membandingkan klaim tertulis terhadap data sistem:

1. **Ekstraksi Atribut Sistem:** Membaca field `Jenis Garansi` dan `Masa Garansi` dari `product_attributes` MFE JSON Shopee.
2. **Ekstraksi Deskripsi Bebas:** Memindai teks deskripsi produk menggunakan regex pencocokan garansi resmi:
   `/(?:garansi\s+resmi|garansi\s+distributor|garansi\s+toko)\s*(\d+)?\s*(tahun|thn|bulan|bln)?/i`
3. **Pencocokan Diskrepansi:**
   - Jika deskripsi mengklaim *"Garansi Resmi 1 Tahun"*, namun sistem Shopee mencatat *"Tidak Ada Garansi"* atau *"Garansi Toko 7 Hari"*, sistem menetapkan status bahaya (**High Risk Discrepancy**).
   - Menghasilkan status terstandarisasi: **OK**, **CHECK**, atau **UNCLEAR**.

---

## 10. Deep Dive: Deal Score Engine & Multi-Factor Decision Matrix

Deal Score adalah skor agregat tunggal (skala 0 s/d 100) yang menentukan bobot kelayakan pembelian sebelum checkout ([SPEC.md FR-25 & FR-26](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#fr-25-kalkulasi-deal-score-terbobot)):

$$\text{Deal Score} = (S_{\text{price}} \times 0.25) + (S_{\text{match}} \times 0.25) + (S_{\text{seller}} \times 0.20) + (S_{\text{review}} \times 0.15) + (S_{\text{warranty}} \times 0.15)$$

### 10.1 Pemetaan Rekomendasi Tindakan
- **BUY (Deal Score 75 – 100):** Penawaran sangat layak. Harga kompetitif, spesifikasi terverifikasi cocok, seller bereputasi tinggi, ulasan positif, dan garansi resmi valid.
- **CHECK (Deal Score 50 – 74):** Penawaran membutuhkan kehati-hatian. Ditemukan kompromi minor (misalnya diskrepansi garansi distributor atau ada kandidat lebih murah di platform lain).
- **WAIT (Deal Score < 50):** Penawaran berisiko tinggi. Terdeteksi anomali harga mencurigakan, reputasi seller rendah, ulasan sarat keluhan cacat barang, atau garansi tidak jelas.

---

## 11. Deep Dive: Deep Enrichment & Smart Fallback Pipeline (ADR-09)

Pada halaman hasil pencarian (*Search Result Page* / SRP), marketplace sering kali merender kartu tanpa harga atau rating (*data sparsity*). Untuk mengatasi ini tanpa membebani browser pengguna, diterapkan arsitektur **Deep Enrichment & Smart Fallback**:

```mermaid
sequenceDiagram
    autonumber
    participant SP as Side Panel / Protocol
    participant SW as service-worker.js
    participant PDP as Tab Tersembunyi (active: false)
    participant ADP as Marketplace Adapter (PDP)

    SP->>SW: Kirim kandidat hasil pencarian (kandidat dengan price: null)
    SW->>SW: Filter kandidat (price === null && matchType in [EXACT, EQUIVALENT])
    SW->>SW: Batasi maksimal 3 kandidat (slice 0..3)

    loop Eksekusi Sekuensial (Maksimal 3 Tab)
        SW->>PDP: chrome.tabs.create(url, active: false)
        SW->>SW: registerActiveTab(tabId) di session storage
        PDP-->>SW: Tunggu event status: complete
        SW->>PDP: chrome.scripting.executeScript(extractPdpData)
        PDP->>ADP: adapter.extractProduct()
        ADP-->>PDP: { price, rating, seller }
        PDP-->>SW: Kembalikan data harga & rating terhidrasi
        SW->>SW: Perbarui kandidat: candidate.price, candidate.rating
        SW->>PDP: chrome.tabs.remove(tabId) [Wajib di finally block]
        SW->>SW: unregisterActiveTab(tabId)
    end

    SW-->>SP: Kembalikan daftar kandidat ter-enrich
```

### 11.1 Invarian Keamanan dan Isolasi Tab
1. **Strictly Sequential (Anti-Spam Tab):** Eksekusi enrichment dilakukan satu per satu menggunakan iterasi `for...of`, melarang `Promise.all` paralel agar tidak terjadi lonjakan memori atau tab storm.
2. **Tab Tersembunyi (`active: false`):** Tab dibuka di latar belakang tanpa mencuri fokus pengguna.
3. **Pembersihan Mutlak (`finally` cleanup):** Tab selalu ditutup pada blok `finally`, bahkan saat terjadi navigasi gagal, script injection error, atau timeout.
4. **Smart Fallback SRP:** Sebelum pemicuan tab PDP, parser di halaman pencarian (`native-search-parser.js`) terlebih dahulu memeriksa metadata `script[type="application/ld+json"]` pada halaman search untuk menghemat pembukaan tab baru.

### 11.2 Pinned Analysis Session & Progressive SRP Candidate Collector
1. **Ephemeral Tab Registry (`chrome.storage.session`):** Service Worker mendaftarkan `si_ephemeral_pending` sebelum `chrome.tabs.create()` dan menyimpan `si_ephemeral_tabs` sepanjang siklus hidup tab pencarian maupun enrichment sehingga `sidepanel.js` mengabaikan event aktivasi tab sementara tersebut.
2. **Pinned Session Guard:** Saat pengguna berpindah ke tab non-ephemeral sementara sesi analisis PDP terkunci atau masih berjalan (`isProcessing`), Side Panel menahan UI saat ini dan menampilkan banner non-destruktif *"Tab lain aktif"* disertai tombol *"Analisis Tab Ini"*.
3. **In-Tab Collection & Multi-Context Scoped Shadow-DOM Suite (`srp-collector.js` + `srp-inpage-overlay.js` + `pdp-action-bar.js` + `shop-research-bar.js`):** Pada halaman SRP (`classifyPageType(url).pageType === 'SRP'`), `srp-collector.js` mengekstrak kartu **Shopee**, **Tokopedia PCRV4**, **Lazada**, serta **Blibli** hingga `200+` produk unik dengan penyapuan viewport penuh sebelum pindah halaman, waiter `MutationObserver` (maks `8000 ms` + jeda sopan `800–1200 ms`), persistensi ganda (`si_active_srp_job_v1` + `sessionStorage`) terikat `(marketplace, normalizedKeyword)`, dan tombol hentikan aktif (`Mengumpulkan... klik untuk berhenti`), serta menghentikan proses seketika saat `BLOCKED` sesuai `ADR-08`. Pada halaman Toko (`classifyPageType(url).pageType === 'SHOP'`, termasuk sub-tab Tokopedia `/<slug>/product`), `#si-shop-research-bar` memanen katalog penuh hingga `250` SKU melalui auto-tab **Semua Produk**, auto-pagination, deteksi stok habis (`.shop-sold-out-items-view .shop-collection-view__item` pada Shopee), centang `Sertakan produk habis`, dan badge `Health Score` Pareto 80/20 (`ADR-27`).

---


## 12. Deep Dive: Phase 6 Web App Command Center & Extension Sync (`CR-20261129` / `ADR-18`)

```mermaid
flowchart TD
    subgraph WebCommandCenter ["Web App Command Center (Next.js App Router @ localhost:3001)"]
        WebAuth["Google OAuth (/login)"]
        WebAssistant["AI Conversational Bundler (/assistant)"]
        WebTryOn["Adaptive Try-On & My Gear (/try-on, /gear)"]
        WebWatchlist["Smart Watchlist & Recharts (/watchlist)"]
    end

    subgraph BackendAPI ["Backend Engine (Node.js + Express @ localhost:3000)"]
        DiscoveryRouter["Discovery Router: Magpie (TTL 6h) -> Exa Cloud API"]
        BundlerSvc["Bundler Service (Groq + Gatekeeper)"]
        TryOnRouter["Try-On Router (Face/Room/My Gear Guard)"]
        SyncAPI["Sync, Watchlist & Pending Bundles API (JWT Auth)"]
        WatchlistJob["Watchlist Price Checker Worker"]
    end

    subgraph SupabaseCloud ["Supabase Cloud (PostgreSQL + RLS + Storage + Realtime)"]
        DB[("users, user_gear, products, price_history, watchlists, bundles, bundle_items")]
        Bucket[("Private Bucket: tryon-uploads")]
        Realtime["Supabase Realtime Channels"]
    end

    subgraph ChromeExtension ["Chrome Extension MV3 (extension/)"]
        ExtSW["service-worker.js (onMessageExternal + chrome.alarms fallback)"]
        ExtSP["sidepanel.js (Active Realtime Listener + Watchlist Sync + Checklist)"]
    end

    WebAuth -- "OAuth Session" --> SupabaseCloud
    WebAuth -- "chrome.runtime.sendMessage (SYNC_AUTH_SESSION)" --> ExtSW
    WebAssistant -- "POST /api/assistant/chat & prepare-cart" --> BundlerSvc
    WebTryOn -- "POST /api/tryon/analyze & DELETE /photo" --> TryOnRouter
    WebWatchlist <--> Realtime
    BundlerSvc --> DiscoveryRouter
    TryOnRouter --> Bucket
    SyncAPI --> DB
    WatchlistJob --> DiscoveryRouter
    WatchlistJob --> DB
    DB --> Realtime
    Realtime -- "Watchlist / Bundle READY_FOR_CHECKOUT" --> ExtSP
    ExtSW -- "chrome.alarms -> GET /api/bundles/pending-checkout" --> SyncAPI
    ExtSP -- "POST /api/sync/product & /api/watchlist" --> SyncAPI
```

### 12.1 Ketahanan Sinkronisasi MV3, Live Extension Bridge (`v1.6.0`) & Assistive Cart Handoff
1. **Extension $\rightarrow$ Web App (`OPEN_DASHBOARD_WITH_SESSION`):** Klik **`Buka Dashboard`** atau **`Analisa Toko Ini & Kirim ke Dashboard`** pada Shadow DOM (`srp-inpage-overlay.js`, `pdp-action-bar.js`, `shop-research-bar.js`) di **4 marketplace** maupun Side Panel membuka rute terkait di `http://localhost:3001` (`?source=extension&extId=<chrome.runtime.id>&session=<id>` atau `&project=` / `&shop=`). `WorkspaceContext.tsx` membaca parameter URL (`?session=` / `?sessionId=`, `?project=`, `?shop=`) dan `web/src/lib/extension-bridge.ts` menyimpan `extId` ke `localStorage` serta menyinkronkan dua arah via `externally_connectable`.
2. **Unified Web Command Center, Store Intelligence & Hybrid Mirroring (`web/src/app/`):** Selain `Riset Produk`, `Riset Pasar` + `HistoricalTrendDiffPanel`, `/riset-toko` kini menyediakan **Audit Pareto 80/20 & Kesehatan Katalog** (`Health Score 0–100`), **Out-of-Stock Opportunity Sniper** (dengan aksi 1-klik ke project riset & cek 4 marketplace), dan **Cross-Platform Store Mirroring** (cocok lokal 0-API + endpoint server `POST /api/ai/store-mirror` via Exa & Gemini 2.5 Flash serta fallback deterministik `NFR-06`). Kunci API tetap hanya dibaca di server Next.js (`NFR-11`) dengan Mode Tamu lokal (`localStorage`).
3. **Dual-Path Assistive Cart Handoff (`Zero Auto-Checkout`):** Tombol **"Siapkan Keranjang"** meneruskan bundle `READY_FOR_CHECKOUT` langsung via `PREPARE_ASSISTIVE_CART` (`externally_connectable`) maupun jalur Realtime/polling `chrome.alarms`. Ekstensi hanya membuka tab produk dan menampilkan daftar periksa varian di Side Panel; seluruh aksi pembelian dilakukan manual oleh pengguna.

---

## 12. Cross-Reference to Architecture Decision Records

| Nomor ADR | Judul Keputusan Arsitektur | Dokumen Rujukan | Komponen / Berkas Implementasi |
| :--- | :--- | :--- | :--- |
| **ADR-01** | Chrome Side Panel API (Bukan Popup) | [SPEC.md ADR-01](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-01-migrasi-arsitektur-antarmuka-ke-chrome-side-panel-api-bukan-popup-window) | `extension/manifest.json`, `extension/sidepanel/` |
| **ADR-02** | UMD-Lite Format (Bukan ESM Native) | [SPEC.md ADR-02](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-02-penerapan-format-modul-umd-lite-bukan-ecmascript-module-esm) | `extension/shared/*.js`, `extension/adapters/*.js` |
| **ADR-03** | String Patterns untuk Serialisasi IPC | [SPEC.md ADR-03](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-03-pola-string-pattern-untuk-parameter-antar-proses-bukan-objek-regexp) | `extension/manifest/marketplace-manifest/shopee.js`, `extension/content/native-search-parser.js` |
| **ADR-04** | Brief Active Window Tab Lifecycle | [SPEC.md ADR-04](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-04-protokol-eksekusi-tab-brief-active-window-bukan-background-silent-tab) | `extension/background/service-worker.js` |
| **ADR-05** | `:has()` & Ekstraksi Hibrida Tailwind | [SPEC.md ADR-05](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-05-selektor-semantik-has-dan-strategi-ekstraksi-hibrida-untuk-tailwind-css) | `extension/content/native-search-parser.js` |
| **ADR-06** | Generic NativeSearchProtocol & Manifest | [SPEC.md ADR-06](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-06-nativesearchprotocol-generik-dan-arsitektur-manifest-deklaratif) | `extension/shared/native-search-protocol.js` |
| **ADR-07** | Native Provider Registry & Cloud Fallback | [SPEC.md ADR-07](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-07-provider-registry-dengan-hierarki-prioritas-1-sampai-5) | `extension/shared/provider-registry.js`, `extension/shared/providers/` |
| **ADR-08** | No Evasion & Batas Etis Endpoint Publik | [SPEC.md ADR-08](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-08-kebijakan-non-evasion-dan-batas-etis-akses-endpoint-publik) | `extension/content/native-search-parser.js`, `extension/shared/gatekeeper.js`, `backend/src/` |
| **ADR-09** | Deep Enrichment & Smart Fallback | [SPEC.md ADR-09](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-09-deep-enrichment--smart-fallback-untuk-mengatasi-data-sparsity-pada-hasil-pencarian) | `extension/background/service-worker.js`, `extension/content/native-search-parser.js` |
| **ADR-11** | Multi-Layer Image Extraction | [SPEC.md ADR-11](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-11-ekstraksi-gambar-multi-lapis-multi-layer-image-extraction--enrichment) | `extension/manifest/marketplace-manifest/`, `extension/content/native-search-parser.js` |
| **ADR-12** | Stratified Search & Query Expansion | [SPEC.md ADR-12](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-12-pencarian-bertingkat-terstratifikasi-lintas-marketplace-dan-query-expansion) | `extension/shared/query-builder.js`, `extension/shared/search-client.js`, `extension/shared/provider-registry.js` |
| **ADR-13** | Gatekeeper v2 & Hard Negative Filter | [SPEC.md ADR-13](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-13-gatekeeper-v2--multi-layer-hard-negative-filtering) | `extension/shared/gatekeeper.js`, `extension/shared/ai-client.js` |
| **ADR-14** | In-House JSON/GraphQL Extraction (Removed by CR-20261130) | [SPEC.md ADR-14](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-14-in-house-jsongraphql-extraction-menggantikan-adr-10--exa-first) | Discovery router cloud-backed; marketplace parsing removed |
| **ADR-17** | Magpie Scraping API Non-Gated & 8s Polling Cap | [SPEC.md ADR-17](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-17-magpie-scraping-api-non-gated-integration--hard-polling-cap-cr-20261204) | `extension/shared/providers/magpie-provider.js`, `extension/shared/provider-registry.js` |
| **ADR-18** | Web App Command Center & Ketahanan Realtime MV3 (Pasif) | [SPEC.md ADR-18](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-18-web-app-command-center-supabase-rls--ketahanan-realtime-mv3) | `extension/background/service-worker.js`, `extension/sidepanel/sidepanel.js` |
| **ADR-19** | Dual-LLM Bidirectional Failover & Exa Deep-Lite | [SPEC.md ADR-19](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-19-dual-llm-engine-groq--gemini-bidirectional-failover--exa-deep-lite-warranty-grounding) | `extension/shared/ai-client.js`, `extension/shared/providers/exa-provider.js` |
| **ADR-20** | Pinned Session Guard & Progressive SRP Collector | [SPEC.md ADR-20](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-20-pinned-session-guard--progressive-in-tab-srp-extraction-cr-20261205) | `extension/background/service-worker.js`, `extension/content/srp-collector.js`, `extension/sidepanel/sidepanel.js` |
| **ADR-21** | Auto Multi-Star Review Harvester, Local Phase 5 & Dual-Mode 3 Pillars | [SPEC.md ADR-21](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-21-auto-multi-star-review-state-machine-local-first-phase-5--dual-mode-side-panel-cr-20261207) | `extension/adapters/shopee-adapter.js`, `extension/shared/variant-review-analyzer.js`, `extension/shared/price-history-store.js`, `extension/shared/project-basket.js`, `extension/shared/seller-calculator.js`, `scripts/verify-chrome-e2e.js` |
| **ADR-22** | Risetika-Style SRP Keyword Research Mode & Market Size Analytics | [SPEC.md ADR-22](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-22-risetika-style-srp-keyword-research-mode-auto-pagination-200--market-size-analytics-cr-20261207-v1-2-0--v120) | `extension/shared/keyword-research-store.js`, `extension/content/srp-collector.js`, `extension/sidepanel/sidepanel.js` |
| **ADR-23** | Scoped Shadow-DOM In-Page SRP Market Research UI & Worker Relay | [SPEC.md ADR-23](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-23-scoped-shadow-dom-in-page-srp-market-research-ui-810-bar-interactive-charts-csv-16-column-export--service-worker-api-relay-cr-20261207-v1-2-0-inpage) | `extension/content/srp-inpage-overlay.js`, `extension/background/service-worker.js`, `extension/manifest.json` |
| **ADR-24** | Lean Dual-Persona Web Dashboard, Server-Side Multi-Agent AI & Guest Bridge | [SPEC.md ADR-24](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-24-lean-dual-persona-web-dashboard-server-side-multi-agent-ai-routes--guest-first-extension-bridge-cr-20261207-v1-3-0) | `web/src/app/seller/`, `web/src/app/assistant/`, `web/src/app/api/ai/`, `web/src/lib/extension-bridge.ts`, `web/supabase/migrations/002_seller_keyword_sessions.sql` |
| **ADR-25** | Unified `DESIGN.md` Visual System, Verified SRP Selectors, Multi-Context Shadow DOM & Project/Shop Stores | [SPEC.md ADR-25](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-25-unified-designmd-visual-system-verified-offline-srp-selectors-shopee--tokopedia-pcrv4-multi-context-shadow-dom-suite--projectshop-local-stores-cr-20261207-v1-4-0) | `extension/shared/seller-project-store.js`, `extension/shared/shop-research-store.js`, `extension/content/pdp-action-bar.js`, `extension/content/shop-research-bar.js`, `web/src/components/AppShell.tsx`, `web/src/app/riset-*` |
| **ADR-26** | Unified Sold Parser, Empirical Lazada/Blibli Extraction Guards & Local Snapshot Retention | [SPEC.md ADR-26](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-26-unified-cross-marketplace-sold-parser-empirical-lazadablibli-extraction-guards--deterministic-local-snapshot-retention-cr-20261208-v1-5-0) | `extension/manifest/marketplace-manifest/lazada.js`, `extension/manifest/marketplace-manifest/blibli.js`, `extension/content/native-search-parser.js`, `extension/content/srp-collector.js`, `extension/shared/keyword-research-store.js`, `extension/shared/shop-research-store.js`, `web/src/components/HistoricalTrendDiffPanel.tsx` |
| **ADR-27** | Self-Contained Shop Harvester, Full-Viewport Virtualized Sweep, Dual Persistence & Store Mirroring | [SPEC.md ADR-27](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-27-self-contained-shop-catalog-harvester-full-viewport-virtualized-sweep-dual-layer-harvest-persistence--hybrid-store-mirroring-cr-20261209-v1-6-0) | `extension/shared/pdp-url-classifier.js`, `extension/shared/shop-research-store.js`, `extension/content/shop-research-bar.js`, `extension/content/srp-collector.js`, `extension/content/srp-inpage-overlay.js`, `web/src/app/api/ai/store-mirror/route.ts`, `web/src/app/riset-toko/page.tsx` |

| **ADR-28** | Two-Way Timestamp-Merged Cloud Persistence with Anti-Sample-Pollution & Guest-First Resilience | [SPEC.md ADR-28](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-28-two-way-timestamp-merged-cloud-persistence-with-anti-sample-pollution--guest-first-resilience-cr-20261209-v1-7-0) | `web/supabase/migrations/002_seller_keyword_sessions.sql`, `web/supabase/migrations/003_seller_projects_shops_history.sql`, `web/src/lib/cloud-sync.ts`, `web/src/components/WorkspaceContext.tsx`, `web/src/components/AppShell.tsx`, `web/src/app/auth/callback/route.ts`, `extension/background/service-worker.js` |
| **ADR-29** | Supabase as Primary Source of Truth with Extension L1 Cache, Auto-Refresh JWT & Offline Queue | [SPEC.md ADR-29](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-29-supabase-as-primary-source-of-truth-with-extension-l1-cache-auto-refresh-jwt--offline-queue-cr-20261209-v1-8-0) | `web/supabase/migrations/004_extension_pdp_audits_and_watchlist.sql`, `extension/shared/supabase-cloud-client.js`, `extension/background/service-worker.js`, `extension/sidepanel/sidepanel.js`, `web/src/components/WorkspaceContext.tsx` |
| **ADR-30** | Clean Light Editorial Bento Ledger, Universal Pagination & Retirement of Buyer Watchlist / Price History | [SPEC.md ADR-30](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-30-clean-light-editorial-bento-ledger-universal-pagination--retirement-of-buyer-watchlist--price-history-cr-20261209-v1-9-0) | `DESIGN.md`, `web/src/app/globals.css`, `web/src/components/LedgerPagination.tsx`, `web/src/components/BentoCharts.tsx`, `web/src/components/AppShell.tsx`, `extension/sidepanel/`, `extension/content/` |
| **ADR-31** | Exa Deep Search Parallel 4-Domain Synthesis (`Exa.txt`), Persistent Per-Entity Copilot Memory & Product-Matched HPP Guard | [SPEC.md ADR-31](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-31-exa-deep-search-parallel-4-domain-synthesis-exatxt-persistent-per-entity-copilot-memory--product-matched-hpp-guard-cr-20261210-v1-10-0) | `web/src/lib/exa-marketplace-search.ts`, `web/src/lib/copilot-context-builder.ts`, `web/src/lib/marketplace-brand.ts`, `web/src/components/AddToProjectModal.tsx`, `web/src/components/GlobalCopilotDrawer.tsx`, `web/src/app/api/ai/margin-advisor/route.ts` |
| **ADR-32** | Server-Side SSRF-Guarded Media Mirroring (`product-images`), Unified `review_intelligence` Persistence & Floating Editorial Bento Architecture | [SPEC.md ADR-32](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-32-server-side-ssrf-guarded-media-mirroring-product-images-unified-review_intelligence-persistence--floating-editorial-bento-architecture-cr-20261210-v1-11-0) | `web/supabase/migrations/005_review_intelligence_and_media_persistence.sql`, `web/src/lib/server/media-guard.ts`, `web/src/app/api/media/persist-image/route.ts`, `web/src/app/api/review-intelligence/route.ts`, `web/src/components/ReviewAuditStudio.tsx`, `web/src/app/tren-historis/page.tsx` |
| **ADR-33** | Dual-Mode Storage Upload `product-images`, Same-Origin Next.js Consolidation & Deterministic Title/VS Engine | [SPEC.md ADR-33](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-33-dual-mode-storage-upload-product-images-same-origin-nextjs-consolidation--deterministic-titlevs-engine-cr-20261211-v1-12-0) | `web/supabase/migrations/006_rls_initplan_optimization.sql`, `web/src/app/api/media/persist-image/route.ts`, `web/src/lib/supabase/client.ts`, `web/src/lib/title-builder.ts`, `web/src/components/TitleGeneratorModal.tsx`, `web/src/components/EntityComparisonVsPanel.tsx` |
| **ADR-34** | Single-Vercel Public/Workspace Route Split, Midtrans Snap Sandbox SHA-512 Verification & Fair Free-vs-Pro Quota Guard | [SPEC.md ADR-34](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-34-single-vercel-publicworkspace-route-split-midtrans-snap-sandbox-sha-512-verification--fair-free-vs-pro-quota-guard-cr-20261213-v1-13-0) | `web/supabase/migrations/007_subscriptions_and_payments.sql`, `web/src/app/page.tsx`, `web/src/app/dashboard/page.tsx`, `web/src/app/privacy/page.tsx`, `web/src/lib/midtrans.ts`, `web/src/lib/subscription.ts`, `web/src/app/api/payments/*/route.ts`, `web/src/components/UpgradeProModal.tsx` |
| **ADR-35** | Sequential 1-Tab Brief Active Window Review Queue with 24h Cache, Origin Tab Restoration & Immediate CAPTCHA Halt | [SPEC.md ADR-35](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-35-sequential-1-tab-brief-active-window-review-queue-with-24h-cache-origin-tab-restoration--immediate-captcha-halt-cr-20261214-srp-review-queue) | `extension/shared/review-harvest-queue.js`, `extension/shared/seller-project-store.js`, `extension/background/service-worker.js`, `extension/content/srp-inpage-overlay.js`, `web/src/lib/extension-bridge.ts`, `web/src/app/riset-produk/page.tsx` |
| **ADR-36** | User-Guided Direct PDP Tab Harvest with Persistent Intent TTL, Hash Fallback & Canonical Product Key Binding | [SPEC.md ADR-36](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md#adr-36-user-guided-direct-pdp-tab-harvest-with-persistent-intent-ttl-hash-fallback--canonical-product-key-binding-cr-20261214-pdp-direct-review-harvest) | `extension/shared/seller-project-store.js`, `extension/content/pdp-action-bar.js`, `extension/background/service-worker.js`, `web/src/lib/extension-bridge.ts`, `web/src/components/WorkspaceContext.tsx`, `web/src/app/riset-produk/` |

---

### 12.2 Pembaruan Topologi UI Terpadu (`v1.9.0` — `ADR-30`)
1. **Clean Light Editorial Bento:** Seluruh kartu utama di `web/src/` dan `extension/` memakai permukaan `#FFFFFF` (`border: 1px solid #E6E6E0`) di atas kanvas `#F4F4F2`, teks karbon `#1A1918`, penjelasan bahasa awam 1 baris `#52524C`, dan aksen Vermilion terukur (`#D44318`/`#E85324`) pada *Semi-Donut 180°*, batang progres arsir 45°, grafik tren halus, garis aksen kiri `3px`, dan titik indikator.
2. **Paginasi Universal:** `<LedgerPagination />` (`10 / 25 / 50`) terpasang pada seluruh tabel/daftar Web dengan reset otomatis ke halaman `1` saat filter/pencarian berubah; Side Panel dan SRP In-Page Overlay menggunakan paginasi ringkas `< 1 2 3 >`.
3. **Penyederhanaan Mode Pembeli:** Fitur Watchlist Pembeli dan Riwayat Harga (`price-history-store.js`, `si_local_watchlist_v1`, `si_price_history_v1`, rute `/watchlist`) dihentikan dari antarmuka dan runtime aktif; Mode Pembeli fokus pada Kelayakan Beli (`LAYAK BELI`/`PERLU CEK`/`TUNDA`), Perbandingan Harga 4 Marketplace, serta Ringkasan Ulasan & Garansi. Sinkronisasi cloud Supabase tetap aktif penuh untuk `keyword_sessions`, `seller_projects`, `shop_research_snapshots`, `market_history_snapshots`, dan `pdp_audit_snapshots`.

---

### 12.3 Arsitektur Exa Deep Search 4 Marketplace, Copilot Memori Per Entitas & HPP Cerdas (`v1.10.0` — `ADR-31`)
1. **Exa Deep Search 4-Marketplace (`web/src/lib/exa-marketplace-search.ts`):** Mengorkestrasi 4 panggilan paralel berbasis `includeDomains` (`shopee.co.id`, `tokopedia.com`, `lazada.co.id`, `blibli.com`) menggunakan `Authorization: Bearer`, `type: "deep-lite"`/`"deep"` (dengan fallback otomatis ke `"auto"`), `contents: { highlights: true }`, `objective`, `systemPrompt`, dan `outputSchema` (`<= 10` properti total, `<= 2` level nesting). Seluruh fitur 4-MP menampilkan `<MarketplaceSearchProgress />` (3 tahap) dan `<FourMarketResultsGrid />` dengan warna brand resmi (`#EE4D2D`, `#00AA5B`, `#0F146D`, `#0086CA`).
2. **Per-Entity Copilot Memory (`web/src/lib/copilot-context-builder.ts` & `GlobalCopilotDrawer.tsx`):** Menyerialkan Top 15 SKU, produk habis stok, Pareto 80/20, mirroring 4 marketplace, unit ekonomi HPP, dan keluhan bintang 1-2 ke konteks `<= 12000` karakter dengan riwayat percakapan `12` pesan yang disimpan terpisah per `memoryKey` (`shop::...`, `market::...`, `project::...`) di `sessionStorage` (`si_copilot_memory_v1`).
3. **Mandatory Project Picker & Product-Matched HPP:** Seluruh aksi `+ Riset Produk` wajib melalui `<AddToProjectModal />`. `competitor-lab` memvalidasi kesesuaian kategori via `findRelevantMarketMedian()` dan menilai kewajaran harga jual lewat `POST /api/ai/margin-advisor`, serta seluruh keluhan dummy diganti bukti keluhan nyata.

---

### 12.4 Arsitektur Review Intelligence DB, Persistensi Media Storage & Floating UI (`v1.11.0` — `ADR-32`)
1. **Review Intelligence & Auto-Harvester (`005` + Shopee & TikTok Shop):** Tabel `public.review_intelligence` menyimpan `reviews_json`, `rating_distribution_json` (1-5), `ai_summary_json`, dan `evidence_sources_json` dengan RLS `(SELECT auth.uid()) = user_id` serta cache lokal `si_review_intelligence_v1` (`NFR-15`). Ekstensi memanen ulasan pasif dari Shopee dan TikTok Shop / Shop|Tokopedia (`ADR-02` & `ADR-08`).
2. **SSRF-Safe Image Mirroring (`/api/media/persist-image`):** Memvalidasi URL `https:`, mengecek IP DNS & hop redirect secara manual (`media-guard.ts`), memverifikasi MIME `image/*` (`<= 2 MB`), lalu mengunggah terdeduplikasi SHA-256 ke bucket Supabase `product-images` via `SUPABASE_SERVICE_ROLE_KEY` server-only (`NFR-11`).
3. **Floating Shell, `/tren-historis` & `<ReviewAuditStudio />`:** Sidebar dan header melayang (`rounded-2xl`), sub-tab anti-scroll pada `/riset-pasar` dan `/riset-toko`, halaman `/tren-historis`, foto produk di hasil 4-MP Exa, dan studio audit ulasan interaktif terpaginasi.

---

### 12.5 Arsitektur Single-Server Deployment, Layperson Chart, Title Builder & VS Comparison (`v1.12.0` — `ADR-33`)
1. **Single-Server & Dual-Mode Media Persistence:** `web/src/lib/supabase/client.ts` menstandarkan `getBackendApiUrl()` ke same-origin `''` untuk `/api/gear` dan `/api/tryon/*`, sementara `/api/media/persist-image` mendukung jalur service-role global maupun unggah sesi user `${user.id}/${scope}/${sha256}.${ext}` (`upsert: true`). Ekstensi menyimpan origin Web App dinamis (`si_web_app_base_url_v1`) dan seluruh policy RLS `001`–`004` dioptimalkan melalui `006_rls_initplan_optimization.sql`.
2. **Layperson Market Chart & Title/VS Engine:** `srp-inpage-overlay.js` dan `MarketResearchWorkspace.tsx` menampilkan gauge semi-lingkaran `0–100`, 4 kartu diagnostik ramah awam beserta patokan praktis, dan label nominal langsung di atas tiap batang. `<TitleGeneratorModal />` + `/api/ai/title-builder` menyusun judul SEO `95 - 255` karakter + kisaran harga P25-Median, sedangkan `<EntityComparisonVsPanel />` menghadirkan duel `VS` 7 baris adil pada `/riset-toko` (`Bandingkan 2 Toko (VS)`) dan `/riset-pasar`.

---

### 12.6 Arsitektur Single-Vercel Public/Workspace Split, Tactile Motion System & Sandbox Readiness (`v1.13.0` — `ADR-34`)
1. **Public vs Workspace Layout (`AppShell.tsx`):** Rute `/` (Landing Page Editorial Asimetris `7:5` & `4:8`) dan `/privacy` (Kebijakan Privasi Chrome Web Store) dirender dalam mode publik full-width tanpa header/navigasi workspace internal, sementara Executive Dashboard berada di `/dashboard` dan menjadi target redirect default autentikasi serta ekstensi Chrome.
2. **Zero-Dependency Tactile Motion System (`EditorialMotion.tsx` & `HeroInteractiveSandbox.tsx`):** `<EditorialReveal />` (`IntersectionObserver`, `420ms cubic-bezier(0.22, 1, 0.36, 1)`), `<AnimatedMetricNumber />` (`requestAnimationFrame` count-up `tabular-nums`), dan `<AnimatedOpportunityArc />` (SVG semi-lingkaran `stroke-dashoffset`) bekerja 100% offline-safe dan menghormati `@media (prefers-reduced-motion: reduce)`.
3. **Midtrans Snap Sandbox & Serverless Readiness (`007_subscriptions_and_payments.sql`):** Tabel `public.user_subscriptions` dan `public.payment_transactions` diamankan dengan RLS `(SELECT auth.uid()) = user_id`, webhook SHA-512 server-only (`NFR-11`), dan seluruh 7 rute API AI mengekspor `maxDuration = 60`.

---

### 12.7 Arsitektur Halaman Detail Produk (`/riset-produk/detail`) & Agregasi Ulasan Folder (`v1.14.0` — `FR-54`)
1. **Query-Safe Detail Route (`/riset-produk/detail`):** Karena `WebSellerProjectProduct.id` menyimpan URL kanonikal produk (`https://...`), halaman Detail Produk menggunakan rute statis Next.js `web/src/app/riset-produk/detail/page.tsx` dengan query `?project=<id>&product=<encodedId>&tab=<hpp|reviews|compare>` (dibungkus `<Suspense>`) sehingga 100% bebas error `%2F` pada Vercel dan otomatis menyorot menu `Riset Produk` di `AppShell.tsx`.
2. **Unified Review Matcher (`review-intelligence-store.ts`):** `matchProductReviewIntelligence()` dan `collectProjectFolderReviews()` menyatukan dan mendeduplikasi ulasan dari `reviewIntelligenceMap` (`public.review_intelligence` / panen ekstensi) dengan `lowStarReviews` & `positiveReviews` pada item project, menyajikan sub-tab **Catatan Keluhan & Ulasan Nyata** langsung di `/riset-produk` serta **Pusat Ulasan Nyata & Audit AI** (termasuk bedah 5 aspek) di `/riset-produk/detail`.
3. **Reusable HPP & AI Margin Lab (`ProductHppAiPanel.tsx`):** Menyatukan preset biaya 4 marketplace, kalkulator HPP/ROAS/Max CPA, Stacked Cost Breakdown Bar, simpan HPP langsung ke folder project (`WorkspaceContext` + Supabase Cloud), evaluasi harga AI (`/api/ai/margin-advisor`), dan cek 4 marketplace Exa (`/api/ai/arbitrage-finder`).

---

### 12.8 Arsitektur 3 Lapis SRP Auto-Review Enrichment & Sequential Review Queue (`CR-20261214-srp-review-queue` — `ADR-35`)
1. **Lapis 1 — Silent Background Enrichment:** Simpan `+ Riset Produk` menandai `reviewHarvestStatus: 'pending'` lalu memicu `POST /api/ai/review-auditor` (`autoFetchReviews: true`) non-blocking (resolusi origin Web App dinamis dari `chrome.storage.local` di `service-worker.js`, 0 literal `localhost` baru) untuk memperbarui `public.review_intelligence` dan status `'exa_enriched'`.
2. **Lapis 2 — Sequential Brief Active Window Queue (`extension/shared/review-harvest-queue.js` + `service-worker.js`):** Cache 24 jam (`si_review_cache_v1`), state antrean persisten (`si_review_harvest_queue_v1`), 1 tab aktif per waktu dengan penyimpanan & pemulihan fokus `originTabId` + `chrome.tabs.remove` di blok `finally`, jeda acak `1.500-2.500 ms`, rem darurat `BLOCKED` saat CAPTCHA (`ADR-08`), sinkronisasi `review_intelligence` via `supabase-cloud-client.js`, serta toggle opsional & progres `#si-srp-floating-pill` di `srp-inpage-overlay.js`.
3. **Lapis 3 — `/riset-produk` Status Badges, Batch & On-Demand Harvest:** Lencana `Ulasan: Siap (N ulasan)` vs `Ulasan: Belum dipanen`, tombol `Panen Ulasan Semua Produk` (jembatan `ENQUEUE_PROJECT_REVIEWS` / `GET_REVIEW_QUEUE_STATUS` / `CANCEL_REVIEW_QUEUE` di `extension-bridge.ts` + fallback Exa), dan *on-demand harvest* sebelum Audit Keluhan AI atau Generate Judul & 5 USP.

---

### 12.9 Arsitektur User-Guided Direct Marketplace PDP Review Harvest (`CR-20261214-pdp-direct-review-harvest` — `ADR-36`)
1. **Direct Trigger & Hash Fallback:** Tombol **`Ke Marketplace & Ambil Ulasan`** / **`Perbarui Ulasan di Marketplace`** di `/riset-produk` dan `/riset-produk/detail` memanggil `openMarketplaceToHarvestReviews()` (`OPEN_PDP_AND_HARVEST_REVIEWS` ke `service-worker.js` atau fallback `#si_harvest_review=1&projectId=...&productId=...`).
2. **Non-Ephemeral Tab & Persistent Intent (`si_pending_pdp_harvest_v1`, TTL 15 menit):** `service-worker.js` membuka tab PDP kerja pengguna (`active: true`, tidak ditutup otomatis) dan menyediakan `FOCUS_OR_OPEN_DASHBOARD_RISET_PRODUK` untuk kembali ke tab dashboard.
3. **Auto-Harvest + Manual Recovery (`pdp-action-bar.js`):** `#si-pdp-seller-bar` mendeteksi hash atau *intent* cocok `extractCanonicalProductKey()`, menjalankan *Progressive Deep Scroll* (`<= 4.500 ms`) + panen multi-bintang, menawarkan tombol manual **`Panen Ulasan Sekarang`** bila terdeteksi *login wall*/CAPTCHA (`ADR-08`), memanggil `attachHarvestedReviewsToProject()` + `SYNC_HARVESTED_PDP_REVIEWS` ke `public.review_intelligence` & `public.seller_projects`, dan `WorkspaceContext.tsx` otomatis menyegarkan data saat tab dashboard kembali aktif (`focus` / `visibilitychange`).

---

### 12.10 Arsitektur Midtrans Snap Sandbox & Active Local Verification (`CR-20261214-midtrans-sandbox` — `ADR-37`)
1. **Database & RLS (`007` + `008_midtrans_sandbox_verify_and_guest.sql`):** `public.user_subscriptions` menyimpan `plan` (`free`/`pro`), `status` (`active`/`expired`/`pending`/`cancelled`), `current_period_end`, dan `last_order_id`; `public.payment_transactions` mendukung baik user terautentikasi (`auth.uid() = user_id`) maupun pengujian Mode Tamu lokal (`user_id` nullable via server-side admin client).
2. **Server Helper & 4 API Routes (`web/src/lib/server/midtrans.ts` & `/api/payments/*`):** `MIDTRANS_SERVER_KEY` hanya dibaca di server (`NFR-11`). `POST /api/payments/create-checkout` meminta `snap_token` ke `app.sandbox.midtrans.com/snap/v1/transactions`; `POST /api/payments/verify-status` memeriksa status aktif ke `api.sandbox.midtrans.com/v2/{orderId}/status` untuk aktivasi Pro instan di `localhost:3001` tanpa ngrok; `POST /api/payments/webhook` memvalidasi `signature_key` SHA-512 (`timingSafeEqual`) untuk produksi; `GET /api/payments/subscription` menyajikan status paket aktif beserta riwayat transaksi terakhir.
3. **Frontend `/pricing`, `UpgradeProModal`, `WorkspaceContext` & `AppShell`:** Halaman `/pricing` memuat `https://app.sandbox.midtrans.com/snap/snap.js` via `next/script` dengan `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`, membuka popup `window.snap.pay(snapToken, ...)`, memicu `verify-status` pada `onSuccess`/`onPending`, dan memperbarui lencana `FREE`/`PRO` secara reaktif.
