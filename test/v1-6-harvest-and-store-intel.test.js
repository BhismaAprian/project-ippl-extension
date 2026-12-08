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

test('v1.6.0 Guardrail #1: Tokopedia /<slug>/product & /product/page/2 classify as SHOP with shopSlug=<slug> (NOT PDP)', () => {
    const Classifier = require('../extension/shared/pdp-url-classifier.js');

    const shopUrls = [
        'https://www.tokopedia.com/yythome/product',
        'https://www.tokopedia.com/yythome/product/page/2',
        'https://www.tokopedia.com/yythome/etalase/kasur-lipat',
        'https://www.tokopedia.com/yythome/review',
        'https://www.tokopedia.com/yythome/info'
    ];
    for (const u of shopUrls) {
        const cls = Classifier.classifyPageType(u);
        assert.equal(cls.marketplace, 'tokopedia', `Expected tokopedia for ${u}`);
        assert.equal(cls.pageType, 'SHOP', `Expected SHOP for ${u}, got ${cls.pageType}`);
        assert.equal(cls.shopSlug, 'yythome', `Expected shopSlug=yythome for ${u}, got ${cls.shopSlug}`);
        assert.equal(Classifier.classifyUrl(u).isPdp, false, `classifyUrl must reject shop tab ${u} as PDP`);
    }

    const pdpUrl = 'https://www.tokopedia.com/yythome/kasur-lantai-lipat-portable';
    assert.equal(Classifier.classifyPageType(pdpUrl).pageType, 'PDP');
    assert.equal(Classifier.classifyUrl(pdpUrl).isPdp, true);
});

test('v1.6.0 Guardrail #2: ShopResearchBar isolates .shop-sold-out-items-view OOS & stopShopAnalysis clears si_active_shop_job_v1', async () => {
    const ShopResearchBar = require('../extension/content/shop-research-bar.js');
    const ShopStore = require('../extension/shared/shop-research-store.js');
    const mem = makeMemoryStorage();

    global.chrome = { storage: { local: mem } };
    global.PdpUrlClassifier = require('../extension/shared/pdp-url-classifier.js');

    const makeCard = ({ href, text, inSoldOut, inHighlight, inCatalog }) => {
        const anchor = {
            href,
            getAttribute: (k) => (k === 'href' ? href : null),
            matches: () => false
        };
        return {
            innerText: text,
            textContent: text,
            matches: () => false,
            closest: (sel) => {
                if (sel === '.shop-sold-out-items-view') return inSoldOut ? {} : null;
                if (sel === '.shop-collection-view') return (inHighlight || inSoldOut) ? {} : null;
                return null;
            },
            querySelector: (sel) => {
                if (sel === 'a[href]') return anchor;
                return null;
            },
            querySelectorAll: () => [],
            getAttribute: () => null,
            __inCatalog: Boolean(inCatalog),
            __inSoldOut: Boolean(inSoldOut)
        };
    };

    const active1 = makeCard({
        href: 'https://shopee.co.id/Rak-Serbaguna-Aktif-i.11.101',
        text: 'Rak Serbaguna Aktif Rp45.000 120 terjual',
        inCatalog: true
    });
    const highlightLeak = makeCard({
        href: 'https://shopee.co.id/Highlight-Bukan-OOS-i.11.999',
        text: 'Highlight Beranda Carousel Rp80.000 50 terjual',
        inHighlight: true
    });
    const oos1 = makeCard({
        href: 'https://shopee.co.id/Rak-Kosmetik-Habis-i.11.303',
        text: 'Rak Kosmetik Susun Portable Rp55.000 410 terjual',
        inSoldOut: true
    });

    const mockDoc = {
        querySelectorAll: (sel) => {
            if (sel === '.shop-search-result-view .shop-search-result-view__item') return [active1];
            if (sel === '.shop-sold-out-items-view .shop-collection-view__item') return [oos1];
            if (sel.includes('[data-sqe="item"]')) return [active1, highlightLeak, oos1];
            return [];
        },
        querySelector: () => null
    };

    const extracted = ShopResearchBar.extractShopProducts(mockDoc, 'shopee', 'https://shopee.co.id/caoshop_');
    assert.equal(extracted.length, 2, 'Must harvest 1 active catalog + 1 OOS, rejecting highlight carousel outside .shop-sold-out-items-view');
    assert.equal(extracted.some((p) => p.url.includes('Highlight-Bukan-OOS')), false);
    assert.equal(extracted.find((p) => p.url.includes('Rak-Kosmetik-Habis')).isOutOfStock, true);
    assert.equal(extracted.find((p) => p.url.includes('Rak-Serbaguna-Aktif')).isOutOfStock, false);

    await ShopResearchBar.saveShopJob({
        active: true,
        marketplace: 'shopee',
        shopSlug: 'caoshop_',
        items: extracted,
        updatedAt: Date.now()
    });
    assert.ok(mem.data[ShopResearchBar.SHOP_JOB_STORAGE_KEY], 'si_active_shop_job_v1 must be saved before stop');
    await ShopResearchBar.stopShopAnalysis();
    assert.equal(mem.data[ShopResearchBar.SHOP_JOB_STORAGE_KEY], undefined, 'stopShopAnalysis must immediately clear si_active_shop_job_v1');

    // Pareto 80/20 + 250 SKU cap in ShopResearchStore
    const manyItems = Array.from({ length: 260 }, (_, idx) => ({
        url: `https://shopee.co.id/sku-${idx}-i.1.1${idx}`,
        title: `SKU Item ${idx}`,
        price: 30000,
        sold: idx === 0 ? 50000 : (idx === 1 ? 45000 : (idx === 2 ? 40000 : 1)),
        monthlySoldEst: idx === 0 ? 4000 : (idx === 1 ? 3500 : (idx === 2 ? 3000 : 1)),
        isOutOfStock: idx === 5
    }));
    const built = ShopStore.computeShopAnalytics({
        marketplace: 'shopee',
        shopSlug: 'caoshop_',
        shopName: 'Caoshop_',
        reportedTotalProducts: 140
    }, manyItems);
    const snap = await ShopStore.upsertShopSnapshot(built, { storage: mem });
    assert.equal(snap.topProducts.length, 250, 'ShopResearchStore must cap stored catalog at 250 SKUs');
    assert.equal(snap.reportedTotalProducts, 140);
    assert.equal(snap.outOfStockCount, 1);
    assert.equal(snap.healthStatus, 'HIGH_DEPENDENCY');
    assert.ok(snap.paretoTop3Pct > 75);
    assert.ok(snap.healthScore >= 0 && snap.healthScore <= 100);
});

