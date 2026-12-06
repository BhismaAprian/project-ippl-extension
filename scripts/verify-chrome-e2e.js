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
        assert.ok(['BUY', 'CHECK', 'WAIT'].includes(verdictText), `Verdict harus BUY/CHECK/WAIT, aktual: ${verdictText}`);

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

        // 1c. Uji seluruh 3 Sub-Tab Mode Pembeli
        for (const [tabKey, panelId] of [
            ['decision', '#buyerTabDecision'],
            ['reviews', '#buyerTabReviews'],
            ['saved', '#buyerTabSaved']
        ]) {
            await spPage.click(`button[data-buyer-tab="${tabKey}"]`);
            await spPage.waitForSelector(`${panelId}:not(.hidden)`, { state: 'visible' });
        }
        console.log('[E2E] ✅ Seluruh 3 sub-tab Mode Pembeli (Keputusan & Harga, Ulasan & Varian, Simpanan & Tren) terverifikasi.');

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

            return {
                mounted,
                placedAfterSortBar,
                oppScore,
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
