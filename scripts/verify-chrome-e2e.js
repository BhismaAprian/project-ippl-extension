#!/usr/bin/env node
/**
 * scripts/verify-chrome-e2e.js
 *
 * Verifikasi browser Chromium nyata berbasis Playwright (--load-extension=./extension):
 * 1. Memuat ekstensi Shopping Intelligence MV3 dan memverifikasi Service Worker aktif.
 * 2. Membuka chrome-extension://<id>/sidepanel/sidepanel.html dan memverifikasi:
 *    - 0 pageerror / 0 pelanggaran CSP
 *    - Sakelar instan [ Mode Pembeli | Mode Penjual ]
 *    - Simulator Margin Bersih & Break-Even ROAS (deterministik lokal, 0 panggilan API)
 *    - Copilot "Tanya Produk Ini" (fallback deterministik lokal)
 * 3. Menjalankan server fixture HTTP lokal sementara (127.0.0.1:0) untuk memverifikasi:
 *    - Halaman mock SRP dengan lazy-load auto-scroll progresif oleh SrpCollector
 *    - Halaman mock PDP Shopee dengan tombol filter 1 bintang / 2 bintang -> restore Semua
 */

'use strict';

const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert');

let chromium;
try {
    ({ chromium } = require('playwright'));
} catch (err) {
    console.error('[E2E] Playwright belum terpasang. Jalankan: npm install && npx playwright install chromium');
    process.exit(1);
}

const ROOT_DIR = path.resolve(__dirname, '..');
const EXTENSION_DIR = path.join(ROOT_DIR, 'extension');

