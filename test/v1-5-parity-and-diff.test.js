const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function makeMemoryStorage() {
    const store = {};
    return {
        data: store,
        async get(keys) {
            const out = {};
            const list = Array.isArray(keys) ? keys : [keys];
            for (const k of list) {
                if (k in store) out[k] = store[k];
            }
            return out;
        },
        async set(obj) {
            Object.assign(store, obj);
        },
        async remove(keys) {
            const list = Array.isArray(keys) ? keys : [keys];
            for (const k of list) delete store[k];
        }
    };
}

function loadMarketAnalyticsRuntime() {
    const ts = require(path.join(ROOT, 'web/node_modules/typescript'));
    const analyticsSrc = fs.readFileSync(path.join(ROOT, 'web/src/lib/market-analytics.ts'), 'utf8');
    const jsOutput = ts.transpileModule(analyticsSrc, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2020
        }
    }).outputText;

    const mod = { exports: {} };
    const fn = new Function('require', 'module', 'exports', jsOutput);
    fn((id) => {
        if (id === '@/lib/extension-bridge') return {};
        return require(id);
    }, mod, mod.exports);
    return mod.exports;
}

test('v1.5.0 T9.2: Unified decimal sold parser handles Lazada "29.8K sold" and Blibli "Terjual 3,4 rb"', () => {
    const SrpCollector = require('../extension/content/srp-collector.js');
    const NativeParser = require('../extension/content/native-search-parser.js');
    const KeywordStore = require('../extension/shared/keyword-research-store.js');
    const ShopStore = require('../extension/shared/shop-research-store.js');

    const cases = [
        ['29.8K sold', 29800],
        ['Terjual 94', 94],
        ['Terjual 3,4 rb', 3400],
        ['1,2RB+ terjual', 1200],
        ['1.250 terjual', 1250],
        ['Dibeli 20+', 20]
    ];

    for (const [input, expected] of cases) {
        assert.equal(SrpCollector.parseSoldText(input), expected, `SrpCollector failed on "${input}"`);
        assert.equal(NativeParser.parseSoldText(input), expected, `NativeParser failed on "${input}"`);
        assert.equal(KeywordStore.parseSoldNumber(input), expected, `KeywordStore failed on "${input}"`);
        assert.equal(ShopStore.parseSoldSafe(input), expected, `ShopStore failed on "${input}"`);
    }
});

test('v1.5.0 T9.2: data:image/ placeholder rejected BEFORE src/data-src/srcset & Blibli b-ads rejected', () => {
    const SrpCollector = require('../extension/content/srp-collector.js');
    const NativeParser = require('../extension/content/native-search-parser.js');
    const lazadaManifest = require('../extension/manifest/marketplace-manifest/lazada.js');

    const makeMockImg = (attrs = {}) => ({
        tagName: 'IMG',
        className: attrs.class || '',
        getAttribute: (k) => (attrs[k] !== undefined ? attrs[k] : null),
        closest: () => null
    });

    const dataPlaceholderImg = makeMockImg({
        type: 'product',
        src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA',
        'data-src': 'https://id-live-01.slatic.net/p/real-hijab.jpg'
    });
    const thumbImg = makeMockImg({
        type: 'thumb',
        src: 'https://id-live-01.slatic.net/p/thumb-only.jpg'
    });

    const mockCard = {
        tagName: 'DIV',
        attributes: {},
        innerText: 'Bergo Hijab Oval Premium\nRp 25.500\n29.8K sold',
        matches: () => false,
        closest: () => null,
        getAttribute: () => null,
        querySelectorAll: (sel) => {
            if (sel.includes('img')) return [thumbImg, dataPlaceholderImg];
            return [];
        },
        querySelector: (sel) => {
            if (sel.startsWith('a[')) {
                return {
                    href: '/products/bergo-hijab-oval-i8260850789-s14678.html',
                    getAttribute: (k) => (k === 'href' ? '/products/bergo-hijab-oval-i8260850789-s14678.html' : null)
                };
            }
            if (sel.includes('title')) {
                return { innerText: 'Bergo Hijab Oval Premium', getAttribute: (k) => (k === 'title' ? 'Bergo Hijab Oval Premium' : null) };
            }
            if (sel.includes('ooOxS')) {
                return { innerText: 'Rp 25.500' };
            }
            return null;
        }
    };

    const collectedUrl = SrpCollector.extractProductImageUrl(mockCard, 'lazada');
    assert.equal(collectedUrl, 'https://id-live-01.slatic.net/p/real-hijab.jpg');

    const parsedCard = NativeParser.extractCard(mockCard, lazadaManifest);
    assert.ok(parsedCard);
    assert.equal(parsedCard.imageUrl, 'https://id-live-01.slatic.net/p/real-hijab.jpg');
    assert.equal(parsedCard.sold, 29800);

    // Ensure card with ONLY data:image yields empty string
    const onlyPlaceholderCard = {
        ...mockCard,
        querySelectorAll: () => [makeMockImg({ type: 'product', src: 'data:image/png;base64,ABC' })]
    };
    assert.equal(SrpCollector.extractProductImageUrl(onlyPlaceholderCard, 'lazada'), '');

    // Blibli b-ads / store-ads sponsored guard
    const adCard = {
        matches: (sel) => sel.includes('.b-ads'),
        closest: () => null,
        querySelector: (sel) => (sel.includes('.b-ads') ? { className: 'els-product-label b-ads' } : null)
    };
    assert.equal(SrpCollector.isSponsoredCard(adCard), true);
});

