'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadExtensionVm(relFiles, extraGlobals = {}) {
    const storeData = {};
    const chromeMock = {
        storage: {
            local: {
                get: async (keys) => {
                    if (Array.isArray(keys)) {
                        const out = {};
                        for (const k of keys) out[k] = storeData[k];
                        return out;
                    }
                    if (typeof keys === 'string') return { [keys]: storeData[keys] };
                    return { ...storeData };
                },
                set: async (obj) => {
                    Object.assign(storeData, obj);
                }
            }
        },
        runtime: {
            id: 'test-ext-id-v14',
            getManifest: () => ({ version: '1.4.0' }),
            onMessage: { addListener: () => {} },
            onMessageExternal: { addListener: () => {} },
            sendMessage: () => {}
        },
        tabs: { create: async () => ({ id: 1 }) }
    };

    const ctx = vm.createContext({
        console,
        setTimeout,
        clearTimeout,
        Date,
        Math,
        JSON,
        URL,
        URLSearchParams,
        Set,
        Map,
        chrome: chromeMock,
        globalThis: null,
        window: null,
        ...extraGlobals
    });
    ctx.globalThis = ctx;
    ctx.window = ctx;

    for (const rel of relFiles) {
        const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        vm.runInContext(code, ctx, { filename: rel });
    }
    return { ctx, storeData, chromeMock };
}

test('v1.4.0 Snapshot Shopee (pencarian-shopee.html): memuat jangkar sort-bar & selector kartu SRP', () => {
    const htmlPath = path.join(ROOT, 'pencarian-shopee.html');
    assert.ok(fs.existsSync(htmlPath), 'Snapshot offline pencarian-shopee.html wajib ada');
    const html = fs.readFileSync(htmlPath, 'utf8');
    assert.ok(html.includes('shopee-sort-bar'), 'Snapshot Shopee harus memuat class shopee-sort-bar');
    assert.ok(html.includes('data-sqe="item"'), 'Snapshot Shopee harus memuat kartu data-sqe="item"');
    assert.ok(html.includes('promotion price'), 'Snapshot Shopee harus memuat span aria-label="promotion price"');

    const { ctx } = loadExtensionVm([
        'extension/manifest/marketplace-manifest/shopee.js',
        'extension/content/srp-collector.js'
    ]);
    const manifest = ctx.shopeeManifest;
    assert.ok(manifest.anchorSelector.includes('fieldset.shopee-sort-bar'));
    assert.ok(manifest.paginationNextSelector.includes('shopee-icon-button--right'));
    assert.ok(manifest.fields.image.rejectAltPatterns.includes('flag-label'));

    const parsed = ctx.SrpCollector.parseSrpPriceRange('Rp120.000 - Rp180.000');
    assert.equal(parsed.price, 120000);
    assert.equal(parsed.hasPriceRange, true);
    assert.equal(parsed.priceMax, 180000);
});

test('v1.4.0 Snapshot Tokopedia & PCRV4 Manifest: ekstrak kartu organik dan tolak iklan ta.tokopedia.com', () => {
    const tkpPath = path.join(ROOT, 'pencarian-tookped.html');
    assert.ok(fs.existsSync(tkpPath), 'Snapshot offline pencarian-tookped.html wajib ada');

    const { ctx } = loadExtensionVm([
        'extension/shared/pdp-url-classifier.js',
        'extension/manifest/marketplace-manifest/tokopedia.js',
        'extension/content/native-search-parser.js',
        'extension/content/srp-collector.js'
    ]);
    const manifest = ctx.tokopediaManifest;
    assert.ok(manifest.anchorSelector.includes('[data-testid="result-header-wrapper"]'));
    assert.ok(manifest.cardSelector.includes('a[data-theme="default"]'));
    assert.ok(manifest.rejectPattern.test('https://ta.tokopedia.com/promo/v1/clicks?x=1'));

    const organicEl = {
        getAttribute: (k) => (k === 'href' ? 'https://www.tokopedia.com/tokoku/botol-minum-1l' : null),
        href: 'https://www.tokopedia.com/tokoku/botol-minum-1l',
        innerText: 'Botol Minum Stainless 1L\nRp 89.000\n4.9 · 120 terjual',
        matches: (sel) => sel === 'a[href]',
        closest: () => null,
        querySelector: () => null
    };
    const adEl = {
        getAttribute: (k) => (k === 'href' ? 'https://ta.tokopedia.com/promo/v1/clicks?x=1' : null),
        href: 'https://ta.tokopedia.com/promo/v1/clicks?x=1',
        innerText: 'Botol Promo Iklan TopAds\nRp 89.000',
        matches: (sel) => sel === 'a[href]',
        closest: (sel) => (sel.includes('topadsCPMWrapper') ? {} : null),
        querySelector: () => null
    };
    const mockDoc = {
        querySelectorAll: (sel) => (sel.includes('data-theme') ? [organicEl, adEl] : [])
    };

    const validCards = ctx.NativeSearchParser.getValidCards(mockDoc, manifest);
    assert.equal(validCards.length, 1);
    assert.equal(validCards[0], organicEl);
});

