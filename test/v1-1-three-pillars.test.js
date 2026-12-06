/**
 * test/v1-1-three-pillars.test.js
 *
 * Suite pengujian menyeluruh untuk rilis v1.1.0 (CR-20261207):
 * 1. Auto Multi-Star & Variant Review Harvester (ShopeeAdapter) + restore Semua (NFR-09) + skip (0) + BLOCKED (ADR-08)
 * 2. Cross-tab Click-to-Scroll (SCROLL_TO_REVIEW dengan starRating 1/2 di marketplace-detector.js)
 * 3. Pilar 1: VariantReviewAnalyzer, PriceHistoryStore (T5.1-T5.4), ProjectBasket CSV/JSON
 * 4. Service Worker checkLocalWatchlistPrices + chrome.notifications + stop on HTTP 429
 * 5. Pilar 2: SellerCalculator (Market Spread P25/Median/Official + Margin/Break-Even ROAS 0 fetch)
 * 6. Pilar 3: Grounded Copilot & Seller Listing Draft fallback deterministik (NFR-06) + SRP polite delay & rate-limit pause
 * 7. MV3 CSP, Zero Buzzwords (AGENTS.md §3.8) & UMD-Lite VM Isolation untuk seluruh skrip sidepanel.html
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { ShopeeAdapter } = require('../extension/adapters/shopee-adapter.js');
const VariantReviewAnalyzer = require('../extension/shared/variant-review-analyzer.js');
const PriceHistoryStore = require('../extension/shared/price-history-store.js');
const ProjectBasket = require('../extension/shared/project-basket.js');
const SellerCalculator = require('../extension/shared/seller-calculator.js');
const { AIClient } = require('../extension/shared/ai-client.js');
const SrpCollector = require('../extension/content/srp-collector.js');
const ServiceWorker = require('../extension/background/service-worker.js');

function createMockMemoryStorage(initial = {}) {
    const store = { ...initial };
    return {
        store,
        get: async (keys) => {
            const list = Array.isArray(keys) ? keys : [keys];
            const out = {};
            for (const k of list) out[k] = store[k];
            return out;
        },
        set: async (obj) => {
            Object.assign(store, obj);
        }
    };
}

function createMockShopeeReviewDoc({ counts = { '1': 2, '2': 0 }, blocked = false } = {}) {
    const datasets = {
        all: [
            {
                cmtId: '1001',
                author: 'buyer_all_1',
                stars: 5,
                meta: '2026-10-01 10:00 | Variasi: Samsung',
                text: 'Pengiriman cepat, RAM terdeteksi normal di laptop 3200MHz.'
            }
        ],
        '1_star': [
            {
                cmtId: '2001',
                author: 'buyer_low_1',
                stars: 1,
                meta: '2026-10-02 11:30 | Variasi: Skhynix',
                text: 'Barang datang cacat fisik dan tidak nyala di slot RAM laptop saya.'
            },
            {
                cmtId: '2002',
                author: 'buyer_low_2',
                stars: 1,
                meta: '2026-10-03 08:15 | Variasi: Skhynix',
                text: 'Salah kirim varian, pesan Skhynix malah dikirim merk lain tidak sesuai deskripsi.'
            }
        ],
        '2_star': [
            {
                cmtId: '3001',
                author: 'buyer_low_3',
                stars: 2,
                meta: '2026-10-04 09:00 | Variasi: Samsung',
                text: 'Kemasan tipis hanya plastik tanpa bubble wrap sehingga dus penyok.'
            }
        ]
    };

    let activeBucket = 'all';
    const clickLog = [];

    const makeFilterBtn = (bucket, label) => {
        const btn = {
            textContent: label,
            classList: {
                contains: (cls) => cls === 'product-rating-overview__filter--active' && activeBucket === bucket
            },
            getAttribute: (name) => (name === 'aria-pressed' ? (activeBucket === bucket ? 'true' : 'false') : null),
            click: () => {
                clickLog.push(bucket);
                activeBucket = bucket;
            }
        };
        return btn;
    };

    const filterButtons = [
        makeFilterBtn('all', 'Semua'),
        makeFilterBtn('5_star', '5 bintang (80)'),
        makeFilterBtn('2_star', `2 bintang (${counts['2']})`),
        makeFilterBtn('1_star', `1 bintang (${counts['1']})`)
    ];

    const makeCommentEl = (item) => ({
        _attrs: { 'data-cmtid': item.cmtId },
        getAttribute(name) { return this._attrs[name] || null; },
        setAttribute(name, val) { this._attrs[name] = val; },
        closest() { return null; },
        textContent: `${item.author} ${item.meta} ${item.text}`,
        querySelector(sel) {
            if (sel.includes('author') || sel.includes('InK5kS')) return { textContent: item.author };
            if (sel.includes('shopee-product-rating__content') || sel.includes('comment-text')) return { textContent: item.text };
            return null;
        },
        querySelectorAll(sel) {
            if (sel.includes('XYk98l') || sel.includes('variation')) return [{ textContent: item.meta }];
            if (sel.includes('icon-rating-solid')) return Array.from({ length: item.stars }, () => ({}));
            return [];
        },
        classList: { add() {}, remove() {} },
        scrollIntoView() {}
    });

    const doc = {
        getActiveBucket: () => activeBucket,
        clickLog,
        querySelector(sel) {
            if (blocked && (sel.includes('captcha') || sel.includes('geetest'))) return { id: 'captcha' };
            if (sel.startsWith('[data-cmtid="')) {
                const m = sel.match(/\[data-cmtid="([^"]+)"\]/);
                const targetId = m && m[1];
                const found = (datasets[activeBucket] || []).find((x) => x.cmtId === targetId);
                return found ? makeCommentEl(found) : null;
            }
            return null;
        },
        querySelectorAll(sel) {
            if (sel.includes('product-rating-overview__filter')) return filterButtons;
            if (sel.includes('data-cmtid') || sel.includes('shopee-product-comment-list')) {
                return (datasets[activeBucket] || []).map(makeCommentEl);
            }
            return [];
        }
    };

    return doc;
}

describe('v1.1.0 — Auto Multi-Star Review Harvester, 3 Pillars & MV3 Guard', () => {
    it('ShopeeAdapter.harvestMultiStarReviews memanen Semua -> 1 bintang, skip 2 bintang (0), dan mengembalikan filter ke Semua (NFR-09)', async () => {
        const adapter = new ShopeeAdapter();
        const mockDoc = createMockShopeeReviewDoc({ counts: { '1': 2, '2': 0 }, blocked: false });

        const res = await adapter.harvestMultiStarReviews({
            doc: mockDoc,
            skipEnsureLoaded: true,
            stepDelayMs: 5,
            waitTimeoutMs: 120,
            pollMs: 10,
            settleDelayMs: 5,
            restoreTimeoutMs: 120
        });

        assert.strictEqual(res.reviews.length, 3);
        assert.deepStrictEqual(res.meta.harvestedBuckets, ['all', '1_star']);
        assert.deepStrictEqual(res.meta.skippedBuckets, ['2_star']);
        assert.strictEqual(res.meta.blocked, false);
        assert.strictEqual(res.meta.restoredAll, true);
        assert.strictEqual(mockDoc.getActiveBucket(), 'all', 'Filter wajib kembali ke tab Semua pada blok finally');
        assert.deepStrictEqual(mockDoc.clickLog, ['1_star', 'all']);

        const lowStarItem = res.reviews.find((r) => r.cmtId === '2001');
        assert.strictEqual(lowStarItem.starRating, 1);
        assert.strictEqual(lowStarItem.starBucket, '1_star');
        assert.strictEqual(lowStarItem.variant, 'Skhynix');
    });

    it('ShopeeAdapter.harvestMultiStarReviews menghentikan panen saat CAPTCHA terdeteksi (ADR-08)', async () => {
        const adapter = new ShopeeAdapter();
        const mockDoc = createMockShopeeReviewDoc({ counts: { '1': 2, '2': 1 }, blocked: true });

        const res = await adapter.harvestMultiStarReviews({
            doc: mockDoc,
            skipEnsureLoaded: true,
            stepDelayMs: 5,
            waitTimeoutMs: 80,
            pollMs: 10
        });

        assert.strictEqual(res.meta.blocked, true);
        assert.deepStrictEqual(mockDoc.clickLog, [], 'Tidak boleh mengklik filter bintang saat CAPTCHA terdeteksi');
    });

    it('marketplace-detector.js SCROLL_TO_REVIEW mengklik tombol 1 bintang bila target cmtId tidak ada di tab Semua', async () => {
        const mockDoc = createMockShopeeReviewDoc({ counts: { '1': 2, '2': 1 }, blocked: false });
        let scrolled = false;
        const origQuerySelector = mockDoc.querySelector.bind(mockDoc);
        mockDoc.querySelector = (sel) => {
            const el = origQuerySelector(sel);
            if (el && sel.includes('2001')) {
                el.scrollIntoView = () => { scrolled = true; };
            }
            return el;
        };
        mockDoc.getElementById = () => ({ id: 'si-highlight-style' });
        mockDoc.head = { appendChild() {} };

        let registeredListener = null;
        const ctx = {
            console,
            setTimeout,
            clearTimeout,
            document: mockDoc,
            window: {},
            location: { href: 'https://shopee.co.id/RAM-i.123.456' },
            chrome: {
                runtime: {
                    onMessage: { addListener: (fn) => { registeredListener = fn; } }
                }
            }
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        const code = fs.readFileSync(path.join(__dirname, '../extension/content/marketplace-detector.js'), 'utf8');
        vm.runInContext(code, ctx);

        assert.strictEqual(typeof registeredListener, 'function');
        const response = await new Promise((resolve) => {
            registeredListener(
                { action: 'SCROLL_TO_REVIEW', cmtId: '2001', starRating: 1, starBucket: '1_star' },
                {},
                resolve
            );
        });

        assert.strictEqual(response.success, true);
        assert.strictEqual(response.switchedFilter, '1_star');
        assert.strictEqual(scrolled, true);
        assert.strictEqual(mockDoc.getActiveBucket(), '1_star');
    });

    it('VariantReviewAnalyzer mengelompokkan keluhan per varian & kelemahan kompetitor bintang 1-2', () => {
        const reviews = [
            { cmtId: '1', starRating: 5, variant: 'Samsung', text: 'Bagus lancar' },
            { cmtId: '2', starRating: 1, variant: 'Skhynix', text: 'Barang cacat fisik dan mati total saat dicoba' },
            { cmtId: '3', starRating: 1, variant: 'Skhynix', text: 'Salah kirim varian tidak sesuai deskripsi' },
            { cmtId: '4', starRating: 2, variant: 'Samsung', text: 'Kemasan tipis tanpa bubble wrap dus penyok' }
        ];
        const report = VariantReviewAnalyzer.analyzeReviewsByVariant(reviews);
        assert.strictEqual(report.totalReviews, 4);
        assert.strictEqual(report.lowStarTotal, 3);
        assert.strictEqual(report.variants[0].variantName, 'Skhynix');
        assert.strictEqual(report.variants[0].lowStarCount, 2);
        assert.strictEqual(report.variants[0].lowStarRatePct, 100);
        assert.ok(report.variants[0].topPainPoints.length >= 1);
        assert.strictEqual(report.variants[0].topPainPoints[0].sampleRefs[0].starRating, 1);

        const weakSummary = VariantReviewAnalyzer.buildCompetitorWeaknessSummary(report);
        assert.strictEqual(weakSummary.hasWeaknesses, true);
        assert.ok(weakSummary.items.length >= 2);
    });

    it('PriceHistoryStore menyelesaikan T5.1-T5.4 lokal (riwayat, SVG sparkline, Fake Discount Detector, Watchlist)', async () => {
        const mem = createMockMemoryStorage();
        const url = 'https://shopee.co.id/Produk-Uji-i.11.22?sp_atk=abc';

        await PriceHistoryStore.recordPriceObservation({ url, title: 'Produk Uji', price: 200000, observedAt: '2026-12-01T10:00:00Z' }, mem);
        await PriceHistoryStore.recordPriceObservation({ url, title: 'Produk Uji', price: 205000, observedAt: '2026-12-03T10:00:00Z' }, mem);
        const rec = await PriceHistoryStore.recordPriceObservation({ url, title: 'Produk Uji', price: 200000, originalPrice: 350000, observedAt: '2026-12-06T10:00:00Z' }, mem);

        assert.strictEqual(rec.points.length, 3);
        const svgMetrics = PriceHistoryStore.buildSparklineMetrics(rec.points);
        assert.strictEqual(svgMetrics.valid, true);
        assert.strictEqual(svgMetrics.coords.length, 3);

        const fakeRes = PriceHistoryStore.detectFakeDiscount(rec.points, 200000, 350000);
        assert.strictEqual(fakeRes.status, 'SUSPICIOUS_MARKUP');

        const realRes = PriceHistoryStore.detectFakeDiscount(rec.points, 170000, 205000);
        assert.strictEqual(realRes.status, 'GENUINE_DISCOUNT');
        assert.ok(realRes.realDropPct >= 10);

        const added = await PriceHistoryStore.addToWatchlist({ url, title: 'Produk Uji', marketplace: 'shopee', currentPrice: 200000, targetPrice: 185000 }, mem);
        assert.ok(added && added.id);
        const alertCheck = PriceHistoryStore.evaluateWatchlistAlert(added, 180000, Date.now());
        assert.strictEqual(alertCheck.shouldNotify, true);
    });

    it('Service Worker checkLocalWatchlistPrices memicu chrome.notifications saat target tercapai dan berhenti pada HTTP 429', async () => {
        const mem = createMockMemoryStorage({
            si_local_watchlist_v1: [
                {
                    id: 'wl_1',
                    url: 'https://www.tokopedia.com/toko/ssd-1tb',
                    canonicalUrl: 'https://www.tokopedia.com/toko/ssd-1tb',
                    title: 'SSD NVMe 1TB',
                    marketplace: 'tokopedia',
                    currentPrice: 950000,
                    targetPrice: 850000,
                    alertEnabled: true
                }
            ]
        });

        const notified = [];
        const resOk = await ServiceWorker.checkLocalWatchlistPrices({
            storage: mem,
            fetchFn: async () => ({
                ok: true,
                status: 200,
                text: async () => '<script type="application/ld+json">{"@type":"Product","offers":{"price":"820000"}}</script>'
            }),
            notifications: {
                create: (id, opts) => notified.push({ id, opts })
            },
            nowMs: Date.now()
        });

        assert.strictEqual(resOk.checked, 1);
        assert.strictEqual(resOk.alertsTriggered, 1);
        assert.strictEqual(notified.length, 1);
        assert.ok(notified[0].opts.message.includes('820.000'));

        const resBlocked = await ServiceWorker.checkLocalWatchlistPrices({
            storage: mem,
            fetchFn: async () => ({ ok: false, status: 429, text: async () => '' }),
            notifications: { create: () => {} },
            nowMs: Date.now() + 86400000
        });
        assert.strictEqual(resBlocked.blocked, true);
    });

    it('ProjectBasket menyimpan multi-produk lintas marketplace dan mengekspor CSV/JSON valid', async () => {
        const mem = createMockMemoryStorage();
        await ProjectBasket.addItem({ projectName: 'Upgrade PC', marketplace: 'shopee', title: 'RAM 8GB, DDR4', price: 320000, url: 'https://shopee.co.id/a-i.1.2' }, mem);
        await ProjectBasket.addItem({ projectName: 'Upgrade PC', marketplace: 'tokopedia', title: 'SSD 512GB', price: 580000, url: 'https://www.tokopedia.com/b/ssd' }, mem);

        const items = await ProjectBasket.listItems(mem);
        const summary = ProjectBasket.computeBasketSummary(items);
        assert.strictEqual(summary.itemCount, 2);
        assert.strictEqual(summary.totalEstimatedIdr, 900000);

        const csv = ProjectBasket.exportBasketCsv(items);
        assert.ok(csv.includes('"RAM 8GB, DDR4"'));
        const parsedJson = JSON.parse(ProjectBasket.exportBasketJson(items));
        assert.strictEqual(parsedJson.summary.totalEstimatedIdr, 900000);
    });

    it('SellerCalculator menghitung sebaran harga (min/P25/median/max), rasio Official, dan Margin/ROAS secara deterministik (0 fetch)', () => {
        const spread = SellerCalculator.computeMarketSpread([
            { marketplace: 'shopee', price: 100000, isOfficial: true },
            { marketplace: 'tokopedia', price: 120000, shopName: 'Official Store A' },
            { marketplace: 'lazada', price: 140000, shopName: 'Toko Biasa' },
            { marketplace: 'blibli', price: 180000, shopName: 'Toko Reguler' }
        ]);
        assert.strictEqual(spread.min, 100000);
        assert.strictEqual(spread.p25, 115000);
        assert.strictEqual(spread.median, 130000);
        assert.strictEqual(spread.max, 180000);
        assert.strictEqual(spread.officialCount, 2);
        assert.strictEqual(spread.officialRatioPct, 50);

        const econ = SellerCalculator.calculateSellerUnitEconomics({
            sellingPrice: 200000,
            cogs: 110000,
            adminFeePct: 8,
            promoFeePct: 4,
            packagingCost: 4000
        });
        // platform fee = 12% of 200k = 24k -> direct cost = 110k + 24k + 4k = 138k -> net = 62k (31%) -> BE ROAS = 200k/62k = 3.23
        assert.strictEqual(econ.totalPlatformFee, 24000);
        assert.strictEqual(econ.netContribution, 62000);
        assert.strictEqual(econ.netMarginPct, 31);
        assert.strictEqual(econ.breakEvenRoas, 3.23);
        assert.strictEqual(econ.healthStatus, 'HEALTHY');
    });

    it('AIClient.answerProductQuestion & generateSellerListingDraft jatuh ke fallback deterministik tanpa API key (NFR-06)', async () => {
        const ai = new AIClient();
        const ans = await ai.answerProductQuestion(
            'Berapa batas ROAS aman?',
            {
                product: { title: 'RAM 8GB', price: 200000 },
                sellerEconomics: { sellingPrice: 200000, netContribution: 62000, netMarginPct: 31, breakEvenRoas: 3.23 }
            },
            'seller',
            { groqKey: '', geminiKey: '' }
        );
        assert.strictEqual(ans.provider, 'deterministic');
        assert.ok(ans.answer.includes('3.23x'));

        const draft = await ai.generateSellerListingDraft(
            { title: 'RAM DDR4 8GB', price: 200000 },
            { items: [{ label: 'Kemasan Tipis', count: 3 }] },
            { p25: 180000, median: 205000 },
            { groqKey: '', geminiKey: '' }
        );
        assert.strictEqual(draft.provider, 'deterministic');
        assert.ok(draft.complaintMitigations[0].includes('Kemasan Tipis'));
    });

    it('SrpCollector memakai jeda sopan 800-1200ms dan menjeda otomatis saat rate-limit terdeteksi (ADR-08)', async () => {
        const dMin = SrpCollector.computePoliteDelay(800, 1200, () => 0);
        const dMax = SrpCollector.computePoliteDelay(800, 1200, () => 1);
        assert.strictEqual(dMin, 800);
        assert.strictEqual(dMax, 1200);

        const rateLimitedDoc = {
            querySelector: () => null,
            querySelectorAll: () => [],
            body: { innerText: 'Terlalu banyak permintaan, coba lagi beberapa saat.' }
        };
        assert.strictEqual(SrpCollector.checkRateLimitSignal(rateLimitedDoc), true);

        const state = await SrpCollector.collectProgressive({
            doc: rateLimitedDoc,
            url: 'https://shopee.co.id/search?keyword=ram',
            marketplace: 'shopee',
            disableScroll: true,
            scrollDelayMs: 5,
            returnOnRateLimit: true
        });
        assert.strictEqual(state.status, 'rate_limited_paused');
    });

    it('Side Panel HTML & seluruh skrip UMD-Lite v1.1.0 patuh MV3 CSP, bebas kata promosi terlarang, dan termuat bersih di VM', () => {
        const htmlPath = path.join(__dirname, '../extension/sidepanel/sidepanel.html');
        const html = fs.readFileSync(htmlPath, 'utf8');

        assert.strictEqual(/\bon[a-z]+\s*=/i.test(html), false, 'Dilarang ada inline event handler pada sidepanel.html');
        assert.strictEqual(/<script(?![^>]*\bsrc=)/i.test(html), false, 'Dilarang ada inline <script> pada sidepanel.html');

        const buzzRegex = /\b(god-level|overpower|seamless|revolutionary)\b/i;
        for (const rel of [
            'extension/shared/variant-review-analyzer.js',
            'extension/shared/price-history-store.js',
            'extension/shared/project-basket.js',
            'extension/shared/seller-calculator.js',
            'extension/sidepanel/sidepanel.html',
            'extension/sidepanel/sidepanel.js'
        ]) {
            const content = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
            assert.strictEqual(buzzRegex.test(content), false, `Ditemukan istilah promosi terlarang di ${rel}`);
        }

        const spScripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)]
            .map((m) => path.normalize(path.join('sidepanel', m[1])));
        assert.ok(spScripts.length >= 24, `Harus memuat seluruh modul Buyer v1.1.2, terdeteksi ${spScripts.length}`);
        assert.strictEqual(html.includes('seller-calculator.js'), false, 'seller-calculator.js tidak boleh dimuat di Side Panel v1.1.2');

        const ctx = {
            console: { log() {}, warn() {}, error() {}, info() {} },
            setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
            addEventListener: () => {}, removeEventListener: () => {},
            URL, URLSearchParams, Intl, Math, Date, JSON, Promise, Map, Set, RegExp, Error, TypeError, Array, Object, String, Number, Boolean, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
            location: { href: 'chrome-extension://test/sidepanel/sidepanel.html', hostname: 'test', pathname: '/sidepanel/sidepanel.html' },
            document: {
                getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
                addEventListener: () => {}, head: { appendChild: () => {} }, body: { innerText: '', textContent: '', dataset: {} },
                createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} } })
            },
            chrome: {
                runtime: { onMessage: { addListener: () => {} }, sendMessage: () => {}, getManifest: () => ({ version: '1.1.2' }) },
                storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} }, session: { get: async () => ({}), set: async () => {}, remove: async () => {} }, onChanged: { addListener: () => {} } },
                tabs: { query: async () => [], onActivated: { addListener: () => {} }, onUpdated: { addListener: () => {} } }
            },
            fetch: async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' })
        };
        ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
        vm.createContext(ctx);

        for (const rel of spScripts) {
            const code = fs.readFileSync(path.join(__dirname, '../extension', rel), 'utf8');
            vm.runInContext(code, ctx, { filename: rel });
        }

        assert.ok(ctx.window.VariantReviewAnalyzer);
        assert.ok(ctx.window.PriceHistoryStore);
        assert.ok(ctx.window.ProjectBasket);
        assert.ok(html.includes('id="buyer-workspace"'));
        assert.strictEqual(html.includes('id="seller-workspace"'), false, 'Mode Penjual (#seller-workspace) harus dihapus dari Side Panel v1.1.2');
        assert.strictEqual(html.includes('id="modeSellerBtn"'), false, 'Tombol Mode Penjual harus dihapus dari Side Panel v1.1.2');
        assert.strictEqual(html.includes('id="modeSwitcherBar"'), false, 'Mode switcher harus dihapus dari Side Panel v1.1.2');
        assert.ok(html.includes('id="settingsDrawerOverlay"'));
        assert.strictEqual((html.match(/data-buyer-tab=/g) || []).length, 3, 'Mode Pembeli harus memiliki tepat 3 sub-tab');

        const css = fs.readFileSync(path.join(__dirname, '../extension/sidepanel/sidepanel.css'), 'utf8');
        assert.ok(css.includes('[hidden], .hidden, .is-hidden'), 'sidepanel.css harus memiliki aturan [hidden], .hidden, .is-hidden { display: none !important; }');
    });

    it('v1.1.2: sendTabMessageWithTimeout selalu resolve TIMEOUT, withTimeout memutus Promise gantung, dan 4 adapter memiliki extractReviews', async () => {
        const Sidepanel = require('../extension/sidepanel/sidepanel.js');
        const { TokopediaAdapter } = require('../extension/adapters/tokopedia-adapter.js');
        const { LazadaAdapter } = require('../extension/adapters/lazada-adapter.js');
        const { BlibliAdapter } = require('../extension/adapters/blibli-adapter.js');

        // Guard 3: sendTabMessageWithTimeout resolve { ok: false, error: 'TIMEOUT' } tanpa hang
        const prevChrome = global.chrome;
        global.chrome = {
            runtime: { lastError: null },
            tabs: { sendMessage: () => { /* sengaja tidak memanggil callback untuk simulasi hang */ } }
        };
        try {
            const timeoutRes = await Sidepanel.sendTabMessageWithTimeout(99, { action: 'DETECT_PAGE' }, 30);
            assert.deepStrictEqual(timeoutRes, { ok: false, error: 'TIMEOUT' });
        } finally {
            global.chrome = prevChrome;
        }

        await assert.rejects(
            Sidepanel.withTimeout(new Promise(() => {}), 30, 'Uji Timeout'),
            /melebihi batas waktu/
        );
        assert.strictEqual(Sidepanel.isSupportedMarketplaceUrl('chrome://extensions'), false);
        assert.strictEqual(Sidepanel.isSupportedMarketplaceUrl('https://shopee.co.id/RAM-i.1.2'), true);
        assert.strictEqual(Sidepanel.isSupportedMarketplaceUrl('https://www.tokopedia.com/toko/ram'), true);
        assert.strictEqual(Sidepanel.isSupportedMarketplaceUrl('https://www.lazada.co.id/products/ram-i1.html'), true);
        assert.strictEqual(Sidepanel.isSupportedMarketplaceUrl('https://www.blibli.com/p/ram/ps--1'), true);

        for (const Cls of [TokopediaAdapter, LazadaAdapter, BlibliAdapter]) {
            const inst = new Cls();
            assert.strictEqual(typeof inst.extractReviews, 'function');
            const out = await inst.extractReviews();
            assert.ok(Array.isArray(out));
        }
    });

    it('v1.1.3: General Query Distiller menyaring SEO fluff & dimensi ke Tier 1 (<=5 kata) dan Tier 2', async () => {
        const QueryBuilder = require('../extension/shared/query-builder.js');
        const { NativeSearchProtocol } = require('../extension/shared/native-search-protocol.js');
        const blibliManifest = require('../extension/manifest/marketplace-manifest/blibli.js');

        const noisyTitle = 'Novilla kasur MetaDream lantai pegas springbed tebal 18/20cm empuk matras anti lembab ukuran royal';
        const general = QueryBuilder.buildGeneralQueries({ title: noisyTitle });
        const words = general.tier1.split(/\s+/).filter(Boolean);

        assert.ok(words.length >= 2 && words.length <= 5, `Tier 1 harus <= 5 kata, aktual: "${general.tier1}" (${words.length} kata)`);
        const lowerTier1 = general.tier1.toLowerCase();
        assert.ok(!lowerTier1.includes('anti lembab'), 'Tidak boleh mengandung "anti lembab"');
        assert.ok(!lowerTier1.includes('empuk'), 'Tidak boleh mengandung "empuk"');
        assert.ok(!lowerTier1.includes('ukuran royal'), 'Tidak boleh mengandung "ukuran royal"');
        assert.ok(!lowerTier1.includes('18/20cm') && !lowerTier1.includes('20cm'), 'Tidak boleh mengandung dimensi "18/20cm"');
        assert.strictEqual(general.tier1, 'Novilla Kasur MetaDream');
        assert.strictEqual(general.tier2, 'Novilla Kasur');

        // Verifikasi NativeSearchProtocol mengirim Tier 1 ringkas ke Blibli, bukan judul 15 kata mentah
        let sentQuery = '';
        const proto = new NativeSearchProtocol(blibliManifest, {
            messageSender: (payload, cb) => {
                sentQuery = payload.query;
                cb({ status: 'OK', candidates: [] });
            }
        });
        await proto.search({ title: noisyTitle });
        assert.strictEqual(sentQuery, 'Novilla Kasur MetaDream');
    });

    it('v1.1.3: Normalisasi harga micro-unit (>100jt) & rentang harga pada ShopeeAdapter dan UI v1.1.3', () => {
        const adapter = new ShopeeAdapter();

        // Micro-unit angka maupun string > 100.000.000 dibagi 100.000
        assert.strictEqual(adapter.normalizePrice(100280000000), 1002800);
        assert.strictEqual(adapter.normalizePrice('100280000000'), 1002800);
        assert.strictEqual(adapter.normalizePrice('Rp 10.028.004.910'), 100280);

        // Rentang harga mengambil nominal terendah pertama secara bersih
        assert.strictEqual(adapter.normalizePrice('Rp1.002.800 - Rp1.499.000'), 1002800);
        assert.strictEqual(adapter.normalizePrice('Rp1.002.800 – Rp1.499.000'), 1002800);
        assert.strictEqual(adapter.normalizePrice('Rp1.002.800Rp1.499.000'), 1002800);

        // Digit rating/terjual bersebelahan tanpa spasi tidak tergabung ke nominal harga
        assert.strictEqual(adapter.normalizePrice('Rp1.002.8004.910 terjual'), 1002800);

        // Pastikan HTML & CSS memuat DeepSearch 30s Progress Box, Compact Card, & skala tipografi >= 14px base
        const spHtml = fs.readFileSync(path.join(__dirname, '..', 'extension/sidepanel/sidepanel.html'), 'utf8');
        const spCss = fs.readFileSync(path.join(__dirname, '..', 'extension/sidepanel/sidepanel.css'), 'utf8');
        assert.ok(spHtml.includes('id="deepSearchStopBtn"'), 'Tombol Hentikan DeepSearch harus ada di sidepanel.html');
        assert.ok(spHtml.includes('id="deepSearchStageText"'), 'Label tahap DeepSearch harus ada di sidepanel.html');
        assert.ok(spHtml.includes('id="deepSearchTimerText"'), 'Penghitung detik DeepSearch harus ada di sidepanel.html');
        assert.ok(spCss.includes('.compact-product-card'), 'Kelas .compact-product-card harus ada di sidepanel.css');
        assert.ok(spCss.includes('font-size: 14px;'), 'Skala font dasar body 14px harus diterapkan di sidepanel.css');
    });
});