test('v1.5.0 T9.2: Classifier detects Lazada & Blibli SHOP URLs while keeping classifyUrl strict & manifest covers tag/*', () => {
    const PdpUrlClassifier = require('../extension/shared/pdp-url-classifier.js');
    const manifestJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/manifest.json'), 'utf8'));

    const lazadaShop = PdpUrlClassifier.classifyPageType('https://www.lazada.co.id/shop/hijab-official-store');
    assert.equal(lazadaShop.pageType, 'SHOP');
    assert.equal(lazadaShop.marketplace, 'lazada');
    assert.equal(lazadaShop.shopSlug, 'hijab-official-store');
    assert.equal(PdpUrlClassifier.classifyUrl('https://www.lazada.co.id/shop/hijab-official-store').isPdp, false);

    const lazadaTagSrp = PdpUrlClassifier.classifyPageType('https://www.lazada.co.id/tag/hijab-oval/?q=hijab%20oval');
    assert.equal(lazadaTagSrp.pageType, 'SRP');
    assert.equal(lazadaTagSrp.marketplace, 'lazada');
    assert.equal(PdpUrlClassifier.classifyUrl('https://www.lazada.co.id/tag/hijab-oval/?q=hijab%20oval').isPdp, false);

    const blibliMerchant = PdpUrlClassifier.classifyPageType('https://www.blibli.com/merchant/samsung-official-store/SAO-60030');
    assert.equal(blibliMerchant.pageType, 'SHOP');
    assert.equal(blibliMerchant.marketplace, 'blibli');
    assert.equal(blibliMerchant.shopSlug, 'samsung-official-store');
    assert.equal(PdpUrlClassifier.classifyUrl('https://www.blibli.com/merchant/samsung-official-store/SAO-60030').isPdp, false);

    const blibliBrand = PdpUrlClassifier.classifyPageType('https://www.blibli.com/brand/apple');
    assert.equal(blibliBrand.pageType, 'SHOP');
    assert.equal(blibliBrand.marketplace, 'blibli');

    const matches = manifestJson.content_scripts[1].matches;
    assert.ok(matches.includes('https://www.lazada.co.id/tag/*'));
    assert.ok(matches.includes('https://*.lazada.co.id/tag/*'));
});