test('v1.6.0 Guardrail #3: SrpCollector dual storage sync, keyword match & active stop button in srp-inpage-overlay', async () => {
    const SrpCollector = require('../extension/content/srp-collector.js');
    const mem = makeMemoryStorage();
    const sessMap = new Map();

    global.chrome = { storage: { local: mem } };
    global.window = {
        sessionStorage: {
            getItem: (k) => (sessMap.has(k) ? sessMap.get(k) : null),
            setItem: (k, v) => sessMap.set(k, String(v)),
            removeItem: (k) => sessMap.delete(k)
        }
    };

    await SrpCollector.saveActiveJob({
        active: true,
        marketplace: 'shopee',
        marketplaceName: 'Shopee',
        keyword: '  Kasur  Lipat  ',
        currentPage: 2,
        targetCount: 200,
        autoPaginate: true,
        items: [{ url: 'https://shopee.co.id/item-1-i.1.2', title: 'Kasur', price: 150000 }],
        updatedAt: Date.now()
    });

    assert.ok(mem.data[SrpCollector.ACTIVE_JOB_STORAGE_KEY], 'chrome.storage.local must persist si_active_srp_job_v1');
    assert.ok(sessMap.has(SrpCollector.SESSION_HARVEST_KEY), 'sessionStorage must persist si_active_srp_harvest_v1');
    const loaded = await SrpCollector.loadActiveJob();
    assert.equal(loaded.keyword, 'kasur lipat');

    SrpCollector.stopCollection();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(mem.data[SrpCollector.ACTIVE_JOB_STORAGE_KEY], undefined, 'stopCollection must clear si_active_srp_job_v1');
    assert.equal(sessMap.has(SrpCollector.SESSION_HARVEST_KEY), false, 'stopCollection must clear si_active_srp_harvest_v1');

    // Shopee Next Page <button> detection
    const nextBtnMock = { disabled: false, getAttribute: () => null, classList: { contains: () => false } };
    const mockNextDoc = {
        querySelector: (sel) => (sel.includes('button.shopee-mini-page-controller__next-btn') ? nextBtnMock : null),
        querySelectorAll: () => []
    };
    assert.equal(SrpCollector.findNextPageButton(mockNextDoc), nextBtnMock);

    // Contract checks on srp-collector.js & srp-inpage-overlay.js
    const collectorSrc = fs.readFileSync(path.join(ROOT, 'extension/content/srp-collector.js'), 'utf8');
    const overlaySrc = fs.readFileSync(path.join(ROOT, 'extension/content/srp-inpage-overlay.js'), 'utf8');
    assert.ok(collectorSrc.includes('waitForNextPageReady'));
    assert.ok(collectorSrc.includes('MutationObserver'));
    assert.ok(collectorSrc.includes('jobKw && pageKw && pageKw === jobKw'), 'Auto-resume must enforce strict (marketplace, normalizedKeyword) match');
    assert.ok(overlaySrc.includes("data-action=\"${isCollecting ? 'stop-collect' : 'load-more-200'}\""));
    assert.ok(overlaySrc.includes('klik untuk berhenti'));
    assert.ok(overlaySrc.includes('sameSearch && activeBusy'), 'SPA observer must not reset overlay during active pagination for same keyword');
});

