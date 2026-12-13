# Shopping Intelligence — Tasks & Execution Matrix (TASKS.md)

> **Document Type:** Spec-Driven Development (SDD) Work Breakdown Structure & Proof Matrix  
> **Master Reference:** [SPEC.md](file:///home/bhisma/Documents/GitHub/project-ippl-extension/SPEC.md) & [ARCHITECTURE.md](file:///home/bhisma/Documents/GitHub/project-ippl-extension/ARCHITECTURE.md)  
> **Execution Baseline:** Phase 1–3 (DONE), Phase 4 discovery cloud update (CR-20261130), Phase 5 (TODO)

---

## 1. Task Execution Overview

Daftar pekerjaan ini memetakan kebutuhan fungsional (FR-01 s/d FR-31), kebutuhan non-fungsional (NFR-01 s/d NFR-23), dan keputusan arsitektur ke dalam task atomik berstatus tegas (**DONE**, **TODO**, **REMOVED**, atau **SUPERSEDED**).

Setiap task dilengkapi kolom **Proof Command**, yaitu instruksi eksekusi terminal deterministik yang memverifikasi terpenuhinya kriteria selesai secara falsifiable.

---

## 2. Phase 1 (F1): Core Scraper & Side Panel Foundation

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T1.1** | F1 | FR-01, NFR-03 | Migrasi ekstensi dari arsitektur popup ke Chrome Side Panel API (`sidepanel/`) dan pendaftaran konfigurasi di `manifest.json`. | **DONE** | `node test/verify-fixes.test.js` |
| **T1.2** | F1 | FR-02, NFR-09 | Implementasi pengenal halaman produk (PDP) dan host marketplace di `pdp-url-classifier.js`. | **DONE** | `node --test test/pdp-classifier.test.js` |
| **T1.3** | F1 | FR-03, FR-04 | Implementasi Shopee God-Level Scraper 3 lapis (MFE JSON, JSON-LD, DOM) dan normalisasi micro-unit harga. | **DONE** | `node --test test/candidate-normalizer.test.js` |
| **T1.4** | F1 | FR-05, FR-07 | Pembentukan Canonical Product Identity dan modularisasi kode dengan pola UMD-Lite tanpa bundler. | **DONE** | `node --test test/shopee-manifest.test.js` |
| **T1.5** | F1 | FR-06, FR-07 | Implementasi isolasi penanganan error field ekstraksi dan rule-based fallback tanpa menyebabkan crash aplikasi. | **DONE** | `node test/verify-fixes.test.js` |

---

## 3. Phase 2 (F2): Review Intelligence, Warranty Audit & Resilience

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T2.1** | F2 | FR-17, FR-18 | Ekstraksi ulasan pembeli multidimensi (Kelebihan, Kekurangan, Risiko) via Groq LLM (`openai/gpt-oss-120b`). | **DONE** | `node test/verify-fixes.test.js` |
| **T2.2** | F2 | FR-17, FR-18 | Penandaan komentar dengan `data-cmtid` dan implementasi protokol interaktif *Click-to-Scroll* beranimasi pulsasi. | **DONE** | `node test/verify-fixes.test.js` |
| **T2.3** | F2 | FR-19, NFR-18 | Penanganan defensif pada listing produk dengan ulasan minim (<10 ulasan) dengan label "Review evidence unavailable". | **DONE** | `node test/verify-fixes.test.js` |
| **T2.4** | F2 | FR-11, NFR-20 | Pembangunan Strict Category & Spec Gatekeeper 3 Lapis (Banned Terms, Dominance Guard, Price Plausibility). | **DONE** | `node --test test/exa-integration.test.js` |
| **T2.5** | F2 | FR-23, FR-24 | Implementasi modul audit garansi (mencocokkan atribut sistem vs teks deskripsi) dengan deteksi diskrepansi tinggi. | **DONE** | `node test/verify-fixes.test.js` |
| **T2.6** | F2 | NFR-08, NFR-22 | Implementasi mekanisme *write-through caching* pada `chrome.storage.local` berbasis URL tab aktif (TTL 24 jam). | **DONE** | `node test/verify-fixes.test.js` |

---

## 4. Phase 3 (F3): Native Search Protocol & Provider Registry

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T3.1** | F3 | FR-08, NFR-20 | Implementasi Query Builder bertingkat (Tier 1 s/d Tier 3) dengan kamus istilah negatif anti-aksesoris per kategori. | **DONE** | `node --test test/query-builder.test.js` |
| **T3.2** | F3 | FR-09, NFR-20 | Pembangunan arsitektur `ProviderRegistry` berbasis kontrak interface `BaseSearchProvider` (Prioritas 1 s/d 5). | **DONE** | `node --test test/provider-registry.test.js` |
| **T3.3** | F3 | FR-09, NFR-07 | Implementasi `ExaProvider` sebagai penyedia pencarian semantik cadangan (Prioritas 5) dengan batas kelulusan PDP >= 80%. | **DONE** | `node --test test/exa-provider.test.js` |
| **T3.4** | F3 | FR-09, ADR-06 | Pembangunan orchestrator protokol generik `NativeSearchProtocol` dan file konfigurasi deklaratif `shopeeManifest`. | **DONE** | `node --test test/shopee-manifest.test.js` |
| **T3.5** | F3 | ADR-04, NFR-02 | Implementasi siklus hidup tab sementara "Brief Active Window" (`active: true`) di `service-worker.js` dengan cleanup deterministik. | **DONE** | `node --test test/native-search-protocol.test.js` |
| **T3.6** | F3 | ADR-03, ADR-05 | Implementasi ekstraksi hibrida kartu pencarian Tailwind `:has(a[href*="-i."])` dan serialisasi string pattern IPC. | **DONE** | `node --test test/native-search-protocol.test.js` |
| **T3.7** | F3 | FR-09, FR-10 | Implementasi `ShopeeNativeProvider` (Prioritas 3, provenance: `native-assisted`) terintegrasi ke NativeSearchProtocol. | **DONE** | `node --test test/shopee-native-provider.test.js` |
| **T3.8** | F3 | FR-10, NFR-01 | Penyeragaman kandidat ke dalam `NormalizedCandidate` (Unified Candidate Schema) dan sanitasi harga numerik integer IDR. | **DONE** | `node --test test/candidate-normalizer.test.js` |
| **T3.9** | F3 | FR-25, FR-26 | Implementasi formula Deal Score berbobot tetap (Price 25%, Match 25%, Seller 20%, Review 15%, Warranty 15%) dan pemetaan BUY/CHECK/WAIT. | **DONE** | `node test/verify-fixes.test.js` |
| **T3.10**| F3 | FR-27, NFR-14 | Penyajian panel audit transparansi "Lihat Bukti" (Evidence Trail) yang menampilkan asal-usul sumber data dan timestamp. | **DONE** | `node test/verify-fixes.test.js` |

---

## 5. Phase 4 (F4): Multi-Marketplace Native Discovery via Generic Protocol (CR-001)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T4.1** | F4 | FR-09, ADR-03, ADR-06 | Migrasi `shopee.js` ke string pattern dan pembuatan manifest deklaratif `tokopedia.js`, `lazada.js`, `blibli.js`. | **DONE** | `node --test test/marketplace-manifests.test.js` |
| **T4.2** | F4 | ADR-05, ADR-06 | Refactor `native-search-parser.js` menjadi generic parser berbasis manifest untuk mengekstrak kartu multi-marketplace. | **DONE** | `node --test test/generic-native-parser.test.js` |
| **T4.3** | F4 | FR-09, ADR-07 | Implementasi Native Providers: `TokopediaNativeProvider`, `LazadaNativeProvider`, dan `BlibliNativeProvider`. | **RETAINED** *(NativeSearchProtocol CR-20261130)* | `node --test test/multi-native-providers.test.js` |
| **T4.4** | F4 | FR-09, ADR-07 | Registrasi multi-marketplace providers pada `ProviderRegistry` dan integrasi UI di `sidepanel.js`. | **DONE** | `node --test test/multi-marketplace-integration.test.js` |
| **T4.5** | F4 | ADR-01, NFR-09 | Pembaruan host permissions dan deklarasi content scripts pada `manifest.json` untuk semua marketplace target, tanpa izin server scraper lokal. | **DONE** | `node test/verify-fixes.test.js` |
| **T4.6** | F4 | NFR-05, NFR-20 | Pengujian integrasi multi-marketplace dan verifikasi zero regression (seluruh test suite PASS). | **DONE** | `node test/verify-fixes.test.js && node --test test/*.test.js` |
| **T4.7** | F4 | FR-09, ADR-09 | Deep Enrichment & Smart Fallback untuk mengatasi harga/rating kosong pada kandidat hasil pencarian (Search Results). | **DONE** | `node --test test/deep-enrichment.test.js` |
| **T4.8** | F4 | FR-09, ADR-10 | In-House Resilient Scraping Engine (Node.js/Express). | **REMOVED (CR-20261130)** | — |
| **T4.9** | F4 | FR-09, ADR-11 | Konfigurasi `fields.image` pada manifest deklaratif multi-marketplace (`shopee.js`, `tokopedia.js`, `lazada.js`, `blibli.js`). | **DONE** | `node --test test/marketplace-manifests.test.js` |
| **T4.10** | F4 | ADR-05, ADR-11 | Peningkatan `native-search-parser.js` untuk ekstraksi `imageUrl` valid dan sanitasi placeholder. | **DONE** | `node --test test/generic-native-parser.test.js` |
| **T4.11** | F4 | FR-09, ADR-11 | Ekstraksi `imageUrl` pada `ExaProvider`, dukungan `includeDomains`, dan validasi URL protokol di `CandidateNormalizer`. | **DONE** | `node --test test/candidate-normalizer.test.js && node --test test/exa-provider.test.js` |
| **T4.12** | F4 | FR-09, ADR-09, ADR-11 | Pembaruan kriteria Deep Enrichment di `service-worker.js` untuk melengkapi harga dan gambar kosong pada kandidat relevan. | **DONE** | `node --test test/deep-enrichment.test.js` |
| **T4.13** | F4 | FR-08, ADR-12 | Peningkatan `QueryBuilder` dan `AIClient` untuk `searchQueries.semanticVariants` dengan sinonim lokal dan fallback deterministik. | **DONE** | `node --test test/query-builder.test.js` |
| **T4.14** | F4 | FR-09, ADR-12 | Orkestrasi pencarian Stratified per Marketplace di `ProviderRegistry` & `SearchClient` dengan alokasi kuota dan Scoped Fallback domain. | **DONE** | `node --test test/multi-marketplace-integration.test.js` |
| **T4.15** | F4 | FR-10, ADR-13 | Implementasi Gatekeeper v2 (Layer 0 Promo/Head-Noun, Layer 1 Prepositional Guard, Layer 2-3 Core/Price Floor 30%, Layer 4 Batch LLM Adjudication). | **DONE** | `node --test test/verify-fixes.test.js` |
| **T4.16** | F4 | FR-11, NFR-20 | Integrasi UI render gambar proporsional di Side Panel dan test suite verifikasi. | **DONE** | `node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js` |
| **T4.17** | F4 | FR-10, NFR-16, ADR-09, ADR-11 | Hotfix CR-004B: Ekstraksi gambar & harga Exa (payload contents 800 char + highlights + imageLinks), penguatan adapter PDP Tokopedia/Lazada, prioritisasi harga valid & ban Rp 0, penyederhanaan hierarki kartu 4 elemen, dan prompt evaluasi AI Bahasa Indonesia ringkas maksimal 10 kata. | **DONE** | `node test/verify-fixes.test.js && node --test test/*.test.js` |
| **T4.18** | F4 | FR-09, FR-10, FR-11 | Change Request CR-005: Marketplace-Sectioned UI (Tabbed Navigation per source [Semua, Shopee, Tokopedia, Lazada, Blibli, Exa]), ekstraksi fallback imageUrl & data contract, serta pengetatan Gatekeeper semantik kategori Kasur anti-aksesoris. | **DONE** | `node test/candidate-normalizer.test.js && node test/gatekeeper.test.js && node test/verify-fixes.test.js` |
| **T4.19** | F4 | FR-09, ADR-09, ADR-12 | Change Request CR-006: Exa Multi-Marketplace Search Partitioning, Multi-Pattern Price Parser, Deep Enrichment, dan telemetry pencarian. | **DONE** *(Exa Cloud Fallback CR-20261130)* | `node test/verify-fixes.test.js && node --test test/search-pipeline-audit.test.js && node --test test/deep-enrichment.test.js` |
| **T4.20** | F4 | FR-09, ADR-07, ADR-14 | Pengembangan discovery cloud Magpie → Exa sebagai pengganti pengambilan hasil marketplace langsung dari server lokal. | **UPDATED (CR-20261130)** | `node --test backend/test/discovery-priority.test.js` |
| **T4.21** | F4 | FR-09, FR-10, ADR-14 | Tokopedia GraphQL Client dihapus; discovery memakai provider cloud. | **REMOVED (CR-20261130)** | — |
| **T4.22** | F4 | FR-09, FR-10, ADR-14 | Lazada Ajax Client dihapus; discovery memakai provider cloud. | **REMOVED (CR-20261130)** | — |
| **T4.23** | F4 | FR-09, FR-10, ADR-14 | Blibli Internal API Client dihapus; discovery memakai provider cloud. | **REMOVED (CR-20261130)** | — |
| **T4.24** | F4B | FR-09, ADR-07, ADR-17 | Implementasi `MagpieProvider` UMD-Lite non-gated 24/7 (Lazada `product-search`, Tokopedia `search/bulk`, Shopee `get_pc` hydrator) dengan cap polling $\le 8$ detik. | **DONE** | `node --test test/magpie-provider.test.js` |
| **T4.25** | F4B | FR-09, FR-23, ADR-07 | Pembaruan `ExaProvider` ke skema modern (`Authorization: Bearer`, `type: "auto"`, `includeDomains`, `contents: { highlights: true }`, `objective`, nol field usang) serta `verifyWarranty()` (`type: "deep-lite"` + `output.grounding`). | **DONE** | `node test/exa-provider.test.js && node test/verify-fixes.test.js` |
| **T4.26** | F4B | FR-06, FR-17, FR-26, ADR-19 | Implementasi Dual-LLM `AIClient` (Groq `openai/gpt-oss-120b` + Gemini `gemini-2.5-flash`) dengan *Bidirectional Cross-LLM Failover* dan fallback deterministik. | **DONE** | `node --test test/dual-llm-client.test.js` |
| **T4.27** | F4B | FR-01, ADR-07, NFR-11 | Pembaruan `ProviderRegistry`, `manifest.json` (`host_permissions` 4 cloud API), serta UI Settings 4 API Key (`exaKey`, `magpieKey`, `groqKey`, `geminiKey`) dan jalur pipeline di `sidepanel.js`. | **DONE** | `node test/verify-fixes.test.js && node --test test/*.test.js` |
| **T4.28** | F4B | FR-03, FR-06, ADR-02 | Audit & pemulihan ekstraksi multi-marketplace (`base-adapter.js`, `shopee/tokopedia/lazada/blibli-adapter.js` IIFE UMD-Lite sesuai snapshot `contohproduk-*.html`), pengetatan prompt `ai-client.js` & `query-builder.js`, Exa `deep-lite` `searchDeep()` + `contents.text`, serta diagnostik 4 API (`sidepanel.js` & `scripts/diagnose-apis.js`). | **DONE** | `node --test test/marketplace-snapshots.test.js && node --test test/*.test.js` |
| **T4.29** | F4B | FR-06, FR-09, FR-10, ADR-13, ADR-19 | Penerapan **Resep H (Cascade Union)** berbasis benchmark V2: Gemini `gemini-3.5-flash-lite` + fallback `gemini-2.5-flash`, prompt `understandProduct` few-shot + cache per URL di Side Panel, `extractPriceExtended()` + `excludeDomains` + `searchDeep` terpartisi x2 tanpa `/contents`, rescue harga Passive HTML `<head>` (`<= 2500ms`) + Magpie `get_pc` (maks 3), Native Tab Fallback selektif (`< 2` kandidat berharga, total `<= 15s`), `maxCandidates = 15`, serta perbaikan `stripPromoPrefix()` bonus awalan di `gatekeeper.js` (`CR-20261205`). | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js` |
| **T4.30** | F4B | FR-32, ADR-20 | Implementasi **Pinned Analysis Session Guard** di `service-worker.js` (`si_ephemeral_tabs` & `si_ephemeral_pending` pada `chrome.storage.session`) dan `sidepanel.js`/`sidepanel.html` (`shouldKeepPinnedSessionOnTabSwitch`, banner *"Tab lain aktif"* + *"Analisis Tab Ini"*) agar sesi PDP tidak terhapus saat tab sementara atau tab baru dibuka. | **DONE** | `node --test test/srp-collector-and-session.test.js` |
| **T4.31** | F4B | FR-32, ADR-08, ADR-20, NFR-09 | Implementasi `PdpUrlClassifier.classifyPageType()` untuk halaman SRP lintas 4 marketplace dan **Progressive SRP Candidate Collector** (`extension/content/srp-collector.js` + UI Side Panel `#srpCollectorSection`: progres `X / +-Y`, kontrol jeda/lanjut/muat +30/restart/berhenti, statistik Min/Median/Max, filter cepat, ekspor CSV/JSON, dan chip riwayat `si_srp_history` dengan konfirmasi hapus 2 langkah tanpa inline handler CSP). | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js` |

---

## 6. Phase 5 (F5): Price History Graph, Autonomous Monitoring & Three Pillars (`v1.1.0` / `CR-20261207`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T5.1** | F5 | FR-15, FR-34, NFR-22 | Pencatatan riwayat harga produk multi-observasi lokal (`si_price_history_v1`) dan visualisasi grafik tren mini SVG di Side Panel (`price-history-store.js`). | **DONE** | `node --test test/v1-1-three-pillars.test.js` |
| **T5.2** | F5 | FR-21, FR-34, NFR-14 | Implementasi *Fake Discount Detector* deterministik lokal tanpa vonis hukum mutlak (`PriceHistoryStore.detectFakeDiscount`). | **DONE** | `node --test test/v1-1-three-pillars.test.js` |
| **T5.3** | F5 | FR-01, FR-34, NFR-17 | Fitur penyimpanan produk ke *Local Watchlist* (`si_local_watchlist_v1`) langsung dari antarmuka Side Panel. | **DONE** | `node --test test/v1-1-three-pillars.test.js` |
| **T5.4** | F5 | FR-34, NFR-10, ADR-08 | Alarm lokal `si-local-watchlist-check` di `service-worker.js` + `chrome.notifications` saat harga produk mencapai target pengguna. | **DONE** | `node --test test/v1-1-three-pillars.test.js` |
| **T5.5** | F5 | FR-33, ADR-21, NFR-09 | Auto Multi-Star & Variant Review Harvester di `shopee-adapter.js`, *Click-to-Scroll* lintas filter bintang di `marketplace-detector.js`, dan analisis *pain point* per varian (`variant-review-analyzer.js`). | **DONE** | `node --test test/v1-1-three-pillars.test.js` |
| **T5.6** | F5 | FR-34 | *Project Basket* multi-produk lintas 4 marketplace (`project-basket.js`) dengan ekspor CSV/JSON. | **DONE** | `node --test test/v1-1-three-pillars.test.js` |
| **T5.7** | F5 | FR-35, ADR-21 | Mode Penjual: peta sebaran harga (`min`/`P25`/`median`/`max`) + rasio Official/Mall, simulator Margin Bersih & *Break-Even ROAS* deterministik (`seller-calculator.js`), serta audit kelemahan kompetitor & draf listing (`ai-client.js`). | **DONE** | `node --test test/v1-1-three-pillars.test.js` |
| **T5.8** | F5 | FR-36, ADR-08, ADR-21 | Sakelar `[ Mode Pembeli | Mode Penjual ]`, Copilot *"Tanya Produk Ini"*, dan penyempurnaan `srp-collector.js` (`800–1200 ms`, *rate-limit auto-pause*, jembatan ke Mode Penjual & Project Basket). | **DONE** | `node --test test/v1-1-three-pillars.test.js` |
| **T5.9** | F5 | NFR-04, ADR-21 | Skrip verifikasi browser Chromium nyata Playwright (`scripts/verify-chrome-e2e.js`) dan pembaruan pengemas CWS `v1.1.0` (`scripts/build-cws-zip.js` + `PRIVACY.md`). | **DONE** | `node scripts/build-cws-zip.js && node scripts/verify-chrome-e2e.js` |
| **T5.10** | F5 | FR-33–36, NFR-05, ADR-21 | Overhaul `v1.1.1` (`CR-20261207-v1-1-1`): progressive streaming pipeline (`< 500 ms` first paint) + hard timeout (`3s`/`4.5s`/`8s`/`6s`), optimasi multi-star harvester (`<= 1.2s`/tab) + `extractReviews()` Tokopedia/Lazada/Blibli, laci slide-over Settings (`⚙️`), 3 sub-tab per mode, serta pemisahan kontainer & tema `#buyer-workspace` vs `#seller-workspace`. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |
| **T5.11** | F5 | FR-33–36, NFR-05, ADR-21 | Hotfix `v1.1.2` (`CR-20261207-v1-1-2`): penghapusan UI/orkestrasi Mode Penjual (fokus 100% Pembeli) dan 5 pengaman mutlak anti-loop loading (`isAnalyzing`/`currentRunId`, debounce tab `>= 500 ms`, `sendTabMessageWithTimeout`, hard cap ulasan Shopee `2500 ms` / `800 ms` per filter, force-hide spinner + `[hidden], .hidden, .is-hidden`). | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |
| **T5.12** | F5 | FR-09, FR-10, NFR-05, ADR-21 | Upgrade `v1.1.3` (`CR-20261207-v1-1-3`): General Query Distiller (`stripSeoNoise`, `buildGeneralQueries` Tier 1/Tier 2), DeepSearch Multi-Marketplace 30 detik (Exa 4 domain + Native Tab fallback Blibli/Lazada + progress box 4 tahap + tombol Hentikan), perbaikan harga micro-unit rekomendasi native, Compact Horizontal List Card (`64x64 px`), dan skala tipografi Side Panel (`14px` base, min `12px`). | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |
| **T5.13** | F5 | FR-36, NFR-09, NFR-13, NFR-15, ADR-22 | Upgrade `v1.2.0` (`CR-20261207-v1-2-0`): Risetika-Style SRP Keyword Research Mode di Side Panel (`KeywordResearchStore` `si_keyword_research_v1`, `srp-collector.js` batch 40 / maks 240 + `paused_rate_limit`, Dual-Context Router `SRP` vs `PDP` + tombol kembali, 4 KPI cards, daftar produk `Audit`, dan `Keyword terakhir (N)` dengan konfirmasi `Hapus? ✓ ✕`). | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |
| **T5.14** | F5 | FR-36, NFR-09, NFR-13, NFR-15, ADR-22 | Upgrade `v1.2.0` (`CR-20261207-v1-2-0-market-size`): Auto-Pagination `200+` produk (`si_active_srp_job_v1`), `parseSrpPriceRange()` (anti-diskon/voucher/cicilan/ongkir + rasio `>= 5`), Bagian 5 (Skor Peluang `0–100` + 4 sub-kartu + 6 metrik), Bagian 6 (2 diagram batang interaktif + tooltip CSP-safe + dropdown 4 metrik), serta Validasi Lintas Market (Exa + Gemini) & `si_seller_keyword_research_v1`. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |
| **T5.15** | F5 | FR-36, NFR-09, NFR-13, NFR-15, ADR-23 | Upgrade `v1.2.0` (`CR-20261207-v1-2-0-inpage`): In-Page Shadow DOM Market Research UI (`srp-inpage-overlay.js`: `#si-srp-market-host` di bawah bar Urutkan + `#si-srp-floating-pill` pojok kanan bawah), 8–10 batang diagram + klik-batang filter + reset, ekspor CSV 16 kolom & Prompt AI, grid produk lintas halaman + 3 tombol hover (`Kecualikan Produk`), Service Worker Exa+Gemini & Open Side Panel relay, dan sinkronisasi Side Panel (`si_seller_keyword_research_v1`). | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

---

## 6A. Phase 6 (F6): Web App Command Center & Extension Sync (CR-20261129)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T6.1** | F6 | FR-28, FR-29, FR-30, NFR-15 | Skema database Supabase PostgreSQL (`001_phase6_web_assistant.sql`) lengkap dengan RLS (`auth.uid() = user_id`), bucket privat Try-On, dan klien terpusat `backend/src/lib/supabase.js`. | **DONE** | `node --test backend/test/supabase-schema.test.js` |
| **T6.2** | F6 | FR-09, FR-30, ADR-08, ADR-18 | Backend Discovery Router Magpie → Exa Cloud dan endpoint Sync/Watchlist terautentikasi JWT Supabase. | **UPDATED (CR-20261130)** | `node --test backend/test/discovery-priority.test.js` |
| **T6.3** | F6 | FR-28, FR-29, FR-30, ADR-18 | Inisialisasi Web App Next.js (`web/` @ port 3001) dengan sistem desain Playful Geometric, klien Supabase SSR/Browser, Google OAuth, dan navigasi utama. | **DONE** | `npm --prefix web run build` |
| **T6.4** | F6 | FR-28, FR-31, ADR-13 | Modul 1: AI Conversational Bundler (`POST /api/assistant/chat`, `POST /api/bundles/:id/prepare-cart`) dengan Dynamic Slot-Filling, penyaringan Gatekeeper, serta UI chat & tombol "Siapkan Keranjang" di `web/src/app/assistant/page.tsx`. | **DONE** | `node --test backend/test/conversational-bundler.test.js` |
| **T6.5** | F6 | FR-29, NFR-15 | Modul 2: Router polimorfik `tryon-router.js` (Mode Wajah/Skincare, Mode Pakaian/Furnitur, Mode "My Gear" Compatibility Guard dengan normalisasi spesifikasi) + UI `web/src/app/try-on/page.tsx` & `/gear` beserta hapus foto permanen. *(Web UI menu disembunyikan pada `v1.3.0`)* | **DEFERRED (v1.3.0 UI)** | `node --test backend/test/adaptive-tryon.test.js` |
| **T6.6** | F6 | FR-30, ADR-18 | Modul 3: Smart Watchlist dasbor Supabase Realtime + Recharts (`web/src/app/watchlist/page.tsx`) dan worker `backend/src/jobs/watchlist-checker.js` dengan adaptor notifikasi Email / Web Push. *(Web UI menu disembunyikan pada `v1.3.0`)* | **DEFERRED (v1.3.0 UI)** | `node --test backend/test/watchlist-alerts.test.js` |
| **T6.7** | F6 | FR-31, ADR-02, ADR-03, ADR-18 | Jembatan sinkronisasi Chrome Extension (`manifest.json` `externally_connectable`, listener Realtime di `sidepanel.js`, fallback `chrome.alarms` + `GET /api/bundles/pending-checkout` di `service-worker.js`, tombol "Simpan ke Watchlist" & "Buka di Web Command Center"). | **DONE** | `node test/verify-fixes.test.js && node --test test/*.test.js` |
| **T6.8** | F6 | NFR-15, ADR-18 | Local Auth Bypass Mode untuk pengujian lokal (`DEV_AUTH_BYPASS` + `ensureDevUser()` di `backend/`, `NEXT_PUBLIC_DEV_AUTH_BYPASS` + lencana `MODE UJI LOKAL` di `web/`, dan fallback `dev-local-bypass-token` untuk sinkronisasi backend lokal Phase 6 di `extension/`). | **DONE** | `node --test backend/test/dev-auth-bypass.test.js` |

---

## 6B. Phase 6B (`v1.3.0`): Lean Dual-Persona Web Command Center & Multi-Agent AI (`CR-20261207-v1-3-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T7.1** | F6B | FR-37, FR-38, ADR-24 | Pembaruan tata kelola spesifikasi (`CR-20261207-v1-3-0`, `SPEC.md` 14 heading `## `, `ARCHITECTURE.md`, `TASKS.md` menandai `Try-On`/`My Gear`/`Watchlist` sebagai `DEFERRED`). | **DONE** | `grep -c '^## ' SPEC.md` |
| **T7.2** | F6B | FR-38, ADR-02, ADR-03 | Jembatan live Extension $\leftrightarrow$ Web (`service-worker.js` `OPEN_DASHBOARD_WITH_SESSION` & 4 handler `onMessageExternal`, tombol `Buka Dashboard →` di `srp-inpage-overlay.js` & `sidepanel.js`, simpan `si_latest_pdp_audit_v1`, dan `web/src/lib/extension-bridge.ts` auto `?extId=`). | **DONE** | `node --test test/web-dashboard-v1-3.test.js` |
| **T7.3** | F6B | FR-37, FR-38, NFR-06, NFR-11 | Modul analitik deterministik `market-analytics.ts`, penyimpanan Mode Tamu `session-store.ts`, provider server-side `ai-providers.ts`, 3 rute AI (`market-strategist`, `review-auditor`, `copilot-chat`), bundler mandiri (`/api/assistant/chat`, `/api/bundles/[id]/prepare-cart`), `/api/seller/sessions`, dan migrasi `002_seller_keyword_sessions.sql` (RLS `auth.uid() = user_id`). | **DONE** | `node --test test/web-dashboard-v1-3.test.js && npm --prefix web run build` |
| **T7.4** | F6B | FR-37, NFR-15 | Guest-first `middleware.ts`, `RoleContext.tsx`, Global Role Switcher `[ Mode Pembeli \| Mode Penjual ]` di `Navbar.tsx` (menyembunyikan `/try-on`, `/gear`, `/watchlist`), `CopilotPanel.tsx`, dan Beranda Dual-Persona (`page.tsx`). | **DONE** | `npm --prefix web run build` |
| **T7.5** | F6B | FR-37, FR-38, NFR-06 | 3 halaman inti Playful Geometric: `/seller/market-research` (8 KPI, 2×8 Recharts + *"Artinya buat kamu"*, komparasi 2 keyword, CSV 16 kolom, Prompt AI, tabel `200+` produk + Exclude), `/seller/competitor-lab` (bedah keluhan varian + Simulator Margin/ROAS + SEO draft), dan `/assistant` (PDP Audit + AI Bundler + Assistive Cart). | **DONE** | `npm --prefix web run build` |
| **T7.6** | F6B | FR-37, FR-38, NFR-04 | Verifikasi menyeluruh (`test/web-dashboard-v1-3.test.js`, `verify-fixes.test.js`, seluruh unit test extension & backend, `npm --prefix web run build`, Playwright Chromium E2E, dan build ZIP CWS). | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

---

## 6C. Phase 7 (F7 / `v1.4.0`): `DESIGN.md` Visual Overhaul, Multi-Context In-Page Suite & Unified Command Center (`CR-20261207-v1-4-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T8.1** | F7 | FR-39, FR-40, NFR-09, ADR-25 | Pembaruan dokumen tata kelola (`CR-20261207-v1-4-0`, `SPEC.md` tetap 14 heading `## `, amandemen `NFR-09`, `ARCHITECTURE.md`, `TASKS.md`). | **DONE** | `grep -c '^## ' SPEC.md` |
| **T8.2** | F7 | FR-39, ADR-02, ADR-03 | Store UMD-Lite `seller-project-store.js` (`si_seller_projects_v1`) & `shop-research-store.js` (`si_shop_research_v1`), klasifikasi `SHOP` di `pdp-url-classifier.js`, manifest terverifikasi Shopee & Tokopedia PCRV4, pembaruan `srp-collector.js` + `native-search-parser.js`, dan handler `service-worker.js`. | **DONE** | `node --test test/v1-4-unified-platform.test.js` |
| **T8.3** | F7 | FR-39, NFR-09 | In-Page Shadow-DOM Suite bergaya `DESIGN.md`: pembaruan `srp-inpage-overlay.js` (Shopee + Tokopedia PCRV4 + tombol `+ Riset Produk`), `pdp-action-bar.js` (`#si-pdp-seller-bar`), `shop-research-bar.js` (`#si-shop-research-bar`), dan `manifest.json` dengan 0 inline handler CSP. | **DONE** | `node --test test/v1-4-unified-platform.test.js && node scripts/verify-chrome-e2e.js` |
| **T8.4** | F7 | FR-40, ADR-25 | Migrasi visual `DESIGN.md` pada `web/` (`tailwind.config.ts`, `globals.css`, `layout.tsx`, `MarketplaceBadge.tsx`), `AppShell` Sidebar Kiri, `WorkspaceContext`, `GlobalCopilotDrawer`, `ProfitRoasModal`, dan pembaruan `extension-bridge.ts` + `session-store.ts` + `market-analytics.ts`. | **DONE** | `npm --prefix web run build` |
| **T8.5** | F7 | FR-40, NFR-06, NFR-11 | 4 kapabilitas AI server-side & diagnostik: `/api/ai/arbitrage-finder`, perluasan `/api/ai/review-auditor` (5 USP + Judul SEO + Kemasan), `/api/ai/copilot-chat` (5 konteks layar), dan `/api/settings/diagnostics` (0 plaintext key). | **DONE** | `npm --prefix web run build` |
| **T8.6** | F7 | FR-40, NFR-06, NFR-16 | Halaman Command Center terpadu: `/` (Dashboard), `/riset-produk`, `/riset-pasar` & `/seller/market-research` (via `MarketResearchWorkspace.tsx`), `/riset-toko`, `/assistant`, `/seller/competitor-lab`, `/insight-ai`, dan `/settings/api`. | **DONE** | `npm --prefix web run build` |
| **T8.7** | F7 | FR-39, FR-40, NFR-04 | Verifikasi menyeluruh (`test/v1-4-unified-platform.test.js`, pembaruan assertion font `Plus+Jakarta+Sans` di `web-dashboard-v1-3.test.js`, `verify-fixes.test.js`, seluruh test extension & backend, `npm --prefix web run build`, Playwright E2E, dan build ZIP CWS `v1.4.0`). | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

---

## 6D. Phase 8 (F8 / `v1.5.0`): 4-Marketplace Shadow-DOM Parity, Seller Verdict & Historical Diff (`CR-20261208-v1-5-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T9.1** | F8 | FR-41, FR-42, FR-43, ADR-26 | Pembuatan CR `CR-20261208-v1-5-0` dan pembaruan tata kelola (`SPEC.md` tetap 14 heading `## `, `ARCHITECTURE.md`, `TASKS.md`). | **DONE** | `grep -c '^## ' SPEC.md` |
| **T9.2** | F8 | FR-41, ADR-02, ADR-03 | Manifest `lazada.co.id/tag/*`, klasifikasi `SHOP` Lazada/Blibli (`pdp-url-classifier.js`), selektor empiris `lazada.js` & `blibli.js`, IIFE wrapper `native-search-parser.js`, serta `srp-collector.js` (`parseSoldText`, filter `b-ads`/`carousel`, reject `^data:image/` first). | **DONE** | `node --test test/marketplace-manifests.test.js && node --test test/generic-native-parser.test.js && node --test test/pdp-classifier.test.js` |
| **T9.3** | F8 | FR-41, NFR-09 | Paritas 4 marketplace untuk Shadow DOM in-page (`srp-inpage-overlay.js` + strip delta 1-baris, `pdp-action-bar.js` async reviews, `shop-research-bar.js` dengan token `DESIGN.md` `#0F146D` / `#0086CA` & jeda paginasi sopan `800-1200 ms`). | **DONE** | `node --test test/v1-4-unified-platform.test.js` |
| **T9.4** | F8 | FR-43, ADR-26 | History stores UMD-Lite (`si_keyword_history_v1`, `si_shop_history_v1` maks 20/kunci & 30 `topItems`, support `forceSnapshot`/`capturedAt`), penyeragaman `parseSoldNumber`, dan handler history `service-worker.js`. | **DONE** | `node --test test/web-dashboard-v1-3.test.js && node --test test/v1-4-unified-platform.test.js` |
| **T9.5** | F8 | FR-42, FR-43 | Web bridge (`extension-bridge.ts`), Guest history `session-store.ts`, analitik deterministik `market-analytics.ts` (`evaluateSellerProductVerdict`, `analyzeVariantDemandAndComplaints`, `computeProductCrossMarketSpread`, diff/trend), dan perbaikan deep-link `WorkspaceContext.tsx`. | **DONE** | `npm --prefix web run build` |
| **T9.6** | F8 | FR-42 | Upgrade `/riset-produk` (Auto-Verdict filter `GO`/`CAUTION`/`SKIP`, Risk Flags, inline HPP + Margin/ROAS, Variant Demand vs Complaint drawer, Cross-Market 4-MP spread) & perluasan `/api/ai/review-auditor`. | **DONE** | `npm --prefix web run build` |
| **T9.7** | F8 | FR-43 | Komponen `HistoricalTrendDiffPanel.tsx` (`< 2` snapshot *empty state* tanpa Recharts, Delta Cards, dual-axis `ComposedChart`, Top 20 Diff table) serta integrasi ke `MarketResearchWorkspace.tsx` dan `/riset-toko`. | **DONE** | `npm --prefix web run build` |
| **T9.8** | F8 | FR-41, FR-42, FR-43, NFR-04 | Pengujian `test/v1-5-parity-and-diff.test.js`, perluasan `scripts/verify-chrome-e2e.js` (Lazada 40/40 & Blibli 36/36 offline snapshot), dan build CWS ZIP `v1.5.0`. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

---

## 6E. Phase 9 (F9 / `v1.6.0`): Full Shop Catalog Harvest, `Riset 200++` Stabilization & Store Intelligence Suite (`CR-20261209-v1-6-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T10.1** | F9 | FR-44, FR-45, FR-46, ADR-27 | Pembuatan CR `CR-20261209-v1-6-0` dan pembaruan tata kelola (`SPEC.md` tetap 14 heading `## `, `ARCHITECTURE.md`, `TASKS.md`). | **DONE** | `grep -c '^## ' SPEC.md` |
| **T10.2** | F9 | FR-44, FR-46, ADR-27 | Perbaikan `pdp-url-classifier.js` (`/<slug>/product` Tokopedia -> `SHOP` dengan `shopSlug: segments[0]`), perluasan `shop-research-store.js` (250 SKU, OOS count, Pareto 80/20 & Health Score deterministik), dan konsistensi `service-worker.js`. | **DONE** | `node --test test/pdp-classifier.test.js && node --test test/v1-4-unified-platform.test.js` |
| **T10.3** | F9 | FR-44, NFR-09 | Perbaikan total panen katalog di `shop-research-bar.js` (jangkar Shopee/Tokopedia PCRV4, total produk profil, auto-tab Semua Produk, isolasi ketat `.shop-sold-out-items-view .shop-collection-view__item`, auto-pagination `800–1200 ms`, `si_active_shop_job_v1`, tombol batal hapus job, `+ Muat lebih banyak`, centang `Sertakan produk habis`, badge Health Score). | **DONE** | `node --test test/v1-4-unified-platform.test.js && node --test test/v1-5-parity-and-diff.test.js` |
| **T10.4** | F9 | FR-45, ADR-08 | Stabilisasi `Riset 200++` pada `srp-collector.js` & `srp-inpage-overlay.js` (penyimpanan ganda `chrome.storage.local` + `sessionStorage` dengan pencocokan ketat `(marketplace, normalizedKeyword)`, sweep viewport penuh, `waitForNextPageReady()` berbasis `MutationObserver`, pencegahan reset SPA `?page=`, tombol batal aktif hapus job). | **DONE** | `node --test test/srp-collector-and-session.test.js && node --test test/v1-5-parity-and-diff.test.js` |
| **T10.5** | F9 | FR-46 | Perluasan `extension-bridge.ts`, sampel OOS & mirror lokal di `session-store.ts`, serta 3 fungsi analitik murni di `market-analytics.ts` (`extractOutOfStockOpportunities`, `matchLocalCrossPlatformStores`, `analyzeStoreParetoAndHealth`). | **DONE** | `./web/node_modules/.bin/tsc -p web/tsconfig.json --noEmit` |
| **T10.6** | F9 | FR-46, NFR-06, NFR-11 | Endpoint server `web/src/app/api/ai/store-mirror/route.ts` menggunakan Exa API + Gemini 2.5 Flash (failover Groq + fallback deterministik `NFR-06`, 0 plaintext key di klien). | **DONE** | `npm --prefix web run build` |
| **T10.7** | F9 | FR-44, FR-46 | Peningkatan `/riset-toko`: kartu **Audit Pareto 80/20 & Kesehatan Katalog** (`HIGH_DEPENDENCY` vermilion `#D44318`), **Out-of-Stock Opportunity Sniper** (+ Simpan ke Riset Produk & Cek Harga 4 Marketplace), **Cross-Platform Store Mirroring**, serta filter `Sertakan produk habis`. | **DONE** | `npm --prefix web run build` |
| **T10.8** | F9 | FR-44, FR-45, FR-46, NFR-04 | Pengujian `test/v1-6-harvest-and-store-intel.test.js`, verifikasi E2E snapshot offline `Contoh-Toko-Shopee.html` & `contoh-toko-tokopedia.html` di `scripts/verify-chrome-e2e.js`, dan build CWS ZIP `v1.6.0`. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

---

## 6F. Phase 10 (F10 / `v1.7.0`): Full Supabase Cloud Persistence, Google OAuth & Two-Way Session Sync (`CR-20261209-v1-7-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T11.1** | F10 | FR-47, ADR-28 | Pembuatan CR `CR-20261209-v1-7-0` dan pembaruan dokumen tata kelola (`SPEC.md` tetap 14 heading `## `, `ARCHITECTURE.md`, `TASKS.md`). | **DONE** | `grep -c '^## ' SPEC.md` |
| **T11.2** | F10 | FR-47, NFR-11, NFR-15 | Pembuatan migrasi idempoten `003_seller_projects_shops_history.sql`, penerapan `002` + `003` ke Supabase Cloud via MCP `apply_migration`, verifikasi RLS (`11` tabel aktif), serta verifikasi keamanan `web/.env.local`. | **DONE** | `MCP list_tables & list_migrations` |
| **T11.3** | F10 | FR-47, NFR-15 | Helper `auth-redirect.ts`, pembaruan `/auth/callback` (anti-*open redirect* + upsert `public.users`), pembaruan `/login` bergaya `DESIGN.md`, indikator status akun & sinkronisasi di `AppShell.tsx`, serta `CLEAR_AUTH_SESSION` di `service-worker.js` & `extension-bridge.ts`. | **DONE** | `npm --prefix web run build` |
| **T11.4** | F10 | FR-47, ADR-28, NFR-15 | Penjaga anti-polusi sampel di `session-store.ts`, modul `cloud-sync.ts` (*Pull-Merge-Upsert* berbasis timestamp terbaru + delete sync), serta integrasi *debounced auto-upsert* 800 ms & sinkronisasi ekstensi dua arah di `WorkspaceContext.tsx`. | **DONE** | `npm --prefix web run build` |
| **T11.5** | F10 | FR-47 | Pengujian `test/v1-7-cloud-sync-and-oauth.test.js` (kontrak SQL + RLS, anti-*open redirect*, anti-polusi data contoh, timestamp merge, `CLEAR_AUTH_SESSION`, dan invarian tata kelola). | **DONE** | `node --test test/v1-7-cloud-sync-and-oauth.test.js` |
| **T11.6** | F10 | FR-47, NFR-04, NFR-15 | Verifikasi menyeluruh seluruh suite extension, backend, build Next.js, dan Playwright Chromium E2E, serta penutupan status `TASKS.md` dan `CR-20261209-v1-7-0`. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js` |

---

## 6G. Phase 11 (F11 / `v1.8.0`): Direct Extension ↔ Supabase Dynamic Cloud Sync, Zero Sample Data on Auth & Web UI Polish (`CR-20261209-v1-8-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T12.1** | F11 | FR-48, ADR-29 | Pembuatan CR `CR-20261209-v1-8-0` dan pembaruan dokumen tata kelola (`SPEC.md` tetap 14 heading `## `, `ARCHITECTURE.md`, `TASKS.md`). | **DONE** | `grep -c '^## ' SPEC.md` |
| **T12.2** | F11 | FR-48, NFR-11, NFR-15 | Pembuatan migrasi `004_extension_pdp_audits_and_watchlist.sql` (`pdp_audit_snapshots` + indeks FK), penerapan ke Supabase Cloud via MCP `apply_migration`, serta verifikasi `list_tables` (`12` tabel RLS) & `get_advisors`. | **DONE** | `MCP list_tables & get_advisors` |
| **T12.3** | F11 | FR-48, ADR-02, NFR-11 | Klien native UMD-Lite `extension/shared/supabase-cloud-client.js` (PostgREST 7 domain, auto-refresh JWT `/auth/v1/token`, antrean retry offline `si_cloud_sync_queue_v1`, dan `syncAllExtensionData()` saat login). | **DONE** | `node --test test/v1-8-extension-cloud-and-ui.test.js` |
| **T12.4** | F11 | FR-48 | Integrasi cloud dinamis ke `service-worker.js` (`chrome.alarms` retry, `GET_AUTH_SESSION`, `CLOUD_SYNC_NOW`, handler SRP/Project/Shop/History/PDP Audit/Watchlist) serta `srp-inpage-overlay.js`, `pdp-action-bar.js`, dan `shop-research-bar.js`. | **DONE** | `node --test test/v1-4-unified-platform.test.js && node --test test/v1-6-harvest-and-store-intel.test.js` |
| **T12.5** | F11 | FR-48, NFR-15 | Kartu status akun Google & tombol sinkronisasi pada `sidepanel.html` / `sidepanel.css` / `sidepanel.js`, sinkronisasi `pdp_audit_snapshots` dan Watchlist Supabase. | **DONE** | `node --test test/srp-collector-and-session.test.js` |
| **T12.6** | F11 | FR-48, NFR-15 | Zero Sample Data saat `authUser != null` (`WorkspaceContext.tsx`, `cloud-sync.ts`), integrasi cloud `pdpAudit` di `/assistant`, *handshake* `/login?source=extension&extId=...`, perapian sidebar `AppShell.tsx`, *sticky table header* `MarketResearchWorkspace.tsx`, dan *empty state* `DESIGN.md`. | **DONE** | `npm --prefix web run build` |
| **T12.7** | F11 | FR-48, NFR-04 | Pengujian `test/v1-8-extension-cloud-and-ui.test.js`, sinkronisasi CWS ZIP `v1.8.0`, eksekusi seluruh Proof Commands, dan penutupan status `TASKS.md` & `CR-20261209-v1-8-0`. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

---

## 6H. Phase 12 (F12 / `v1.9.0`): Unified Light Editorial Bento UI, Universal Pagination & Buyer Declutter (`CR-20261209-v1-9-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T13.1** | F12 | FR-49, ADR-30 | Pembuatan CR `CR-20261209-v1-9-0-unified-bento-ui-pagination-and-declutter.md` dan pembaruan dokumen tata kelola (`DESIGN.md`, `SPEC.md` tetap 14 heading `## `, `ARCHITECTURE.md`, `TASKS.md`). | **DONE** | `grep -c '^## ' SPEC.md` |
| **T13.2** | F12 | FR-49 | Fondasi Web UI: pembersihan `.ledger-focus-card` di `globals.css`, komponen `<LedgerPagination />` universal (`10/25/50` + helper murni), komponen `<BentoCharts />` (*Semi-Donut 180°*, *Striped Progress Bars*, *Smooth Trend Line*), serta penyederhanaan navigasi & status bar `AppShell.tsx`. | **DONE** | `npm --prefix web run build` |
| **T13.3** | F12 | FR-49 | Perombakan Web Penjual & Dashboard (`/`, `MarketResearchWorkspace.tsx`, `/riset-produk`, `/riset-toko`, `/seller/competitor-lab`, `HistoricalTrendDiffPanel.tsx`) ke 3-tier Bento tanpa kartu full-oranye, 1 baris subteks awam, dan paginasi universal dengan auto-reset filter. | **DONE** | `npm --prefix web run build` |
| **T13.4** | F12 | FR-49 | Perombakan `/assistant` (3 pilar Pembeli fokus) & `/insight-ai` (subteks awam + paginasi) serta penghapusan total `/watchlist` (`web/src/app/watchlist/page.tsx`) tanpa tautan mati. | **DONE** | `npm --prefix web run build` |
| **T13.5** | F12 | FR-49, ADR-02 | Penyeragaman Side Panel (`sidepanel.html/css/js`) ke Light Editorial Bento tanpa blok full-oranye maupun tema hijau lama, 2 sub-tab Pembeli fokus, paginasi ringkas `< 1 2 3 >`, dan penghapusan Watchlist/Price History UI. | **DONE** | `node --test test/srp-collector-and-session.test.js` |
| **T13.6** | F12 | FR-49, NFR-09 | Penghapusan `price-history-store.js`, pembersihan alarm/handler Watchlist & `si_local_watchlist_v1`/`si_price_history_v1` di `service-worker.js` & `supabase-cloud-client.js`, overhaul Shadow DOM `srp-inpage-overlay.js` (kartu putih + `< 1 2 3 >`), `pdp-action-bar.js`, `shop-research-bar.js`, dan sinkron versi `1.9.0`. | **DONE** | `node --test test/v1-4-unified-platform.test.js && node --test test/v1-6-harvest-and-store-intel.test.js` |
| **T13.7** | F12 | FR-49, NFR-04 | Pengujian `test/v1-9-unified-bento-and-pagination.test.js`, sinkronisasi test suite lama & `scripts/verify-chrome-e2e.js`, build CWS ZIP `v1.9.0`, serta verifikasi seluruh Proof Commands. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

---

## 6I. Phase 13 (F13 / `v1.10.0`): UX Clarity, Exa Deep Search 4-MP (`Exa.txt`), Context-Aware Copilot, Brand Coloring & Real Complaint Map (`CR-20261210-v1-10-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T14.1** | F13 | FR-50, ADR-31 | Pembuatan CR `CR-20261210-v1-10-0`, pembaruan dokumen tata kelola (`SPEC.md` tetap 14 heading `## `, `DESIGN.md`, `ARCHITECTURE.md`, `TASKS.md`), perbaikan React Error #310 (`HistoricalTrendDiffPanel.tsx`), dan `minWidth={0}` Recharts. | **DONE** | `grep -c '^## ' SPEC.md` |
| **T14.2** | F13 | FR-50 | Perombakan sidebar `AppShell.tsx` (`264px` *collapsible*, 0 pemotongan `...`, 1 baris deskripsi awam tiap menu) dan strip *Panduan Alur Kerja 3 Langkah* pada `page.tsx`. | **DONE** | `npm --prefix web run build` |
| **T14.3** | F13 | FR-50 | Pembuatan modal wajib `<AddToProjectModal />`, eliminasi seluruh *silent save* `+ Riset Produk` lintas halaman, dan perapian tombol header/kartu SKU pada `/riset-produk`. | **DONE** | `npm --prefix web run build` |
| **T14.4** | F13 | FR-50, ADR-31, NFR-06, NFR-11 | Pembuatan `web/src/lib/marketplace-brand.ts`, `web/src/lib/exa-marketplace-search.ts` (`Exa.txt`), `<MarketplaceSearchProgress />`, `<FourMarketResultsGrid />`, dan integrasi di seluruh 5 permukaan cek 4 marketplace. | **DONE** | `npm --prefix web run build` |
| **T14.5** | F13 | FR-50 | Kalkulator HPP cerdas: `findRelevantMarketMedian()` anti-lintas-kategori, tombol 1-klik cek harga 4 marketplace, endpoint `POST /api/ai/margin-advisor` (`OVERPRICED`/`UNDERPRICED`/`COMPETITIVE`), dan badge peringatan di `competitor-lab` + `ProfitRoasModal`. | **DONE** | `npm --prefix web run build` |
| **T14.6** | F13 | FR-50, ADR-31 | Pembuatan `web/src/lib/copilot-context-builder.ts` (Top 15 SKU, OOS, Pareto, mirroring, HPP), memori percakapan persisten per entitas (`si_copilot_memory_v1`) + chip konteks aktif di `GlobalCopilotDrawer.tsx`, dan perluasan `/api/ai/copilot-chat`. | **DONE** | `npm --prefix web run build` |
| **T14.7** | F13 | FR-50 | Penyelarasan warna brand resmi 4 marketplace (`#EE4D2D`, `#00AA5B`, `#0F146D`, `#0086CA`) di Web & `sidepanel.css`, penghapusan `DEFAULT_SAMPLE_REVIEWS` / keluhan hijab dummy, ekstraksi/penggabungan keluhan nyata di `shop-research-bar.js`, serta pemindaian keluhan nyata via Exa di `review-auditor` & `/riset-toko`. | **DONE** | `node --test test/v1-6-harvest-and-store-intel.test.js && npm --prefix web run build` |
| **T14.8** | F13 | FR-50, NFR-04 | Pembuatan `test/v1-10-ux-exa-deep-and-copilot.test.js`, sinkronisasi versi `1.10.0`, penutupan `CR-20261210-v1-10-0` & `TASKS.md`, serta eksekusi seluruh 6 Proof Commands. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

---

## 6J. Phase 14 (F14 / `v1.11.0`): Review Intelligence DB & Auto-Harvester, Production Media Storage, 4-MP Photos, Trend Tab & Floating Review Studio (`CR-20261210-v1-11-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T15.1** | F14 | FR-51, ADR-32 | Pembuatan CR `CR-20261210-v1-11-0` dan pembaruan dokumen tata kelola (`SPEC.md` tepat 14 heading `## `, `DESIGN.md`, `ARCHITECTURE.md`, `TASKS.md`). | **DONE** | `grep -c '^## ' SPEC.md` |
| **T15.2** | F14 | FR-51, ADR-32, NFR-11 | Pembuatan & penerapan migrasi `005_review_intelligence_and_media_persistence.sql` (`public.review_intelligence` + RLS, `stored_image_url`, bucket `product-images` + policy strict folder user) via Supabase MCP. | **DONE** | `MCP list_tables & get_advisors` |
| **T15.3** | F14 | FR-51, ADR-32, NFR-11 | Implementasi `web/src/lib/server/media-guard.ts` (anti-SSRF + DNS/redirect check + `<= 2MB`), `POST /api/media/persist-image`, `<ProductThumbnail />`, dan propagasi `storedImageUrl`. | **DONE** | `npm --prefix web run build` |
| **T15.4** | F14 | FR-51, NFR-15 | Pipeline `review_intelligence`: `review-intelligence-store.ts`, `GET/POST /api/review-intelligence`, pembaruan `/api/ai/review-auditor`, `cloud-sync.ts`, `WorkspaceContext.tsx`, dan auto-summary non-blocking pada `<AddToProjectModal />`. | **DONE** | `npm --prefix web run build` |
| **T15.5** | F14 | FR-51, ADR-02, ADR-08 | Ekstensi Auto-Harvester Shopee + TikTok Shop / Shop\|Tokopedia (`manifest.json`, `pdp-url-classifier.js`, `tokopedia-adapter.js`, `pdp-action-bar.js`, `shop-research-bar.js`, `supabase-cloud-client.js`, `service-worker.js`) & brand `tiktok_shop`. | **DONE** | `node --test test/pdp-classifier.test.js && node --test test/v1-6-harvest-and-store-intel.test.js` |
| **T15.6** | F14 | FR-51 | Ekstraksi & rendering foto produk pada analisis 4 marketplace (`exa-marketplace-search.ts`, `ai-providers.ts`, `<FourMarketResultsGrid />`, `assistant`, `insight-ai`, `riset-toko`, `riset-produk`, `MarketResearchWorkspace`). | **DONE** | `npm --prefix web run build` |
| **T15.7** | F14 | FR-51 | Floating Editorial Bento Shell (`AppShell.tsx` + `globals.css`), sub-tab anti-scroll di `/riset-pasar` & `/riset-toko`, halaman khusus `/tren-historis`, dan komponen `<ReviewAuditStudio />`. | **DONE** | `npm --prefix web run build` |
| **T15.8** | F14 | FR-51, NFR-04 | Pengujian `test/v1-11-review-db-media-floating-ui.test.js`, sinkronisasi versi `1.11.0`, penutupan `CR-20261210-v1-11-0` & `TASKS.md`, serta eksekusi seluruh 6 Proof Commands. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

---

## 6K. Phase 15 (F15 / `v1.12.0`): Tahap 1 Deployment Readiness, Layperson Shopee Chart, Title & Pricing Builder, dan Store VS (`CR-20261211-v1-12-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T16.1** | F15 | FR-52, ADR-33 | Pembuatan CR `CR-20261211-v1-12-0`, pembaruan `SPEC.md` (tetap 14 heading `## `), `ARCHITECTURE.md`, `TASKS.md`, serta penerapan migrasi `006_rls_initplan_optimization.sql` via Supabase MCP. | **DONE** | `grep -c '^## ' SPEC.md` |
| **T16.2** | F15 | FR-52, ADR-33, NFR-11 | Konfigurasi kredensial publik Supabase di `web/.env.local`, fallback upload terautentikasi per user (`upsert: true`) di `persist-image`, konsolidasi API same-origin (`/api/gear`, `/api/tryon/*`, `client.ts`), dan origin dinamis `si_web_app_base_url_v1` di ekstensi. | **DONE** | `npm --prefix web run build` |
| **T16.3** | F15 | FR-52, ADR-02 | Peningkatan chart & kartu diagnostik pasar ramah awam (`keyword-research-store.js`, `srp-inpage-overlay.js`, `MarketResearchWorkspace.tsx`): gauge semi-lingkaran, 4 zona, 4 kartu diagnostik berpatokan praktis, accordion, 6 KPI strip, dan label nilai di atas batang. | **DONE** | `node scripts/verify-chrome-e2e.js` |
| **T16.4** | F15 | FR-52, NFR-06 | Pembuatan `web/src/lib/title-builder.ts`, `POST /api/ai/title-builder`, dan `<TitleGeneratorModal />` (*"Pengaturan Generate Judul"*) terintegrasi ke `/riset-produk`, `/riset-pasar`, dan `<ReviewAuditStudio />`. | **DONE** | `npm --prefix web run build` |
| **T16.5** | F15 | FR-52 | Pembuatan `buildStoreHeadToHeadComparison()`, `buildKeywordHeadToHeadComparison()`, `<EntityComparisonVsPanel />`, serta sub-tab `Bandingkan 2 Toko (VS)` di `/riset-toko` dan duel 2 keyword di `/riset-pasar`. | **DONE** | `npm --prefix web run build` |
| **T16.6** | F15 | FR-52 | Sinkronisasi versi `1.12.0` (`manifest.json`, `build-cws-zip.js`, test assertions) serta audit `0` em-dash (`—`) dan `0` blok full-oranye di UI. | **DONE** | `node --test test/*.test.js` |
| **T16.7** | F15 | FR-52, NFR-04 | Pembuatan `test/v1-12-deploy-readiness-layperson-title-vs.test.js`, penyelesaian `TASKS.md`, serta eksekusi penuh 6 Proof Commands (`v1.12.0`). | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

### Phase 16 (F16 — v1.13.0): Public Landing Page (`/`), Dashboard Route (`/dashboard`), Privacy Policy (`/privacy`) & Midtrans Snap Sandbox Subscription

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T17.1** | F16 | FR-53, ADR-34 | Pembuatan `CR-20261213-v1-13-0`, pembaruan `SPEC.md` (tetap 14 heading `## `), `ARCHITECTURE.md`, `TASKS.md`, dan penerapan migrasi `007_subscriptions_and_payments.sql` via Supabase MCP. | **DONE** | `grep -c '^## ' SPEC.md` |
| **T17.2** | F16 | FR-53, ADR-34 | Pemindahan Executive Dashboard ke `web/src/app/dashboard/page.tsx`, mode publik tanpa workspace nav di `AppShell.tsx` (`/` & `/privacy`), pembaruan redirect `/auth/callback` & `/login`, serta rute default dashboard ekstensi ke `/dashboard`. | **DONE** | `npm --prefix web run build` |
| **T17.3** | F16 | FR-53 | Pembangunan Landing Page publik `web/src/app/page.tsx` dan Kebijakan Privasi `web/src/app/privacy/page.tsx` bergaya `DESIGN.md` (0 kartu full-oranye, 0 em-dash). | **DONE** | `npm --prefix web run build` |
| **T17.4** | F16 | FR-53, NFR-11 | Pembangunan `web/src/lib/midtrans.ts`, `web/src/lib/subscription.ts`, `createSupabaseAdminClient()`, dan 3 rute API Midtrans Snap Sandbox (`/api/payments/subscription`, `/api/payments/create-checkout`, `/api/payments/webhook` SHA-512). | **DONE** | `npm --prefix web run build` |
| **T17.5** | F16 | FR-53, NFR-15 | Integrasi status langganan di `WorkspaceContext.tsx`, `<UpgradeProModal />`, badge `FREE`/`PRO` + tombol Upgrade di `AppShell.tsx`, serta banner kuota wajar Free vs Pro. | **DONE** | `npm --prefix web run build` |
| **T17.6** | F16 | FR-53 | Penambahan `export const maxDuration = 60;` di 7 rute `web/src/app/api/ai/*/route.ts` dan penyelarasan assertion 3 test eksisting ke `web/src/app/dashboard/page.tsx`. | **DONE** | `node --test test/*.test.js` |
| **T17.7** | F16 | FR-53, NFR-04 | Pembuatan `test/v1-13-landing-dashboard-privacy-and-midtrans.test.js` serta eksekusi penuh 6 Proof Commands wajib. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |
| **T17.8** | F16 | FR-53, ADR-34 | Editorial Craft & Tactile Motion System (`CR-20261213-v1-13-0-editorial-landing-page-and-dashboard-craft.md`): `EditorialMotion.tsx`, `HeroInteractiveSandbox.tsx`, upgrade asymetric Bento `/` & Greeting/Quick-Action/Animated KPI `/dashboard`, serta `test/v1-13-editorial-landing-and-motion.test.js`. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

### Phase 17 (F17 — v1.14.0): Halaman Detail Produk Terpadu (`/riset-produk/detail`), HPP + AI Margin Lab & Panel Catatan Keluhan Ulasan Nyata (`CR-20261214-v1-14-0`)

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T18.1** | F17 | FR-54 | Pembuatan `CR-20261214-v1-14-0-product-detail-hpp-ai-and-reviews.md` serta sinkronisasi `SPEC.md` (tetap 14 heading `## `), `ARCHITECTURE.md`, dan `TASKS.md`. | **DONE** | `grep -c '^## ' SPEC.md` |
| **T18.2** | F17 | FR-54 | Penambahan `matchProductReviewIntelligence()` & `collectProjectFolderReviews()` di `web/src/lib/review-intelligence-store.ts` serta upgrade penggabungan ulasan & bedah 5 aspek produk di `ReviewAuditStudio.tsx`. | **DONE** | `npm --prefix web run build` |
| **T18.3** | F17 | FR-54 | Pembangunan komponen reusable `web/src/components/ProductHppAiPanel.tsx` (Preset 4 MP, Stacked Cost Breakdown, Simpan HPP ke Project, Evaluator Harga AI `/api/ai/margin-advisor`, & Cek 4 MP Exa). | **DONE** | `npm --prefix web run build` |
| **T18.4** | F17 | FR-54 | Pembangunan halaman Detail Produk `web/src/app/riset-produk/detail/page.tsx` (Hero Produk, 4 KPI Teranimasi, 3 Tab Fokus: HPP & AI, Ulasan Nyata & Audit AI, Banding 4 MP & Judul SEO). | **DONE** | `npm --prefix web run build` |
| **T18.5** | F17 | FR-54 | Upgrade `web/src/app/riset-produk/page.tsx`: perbaikan KPI Catatan Keluhan Nyata, sub-tab `Catatan Keluhan & Ulasan Nyata` tingkat folder, badge ulasan per kartu SKU, dan tombol `Buka Detail Produk`. | **DONE** | `npm --prefix web run build` |
| **T18.6** | F17 | FR-54, NFR-04 | Pembuatan `test/v1-14-product-detail-hpp-ai-reviews.test.js` dan verifikasi penuh 6 Proof Commands wajib. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

### Phase 18 (F18 — `CR-20261214-srp-review-queue`): SRP `+ Riset Produk` Auto-Review Enrichment & Sequential Brief Active Window Review Queue

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T19.1** | F18 | FR-55, ADR-35 | Pembuatan `docs/changes/CR-20261214-srp-review-queue.md` serta pembaruan `SPEC.md` (tetap 14 heading `## `), `ARCHITECTURE.md`, dan `TASKS.md`. | **DONE** | `grep -c '^## ' SPEC.md` |
| **T19.2** | F18 | FR-55, ADR-02, ADR-35 | Penambahan field `reviewHarvestStatus`/`reviewHarvestedAt`/`ratingDistribution` di `seller-project-store.js` dan pembangunan mesin antrean UMD-Lite `extension/shared/review-harvest-queue.js` (cache 24 jam, 1-tab sekuensial, jeda 1.500-2.500 ms, stop `BLOCKED`). | **DONE** | `node --test test/v1-14-srp-review-queue.test.js` |
| **T19.3** | F18 | FR-55, ADR-04, ADR-08 | Integrasi orkestrator antrean (`ENQUEUE_PROJECT_REVIEWS`, `GET_REVIEW_QUEUE_STATUS`, `CANCEL_REVIEW_QUEUE`, `ENRICH_PROJECT_PRODUCT_SILENT`) di `service-worker.js` dengan `originTabId` restore di `finally`, origin Web App dinamis (0 `localhost` baru), dan sinkronisasi `supabase-cloud-client.js`. | **DONE** | `node scripts/build-cws-zip.js` |
| **T19.4** | F18 | FR-55, NFR-09 | Penambahan toggle opsional `Auto-panen ulasan saat simpan` (default nonaktif, 0 inline handler) dan bilah progres/henti antrean pada `#si-srp-floating-pill` di `srp-inpage-overlay.js`. | **DONE** | `node scripts/verify-chrome-e2e.js` |
| **T19.5** | F18 | FR-55 | Penambahan kontrak `ENQUEUE_PROJECT_REVIEWS` / `GET_REVIEW_QUEUE_STATUS` / `CANCEL_REVIEW_QUEUE` di `extension-bridge.ts` serta integrasi Lapis 1 & status antrean di `WorkspaceContext.tsx`. | **DONE** | `npm --prefix web run build` |
| **T19.6** | F18 | FR-55 | Penambahan lencana `Ulasan: Siap (N ulasan)` / `Ulasan: Belum dipanen`, tombol `Panen Ulasan Semua Produk`, bilah progres, serta *on-demand harvest* di `/riset-produk/page.tsx` dan `/riset-produk/detail/page.tsx`. | **DONE** | `npm --prefix web run build` |
| **T19.7** | F18 | FR-55, NFR-04 | Pembuatan `test/v1-14-srp-review-queue.test.js` dan verifikasi penuh 6 Proof Commands wajib. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

### Phase 19 (F19 — `CR-20261214-pdp-direct-review-harvest`): Direct Marketplace PDP Review Harvest Button & Automatic Database Sync

| Task ID | Phase | FR Mapping | Deskripsi Pekerjaan | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T20.1** | F19 | FR-56, ADR-36 | Pembuatan `docs/changes/CR-20261214-pdp-direct-review-harvest.md` serta pembaruan `SPEC.md` (tetap 14 heading `## `), `ARCHITECTURE.md`, dan `TASKS.md`. | **DONE** | `grep -c '^## ' SPEC.md` |
| **T20.2** | F19 | FR-56, ADR-02 | Penambahan `extractCanonicalProductKey()` dan `attachHarvestedReviewsToProject()` di `extension/shared/seller-project-store.js`. | **DONE** | `node --test test/v1-15-pdp-direct-review-harvest.test.js` |
| **T20.3** | F19 | FR-56, ADR-36 | Penambahan state `si_pending_pdp_harvest_v1` (TTL 15 menit) dan handler `OPEN_PDP_AND_HARVEST_REVIEWS`, `GET_PENDING_PDP_HARVEST_STATUS`, `SYNC_HARVESTED_PDP_REVIEWS`, `FOCUS_OR_OPEN_DASHBOARD_RISET_PRODUK` di `extension/background/service-worker.js`. | **DONE** | `node scripts/build-cws-zip.js` |
| **T20.4** | F19 | FR-56, ADR-08 | Implementasi deteksi intent/hash otomatis, Progressive Deep Scroll (maks 4.500 ms), panen multi-bintang, pemulihan manual `Panen Ulasan Sekarang` (login/CAPTCHA), dan banner sukses + tombol `← Kembali ke Riset Produk` di `extension/content/pdp-action-bar.js`. | **DONE** | `node scripts/verify-chrome-e2e.js` |
| **T20.5** | F19 | FR-56 | Penambahan `openMarketplaceToHarvestReviews()` (dengan fallback hash `#si_harvest_review=1`) di `extension-bridge.ts`, penyelarasan `review-intelligence-store.ts`, dan auto-refresh `focus` / `visibilitychange` di `WorkspaceContext.tsx`. | **DONE** | `npm --prefix web run build` |
| **T20.6** | F19 | FR-56 | Penambahan tombol `Ke Marketplace & Ambil Ulasan` dan `Perbarui Ulasan di Marketplace` pada `web/src/app/riset-produk/page.tsx` dan `web/src/app/riset-produk/detail/page.tsx`. | **DONE** | `npm --prefix web run build` |
| **T20.7** | F19 | FR-56, NFR-04 | Pembuatan `test/v1-15-pdp-direct-review-harvest.test.js` dan verifikasi penuh 6 Proof Commands wajib. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

### Phase 20 — In-Page "Simpan Ulasan" Button & Instant Audit Deal Review Auto-Save (`CR-20261214-pdp-save-reviews-and-audit-sync`)

| Task ID | Phase | Ref | Deskripsi Unit Kerja Atomik | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T21.1** | F20 | FR-56, ADR-36 | Pembuatan `docs/changes/CR-20261214-pdp-save-reviews-and-audit-sync.md` dan pembaruan `TASKS.md`. | **DONE** | `grep -c '^## ' SPEC.md` |
| **T21.2** | F20 | FR-56, ADR-08 | Penambahan tombol injeksi `Simpan Ulasan` tepat di samping kanan `Audit Deal & Ulasan` pada `#si-pdp-seller-bar`, single-flight lock lintas skrip, dan auto-save paralel saat `Audit Deal & Ulasan` diklik di `extension/content/pdp-action-bar.js`. | **DONE** | `node scripts/verify-chrome-e2e.js` |
| **T21.3** | F20 | FR-56, ADR-02 | Peningkatan `EXTRACT_REVIEWS` di `extension/content/marketplace-detector.js` (reuse single-flight lock, Progressive Deep Scroll, timeout 5.500 ms), perluasan `syncHarvestedPdpReviews()` (`aiSummary` + `evidenceSources`) di `service-worker.js`, serta perbaikan `shopName` objek di `seller-project-store.js`. | **DONE** | `node --test test/v1-16-pdp-save-reviews-and-audit-sync.test.js` |
| **T21.4** | F20 | FR-56, NFR-15 | Penyimpanan instan `persistAuditReviewsToDashboard()` di dalam `reviewPromise` (tanpa menunggu 30 detik DeepSearch) dan tombol manual `Simpan Ulasan ke Dashboard` + status sinkronisasi di `extension/sidepanel/sidepanel.{js,html,css}`. | **DONE** | `node --test test/v1-16-pdp-save-reviews-and-audit-sync.test.js` |
| **T21.5** | F20 | FR-56, NFR-04 | Pembuatan `test/v1-16-pdp-save-reviews-and-audit-sync.test.js` dan verifikasi penuh 6 Proof Commands wajib. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

### Phase 21 — Midtrans Snap Sandbox Subscription & Local Testing Flow (`CR-20261214-midtrans-sandbox`)

| Task ID | Phase | Ref | Deskripsi Unit Kerja Atomik | Status | Proof Command |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T22.1** | F21 | FR-57, ADR-37 | Pembuatan `docs/changes/CR-20261214-midtrans-sandbox.md` serta pembaruan `SPEC.md` (tetap 14 heading `##`), `ARCHITECTURE.md`, dan `TASKS.md`. | **DONE** | `grep -c '^## ' SPEC.md` |
| **T22.2** | F21 | FR-57, ADR-37 | Pembuatan dan penerapan migrasi SQL idempoten `web/supabase/migrations/008_midtrans_sandbox_verify_and_guest.sql` via Supabase MCP (`apply_migration`). | **DONE** | `node --test test/v1-16-midtrans-sandbox.test.js` |
| **T22.3** | F21 | FR-57, NFR-11 | Pembuatan helper server-only `web/src/lib/server/midtrans.ts` (`createMidtransSnapTransaction`, `getMidtransTransactionStatus`, `verifyMidtransSignature` SHA-512) & pembaruan `web/src/lib/midtrans.ts` + `subscription.ts`. | **DONE** | `node --test test/v1-16-midtrans-sandbox.test.js` |
| **T22.4** | F21 | FR-57, NFR-15 | Implementasi & peningkatan 4 rute API (`/api/payments/subscription`, `/api/payments/create-checkout`, `/api/payments/verify-status`, `/api/payments/webhook`). | **DONE** | `npm --prefix web run build` |
| **T22.5** | F21 | FR-57, DESIGN.md | Pembangunan halaman `/pricing` (`web/src/app/pricing/page.tsx`) dengan `next/script` `snap.js`, popup `window.snap.pay(...)`, riwayat transaksi uji coba, dan tombol `Cek Status Pembayaran`. | **DONE** | `npm --prefix web run build` |
| **T22.6** | F21 | FR-57, NFR-15 | Pembaruan `WorkspaceContext.tsx` (`subscriptionPlan`, `subscriptionStatus`, `refreshSubscription`), `AppShell.tsx` (lencana `FREE`/`PRO` & tautan `/pricing`), dan `UpgradeProModal.tsx` (popup Snap + `verify-status`). | **DONE** | `npm --prefix web run build` |
| **T22.7** | F21 | FR-57, NFR-04 | Pembuatan `test/v1-16-midtrans-sandbox.test.js` dan eksekusi penuh 6 Proof Commands wajib. | **DONE** | `grep -c '^## ' SPEC.md && node test/verify-fixes.test.js && node --test test/*.test.js && node --test backend/test/*.test.js && npm --prefix web run build && node scripts/verify-chrome-e2e.js && node scripts/build-cws-zip.js` |

---

## 7. Master Test Verification Summary

Seluruh fungsionalitas Phase 1 hingga Phase 3 diverifikasi secara otomatis melalui rangkaian pengujian komprehensif tanpa regresi:

```bash
# Verifikasi Master Suite Phase 1-3 (22/22 Tests PASS)
$ node test/verify-fixes.test.js

# Verifikasi Komponen Spesifik
$ node --test test/candidate-normalizer.test.js
$ node --test test/gatekeeper.test.js
$ node --test test/pdp-classifier.test.js
$ node --test test/query-builder.test.js
$ node --test test/provider-registry.test.js
$ node --test test/shopee-manifest.test.js
$ node --test test/native-search-protocol.test.js
$ node --test test/shopee-native-provider.test.js
$ node --test test/exa-provider.test.js
$ node --test test/exa-integration.test.js
$ node --test test/srp-collector-and-session.test.js
```
Semua task berstatus **DONE** di atas telah terbukti lulus 100% pada lingkungan eksekusi proyek.