test('v1.5.0 T9.4: History stores enforce 5-min dedup, forceSnapshot/capturedAt override, 20 snapshots/key, 30 topItems & SW bridge', async () => {
    const KeywordStore = require('../extension/shared/keyword-research-store.js');
    const ShopStore = require('../extension/shared/shop-research-store.js');
    const SW = require('../extension/background/service-worker.js');

    const storage = makeMemoryStorage();
    const baseMs = Date.parse('2026-12-01T10:00:00.000Z');
    const sampleItems = Array.from({ length: 40 }, (_, idx) => ({
        title: `Hijab Oval #${idx + 1}`,
        price: 25000 + idx * 1000,
        sold: 100 + idx * 10,
        rating: 4.9,
        marketplace: 'lazada',
        url: `https://www.lazada.co.id/products/pdp-i${1000 + idx}.html`,
        isOfficial: idx % 3 === 0
    }));

    // 1. Within 5 minutes without forceSnapshot -> deduped
    await KeywordStore.recordKeywordSnapshot({ keyword: 'hijab oval', marketplace: 'lazada', items: sampleItems }, {}, { storage, nowMs: baseMs });
    await KeywordStore.recordKeywordSnapshot({ keyword: 'hijab oval', marketplace: 'lazada', items: sampleItems }, {}, { storage, nowMs: baseMs + 60_000 });
    let hist = await KeywordStore.getKeywordHistory('hijab oval', { marketplace: 'lazada' }, { storage });
    assert.equal(hist.length, 1);
    assert.equal(hist[0].topItems.length, 30);

    // 2. forceSnapshot: true & explicit capturedAt -> bypass 5-min dedup & cap 20
    await KeywordStore.recordKeywordSnapshot({ keyword: 'hijab oval', marketplace: 'lazada', items: sampleItems }, { forceSnapshot: true }, { storage, nowMs: baseMs + 65_000 });
    hist = await KeywordStore.getKeywordHistory('hijab oval', { marketplace: 'lazada' }, { storage });
    assert.equal(hist.length, 2);

    for (let i = 0; i < 24; i++) {
        await KeywordStore.recordKeywordSnapshot(
            { keyword: 'hijab oval', marketplace: 'lazada', items: sampleItems },
            { capturedAt: new Date(baseMs + (i + 10) * 3_600_000).toISOString() },
            { storage }
        );
    }
    hist = await KeywordStore.getKeywordHistory('hijab oval', { marketplace: 'lazada' }, { storage });
    assert.equal(hist.length, 20);

    // 3. Shop history + service-worker auto history
    const shopSnap = ShopStore.computeShopAnalytics(
        { marketplace: 'blibli', shopSlug: 'toko-kasur', shopName: 'Toko Kasur Resmi', shopUrl: 'https://www.blibli.com/merchant/toko-kasur' },
        sampleItems.slice(0, 35)
    );
    await ShopStore.upsertShopSnapshot(shopSnap, { storage, nowMs: baseMs });
    await ShopStore.upsertShopSnapshot(shopSnap, { storage, nowMs: baseMs + 10_000, forceSnapshot: true });
    const shHist = await ShopStore.getShopHistory(shopSnap.id, { storage });
    assert.equal(shHist.length, 2);
    assert.equal(shHist[0].topItems.length, 30);

    // Service Worker handlers
    const swKw = await SW.getKeywordHistoryForWeb({ storage });
    assert.equal(swKw.success, true);
    assert.equal(swKw.history['lazada::hijab oval'].length, 20);

    await SW.saveShopResearchSnapshot(
        { snapshot: shopSnap, forceSnapshot: true },
        { storage, nowMs: baseMs + 120_000 }
    );
    const swShop = await SW.getShopHistoryForWeb({ storage });
    assert.equal(swShop.success, true);
    assert.equal(swShop.history[shopSnap.id].length, 3);
});