test('v1.6.0 Track 3 Runtime Analytics: OOS Sniper, Local Store Mirroring & Pareto 80/20 Health Score', () => {
    const ma = loadMarketAnalyticsRuntime();

    const shopeeShop = {
        id: 'shopee::hijab-official-bandung',
        marketplace: 'shopee',
        shopSlug: 'hijab-official-bandung',
        shopName: 'Hijab Official Bandung',
        shopUrl: 'https://shopee.co.id/hijab-official-bandung',
        rating: 4.9,
        totalActiveProducts: 64,
        outOfStockCount: 2,
        topProducts: [
            {
                id: 'sku1',
                url: 'https://shopee.co.id/a-i.1.1',
                marketplace: 'shopee',
                title: 'Hijab Voal Premium Laser Cut 115x115',
                price: 30000,
                soldCount: 8000,
                monthlySoldEst: 700,
                monthlyRevenueEst: 21_000_000,
                isOutOfStock: false
            },
            {
                id: 'sku2',
                url: 'https://shopee.co.id/b-i.1.2',
                marketplace: 'shopee',
                title: 'Pashmina Silk Crinkle Mocha Edition',
                price: 50000,
                soldCount: 2500,
                monthlySoldEst: 300,
                monthlyRevenueEst: 15_000_000,
                isOutOfStock: true
            },
            {
                id: 'sku3',
                url: 'https://shopee.co.id/c-i.1.3',
                marketplace: 'shopee',
                title: 'Bergo Sport Jersey Instant M',
                price: 25000,
                soldCount: 1000,
                monthlySoldEst: 120,
                monthlyRevenueEst: 3_000_000,
                isOutOfStock: true
            },
            {
                id: 'sku4',
                url: 'https://shopee.co.id/d-i.1.4',
                marketplace: 'shopee',
                title: 'Inner Ciput Rajut 4 Warna',
                price: 20000,
                soldCount: 100,
                monthlySoldEst: 20,
                monthlyRevenueEst: 400_000,
                isOutOfStock: false
            }
        ],
        lowStarComplaints: []
    };

    const tkpShop = {
        id: 'tokopedia::hijabofficialbandung',
        marketplace: 'tokopedia',
        shopSlug: 'hijabofficialbandung',
        shopName: 'Hijab Official Bandung',
        shopUrl: 'https://www.tokopedia.com/hijabofficialbandung/product',
        topProducts: [
            {
                title: 'Hijab Voal Premium Laser Cut 115x115',
                price: 36000,
                soldCount: 500,
                url: 'https://www.tokopedia.com/hijabofficialbandung/hijab-voal'
            }
        ]
    };

    const oos = ma.extractOutOfStockOpportunities(shopeeShop, 30);
    assert.equal(oos.length, 2, 'Must extract 2 high-demand OOS SKUs');
    assert.equal(oos[0].title, 'Pashmina Silk Crinkle Mocha Edition');
    assert.equal(oos[0].estLostMonthlyRevenueIdr, 15_000_000);
    assert.ok(oos[0].opportunityScore >= 50);

    const mirrors = ma.matchLocalCrossPlatformStores(shopeeShop, [shopeeShop, tkpShop]);
    assert.equal(mirrors.length, 4);
    const tkpMatch = mirrors.find((m) => m.marketplace === 'tokopedia');
    const lazadaMatch = mirrors.find((m) => m.marketplace === 'lazada');
    assert.equal(tkpMatch.matched, true);
    assert.ok(tkpMatch.priceDiffPct > 0, 'Tokopedia avgPrice 36000 vs Shopee 31250 -> positive diff%');
    assert.ok(tkpMatch.catalogGaps.length >= 1, 'Must detect Pashmina/Bergo gap missing on Tokopedia');
    assert.equal(lazadaMatch.matched, false);

    const paretoHigh = ma.analyzeStoreParetoAndHealth(shopeeShop);
    assert.ok(paretoHigh.paretoTop3Pct > 75);
    assert.equal(paretoHigh.paretoFlag, 'HIGH_DEPENDENCY');
    assert.equal(paretoHigh.outOfStockCount, 2);
    assert.ok(paretoHigh.healthScore >= 15 && paretoHigh.healthScore <= 99);

    const balancedShop = {
        rating: 4.9,
        totalActiveProducts: 30,
        outOfStockCount: 0,
        lowStarComplaints: [],
        topProducts: Array.from({ length: 10 }, (_, idx) => ({
            title: `Balanced SKU ${idx}`,
            price: 30000,
            monthlySoldEst: 50,
            monthlyRevenueEst: 1_500_000,
            soldCount: 200,
            isOutOfStock: false
        }))
    };
    const paretoBalanced = ma.analyzeStoreParetoAndHealth(balancedShop);
    assert.equal(paretoBalanced.paretoTop3Pct, 30);
    assert.equal(paretoBalanced.paretoFlag, 'BALANCED');
});