test('v1.4.0 PdpUrlClassifier: klasifikasi SHOP, SRP, PDP Shopee & Tokopedia tanpa merusak classifyUrl()', () => {
    const { ctx } = loadExtensionVm(['extension/shared/pdp-url-classifier.js']);
    const cls = ctx.PdpUrlClassifier;

    const shopShopee = cls.classifyPageType('https://shopee.co.id/hijab.official.bandung');
    assert.equal(shopShopee.pageType, 'SHOP');
    assert.equal(shopShopee.marketplace, 'shopee');
    assert.equal(shopShopee.shopSlug, 'hijab.official.bandung');

    const shopTokped = cls.classifyPageType('https://www.tokopedia.com/urbanworkwear/etalase/jaket-pria');
    assert.equal(shopTokped.pageType, 'SHOP');
    assert.equal(shopTokped.marketplace, 'tokopedia');
    assert.equal(shopTokped.shopSlug, 'urbanworkwear');

    const srpShopee = cls.classifyPageType('https://shopee.co.id/search?keyword=botol%20minum');
    assert.equal(srpShopee.pageType, 'SRP');

    const pdpShopee = cls.classifyPageType('https://shopee.co.id/Botol-Minum-1L-i.101.2002');
    assert.equal(pdpShopee.pageType, 'PDP');
    assert.equal(cls.classifyUrl('https://shopee.co.id/Botol-Minum-1L-i.101.2002').isPdp, true);

    const pdpTokped = cls.classifyPageType('https://www.tokopedia.com/tokoku/botol-minum-stainless-1l');
    assert.equal(pdpTokped.pageType, 'PDP');
    assert.equal(cls.classifyUrl('https://www.tokopedia.com/tokoku/botol-minum-stainless-1l').isPdp, true);
});

test('v1.4.0 SellerProjectStore: CRUD folder project, dedup URL & export JSON', async () => {
    const { ctx } = loadExtensionVm(['extension/shared/seller-project-store.js']);
    const store = ctx.SellerProjectStore;

    const created = await store.createProject('Hijab Voal');
    assert.equal(created.id, 'proj_hijab_voal');

    const added = await store.addProductToProject(created.id, {
        url: 'https://shopee.co.id/Hijab-Voal-Premium-i.10.20?sp_atk=abc',
        title: 'Hijab Voal Premium Laser Cut',
        price: 35000,
        soldCount: 1200,
        rating: 4.9
    }, { sourceKeyword: 'hijab voal' });
    assert.equal(added.project.products.length, 1);
    assert.equal(added.product.url, 'https://shopee.co.id/Hijab-Voal-Premium-i.10.20');

    const updated = await store.updateProductMeta(created.id, added.product.url, {
        cogsEstimate: 16500,
        notes: 'Siapkan box kraft'
    });
    assert.equal(updated.products[0].cogsEstimate, 16500);
    assert.equal(updated.products[0].notes, 'Siapkan box kraft');

    const exported = JSON.parse(store.exportProjectJson(updated));
    assert.equal(exported.schema, 'si_seller_project_v1');
    assert.equal(exported.project.products.length, 1);

    const removed = await store.removeProductFromProject(created.id, added.product.url);
    assert.equal(removed.products.length, 0);
});