function buildMockSrpHtml() {
    return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><title>Mock SRP Shopee</title>
<style>body{font-family:sans-serif;margin:0;padding:16px;} [data-sqe="item"]{min-height:110px;border:1px solid #ccc;margin:10px 0;padding:10px;}</style>
</head><body>
<h1>Hasil Pencarian RAM DDR4 (menampilkan 1-30 dari 120 produk)</h1>
<div class="shopee-sort-bar" style="display:flex;gap:8px;padding:10px;background:#f5f5f5;border:1px solid #ddd;margin-bottom:12px;">
  <span>Urutkan</span><button type="button">Terkait</button><button type="button">Terbaru</button><button type="button">Terlaris</button><button type="button">Harga</button>
</div>
<div id="grid"></div>
<script>
const grid = document.getElementById('grid');
let rendered = 0;
function appendBatch(n) {
  for (let i = 0; i < n && rendered < 45; i++) {
    rendered++;
    const card = document.createElement('div');
    card.setAttribute('data-sqe', 'item');
    card.setAttribute('aria-label', 'Product card: RAM Laptop DDR4 8GB 3200MHz Unit #' + rendered);
    card.innerHTML = '<a href="https://shopee.co.id/RAM-DDR4-8GB-' + rendered + '-i.100.' + (1000 + rendered) + '">RAM Laptop DDR4 8GB 3200MHz Unit #' + rendered + '</a><div>Rp ' + (250000 + rendered * 2000).toLocaleString('id-ID') + '</div><div>4.9 | 120 terjual | Official Store</div>';
    grid.appendChild(card);
  }
}
appendBatch(15);
window.addEventListener('scroll', () => {
  if (rendered < 45) appendBatch(15);
});
</script>
</body></html>`;
}

function buildMockShopeePdpHtml() {
    return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><title>Mock PDP Shopee</title></head><body>
<h1>RAM Laptop DDR4 8GB 3200MHz SODIMM</h1>
<div class="product-ratings">
  <div class="product-rating-overview__filters">
    <div class="product-rating-overview__filter product-rating-overview__filter--active"><span>Semua</span></div>
    <div class="product-rating-overview__filter"><span>5 bintang (50)</span></div>
    <div class="product-rating-overview__filter"><span>2 bintang (1)</span></div>
    <div class="product-rating-overview__filter"><span>1 bintang (2)</span></div>
  </div>
  <div class="shopee-product-comment-list" id="cmtList"></div>
</div>
<script>
const datasets = {
  all: [
    { id: '9001', author: 'pembeli_5', stars: 5, varName: 'Samsung', text: 'Produk berjalan baik dan sesuai deskripsi.' }
  ],
  '1_star': [
    { id: '9101', author: 'pembeli_1a', stars: 1, varName: 'Skhynix', text: 'Barang cacat fisik dan mati total saat dipasang.' },
    { id: '9102', author: 'pembeli_1b', stars: 1, varName: 'Skhynix', text: 'Salah kirim varian tidak sesuai pesanan.' }
  ],
  '2_star': [
    { id: '9201', author: 'pembeli_2a', stars: 2, varName: 'Samsung', text: 'Kemasan tipis tanpa bubble wrap dus penyok.' }
  ]
};
function renderList(bucket) {
  const list = document.getElementById('cmtList');
  list.innerHTML = (datasets[bucket] || []).map(c =>
    '<div data-cmtid="' + c.id + '">' +
      '<a class="InK5kS">' + c.author + '</a>' +
      '<div class="XYk98l">2026-11-10 09:00 | Variasi: ' + c.varName + '</div>' +
      '<div class="shopee-product-rating__content">' + c.text + '</div>' +
    '</div>'
  ).join('');
}
renderList('all');
document.querySelectorAll('.product-rating-overview__filter').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.product-rating-overview__filter').forEach(b => b.classList.remove('product-rating-overview__filter--active'));
    btn.classList.add('product-rating-overview__filter--active');
    const t = btn.textContent.toLowerCase();
    if (t.includes('1 bintang')) renderList('1_star');
    else if (t.includes('2 bintang')) renderList('2_star');
    else renderList('all');
  });
});
</script>
</body></html>`;
}

function buildMockTokopediaSrpHtml() {
    const organic = [1, 2, 3].map((i) => `
      <a data-theme="default" href="https://www.tokopedia.com/tokobotol/botol-minum-1l-seri-${i}" style="display:block;border:1px solid #ddd;padding:10px;margin:8px 0;">
        <div data-testid="spnSRPProdName">Botol Minum Stainless 1L Seri ${i}</div>
        <div data-testid="spnSRPProdPrice">Rp ${(85000 + i * 5000).toLocaleString('id-ID')}</div>
        <div data-testid="spnSRPProdShopName">Toko Botol Resmi</div>
        <div data-testid="spnSRPProdShopLoc">Kota Bandung</div>
        <div>4.9 · 120 terjual · Official Store</div>
      </a>`).join('');

    return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><title>Mock SRP Tokopedia</title></head><body>
<h1>Jual botol minum stainless</h1>
<div data-testid="result-header-wrapper" style="padding:10px;border:1px solid #ddd;margin-bottom:12px;">
  Urutkan: Paling Sesuai | Terbaru | Terlaris
</div>
<div data-testid="divSRPContentProducts">
  ${organic}
  <div data-testid="topadsCPMWrapper">
    <a data-theme="default" href="https://ta.tokopedia.com/promo/v1/clicks?ad=1">
      <div data-testid="spnSRPProdName">IKLAN SPONSOR TopAds Botol</div>
      <div data-testid="spnSRPProdPrice">Rp 50.000</div>
    </a>
  </div>
</div>
</body></html>`;
}

function buildMockShopHtml() {
    const cards = [1, 2, 3].map((i) => `
      <div data-sqe="item" style="border:1px solid #ddd;padding:10px;margin:8px 0;">
        <a href="https://shopee.co.id/RAM-Laptop-Unit-${i}-i.200.${3000 + i}" aria-label="Product card: RAM Laptop Unit ${i}">
          RAM Laptop Unit ${i}
        </a>
        <div>Rp ${(240000 + i * 10000).toLocaleString('id-ID')}</div>
        <div>4.9 | 210 terjual</div>
      </div>`).join('');

    return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><title>Mock Toko Shopee</title></head><body>
<div class="section-seller-overview-horizontal__portrait-name">Toko RAM Resmi Jakarta</div>
<div>Shopee Mall · Kota Jakarta Barat</div>
<div id="shopProducts">${cards}</div>
</body></html>`;
}

async function startFixtureServer() {
    const server = http.createServer((req, res) => {
        if (req.url && req.url.startsWith('/mock-srp')) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(buildMockSrpHtml());
            return;
        }
        if (req.url && req.url.startsWith('/mock-pdp')) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(buildMockShopeePdpHtml());
            return;
        }
        if (req.url && req.url.startsWith('/mock-tokopedia-srp')) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(buildMockTokopediaSrpHtml());
            return;
        }
        if (req.url && req.url.startsWith('/mock-shop')) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(buildMockShopHtml());
            return;
        }
        res.writeHead(404);
        res.end('Not found');
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function main() {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-pw-e2e-'));
    const { server, baseUrl } = await startFixtureServer();
    let context = null;

    try {
        console.log('[E2E] Meluncurkan Chromium dengan ekstensi:', EXTENSION_DIR);
        // Chromium modern mendukung --headless=new bersama --load-extension
        context = await chromium.launchPersistentContext(userDataDir, {
            headless: true,
            channel: 'chromium',
            args: [
                `--disable-extensions-except=${EXTENSION_DIR}`,
                `--load-extension=${EXTENSION_DIR}`,
                '--no-sandbox'
            ]
        });

        let [sw] = context.serviceWorkers();
        if (!sw) {
            sw = await context.waitForEvent('serviceworker', { timeout: 15000 });
        }
        const extensionId = new URL(sw.url()).hostname;
        assert.ok(extensionId && extensionId.length >= 16, `Extension ID tidak valid: ${extensionId}`);
        console.log('[E2E] ✅ Service Worker MV3 aktif. Extension ID:', extensionId);

        // 1. Uji Side Panel UI v1.1.2: 100% Buyer-Only, Anti-Loop (runCount === 1), Loading display:none < 4000ms & Verdict BUY/CHECK/WAIT
        const spPage = await context.newPage();
        const pageErrors = [];
        const consoleErrors = [];
        spPage.on('pageerror', (err) => pageErrors.push(err.message));
        spPage.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });

        // Stub respons tab produk Shopee pada init agar Side Panel mengeksekusi pipeline analisis produk penuh secara deterministik
        await spPage.addInitScript(() => {
            const mockTab = {
                id: 777,
                url: 'https://shopee.co.id/RAM-Laptop-DDR4-8GB-3200MHz-i.100.200',
                title: 'RAM Laptop DDR4 8GB 3200MHz'
            };
            const origChrome = window.chrome;
            if (origChrome && origChrome.tabs) {
                origChrome.tabs.query = async () => [mockTab];
                origChrome.tabs.get = async () => mockTab;
                origChrome.tabs.sendMessage = (tabId, msg, cb) => {
                    if (msg?.action === 'DETECT_PAGE') {
                        return cb({ isProduct: true, pageType: 'PDP', marketplace: 'Shopee', url: mockTab.url });
                    }
                    if (msg?.action === 'EXTRACT_PRODUCT') {
                        return cb({
                            success: true,
                            product: {
                                source: 'shopee',
                                url: mockTab.url,
                                title: 'RAM Laptop DDR4 8GB 3200MHz SODIMM Samsung',
                                price: 285000,
                                originalPrice: 320000,
                                currency: 'IDR',
                                rating: 4.9,
                                reviewCount: 112,
                                seller: { name: 'Official Memory Store' },
                                badges: ['Shopee Mall'],
                                warrantyAudit: {
                                    badgeType: 'OFFICIAL',
                                    title: 'Garansi Resmi 3 Tahun',
                                    hasDiscrepancy: false,
                                    rawAttribute: { type: 'Garansi Resmi', duration: '3 Tahun' },
                                    rawDescription: 'Garansi Resmi 3 Tahun'
                                },
                                similarRecommendations: [
                                    {
                                        id: 'rec-shopee-0',
                                        title: 'RAM Laptop DDR4 8GB 3200MHz Crucial SODIMM Garansi Resmi',
                                        price: 100280000000,
                                        rawPrice: 'Rp 1.002.800',
                                        rating: 4.9,
                                        url: 'https://shopee.co.id/RAM-Crucial-8GB-i.100.301',
                                        imageUrl: '',
                                        marketplace: 'Shopee'
                                    }
                                ]
                            }
                        });
                    }
                    if (msg?.action === 'EXTRACT_REVIEWS') {
                        return cb({
                            success: true,
                            reviews: [
                                { cmtId: '11', starRating: 5, rating: 5, starBucket: 'all', variant: 'Samsung', text: 'RAM terdeteksi normal 3200MHz.' },
                                { cmtId: '12', starRating: 1, rating: 1, starBucket: '1_star', variant: 'Skhynix', text: 'Barang cacat fisik tidak nyala di laptop.' }
                            ]
                        });
                    }
                    if (msg?.action === 'EXTRACT_SIMILAR_RECS') {
                        return cb({ success: true, recommendations: [] });
                    }
                    return cb({ success: true });
                };
            }
        });

        const t0 = Date.now();
        await spPage.goto(`chrome-extension://${extensionId}/sidepanel/sidepanel.html`, { waitUntil: 'domcontentloaded' });
        await spPage.waitForSelector('#originalProduct:not(.hidden)', { state: 'visible', timeout: 4000 });
        await spPage.waitForSelector('#dealCheckerSection:not(.hidden)', { state: 'visible', timeout: 4000 });
        await spPage.waitForSelector('#loadingState', { state: 'hidden', timeout: 4000 });
        const elapsedMs = Date.now() - t0;
        assert.ok(elapsedMs < 4000, `Render produk & penyembunyian loading harus < 4000 ms, aktual: ${elapsedMs} ms`);

        const loadingDisplay = await spPage.evaluate(() => getComputedStyle(document.getElementById('loadingState')).display);
        assert.strictEqual(loadingDisplay, 'none', `getComputedStyle(#loadingState).display wajib 'none', aktual: ${loadingDisplay}`);

        const verdictText = (await spPage.textContent('#dealVerdictBadge'))?.trim();
        assert.ok(['LAYAK BELI', 'PERLU CEK', 'TUNDA'].includes(verdictText), `Verdict harus LAYAK BELI/PERLU CEK/TUNDA, aktual: ${verdictText}`);

        // Panggil ulang analyzeActiveProduct(false) untuk membuktikan Guard 1 mencegah looping (runCount tetap 1)
        await spPage.evaluate(async () => {
            await window.__SI_DEBUG__.analyzeActiveProduct(false);
            await window.__SI_DEBUG__.analyzeActiveProduct(false);
        });
        await spPage.waitForTimeout(800);
        const runState = await spPage.evaluate(() => ({
            runCount: window.__SI_DEBUG__.getRunCount(),
            isAnalyzing: window.__SI_DEBUG__.isAnalyzing(),
            loadingDisplay: getComputedStyle(document.getElementById('loadingState')).display
        }));
        assert.strictEqual(runState.runCount, 1, `analyzeActiveProduct hanya boleh berjalan 1 kali (anti-loop), aktual: ${runState.runCount}`);
        assert.strictEqual(runState.isAnalyzing, false, 'isAnalyzing wajib false setelah selesai');
        assert.strictEqual(runState.loadingDisplay, 'none', 'Spinner tidak boleh muncul kembali');
        console.log(`[E2E] ✅ Anti-Loop & First Paint terverifikasi (${elapsedMs} ms): runCount=${runState.runCount}, loading=none, verdict=${verdictText}`);

        // Pastikan ZERO elemen Mode Penjual pada Side Panel DOM
        const sellerElementsCount = await spPage.locator('#seller-workspace, #modeSellerBtn, #modeSwitcherBar').count();
        assert.strictEqual(sellerElementsCount, 0, `Tidak boleh ada elemen Mode Penjual di Side Panel, ditemukan: ${sellerElementsCount}`);
        console.log('[E2E] ✅ Mode Penjual telah bersih 100% dari Side Panel.');

        // 1a. Uji Slide-Over Settings Drawer (⚙️)
        await spPage.click('#settingsDrawerToggleBtn');
        await spPage.waitForSelector('#settingsDrawerOverlay:not(.hidden)', { state: 'visible' });
        await spPage.click('#settingsDrawerCloseBtn');
        await spPage.waitForSelector('#settingsDrawerOverlay', { state: 'hidden' });
        console.log('[E2E] ✅ Laci Settings (⚙️) terbuka dan tertutup bersih.');

        // 1b. Uji Compact Horizontal List Card, normalisasi harga micro-unit di UI, DeepSearch Box & Tipografi v1.1.3
        const uiCheck = await spPage.evaluate(() => {
            const bodySize = parseFloat(getComputedStyle(document.body).fontSize);
            const headingEl = document.querySelector('#crossMarketSection h2.section-title');
            const headingSize = headingEl ? parseFloat(getComputedStyle(headingEl).fontSize) : 0;
            const simCard = document.querySelector('#similarRecsList .compact-product-card');
            const simPriceText = simCard?.querySelector('.compact-card-price')?.textContent?.trim() || '';
            const simCtaText = simCard?.querySelector('.compact-card-cta')?.textContent?.trim() || '';
            const simDir = simCard ? getComputedStyle(simCard).flexDirection : '';
            const hasStopBtn = Boolean(document.getElementById('deepSearchStopBtn'));
            return { bodySize, headingSize, simPriceText, simCtaText, simDir, hasStopBtn };
        });
        assert.ok(uiCheck.bodySize >= 14, `Ukuran font dasar body harus >= 14px, aktual: ${uiCheck.bodySize}px`);
        assert.ok(uiCheck.headingSize >= 16, `Ukuran font judul section harus >= 16px, aktual: ${uiCheck.headingSize}px`);
        assert.strictEqual(uiCheck.simDir, 'row', `Kartu produk serupa harus compact horizontal row, aktual: ${uiCheck.simDir}`);
        assert.strictEqual(uiCheck.simCtaText, 'Lihat', `Tombol CTA harus 'Lihat', aktual: ${uiCheck.simCtaText}`);
        assert.ok(!uiCheck.simPriceText.includes('100.280.000.000'), `Harga micro-unit harus ternormalisasi, aktual: ${uiCheck.simPriceText}`);
        assert.strictEqual(uiCheck.hasStopBtn, true, 'Tombol Hentikan DeepSearch harus tersedia di DOM');
        console.log(`[E2E] ✅ UI v1.1.3 terverifikasi: body=${uiCheck.bodySize}px, heading=${uiCheck.headingSize}px, card=${uiCheck.simDir}, price=${uiCheck.simPriceText}`);

        // 1c. Uji seluruh 2 Sub-Tab Mode Pembeli fokus (v1.9.0 - bebas Watchlist & Riwayat Harga)
        for (const [tabKey, panelId] of [
            ['decision', '#buyerTabDecision'],
            ['reviews', '#buyerTabReviews']
        ]) {
            await spPage.click(`button[data-buyer-tab="${tabKey}"]`);
            await spPage.waitForSelector(`${panelId}:not(.hidden)`, { state: 'visible' });
        }
        const bentoSidePanelCheck = await spPage.evaluate(() => {
            const dealHero = document.querySelector('.deal-focal-hero');
            const dealBg = dealHero ? getComputedStyle(dealHero).backgroundColor : '';
            const hasWatchlistDom = Boolean(
                document.getElementById('priceHistoryWatchlistSection') ||
                document.getElementById('quickWatchlistBtn') ||
                document.getElementById('saveToWatchlistBtn') ||
                document.getElementById('buyerTabSaved')
            );
            return { dealBg, hasWatchlistDom };
        });
        assert.strictEqual(bentoSidePanelCheck.hasWatchlistDom, false, 'Watchlist dan Riwayat Harga tidak boleh ada di DOM Side Panel');
        assert.strictEqual(bentoSidePanelCheck.dealBg, 'rgb(255, 255, 255)', `Deal hero harus putih bersih #FFFFFF, aktual: ${bentoSidePanelCheck.dealBg}`);
        console.log('[E2E] ✅ Seluruh 2 sub-tab fokus Mode Pembeli (Keputusan & Harga, Ulasan & Garansi) & kartu putih Bento terverifikasi.');

        // 1c. Uji Copilot Pembeli ("Tanya Produk Ini" dengan 2 chip cepat)
        const chipCount = await spPage.locator('#copilotQuickChips .copilot-chip-btn').count();
        assert.strictEqual(chipCount, 2, 'Copilot bar kompak harus menampilkan 2 chip cepat');
        await spPage.fill('#copilotInput', 'Apakah garansinya aman?');
        await spPage.click('#copilotAskBtn');
        await spPage.waitForSelector('#copilotAnswerWrap:not(.hidden)', { state: 'visible' });
        const copilotAns = await spPage.textContent('#copilotAnswerBox');
        assert.ok(copilotAns && copilotAns.length > 10, 'Jawaban Copilot harus tampil');
        await spPage.click('#copilotCloseAnswerBtn');
        await spPage.waitForSelector('#copilotAnswerWrap', { state: 'hidden' });
        console.log('[E2E] ✅ Copilot Pembeli "Tanya Produk Ini" terverifikasi.');

        assert.strictEqual(pageErrors.length, 0, `Terdapat pageerror di Side Panel: ${pageErrors.join('; ')}`);
        const cspErrors = consoleErrors.filter((e) => /content security policy|csp/i.test(e));
        assert.strictEqual(cspErrors.length, 0, `Terdapat error CSP: ${cspErrors.join('; ')}`);

        // 2. Uji Progressive SRP Auto-Scroll + In-Page Shadow DOM Market Research Card & Floating Pill pada halaman mock SRP nyata di Chromium
        const srpPage = await context.newPage();
        const srpOverlayErrors = [];
        srpPage.on('pageerror', (err) => srpOverlayErrors.push(err.message));

        await srpPage.addInitScript(() => {
            const mem = {};
            window.chrome = window.chrome || {};
            window.chrome.storage = window.chrome.storage || {
                local: {
                    get: async (keys) => {
                        const out = {};
                        (Array.isArray(keys) ? keys : [keys]).forEach((k) => {
                            if (k in mem) out[k] = mem[k];
                        });
                        return out;
                    },
                    set: async (obj) => { Object.assign(mem, obj); },
                    remove: async (keys) => {
                        (Array.isArray(keys) ? keys : [keys]).forEach((k) => { delete mem[k]; });
                    }
                }
            };
            window.chrome.runtime = window.chrome.runtime || {
                sendMessage: (msg, cb) => {
                    if (msg?.action === 'RUN_EXA_GEMINI_MARKET_VALIDATION') {
                        if (typeof cb === 'function') {
                            cb({
                                ok: true,
                                exaStatus: 'Terhubung (1 hasil)',
                                exaLatencyMs: 42,
                                exaResults: [{ title: 'RAM DDR4 Tokopedia', url: 'https://www.tokopedia.com/t/ram-ddr4', marketplace: 'Tokopedia', price: 249000 }],
                                geminiInsight: { status: 'FALLBACK_LOCAL', recommendedPrice: 270000, summary: 'Masuk di sekitar median harga pasar.' }
                            });
                        }
                        return;
                    }
                    if (typeof cb === 'function') cb({ ok: true });
                }
            };
        });

        await srpPage.goto(`${baseUrl}/mock-srp`, { waitUntil: 'domcontentloaded' });
        await srpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/pdp-url-classifier.js') });
        await srpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/keyword-research-store.js') });
        await srpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'manifest/marketplace-manifest/shopee.js') });
        await srpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'content/native-search-parser.js') });
        await srpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'content/srp-collector.js') });
        await srpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'content/srp-inpage-overlay.js') });

        const srpResult = await srpPage.evaluate(async () => {
            return await window.SrpCollector.collectProgressive({
                url: 'https://shopee.co.id/search?keyword=ram%20ddr4',
                marketplace: 'shopee',
                targetCount: 30,
                scrollDelayMs: 120
            });
        });

        assert.strictEqual(srpResult.status, 'completed');
        assert.strictEqual(srpResult.count, 30, `SrpCollector harus mengumpulkan 30 kandidat via auto-scroll, aktual: ${srpResult.count}`);
        console.log('[E2E] ✅ Progressive SRP Auto-Scroll terverifikasi:', `${srpResult.count} / ±${srpResult.estimatedTotal} kandidat`);

        // 2b. Uji In-Page Shadow DOM Market Research Card (#si-srp-market-host) & Floating Mini-Widget (#si-srp-floating-pill)
        const inpageCheck = await srpPage.evaluate(async (collectedItems) => {
            const mounted = await window.SrpInpageOverlay.mountInPageOverlay({
                url: 'https://shopee.co.id/search?keyword=ram%20ddr4',
                initialItems: collectedItems
            });
            const sortBar = document.querySelector('.shopee-sort-bar');
            const marketHost = document.getElementById('si-srp-market-host');
            const pillHost = document.getElementById('si-srp-floating-pill');
            const placedAfterSortBar = Boolean(sortBar && sortBar.nextElementSibling === marketHost);
            const mShadow = marketHost?.shadowRoot;
            const pShadow = pillHost?.shadowRoot;

            const oppScore = Number(mShadow?.getElementById('siOppScore')?.textContent || '-1');
            const subCards = mShadow?.querySelectorAll('.si-subcard').length || 0;
            const sum6Boxes = mShadow?.querySelectorAll('.si-sum6-box').length || 0;
            const ageBars = mShadow?.querySelectorAll('#siAgeBars .si-bar-col').length || 0;
            const priceBars = mShadow?.querySelectorAll('#siPriceBars .si-bar-col').length || 0;
            const analyzedBefore = Number(mShadow?.getElementById('siAnalyzedCount')?.textContent || '0');

            // Uji hover tooltip + klik bar filter + tombol reset ✕
            const firstAgeBar = mShadow?.querySelector('#siAgeBars .si-bar-col');
            firstAgeBar?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            const tipVisible = !mShadow?.getElementById('siChartTooltip')?.classList.contains('hidden');
            firstAgeBar?.click();
            const hasResetRangeBtn = Boolean(mShadow?.querySelector('[data-action="reset-range"]'));
            mShadow?.querySelector('[data-action="reset-range"]')?.click();
            const resetRangeCleared = !mShadow?.querySelector('[data-action="reset-range"]');

            // Uji Kecualikan Produk <-> Tampilkan Produk
            mShadow?.querySelector('[data-action="toggle-exclude"]')?.click();
            await new Promise((r) => setTimeout(r, 40));
            const analyzedAfterExclude = Number(mShadow?.getElementById('siAnalyzedCount')?.textContent || '0');
            const excludeBtnTextAfter = mShadow?.querySelector('[data-action="toggle-exclude"]')?.textContent?.trim() || '';
            mShadow?.querySelector('[data-action="toggle-exclude"]')?.click();
            await new Promise((r) => setTimeout(r, 40));
            const analyzedAfterRestore = Number(mShadow?.getElementById('siAnalyzedCount')?.textContent || '0');

            // Uji Sembunyikan kartu utama -> Tampilkan Kartu dari Floating Pill -> Collapse Pill 1 baris
            mShadow?.querySelector('[data-action="hide-card"]')?.click();
            const hostHiddenAfterHide = marketHost?.style.display === 'none';
            const hasShowCardBtn = Boolean(pShadow?.querySelector('[data-action="show-card"]'));
            pShadow?.querySelector('[data-action="show-card"]')?.click();
            const hostRestored = marketHost?.style.display !== 'none';
            pShadow?.querySelector('.pill-toggle[data-action="toggle-pill"]')?.click();
            const pillBodyEl = pShadow?.querySelector('.pill-body');
            const pillCollapsedBodyMissing = Boolean(pillBodyEl && (pillBodyEl.classList.contains('hidden') || getComputedStyle(pillBodyEl).display === 'none'));
            pShadow?.querySelector('.pill-toggle[data-action="toggle-pill"]')?.click();

            // Uji Hapus Chip Riwayat 2 Langkah di Floating Pill
            const chipsBefore = pShadow?.querySelectorAll('.pill-chip').length || 0;
            pShadow?.querySelector('[data-action="ask-del"]')?.click();
            const confirmVisible = Boolean(pShadow?.querySelector('[data-action="confirm-del"]'));
            pShadow?.querySelector('[data-action="cancel-del"]')?.click();
            const cancelRestored = Boolean(pShadow?.querySelector('[data-action="ask-del"]'));
            pShadow?.querySelector('[data-action="ask-del"]')?.click();
            pShadow?.querySelector('[data-action="confirm-del"]')?.click();
            await new Promise((r) => setTimeout(r, 40));
            const chipsAfter = pShadow?.querySelectorAll('.pill-chip').length || 0;

            const oppWrap = mShadow?.querySelector('.si-opp-wrap');
            const oppBg = oppWrap ? getComputedStyle(oppWrap).backgroundColor : '';
            const hasPagination = Boolean(mShadow?.getElementById('siGridPagination'));
            let page2Active = false;
            if (hasPagination) {
                const p2Btn = mShadow?.querySelector('#siGridPagination [data-action="goto-page"][data-page="2"]');
                p2Btn?.click();
                await new Promise((r) => setTimeout(r, 30));
                page2Active = mShadow?.querySelector('#siGridPagination .si-page-btn.active')?.getAttribute('data-page') === '2';
                const p1Btn = mShadow?.querySelector('#siGridPagination [data-action="goto-page"][data-page="1"]');
                p1Btn?.click();
                await new Promise((r) => setTimeout(r, 30));
            }

            return {
                mounted,
                placedAfterSortBar,
                oppScore,
                oppBg,
                hasPagination,
                page2Active,
                subCards,
                sum6Boxes,
                ageBars,
                priceBars,
                tipVisible,
                hasResetRangeBtn,
                resetRangeCleared,
                analyzedBefore,
                analyzedAfterExclude,
                excludeBtnTextAfter,
                analyzedAfterRestore,
                hostHiddenAfterHide,
                hasShowCardBtn,
                hostRestored,
                pillCollapsedBodyMissing,
                chipsBefore,
                confirmVisible,
                cancelRestored,
                chipsAfter
            };
        }, srpResult.items);

        assert.strictEqual(inpageCheck.mounted, true, 'In-page Shadow DOM overlay harus terpasang pada SRP');
        assert.strictEqual(inpageCheck.oppBg, 'rgb(255, 255, 255)', `Skor Peluang SRP Overlay harus berlatar putih, aktual: ${inpageCheck.oppBg}`);
        assert.strictEqual(inpageCheck.placedAfterSortBar, true, '#si-srp-market-host harus tepat di bawah .shopee-sort-bar');
        assert.ok(inpageCheck.oppScore >= 0 && inpageCheck.oppScore <= 100);
        assert.strictEqual(inpageCheck.subCards, 4, 'In-page card harus memiliki 4 sub-kartu indikator');
        assert.strictEqual(inpageCheck.sum6Boxes, 6, 'In-page card harus memiliki 6 kotak ringkasan');
        assert.strictEqual(inpageCheck.ageBars, 8, 'Diagram Umur Listing in-page harus memiliki 8 batang');
        assert.strictEqual(inpageCheck.priceBars, 8, 'Diagram Rentang Harga in-page harus memiliki 8 batang');
        assert.strictEqual(inpageCheck.tipVisible, true, 'Hover batang harus menampilkan tooltip');
        assert.strictEqual(inpageCheck.hasResetRangeBtn, true, 'Klik batang harus memunculkan tombol reset ✕');
        assert.strictEqual(inpageCheck.resetRangeCleared, true, 'Klik tombol ✕ harus mereset filter rentang');
        assert.strictEqual(inpageCheck.analyzedAfterExclude, inpageCheck.analyzedBefore - 1, 'Kecualikan Produk harus mengurangi jumlah produk dianalisis');
        assert.strictEqual(inpageCheck.excludeBtnTextAfter, 'Tampilkan Produk', 'Label tombol harus berubah menjadi Tampilkan Produk');
        assert.strictEqual(inpageCheck.analyzedAfterRestore, inpageCheck.analyzedBefore, 'Tampilkan Produk harus mengembalikan jumlah produk dianalisis');
        assert.strictEqual(inpageCheck.hostHiddenAfterHide, true, 'Tombol Sembunyikan harus menyembunyikan #si-srp-market-host');
        assert.strictEqual(inpageCheck.hasShowCardBtn, true, 'Floating pill harus menyediakan tombol Tampilkan Kartu saat kartu disembunyikan');
        assert.strictEqual(inpageCheck.hostRestored, true, 'Tombol Tampilkan Kartu harus menampilkan kembali #si-srp-market-host');
        assert.strictEqual(inpageCheck.pillCollapsedBodyMissing, true, 'Tombol ^ harus mengecilkan floating pill menjadi 1 baris');
        assert.strictEqual(inpageCheck.confirmVisible, true, 'Klik × chip harus menampilkan konfirmasi Hapus? ✓ ✕');
        assert.strictEqual(inpageCheck.cancelRestored, true, 'Klik ✕ harus membatalkan penghapusan chip');
        assert.strictEqual(inpageCheck.chipsAfter, Math.max(0, inpageCheck.chipsBefore - 1), 'Klik ✓ harus menghapus chip riwayat');
        assert.strictEqual(srpOverlayErrors.length, 0, `Tidak boleh ada pageerror pada in-page Shadow DOM overlay: ${srpOverlayErrors.join('; ')}`);
        console.log(`[E2E] ✅ In-Page Shadow DOM SRP Overlay terverifikasi: oppScore=${inpageCheck.oppScore}/100, 2x8 bars+click-filter+✕, exclude/restore (${inpageCheck.analyzedBefore}->${inpageCheck.analyzedAfterExclude}->${inpageCheck.analyzedAfterRestore}), hide/restore & pill collapse OK.`);

        // 3. Uji Side Panel v1.2.0 Mode Riset Keyword SRP (Dual-Context Router, Bagian 5, Bagian 6 Charts, Tooltip, & Hapus Chip 2 Langkah)
        const srpSpPage = await context.newPage();
        const srpPageErrors = [];
        srpSpPage.on('pageerror', (err) => srpPageErrors.push(err.message));

        await srpSpPage.addInitScript(() => {
            const srpTab = {
                id: 888,
                url: 'https://shopee.co.id/search?keyword=hijab%20voal',
                title: 'hijab voal - Shopee Indonesia'
            };
            const origChrome = window.chrome;
            const listeners = [];
            if (origChrome && origChrome.runtime && origChrome.runtime.onMessage) {
                const origAdd = origChrome.runtime.onMessage.addListener.bind(origChrome.runtime.onMessage);
                origChrome.runtime.onMessage.addListener = (fn) => {
                    listeners.push(fn);
                    return origAdd(fn);
                };
            }
            if (origChrome && origChrome.tabs) {
                origChrome.tabs.query = async () => [srpTab];
                origChrome.tabs.get = async () => srpTab;
                origChrome.tabs.sendMessage = (tabId, msg, cb) => {
                    if (msg?.action === 'DETECT_PAGE') {
                        return cb({ isProduct: false, isSrp: true, pageType: 'SRP', marketplace: 'shopee', keyword: 'hijab voal', url: srpTab.url });
                    }
                    if (msg?.action === 'SRP_START_COLLECT' || msg?.action === 'SRP_COLLECT_START') {
                        const batchItems = [
                            { url: 'https://shopee.co.id/Hijab-1-i.1.1', title: 'Hijab Voal Premium Laser Cut', price: 4250000, priceMin: 12000, priceMax: 4250000, hasPriceRange: true, rating: 4.9, soldCount: 1500, shopName: 'Mall A', isOfficial: true, marketplace: 'shopee' },
                            { url: 'https://shopee.co.id/Hijab-2-i.1.2', title: 'Hijab Voal Motif Polos Lembut', price: 65000, priceMin: 65000, priceMax: 65000, hasPriceRange: false, rating: 4.8, soldCount: 35, shopName: 'Toko B', isOfficial: false, marketplace: 'shopee' },
                            { url: 'https://shopee.co.id/Hijab-3-i.1.3', title: 'Hijab Voal Ultrafine Official', price: 145000, priceMin: 145000, priceMax: 145000, hasPriceRange: false, rating: 5.0, soldCount: 620, shopName: 'Mall C', isOfficial: true, marketplace: 'shopee' },
                            { url: 'https://shopee.co.id/Hijab-4-i.1.4', title: 'Hijab Voal Segi Empat Harian', price: 95000, priceMin: 95000, priceMax: 95000, hasPriceRange: false, rating: 4.7, soldCount: 180, shopName: 'Toko D', isOfficial: false, marketplace: 'shopee' }
                        ];
                        cb({ ok: true, started: true });
                        setTimeout(() => {
                            listeners.forEach((fn) => fn({
                                action: 'SRP_COLLECTION_PROGRESS',
                                status: 'completed',
                                marketplace: 'shopee',
                                keyword: 'hijab voal',
                                pageUrl: srpTab.url,
                                currentPage: 2,
                                autoPaginate: true,
                                count: batchItems.length,
                                targetCount: 40,
                                estimatedTotal: 120,
                                items: batchItems
                            }));
                        }, 60);
                        return;
                    }
                    return cb({ ok: true });
                };
            }
        });

        await srpSpPage.goto(`chrome-extension://${extensionId}/sidepanel/sidepanel.html`, { waitUntil: 'domcontentloaded' });
        await srpSpPage.waitForSelector('#srpCollectorSection:not(.hidden)', { state: 'visible', timeout: 4000 });
        await srpSpPage.waitForSelector('#srpMarketOpportunityCard:not(.hidden)', { state: 'visible', timeout: 4000 });
        await srpSpPage.waitForSelector('#srpChartsCard:not(.hidden)', { state: 'visible', timeout: 4000 });

        const srpUiCheck = await srpSpPage.evaluate(() => {
            const buyerHidden = getComputedStyle(document.getElementById('buyer-workspace')).display === 'none';
            const oppScore = Number(document.getElementById('srpOppScoreNum')?.textContent || '-1');
            const subCards = document.querySelectorAll('#srpOppSubCards .srp-opp-subcard').length;
            const sum6 = document.querySelectorAll('#srpSummary6Grid .srp-sum6-box').length;
            const ageBars = document.querySelectorAll('#srpAgeChart .bar-col').length;
            const priceBars = document.querySelectorAll('#srpPriceChart .bar-col').length;
            const firstPriceText = document.querySelector('#srpResultsList .srp-item-price')?.textContent?.trim() || '';
            const historyTitle = document.getElementById('srpHistoryTitle')?.textContent?.trim() || '';
            return { buyerHidden, oppScore, subCards, sum6, ageBars, priceBars, firstPriceText, historyTitle };
        });

        assert.strictEqual(srpUiCheck.buyerHidden, true, 'Mode SRP wajib menyembunyikan #buyer-workspace');
        assert.ok(srpUiCheck.oppScore >= 0 && srpUiCheck.oppScore <= 100, `Skor peluang harus 0-100, aktual: ${srpUiCheck.oppScore}`);
        assert.strictEqual(srpUiCheck.subCards, 4, 'Bagian 5 harus menampilkan 4 sub-kartu indikator');
        assert.strictEqual(srpUiCheck.sum6, 6, 'Bagian 5 harus menampilkan 6 kotak ringkasan pasar');
        assert.strictEqual(srpUiCheck.ageBars, 8, 'Diagram 1 (Umur Listing) harus memiliki 8 batang');
        assert.strictEqual(srpUiCheck.priceBars, 8, 'Diagram 2 (Rentang Harga) harus memiliki 8 batang');
        assert.ok(srpUiCheck.firstPriceText.includes('Rp 12 rb') && srpUiCheck.firstPriceText.includes('4,25 jt'), `Rentang harga harus tampil bersih, aktual: ${srpUiCheck.firstPriceText}`);
        assert.ok(srpUiCheck.historyTitle.includes('Keyword terakhir (1)'), `Judul riwayat harus Keyword terakhir (1), aktual: ${srpUiCheck.historyTitle}`);

        // Uji Hover Tooltip Diagram Batang + Ganti Dropdown Metrik
        await srpSpPage.hover('#srpAgeChart .bar-col >> nth=0');
        await srpSpPage.waitForSelector('#chartTooltip:not(.hidden)', { state: 'visible', timeout: 2000 });
        await srpSpPage.selectOption('#srpMetricSelect', 'competitor_count');

        // Uji Konfirmasi Hapus Chip 2 Langkah (× -> Hapus? ✓ ✕ -> ✕ batal -> × -> ✓ hapus)
        await srpSpPage.click('#srpHistoryChips button[data-action="ask-del"]');
        await srpSpPage.waitForSelector('#srpHistoryChips button[data-action="confirm-del"]', { state: 'visible' });
        await srpSpPage.click('#srpHistoryChips button[data-action="cancel-del"]');
        await srpSpPage.waitForSelector('#srpHistoryChips button[data-action="ask-del"]', { state: 'visible' });
        await srpSpPage.click('#srpHistoryChips button[data-action="ask-del"]');
        await srpSpPage.click('#srpHistoryChips button[data-action="confirm-del"]');
        await srpSpPage.waitForSelector('#srpHistoryWrap', { state: 'hidden' });

        // Uji Validasi Lintas Market (Exa + Gemini) & Penyimpanan si_seller_keyword_research_v1
        await srpSpPage.click('#srpValidateExaGeminiBtn');
        await srpSpPage.waitForSelector('#srpGeminiStrategyBox:not(.hidden)', { state: 'visible', timeout: 4000 });
        const sellerSaved = await srpSpPage.evaluate(async () => {
            const res = await chrome.storage.local.get(['si_seller_keyword_research_v1']);
            return Boolean(res?.si_seller_keyword_research_v1?.['shopee::hijab voal']);
        });
        assert.strictEqual(sellerSaved, true, 'Dataset riset penjual harus tersimpan di si_seller_keyword_research_v1');
        assert.strictEqual(srpPageErrors.length, 0, `Tidak boleh ada pageerror di SRP Side Panel: ${srpPageErrors.join('; ')}`);
        console.log(`[E2E] ✅ Mode Riset Keyword SRP v1.2.0 terverifikasi: oppScore=${srpUiCheck.oppScore}/100, 4 sub-cards, 6 summary, 2x8 charts+tooltip, Hapus? ✓ ✕, si_seller_keyword_research_v1 OK.`);

        // 4. Uji Auto Multi-Star Review Harvester pada halaman mock PDP Shopee nyata di Chromium
        const pdpPage = await context.newPage();
        await pdpPage.goto(`${baseUrl}/mock-pdp`, { waitUntil: 'domcontentloaded' });
        await pdpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'adapters/base-adapter.js') });
        await pdpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'adapters/shopee-adapter.js') });

        const harvestResult = await pdpPage.evaluate(async () => {
            const adapter = new window.ShopeeAdapter();
            const out = await adapter.harvestMultiStarReviews({
                skipEnsureLoaded: true,
                stepDelayMs: 60,
                waitTimeoutMs: 600,
                pollMs: 40,
                settleDelayMs: 30,
                restoreTimeoutMs: 600
            });
            const activeLabel = document.querySelector('.product-rating-overview__filter--active')?.textContent?.trim();
            return { ...out, activeLabel };
        });

        assert.strictEqual(harvestResult.reviews.length, 4, `Harus memanen 4 ulasan lintas bintang, aktual: ${harvestResult.reviews.length}`);
        assert.deepStrictEqual(harvestResult.meta.harvestedBuckets, ['all', '1_star', '2_star']);
        assert.strictEqual(harvestResult.activeLabel, 'Semua', 'Filter DOM harus kembali ke Semua (NFR-09)');
        console.log('[E2E] ✅ Auto Multi-Star Review Harvester (Shopee) terverifikasi:', harvestResult.reviews.length, 'ulasan, aktif kembali:', harvestResult.activeLabel);

        // 5. Uji In-Page PDP Action Bar (#si-pdp-seller-bar) pada mock PDP Shopee (v1.4.0)
        const pdpBarErrors = [];
        pdpPage.on('pageerror', (err) => pdpBarErrors.push(err.message));
        await pdpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/pdp-url-classifier.js') });
        await pdpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/seller-project-store.js') });
        await pdpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'content/pdp-action-bar.js') });
        const pdpBarCheck = await pdpPage.evaluate(async () => {
            window.PdpActionBar.mountPdpActionBar({
                url: 'https://shopee.co.id/RAM-Laptop-DDR4-i.100.9001',
                pageInfo: { pageType: 'PDP', marketplace: 'shopee' }
            });
            const host = document.getElementById('si-pdp-seller-bar');
            const sr = host?.shadowRoot;
            const hasAdd = Boolean(sr?.querySelector('[data-action="open-add-project"]'));
            const hasAudit = Boolean(sr?.querySelector('[data-action="audit-deal"]'));
            const hasCompare = Boolean(sr?.querySelector('[data-action="compare-4mp"]'));
            sr?.querySelector('[data-action="hide-bar"]')?.click();
            return {
                mounted: Boolean(host && sr),
                hasAdd,
                hasAudit,
                hasCompare,
                hiddenAfterClick: host?.style?.display === 'none'
            };
        });
        assert.strictEqual(pdpBarCheck.mounted && pdpBarCheck.hasAdd && pdpBarCheck.hasAudit && pdpBarCheck.hasCompare, true, 'PDP Action Bar harus menampilkan 3 tombol aksi utama di Shadow DOM');
        assert.strictEqual(pdpBarCheck.hiddenAfterClick, true, 'Tombol Sembunyikan wajib menyembunyikan #si-pdp-seller-bar');
        assert.strictEqual(pdpBarErrors.length, 0);
        console.log('[E2E] ✅ In-Page PDP Action Bar (#si-pdp-seller-bar) terverifikasi dengan 3 tombol + Sembunyikan.');

        // 6. Uji Tokopedia PCRV4 SRP In-Page Overlay (#si-srp-market-host) & ad rejection (v1.4.0)
        const tkpPage = await context.newPage();
        const tkpErrors = [];
        tkpPage.on('pageerror', (err) => tkpErrors.push(err.message));
        await tkpPage.goto(`${baseUrl}/mock-tokopedia-srp`, { waitUntil: 'domcontentloaded' });
        await tkpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/pdp-url-classifier.js') });
        await tkpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/keyword-research-store.js') });
        await tkpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/seller-project-store.js') });
        await tkpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'manifest/marketplace-manifest/tokopedia.js') });
        await tkpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'content/srp-collector.js') });
        await tkpPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'content/srp-inpage-overlay.js') });
        const tkpCheck = await tkpPage.evaluate(async () => {
            await window.SrpInpageOverlay.mountInPageOverlay({
                url: 'https://www.tokopedia.com/search?st=product&q=botol%20minum',
                pageInfo: { pageType: 'SRP', marketplace: 'tokopedia', keyword: 'botol minum' }
            });
            const host = document.getElementById('si-srp-market-host');
            const sr = host?.shadowRoot;
            const prevTestId = host?.previousElementSibling?.getAttribute('data-testid');
            const cards = Array.from(sr?.querySelectorAll('.si-prod-card') || []);
            const hasSponsoredText = cards.some((el) => (el.textContent || '').includes('IKLAN SPONSOR'));
            const hasAddProjectBtn = Boolean(sr?.querySelector('[data-action="open-save-project"]'));
            return {
                mounted: Boolean(host && sr),
                prevTestId,
                cardCount: cards.length,
                hasSponsoredText,
                hasAddProjectBtn
            };
        });
        assert.strictEqual(tkpCheck.mounted, true, 'Tokopedia SRP Market Overlay harus terpasang');
        assert.strictEqual(tkpCheck.prevTestId, 'result-header-wrapper', 'Host Tokopedia wajib menempel tepat di bawah [data-testid="result-header-wrapper"]');
        assert.strictEqual(tkpCheck.cardCount, 3, `Harus mengekstrak tepat 3 produk organik Tokopedia, aktual: ${tkpCheck.cardCount}`);
        assert.strictEqual(tkpCheck.hasSponsoredText, false, 'Iklan ta.tokopedia.com wajib ditolak');
        assert.strictEqual(tkpCheck.hasAddProjectBtn, true, 'Kartu produk SRP harus menyediakan tombol + Riset Produk');
        assert.strictEqual(tkpErrors.length, 0);
        console.log('[E2E] ✅ Tokopedia PCRV4 SRP Overlay (#si-srp-market-host) terverifikasi: 3 organik, iklan ditolak, + Riset Produk OK.');

        // 7. Uji In-Page Shop Research Bar (#si-shop-research-bar) pada mock halaman toko (v1.4.0)
        const shopPage = await context.newPage();
        const shopErrors = [];
        shopPage.on('pageerror', (err) => shopErrors.push(err.message));
        await shopPage.goto(`${baseUrl}/mock-shop`, { waitUntil: 'domcontentloaded' });
        await shopPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/pdp-url-classifier.js') });
        await shopPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/shop-research-store.js') });
        await shopPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'content/shop-research-bar.js') });
        const shopCheck = await shopPage.evaluate(() => {
            window.ShopResearchBar.mountShopResearchBar({
                url: 'https://shopee.co.id/toko-ram-resmi',
                pageInfo: { pageType: 'SHOP', marketplace: 'shopee', shopSlug: 'toko-ram-resmi' }
            });
            const host = document.getElementById('si-shop-research-bar');
            const sr = host?.shadowRoot;
            const analyzeBtnText = sr?.querySelector('[data-action="analyze-shop"]')?.textContent?.trim() || '';
            const extracted = window.ShopResearchBar.extractShopProducts(document, 'shopee', 'https://shopee.co.id/toko-ram-resmi');
            return {
                mounted: Boolean(host && sr),
                analyzeBtnText,
                extractedCount: extracted.length
            };
        });
        assert.strictEqual(shopCheck.mounted, true, 'Shop Research Bar (#si-shop-research-bar) wajib terpasang');
        assert.ok(shopCheck.analyzeBtnText.includes('Analisa Toko Ini'), `Tombol Analisa Toko harus tampil, aktual: ${shopCheck.analyzeBtnText}`);
        assert.strictEqual(shopCheck.extractedCount, 3, `Harus mengekstrak 3 produk toko, aktual: ${shopCheck.extractedCount}`);
        assert.strictEqual(shopErrors.length, 0);
        console.log('[E2E] ✅ In-Page Shop Research Bar (#si-shop-research-bar) terverifikasi: 3 produk toko terdeteksi.');

        // 8. Uji Offline Snapshot Lazada (pencarian-Lazada.html: 40/40 kartu, 29.8K -> 29800, 0 data:image/, Shadow DOM + Delta Strip)
        const lzdPage = await context.newPage();
        const lzdErrors = [];
        await lzdPage.route('**/*', (route) => {
            const u = route.request().url();
            if (u.startsWith('file://') && !u.includes('_files/')) return route.continue();
            return route.abort();
        });
        await lzdPage.addInitScript(() => {
            const mem = {};
            window.chrome = window.chrome || {};
            window.chrome.storage = window.chrome.storage || {
                local: {
                    get: async (keys) => {
                        const out = {};
                        (Array.isArray(keys) ? keys : [keys]).forEach((k) => { if (k in mem) out[k] = mem[k]; });
                        return out;
                    },
                    set: async (obj) => { Object.assign(mem, obj); },
                    remove: async (keys) => { (Array.isArray(keys) ? keys : [keys]).forEach((k) => { delete mem[k]; }); }
                }
            };
            window.chrome.runtime = window.chrome.runtime || { sendMessage: (_m, cb) => { if (typeof cb === 'function') cb({ ok: true }); } };
        });
        await lzdPage.goto('file://' + path.join(ROOT_DIR, 'pencarian-Lazada.html'), { waitUntil: 'domcontentloaded' });
        lzdPage.on('pageerror', (err) => lzdErrors.push(err.message));
        for (const relScript of [
            'shared/pdp-url-classifier.js',
            'shared/keyword-research-store.js',
            'shared/seller-project-store.js',
            'manifest/marketplace-manifest/lazada.js',
            'content/native-search-parser.js',
            'content/srp-collector.js',
            'content/srp-inpage-overlay.js'
        ]) {
            await lzdPage.addScriptTag({ path: path.join(EXTENSION_DIR, relScript) });
        }
        const lzdCheck = await lzdPage.evaluate(async () => {
            const simUrl = 'https://www.lazada.co.id/tag/hijab-oval/?q=hijab%20oval';
            const cards = window.SrpCollector.extractSrpCards(document, null, simUrl, 'lazada');
            const nextBtn = window.SrpCollector.findNextPageButton(document);
            const badImages = cards.filter((c) => String(c.imageUrl || '').toLowerCase().startsWith('data:image'));
            const has29800 = cards.some((c) => c.sold === 29800);

            // Seed >= 2 snapshots to verify #siDeltaStrip renders in #si-srp-market-host
            await window.KeywordResearchStore.recordKeywordSnapshot(
                { keyword: 'hijab oval', marketplace: 'lazada', items: cards },
                { capturedAt: '2026-12-01T10:00:00.000Z' }
            );
            await window.KeywordResearchStore.recordKeywordSnapshot(
                { keyword: 'hijab oval', marketplace: 'lazada', items: cards },
                { forceSnapshot: true, capturedAt: '2026-12-08T10:00:00.000Z' }
            );
            await window.SrpInpageOverlay.mountInPageOverlay({
                url: simUrl,
                pageInfo: { pageType: 'SRP', marketplace: 'lazada', keyword: 'hijab oval' },
                initialItems: cards
            });
            const host = document.getElementById('si-srp-market-host');
            const sr = host?.shadowRoot;
            return {
                cardCount: cards.length,
                hasNextBtn: Boolean(nextBtn),
                badImagesCount: badImages.length,
                has29800,
                mounted: Boolean(host && sr),
                deltaStripText: sr?.getElementById('siDeltaStrip')?.textContent?.trim() || ''
            };
        });
        assert.strictEqual(lzdCheck.cardCount, 40, `Offline Lazada harus mengekstrak 40 kartu, aktual: ${lzdCheck.cardCount}`);
        assert.strictEqual(lzdCheck.has29800, true, 'Lazada "29.8K sold" harus menjadi 29800');
        assert.strictEqual(lzdCheck.badImagesCount, 0, 'Lazada tidak boleh loloskan data:image/');
        assert.strictEqual(lzdCheck.hasNextBtn, true, 'Lazada ant-pagination-next harus terdeteksi');
        assert.strictEqual(lzdCheck.mounted, true, 'Lazada #si-srp-market-host harus terpasang');
        assert.ok(lzdCheck.deltaStripText.includes('Delta vs Snapshot Lalu'), 'Strip delta 1-baris harus tampil saat >= 2 snapshot');
        assert.strictEqual(lzdErrors.length, 0);
        await lzdPage.close();
        console.log('[E2E] ✅ Snapshot Offline Lazada (pencarian-Lazada.html): 40/40 kartu, 29.8K->29800, 0 data:image/, Delta Strip OK.');

        // 9. Uji Offline Snapshot Blibli (pencarian-blibli.html: 36/36 kartu organik, 0 b-ads/carousel) + Parity PDP & Shop Lazada/Blibli
        const bliPage = await context.newPage();
        const bliErrors = [];
        await bliPage.route('**/*', (route) => {
            const u = route.request().url();
            if (u.startsWith('file://') && !u.includes('_files/')) return route.continue();
            return route.abort();
        });
        await bliPage.goto('file://' + path.join(ROOT_DIR, 'pencarian-blibli.html'), { waitUntil: 'domcontentloaded' });
        bliPage.on('pageerror', (err) => bliErrors.push(err.message));
        for (const relScript of [
            'shared/pdp-url-classifier.js',
            'shared/keyword-research-store.js',
            'shared/seller-project-store.js',
            'manifest/marketplace-manifest/blibli.js',
            'content/native-search-parser.js',
            'content/srp-collector.js',
            'content/srp-inpage-overlay.js'
        ]) {
            await bliPage.addScriptTag({ path: path.join(EXTENSION_DIR, relScript) });
        }
        const bliCheck = await bliPage.evaluate(async () => {
            const simUrl = 'https://www.blibli.com/cari/kasur%20dingin';
            const cards = window.SrpCollector.extractSrpCards(document, null, simUrl, 'blibli');
            const nextBtn = window.SrpCollector.findNextPageButton(document);
            const badImages = cards.filter((c) => String(c.imageUrl || '').toLowerCase().startsWith('data:image'));
            const anchor = window.SrpInpageOverlay.findSortBarAnchor(document);
            await window.SrpInpageOverlay.mountInPageOverlay({
                url: simUrl,
                pageInfo: { pageType: 'SRP', marketplace: 'blibli', keyword: 'kasur dingin' },
                initialItems: cards
            });
            const host = document.getElementById('si-srp-market-host');
            return {
                cardCount: cards.length,
                hasNextBtn: Boolean(nextBtn),
                badImagesCount: badImages.length,
                anchorSelector: anchor?.selector || '',
                mounted: Boolean(host && host.shadowRoot)
            };
        });
        assert.strictEqual(bliCheck.cardCount, 36, `Offline Blibli harus mengekstrak tepat 36 kartu organik, aktual: ${bliCheck.cardCount}`);
        assert.strictEqual(bliCheck.badImagesCount, 0, 'Blibli tidak boleh loloskan data:image/');
        assert.strictEqual(bliCheck.hasNextBtn, true, 'Blibli .blu-pagination next harus terdeteksi');
        assert.strictEqual(bliCheck.anchorSelector, '.search-page__right-section.header-wrapper');
        assert.strictEqual(bliCheck.mounted, true, 'Blibli #si-srp-market-host harus terpasang');
        assert.strictEqual(bliErrors.length, 0);
        await bliPage.close();
        console.log('[E2E] ✅ Snapshot Offline Blibli (pencarian-blibli.html): 36/36 organik (0 b-ads, 0 carousel), 0 data:image/, Shadow DOM OK.');

        // Paritas #si-pdp-seller-bar & #si-shop-research-bar pada konteks Lazada & Blibli
        const parityPage = await context.newPage();
        await parityPage.setContent('<html><body><div id="module_product_title_1"><h1>Hijab Lazada</h1></div><div class="product-info__product-name"><h1>Kasur Blibli</h1></div></body></html>');
        await parityPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/pdp-url-classifier.js') });
        await parityPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/seller-project-store.js') });
        await parityPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/shop-research-store.js') });
        await parityPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'content/pdp-action-bar.js') });
        await parityPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'content/shop-research-bar.js') });
        const parityCheck = await parityPage.evaluate(() => {
            const lzdPdp = window.PdpActionBar.mountPdpActionBar({
                url: 'https://www.lazada.co.id/products/hijab-i8260-s123.html',
                pageInfo: { pageType: 'PDP', marketplace: 'lazada' }
            });
            document.getElementById('si-pdp-seller-bar')?.remove();
            const bliPdp = window.PdpActionBar.mountPdpActionBar({
                url: 'https://www.blibli.com/p/kasur-dingin/ps--QUD-70035-00004',
                pageInfo: { pageType: 'PDP', marketplace: 'blibli' }
            });
            const lzdShop = window.ShopResearchBar.mountShopResearchBar({
                url: 'https://www.lazada.co.id/shop/hijab-official',
                pageInfo: { pageType: 'SHOP', marketplace: 'lazada', shopSlug: 'hijab-official' }
            });
            document.getElementById('si-shop-research-bar')?.remove();
            const bliShop = window.ShopResearchBar.mountShopResearchBar({
                url: 'https://www.blibli.com/merchant/quantum-sleep/QUD-70035',
                pageInfo: { pageType: 'SHOP', marketplace: 'blibli', shopSlug: 'quantum-sleep' }
            });
            return { lzdPdp, bliPdp, lzdShop, bliShop };
        });
        assert.deepStrictEqual(parityCheck, { lzdPdp: true, bliPdp: true, lzdShop: true, bliShop: true });
        await parityPage.close();
        console.log('[E2E] ✅ Paritas PDP Action Bar & Shop Research Bar Lazada + Blibli terverifikasi.');

        // 10. Uji Offline Snapshot Toko Shopee (Contoh-Toko-Shopee.html: Caoshop_, produk 140, 30 kartu katalog + isolasi highlight)
        const shopeeShopPage = await context.newPage();
        const shopeeShopErrors = [];
        await shopeeShopPage.route('**/*', (route) => {
            const u = route.request().url();
            if (u.startsWith('file://') && !u.includes('_files/')) return route.continue();
            return route.abort();
        });
        await shopeeShopPage.goto('file://' + path.join(ROOT_DIR, 'Contoh-Toko-Shopee.html'), { waitUntil: 'domcontentloaded' });
        shopeeShopPage.on('pageerror', (err) => shopeeShopErrors.push(err.message));
        for (const relScript of [
            'shared/pdp-url-classifier.js',
            'shared/shop-research-store.js',
            'content/shop-research-bar.js'
        ]) {
            await shopeeShopPage.addScriptTag({ path: path.join(EXTENSION_DIR, relScript) });
        }
        const shopeeShopCheck = await shopeeShopPage.evaluate(() => {
            const simUrl = 'https://shopee.co.id/caoshop_?page=0&sortBy=pop';
            const info = window.PdpUrlClassifier.classifyPageType(simUrl);
            const meta = window.ShopResearchBar.detectShopMeta(document, simUrl, info);
            const products = window.ShopResearchBar.extractShopProducts(document, 'shopee', simUrl);
            const nextBtn = window.ShopResearchBar.findShopNextPageButton(document, 'shopee');
            const mounted = window.ShopResearchBar.mountShopResearchBar({ url: simUrl, pageInfo: info });
            const host = document.getElementById('si-shop-research-bar');
            return {
                pageType: info.pageType,
                shopSlug: info.shopSlug,
                shopName: meta.shopName,
                reportedTotalProducts: meta.reportedTotalProducts,
                productCount: products.length,
                hasNextBtn: Boolean(nextBtn),
                mounted: Boolean(mounted && host && host.shadowRoot)
            };
        });
        assert.strictEqual(shopeeShopCheck.pageType, 'SHOP');
        assert.ok(shopeeShopCheck.shopName.includes('Caoshop_'), `Shopee shopName harus Caoshop_, aktual: ${shopeeShopCheck.shopName}`);
        assert.strictEqual(shopeeShopCheck.reportedTotalProducts, 140, `Shopee reportedTotalProducts harus 140, aktual: ${shopeeShopCheck.reportedTotalProducts}`);
        assert.strictEqual(shopeeShopCheck.productCount, 30, `Shopee catalog harus mengekstrak 30 kartu (isolasi 44 highlight), aktual: ${shopeeShopCheck.productCount}`);
        assert.strictEqual(shopeeShopCheck.hasNextBtn, true, 'Shopee Next Page <button> di toko harus terdeteksi');
        assert.strictEqual(shopeeShopCheck.mounted, true, '#si-shop-research-bar harus terpasang di toko Shopee');
        assert.strictEqual(shopeeShopErrors.length, 0);
        await shopeeShopPage.close();
        console.log('[E2E] ✅ Snapshot Offline Toko Shopee (Contoh-Toko-Shopee.html): Caoshop_, 140 reported, 30/30 katalog, 0 highlight bocor.');

        // 11. Uji Offline Snapshot Toko Tokopedia (contoh-toko-tokopedia.html: YYTHome, Kab. Tangerang, /yythome/product -> SHOP, 10 PCRV4)
        const tkpShopPage = await context.newPage();
        const tkpShopErrors = [];
        await tkpShopPage.route('**/*', (route) => {
            const u = route.request().url();
            if (u.startsWith('file://') && !u.includes('_files/')) return route.continue();
            return route.abort();
        });
        await tkpShopPage.goto('file://' + path.join(ROOT_DIR, 'contoh-toko-tokopedia.html'), { waitUntil: 'domcontentloaded' });
        tkpShopPage.on('pageerror', (err) => tkpShopErrors.push(err.message));
        for (const relScript of [
            'shared/pdp-url-classifier.js',
            'shared/shop-research-store.js',
            'content/shop-research-bar.js'
        ]) {
            await tkpShopPage.addScriptTag({ path: path.join(EXTENSION_DIR, relScript) });
        }
        const tkpShopCheck = await tkpShopPage.evaluate(() => {
            const simUrl = 'https://www.tokopedia.com/yythome/product';
            const info = window.PdpUrlClassifier.classifyPageType(simUrl);
            const meta = window.ShopResearchBar.detectShopMeta(document, simUrl, info);
            const products = window.ShopResearchBar.extractShopProducts(document, 'tokopedia', simUrl);
            const mounted = window.ShopResearchBar.mountShopResearchBar({ url: simUrl, pageInfo: info });
            const host = document.getElementById('si-shop-research-bar');
            return {
                pageType: info.pageType,
                shopSlug: info.shopSlug,
                shopName: meta.shopName,
                location: meta.location || '',
                productCount: products.length,
                mounted: Boolean(mounted && host && host.shadowRoot)
            };
        });
        assert.strictEqual(tkpShopCheck.pageType, 'SHOP');
        assert.strictEqual(tkpShopCheck.shopSlug, 'yythome');
        assert.ok(tkpShopCheck.shopName.includes('YYTHome'), `Tokopedia shopName harus YYTHome, aktual: ${tkpShopCheck.shopName}`);
        assert.ok(tkpShopCheck.location.includes('Tangerang'), `Tokopedia location harus Kab. Tangerang, aktual: ${tkpShopCheck.location}`);
        assert.strictEqual(tkpShopCheck.productCount, 10, `Tokopedia toko harus mengekstrak 10 kartu PCRV4, aktual: ${tkpShopCheck.productCount}`);
        assert.strictEqual(tkpShopCheck.mounted, true, '#si-shop-research-bar harus terpasang di toko Tokopedia');
        assert.strictEqual(tkpShopErrors.length, 0);
        await tkpShopPage.close();
        console.log('[E2E] ✅ Snapshot Offline Toko Tokopedia (contoh-toko-tokopedia.html): /yythome/product -> SHOP, YYTHome, 10/10 kartu.');

        // 12. Uji Sintetis Isolasi OOS Shopee (.shop-sold-out-items-view), Checkbox Filter OOS, Health Badge & Tombol Stop
        const synthShopPage = await context.newPage();
        await synthShopPage.setContent(`
            <html><body>
                <div class="shop-page-menu"><span>Semua Produk</span></div>
                <div class="section-seller-overview__item">produk: 3</div>
                <div class="shop-search-result-view">
                    <div class="shop-search-result-view__item"><a href="https://shopee.co.id/Produk-Aktif-Satu-i.11.101"><div>Produk Aktif Satu</div><div>Rp50.000</div><div>100 terjual</div></a></div>
                    <div class="shop-search-result-view__item"><a href="https://shopee.co.id/Produk-Aktif-Dua-i.11.102"><div>Produk Aktif Dua</div><div>Rp60.000</div><div>80 terjual</div></a></div>
                </div>
                <div class="shop-collection-view">
                    <div class="shop-collection-view__item"><a href="https://shopee.co.id/Highlight-Bukan-OOS-i.11.999"><div>Highlight Carousel Luar</div><div>Rp75.000</div><div>40 terjual</div></a></div>
                </div>
                <div class="shop-sold-out-items-view shop-collection-view">
                    <div class="shop-collection-view__item"><a href="https://shopee.co.id/Produk-OOS-Laris-i.11.303"><div>Produk Habis Laris</div><div>Rp45.000</div><div>500 terjual</div><span>Habis</span></a></div>
                </div>
            </body></html>
        `);
        await synthShopPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/pdp-url-classifier.js') });
        await synthShopPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'shared/shop-research-store.js') });
        await synthShopPage.addScriptTag({ path: path.join(EXTENSION_DIR, 'content/shop-research-bar.js') });
        const synthCheck = await synthShopPage.evaluate(async () => {
            const mem = {};
            window.chrome = {
                storage: {
                    local: {
                        async get(k) { const keys = Array.isArray(k) ? k : [k]; const o = {}; keys.forEach((x) => { if (x in mem) o[x] = mem[x]; }); return o; },
                        async set(v) { Object.assign(mem, v); },
                        async remove(k) { (Array.isArray(k) ? k : [k]).forEach((x) => delete mem[x]); }
                    }
                },
                runtime: { sendMessage(_m, cb) { if (cb) cb({ ok: true }); } }
            };
            const simUrl = 'https://shopee.co.id/toko_sintetis?page=0';
            const info = window.PdpUrlClassifier.classifyPageType(simUrl);
            const extracted = window.ShopResearchBar.extractShopProducts(document, 'shopee', simUrl);
            window.ShopResearchBar.mountShopResearchBar({ url: simUrl, pageInfo: info });
            await window.ShopResearchBar.runShopAnalysis({ url: simUrl, pageInfo: info, skipTabSwitch: true });
            const sr = document.getElementById('si-shop-research-bar').shadowRoot;
            const oosCheckbox = sr.querySelector('[data-role="toggle-include-oos"]');
            const healthText = sr.getElementById('siShopHealthBadge')?.textContent || '';
            await window.ShopResearchBar.saveShopJob({ active: true, marketplace: 'shopee', shopSlug: 'toko_sintetis', items: extracted, updatedAt: Date.now() });
            const jobBeforeStop = Boolean(mem.si_active_shop_job_v1);
            await window.ShopResearchBar.stopShopAnalysis();
            const jobAfterStop = Boolean(mem.si_active_shop_job_v1);
            return {
                extractedCount: extracted.length,
                hasHighlightLeak: extracted.some((x) => x.url.includes('Highlight-Bukan-OOS')),
                oosItemCount: extracted.filter((x) => x.isOutOfStock).length,
                hasOosCheckbox: Boolean(oosCheckbox),
                healthText,
                jobBeforeStop,
                jobAfterStop
            };
        });
        assert.strictEqual(synthCheck.extractedCount, 3, 'Harus mengekstrak 2 aktif + 1 OOS (3 total)');
        assert.strictEqual(synthCheck.hasHighlightLeak, false, 'Highlight .shop-collection-view__item luar OOS tidak boleh bocor');
        assert.strictEqual(synthCheck.oosItemCount, 1, 'Item dalam .shop-sold-out-items-view harus bertanda isOutOfStock: true');
        assert.strictEqual(synthCheck.hasOosCheckbox, true, 'Checkbox Sertakan produk habis harus tampil saat ada OOS');
        assert.ok(synthCheck.healthText.includes('Health Score:'), `Health Badge harus muncul, aktual: ${synthCheck.healthText}`);
        assert.strictEqual(synthCheck.jobBeforeStop, true);
        assert.strictEqual(synthCheck.jobAfterStop, false, 'stopShopAnalysis() harus segera hapus si_active_shop_job_v1');
        await synthShopPage.close();
        console.log('[E2E] ✅ Isolasi OOS Shopee (.shop-sold-out-items-view), Filter OOS, Health Badge, dan Stop Job clearing OK.');

        console.log('\n=== PLAYWRIGHT BROWSER E2E VERIFICATION: ALL PASSED ===');
    } finally {
        if (context) await context.close().catch(() => {});
        server.close();
        fs.rmSync(userDataDir, { recursive: true, force: true });
    }
}

main().catch((err) => {
    console.error('[E2E] FAILED:', err);
    process.exit(1);
});