test('v1.6.0 Web Contracts & Governance Invariants: store-mirror API, /riset-toko UI, 14 SPEC headings & UMD-Lite hygiene', () => {
    const routeSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/api/ai/store-mirror/route.ts'), 'utf8');
    const uiSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/riset-toko/page.tsx'), 'utf8');
    const specSrc = fs.readFileSync(path.join(ROOT, 'SPEC.md'), 'utf8');

    assert.ok(routeSrc.includes('searchExaCrossMarket'));
    assert.ok(routeSrc.includes('callGeminiJson'));
    assert.ok(routeSrc.includes('callGroqJson'));
    assert.ok(routeSrc.includes("deterministic"));
    assert.equal(/AIza|gsk_|exa-/i.test(routeSrc), false, 'Zero hardcoded API keys');

    assert.ok(uiSrc.includes('Audit Pareto 80/20'));
    assert.ok(uiSrc.includes('Out-of-Stock Opportunity Sniper'));
    assert.ok(uiSrc.includes('Cross-Platform Store Mirroring'));
    assert.ok(uiSrc.includes('Sertakan produk habis'));
    assert.ok(uiSrc.includes('/api/ai/store-mirror'));
    assert.ok(uiSrc.includes('/api/ai/arbitrage-finder'));
    assert.equal(/\u2014/.test(uiSrc), false, 'Zero em-dash in /riset-toko UI');

    const h2Count = (specSrc.match(/^## /gm) || []).length;
    assert.equal(h2Count, 14, `SPEC.md must preserve 14 level-2 headings, got ${h2Count}`);

    const extFiles = [
        'extension/shared/pdp-url-classifier.js',
        'extension/shared/shop-research-store.js',
        'extension/content/shop-research-bar.js',
        'extension/content/srp-collector.js',
        'extension/content/srp-inpage-overlay.js'
    ];
    for (const rel of extFiles) {
        const s = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(/^\s*(import|export)\s+/m.test(s), false, `${rel} must use UMD-Lite without ESM import/export`);
        assert.equal(/\b(seamless|powerful|ultimate|god-level|overpower)\b/i.test(s), false, `${rel} must contain zero buzzwords`);
    }
    const barSrc = fs.readFileSync(path.join(ROOT, 'extension/content/shop-research-bar.js'), 'utf8');
    const ovSrc = fs.readFileSync(path.join(ROOT, 'extension/content/srp-inpage-overlay.js'), 'utf8');
    assert.equal(/\bon(?:click|change|input|mouseover)\s*=/i.test(barSrc), false, 'Zero inline handlers in shop-research-bar');
    assert.equal(/\bon(?:click|change|input|mouseover)\s*=/i.test(ovSrc), false, 'Zero inline handlers in srp-inpage-overlay');
});