test('v1.4.0 ShopResearchStore: hitung omzet bulanan, distribusi pita harga & simpan snapshot toko', async () => {
    const { ctx } = loadExtensionVm(['extension/shared/shop-research-store.js']);
    const shopStore = ctx.ShopResearchStore;

    const snap = shopStore.computeShopAnalytics(
        { marketplace: 'tokopedia', shopSlug: 'urbanworkwear', shopName: 'Urban Workwear' },
        [
            { url: 'https://tokopedia.com/urbanworkwear/jaket-a', title: 'Jaket Kanvas Kerja', price: 185000, soldCount: 400, rating: 4.8 },
            { url: 'https://tokopedia.com/urbanworkwear/kemeja-b', title: 'Kemeja Flanel Harian', price: 95000, soldCount: 250, rating: 4.7 }
        ],
        [{ text: 'Ukuran agak sempit di lengan', starRating: 2, variant: 'L' }]
    );

    assert.equal(snap.id, 'tokopedia::urbanworkwear');
    assert.ok(snap.estMonthlyRevenueIdr > 0);
    assert.equal(snap.priceDistribution.length, 6);
    assert.ok(snap.categoryDistribution.length >= 1);

    await shopStore.upsertShopSnapshot(snap);
    const list = await shopStore.getAllShopSnapshots();
    assert.equal(list.length, 1);
    assert.equal(list[0].shopName, 'Urban Workwear');
});

test('v1.4.0 Service Worker Bridge, In-Page CSP Hygiene, Secrets Guard & Rute Web v1.4.0', () => {
    const swCode = fs.readFileSync(path.join(ROOT, 'extension/background/service-worker.js'), 'utf8');
    for (const action of [
        'GET_SELLER_PROJECTS',
        'UPSERT_SELLER_PROJECTS',
        'SAVE_PRODUCT_TO_PROJECT',
        'GET_ALL_SHOP_RESEARCH',
        'SAVE_SHOP_RESEARCH',
        'TRIGGER_PDP_DEEP_COMPARE'
    ]) {
        assert.ok(swCode.includes(action), `Service worker harus mendukung action ${action}`);
    }
    for (const route of ['riset-produk', 'riset-pasar', 'riset-toko', 'insight-ai', 'settings/api']) {
        assert.ok(swCode.includes(route), `Service worker router harus memetakan rute ${route}`);
    }

    for (const rel of [
        'extension/content/srp-inpage-overlay.js',
        'extension/content/pdp-action-bar.js',
        'extension/content/shop-research-bar.js'
    ]) {
        const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(/\son(?:click|input|change|submit)\s*=/i.test(src), false, `0 inline event handler di ${rel}`);
        assert.equal(src.includes('\u2014'), false, `0 em-dash di ${rel}`);
        assert.equal(/^\s*(import|export)\s/m.test(src), false, `UMD-Lite wajib bebas import/export di ${rel}`);
    }

    const requiredWebFiles = [
        'web/src/components/AppShell.tsx',
        'web/src/components/WorkspaceContext.tsx',
        'web/src/components/GlobalCopilotDrawer.tsx',
        'web/src/components/ProfitRoasModal.tsx',
        'web/src/components/MarketResearchWorkspace.tsx',
        'web/src/app/riset-produk/page.tsx',
        'web/src/app/riset-pasar/page.tsx',
        'web/src/app/riset-toko/page.tsx',
        'web/src/app/insight-ai/page.tsx',
        'web/src/app/settings/api/page.tsx',
        'web/src/app/api/ai/arbitrage-finder/route.ts',
        'web/src/app/api/settings/diagnostics/route.ts'
    ];
    for (const rel of requiredWebFiles) {
        assert.ok(fs.existsSync(path.join(ROOT, rel)), `Berkas web wajib tersedia: ${rel}`);
        const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(/NEXT_PUBLIC_(?:GEMINI|GROQ|EXA|MAGPIE|SUPABASE_SERVICE)/.test(content), false, `Dilarang NEXT_PUBLIC secret di ${rel}`);
        assert.equal(/\b(seamless|powerful|ultimate|god-level|overpower)\b/i.test(content), false, `Dilarang buzzword di ${rel}`);
    }
});