test('v1.5.0 T9.5–T9.7: Deterministic analytics, deep-links & Guardrail #3 empty state before Recharts', () => {
    const analytics = loadMarketAnalyticsRuntime();

    // Verdict GO vs SKIP
    const goEval = analytics.evaluateSellerProductVerdict({
        price: 59000,
        cogsEstimate: 22000,
        marketplace: 'shopee',
        monthlySoldEst: 360,
        monthlyRevenueEst: 21240000,
        rating: 4.9,
        isOfficial: false
    });
    assert.equal(goEval.verdict, 'GO');
    assert.equal(goEval.riskFlags.includes('DATA_HPP_ESTIMASI'), false);
    assert.ok(goEval.unitEconomics.breakEvenRoas > 1);

    const skipEval = analytics.evaluateSellerProductVerdict({
        price: 25000,
        cogsEstimate: 24500,
        marketplace: 'lazada',
        monthlySoldEst: 10
    });
    assert.equal(skipEval.verdict, 'SKIP');
    assert.ok(skipEval.riskFlags.includes('MARGIN_TIPIS'));

    const missingHppEval = analytics.evaluateSellerProductVerdict({ price: 50000, marketplace: 'blibli' });
    assert.ok(missingHppEval.riskFlags.includes('DATA_HPP_ESTIMASI'));

    // Variant demand vs complaints
    const vdc = analytics.analyzeVariantDemandAndComplaints(
        [{ text: 'Bahan Milo halus tegak', variant: 'Milo' }, { text: 'Milo mantap', variant: 'Milo' }],
        [{ text: 'Jahitan Sage lepas', variant: 'Sage' }]
    );
    assert.equal(vdc.totalPositive, 2);
    assert.equal(vdc.totalComplaints, 1);
    assert.equal(vdc.variants[0].variant, 'Milo');
    assert.equal(vdc.variants[0].sentimentRatioPct, 100);

    // Cross-market spread
    const spread = analytics.computeProductCrossMarketSpread(45000, [
        { price: 42000, marketplace: 'shopee' },
        { price: 49000, marketplace: 'tokopedia' },
        { price: 63000, marketplace: 'blibli' }
    ]);
    assert.equal(spread.minPrice, 42000);
    assert.equal(spread.maxPrice, 63000);
    assert.equal(spread.spreadPct, 50);
    assert.equal(spread.offersCount, 3);

    // Snapshot diff
    const prev = {
        snapshotId: 's1',
        keywordKey: 'lazada::hijab oval',
        keyword: 'hijab oval',
        marketplace: 'lazada',
        capturedAt: '2026-12-01T00:00:00.000Z',
        totalProducts: 38,
        medianPrice: 25000,
        avgPrice: 27000,
        estMonthlySold: 1000,
        estMonthlyRevenueIdr: 25000000,
        officialSharePct: 10,
        topItems: [
            { itemKey: 'p1', rank: 4, title: 'Produk A', price: 25000, sold: 100, marketplace: 'lazada' },
            { itemKey: 'p2', rank: 1, title: 'Produk B', price: 30000, sold: 200, marketplace: 'lazada' }
        ]
    };
    const curr = {
        ...prev,
        snapshotId: 's2',
        capturedAt: '2026-12-08T00:00:00.000Z',
        totalProducts: 40,
        medianPrice: 27000,
        estMonthlySold: 1300,
        estMonthlyRevenueIdr: 35100000,
        officialSharePct: 12.5,
        topItems: [
            { itemKey: 'p1', rank: 1, title: 'Produk A', price: 24000, sold: 180, marketplace: 'lazada' },
            { itemKey: 'p3', rank: 2, title: 'Produk C', price: 26000, sold: 140, marketplace: 'lazada' }
        ]
    };
    const diff = analytics.computeKeywordSnapshotDiff(curr, prev);
    assert.equal(diff.rows[0].status, 'NAIK');
    assert.equal(diff.rows[0].rankChange, 3);
    assert.equal(diff.rows[0].isRisingStar, true);
    assert.equal(diff.rows[1].status, 'BARU');

    // Source contracts
    const histPanelSrc = fs.readFileSync(path.join(ROOT, 'web/src/components/HistoricalTrendDiffPanel.tsx'), 'utf8');
    const emptyIdx = histPanelSrc.indexOf('sorted.length < 2');
    const rechartsIdx = histPanelSrc.indexOf('<ResponsiveContainer');
    assert.ok(emptyIdx > 0 && rechartsIdx > emptyIdx, 'Empty state < 2 snapshots must precede Recharts ResponsiveContainer');

    const ctxSrc = fs.readFileSync(path.join(ROOT, 'web/src/components/WorkspaceContext.tsx'), 'utf8');
    assert.ok(ctxSrc.includes("params.get('session')"), 'Must resolve ?session= deep-link');
    assert.ok(ctxSrc.includes("params.get('project')"), 'Must resolve ?project= deep-link');
    assert.ok(ctxSrc.includes("params.get('shop')"), 'Must resolve ?shop= deep-link');

    const auditorSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/api/ai/review-auditor/route.ts'), 'utf8');
    assert.ok(auditorSrc.includes('positiveReviews') && auditorSrc.includes('variantDemandVsComplaint'));
});

test('v1.5.0 Governance & Hygiene Invariants: 14 SPEC headings, UMD-Lite, Zero inline handlers, Zero em-dash, Zero buzzwords', () => {
    const specTxt = fs.readFileSync(path.join(ROOT, 'SPEC.md'), 'utf8');
    const h2Count = (specTxt.match(/^## /gm) || []).length;
    assert.equal(h2Count, 14, `SPEC.md must stay at 14 ## headings, got ${h2Count}`);

    const extFiles = [
        'extension/manifest/marketplace-manifest/lazada.js',
        'extension/manifest/marketplace-manifest/blibli.js',
        'extension/shared/pdp-url-classifier.js',
        'extension/shared/keyword-research-store.js',
        'extension/shared/shop-research-store.js',
        'extension/shared/seller-project-store.js',
        'extension/content/native-search-parser.js',
        'extension/content/srp-collector.js',
        'extension/content/srp-inpage-overlay.js',
        'extension/content/pdp-action-bar.js',
        'extension/content/shop-research-bar.js'
    ];
    for (const rel of extFiles) {
        const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(/^\s*(?:import|export)\s/m.test(src), false, `ESM forbidden in ${rel}`);
    }

    for (const rel of ['extension/content/srp-inpage-overlay.js', 'extension/content/pdp-action-bar.js', 'extension/content/shop-research-bar.js']) {
        const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(/\son(?:click|change|input|submit|keydown|mouseover)=/i.test(src), false, `Inline handler forbidden in ${rel}`);
        assert.equal(src.includes('\u2014'), false, `Em-dash forbidden in ${rel}`);
    }

    const buzzFiles = [
        ...extFiles,
        'web/src/components/HistoricalTrendDiffPanel.tsx',
        'web/src/app/riset-produk/page.tsx',
        'docs/changes/CR-20261208-v1-5-0-lazada-blibli-inpage-and-historical-diff.md'
    ];
    for (const rel of buzzFiles) {
        const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(/\b(seamless|powerful|ultimate|god-level|overpower)\b/i.test(src), false, `Buzzword forbidden in ${rel}`);
    }
});
