'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const KeywordResearchStore = require('../extension/shared/keyword-research-store.js');
const SrpCollector = require('../extension/content/srp-collector.js');

function createMockStorage() {
    const store = {};
    return {
        get: async (keys) => {
            const out = {};
            (Array.isArray(keys) ? keys : [keys]).forEach((k) => {
                if (k in store) out[k] = store[k];
            });
            return out;
        },
        set: async (obj) => { Object.assign(store, obj); }
    };
}

test('v1.2.0 KeywordResearchStore: upsert, summary 4 metrik, getRecent, reset & delete', async () => {
    const storage = createMockStorage();
    const s1 = await KeywordResearchStore.upsertKeywordBatch({
        marketplace: 'shopee',
        keyword: 'hijab voal',
        items: [
            { url: 'https://shopee.co.id/a-i.1.1', title: 'Hijab Voal A', price: 45000, rating: 4.8, isOfficial: true },
            { url: 'https://shopee.co.id/b-i.1.2', title: 'Hijab Voal B', price: 135000, rating: 5.0, isOfficial: false },
            { url: 'https://shopee.co.id/c-i.1.3', title: 'Hijab Voal C', price: 320000, rating: 4.6, isOfficial: true }
        ]
    }, { storage, nowMs: 1700000000000 });

    assert.equal(s1.id, 'shopee::hijab voal');
    assert.equal(s1.summary.totalProducts, 3);
    assert.equal(s1.summary.minPrice, 45000);
    assert.equal(s1.summary.maxPrice, 320000);
    assert.equal(s1.summary.medianPrice, 135000);
    assert.equal(s1.summary.officialCount, 2);
    assert.equal(s1.summary.officialRatioPct, 67);
    assert.equal(s1.summary.avgRating, 4.8);

    const recent = await KeywordResearchStore.getRecentKeywords(12, { storage });
    assert.equal(recent.length, 1);

    const loaded = await KeywordResearchStore.getKeywordSession('shopee::hijab voal', { storage });
    assert.equal(loaded.items.length, 3);

    const reset = await KeywordResearchStore.resetKeywordSession('shopee::hijab voal', { storage });
    assert.equal(reset.items.length, 0);
    assert.equal(reset.summary.totalProducts, 0);

    const deleted = await KeywordResearchStore.deleteKeywordSession('shopee::hijab voal', { storage });
    assert.equal(deleted, true);
    assert.equal((await KeywordResearchStore.getRecentKeywords(12, { storage })).length, 0);
});

test('v1.2.0 SrpCollector: batch 40, maks 240, paused_rate_limit backoff & BLOCKED pada CAPTCHA', async () => {
    assert.equal(SrpCollector.DEFAULT_BATCH_SIZE, 40);
    assert.equal(SrpCollector.MAX_SESSION_ITEMS, 240);

    const kw = SrpCollector.extractNaturalKeyword(null, 'https://shopee.co.id/search?keyword=hijab%20voal');
    assert.equal(kw, 'hijab voal');

    const blockedDoc = {
        querySelector: (sel) => sel.includes('captcha') ? {} : null,
        querySelectorAll: () => [],
        body: { innerText: '' }
    };
    const blockedRes = await SrpCollector.collectProgressive({
        doc: blockedDoc,
        url: 'https://shopee.co.id/search?keyword=hijab%20voal',
        marketplace: 'shopee',
        disableScroll: true
    });
    assert.equal(blockedRes.status, 'blocked');
});

test('v1.2.0 Side Panel HTML & CSS: 0 inline handler, Keyword terakhir (N), 14px base', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'extension/sidepanel/sidepanel.html'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, '..', 'extension/sidepanel/sidepanel.css'), 'utf8');

    assert.equal(/\son(?:click|input|change|submit)\s*=/i.test(html), false, 'Tidak boleh ada inline event handler');
    assert.ok(html.includes('id="backToSrpBtn"'));
    assert.ok(html.includes('id="srpHistoryTitle"'));
    assert.ok(html.includes('keyword-research-store.js'));
    assert.ok(css.includes('font-size: 14px;'));
    assert.ok(css.includes('.srp-history-confirm'));
    assert.ok(html.includes('id="srpCollect200Btn"'));
    assert.ok(html.includes('id="srpMarketOpportunityCard"'));
    assert.ok(html.includes('id="srpChartsCard"'));
});

test('v1.2.0 parseSrpPriceRange, Market Opportunity Score & Dual Bucketing', async () => {
    const p1 = SrpCollector.parseSrpPriceRange('Diskon 50%\nRp12.000 - Rp4.250.000\nGratis Ongkir');
    assert.equal(p1.priceMin, 12000);
    assert.equal(p1.priceMax, 4250000);
    assert.equal(p1.hasPriceRange, true);
    assert.equal(p1.price, 4250000); // Rasio >= 5 -> kalibrasi ke unit utama

    const p2 = SrpCollector.parseSrpPriceRange('Voucher Rp50.000\nRp285.000\nCicilan Rp25.000/bln');
    assert.equal(p2.price, 285000);
    assert.equal(p2.hasPriceRange, false);

    const sampleItems = [
        { url: 'https://shopee.co.id/1-i.1.1', title: 'P1', price: 150000, soldCount: 500, shopName: 'ShopA', isOfficial: true },
        { url: 'https://shopee.co.id/2-i.1.2', title: 'P2', price: 250000, soldCount: 30, shopName: 'ShopB', isOfficial: false },
        { url: 'https://shopee.co.id/3-i.1.3', title: 'P3', price: 350000, soldCount: 1200, shopName: 'ShopC', isOfficial: true }
    ];
    const opp = KeywordResearchStore.computeMarketOpportunity(sampleItems);
    assert.ok(opp.score >= 0 && opp.score <= 100);
    assert.equal(opp.subCards.length, 4);
    assert.equal(opp.summary6.totalProducts, 3);
    assert.ok(opp.summary6.marketSizeEst30d > 0);

    const ageBuckets = KeywordResearchStore.buildListingAgeBuckets(sampleItems, 'competitor_count');
    assert.equal(ageBuckets.length, 8);
    const priceBuckets = KeywordResearchStore.buildPriceRangeBuckets(sampleItems, 'revenue_30d');
    assert.equal(priceBuckets.length, 8);

    // Uji saveSellerResearchSnapshot & getSellerResearchSnapshot (si_seller_keyword_research_v1)
    const storage = createMockStorage();
    const saved = await KeywordResearchStore.saveSellerResearchSnapshot({
        id: 'shopee::hijab voal',
        keyword: 'hijab voal',
        marketplace: 'shopee',
        items: sampleItems,
        opportunityScore: opp,
        marketSummary: opp.summary6,
        ageBuckets,
        priceBuckets,
        exaCrossMarket: [],
        geminiInsight: null
    }, { storage });
    assert.equal(saved, true);
    const loadedSnap = await KeywordResearchStore.getSellerResearchSnapshot('shopee::hijab voal', { storage });
    assert.equal(loadedSnap.opportunityScore.score, opp.score);
    assert.equal(loadedSnap.items.length, 3);
});

test('v1.2.0 Auto-Pagination lintas halaman (Page 1 -> Page 2 -> Page 3) mengumpulkan item unik tanpa reset', async () => {
    let page = 1;
    const makeCardsForPage = (p) => Array.from({ length: 15 }, (_, idx) => {
        const id = (p - 1) * 15 + idx + 1;
        const href = `https://shopee.co.id/Hijab-Voal-Unit-${id}-i.100.${2000 + id}`;
        const anchor = {
            tagName: 'A',
            href,
            matches: (s) => s === 'a[href]',
            getAttribute: (a) => (a === 'href' ? href : (a === 'aria-label' ? `Product card: Hijab Voal Unit #${id}` : null))
        };
        return {
            innerText: `Hijab Voal Unit #${id}\nRp${(50000 + id * 1000).toLocaleString('id-ID')}\n4.9\n120 terjual`,
            textContent: `Hijab Voal Unit #${id}\nRp${(50000 + id * 1000).toLocaleString('id-ID')}\n4.9\n120 terjual`,
            matches: () => false,
            querySelector: (s) => (s && s.includes('a[') ? anchor : null),
            querySelectorAll: () => []
        };
    });

    const nextBtn = {
        disabled: false,
        getAttribute: () => null,
        classList: { contains: () => false },
        click: () => { page += 1; }
    };

    const mockDoc = {
        body: { innerText: 'menampilkan 1-15 dari 200 produk' },
        querySelector: (sel) => (sel.includes('shopee-icon-button--right') && page < 3 ? nextBtn : null),
        querySelectorAll: (sel) => (sel.includes('data-sqe="item"') ? makeCardsForPage(page) : [])
    };

    const res = await SrpCollector.collectProgressive({
        doc: mockDoc,
        url: 'https://shopee.co.id/search?keyword=hijab%20voal',
        marketplace: 'shopee',
        targetCount: 40,
        autoPaginate: true,
        disableScroll: true,
        scrollDelayMs: 5,
        pageDelayMs: 5,
        pageWaitMs: 600
    });

    assert.equal(res.status, 'completed');
    assert.equal(res.count, 40);
    assert.equal(res.currentPage, 3);
});

test('v1.2.0 T5.15: filterItemsByRange, sortAndFilterItems, toggleExcludedProduct, CSV 16 kolom & Prompt AI', async () => {
    const storage = createMockStorage();
    const items = [
        {
            url: 'https://shopee.co.id/Hijab-A-i.1.1',
            title: 'Hijab Voal "Premium", Motif A',
            shopName: 'Mall A',
            location: 'Kota Bandung',
            price: 120000,
            originalPrice: 180000,
            soldCount: 1200,
            rating: 4.9,
            reviewCount: 410,
            listingAgeMonths: 3,
            isOfficial: true,
            marketplace: 'shopee'
        },
        {
            url: 'https://shopee.co.id/Hijab-B-i.1.2',
            title: 'Hijab Voal Harian B',
            shopName: 'Toko B',
            location: 'Kab. Bekasi',
            price: 45000,
            originalPrice: 60000,
            soldCount: 80,
            rating: 4.3,
            reviewCount: 20,
            listingAgeMonths: 14,
            isOfficial: false,
            marketplace: 'shopee'
        },
        {
            url: 'https://shopee.co.id/Hijab-C-i.1.3',
            title: 'Hijab Voal Ultrafine C',
            shopName: 'Mall C',
            location: 'Jakarta Selatan',
            price: 350000,
            originalPrice: 400000,
            soldCount: 650,
            rating: 4.8,
            reviewCount: 190,
            listingAgeMonths: 2,
            isOfficial: true,
            marketplace: 'shopee'
        }
    ];

    const session = await KeywordResearchStore.upsertKeywordBatch({
        marketplace: 'shopee',
        keyword: 'hijab voal',
        pageUrl: 'https://shopee.co.id/search?keyword=hijab%20voal',
        items
    }, { storage });

    // Uji filter klik batang (age & price)
    const youngOnly = KeywordResearchStore.filterItemsByRange(session.items, { axis: 'age', min: 0, max: 6, label: '0-6 bln' });
    assert.equal(youngOnly.length, 2);
    const highPrice = KeywordResearchStore.filterItemsByRange(session.items, { axis: 'price', min: 100000, max: null, label: '>= 100rb' });
    assert.equal(highPrice.length, 2);

    // Uji sortAndFilterItems gabungan
    const cheapestRated = KeywordResearchStore.sortAndFilterItems(session.items, {
        sortBy: 'cheapest',
        filterBy: 'rating_gte_45',
        activeRangeFilter: { axis: 'age', min: 0, max: 6, label: '0-6 bln' }
    });
    assert.equal(cheapestRated.length, 2);
    assert.equal(cheapestRated[0].price, 120000);
    assert.equal(cheapestRated[1].price, 350000);

    // Uji toggleExcludedProduct (kecualikan 1 produk -> summary & opportunity dihitung ulang tanpa item tersebut)
    const oppBefore = KeywordResearchStore.computeMarketOpportunity(session.items, []);
    assert.equal(oppBefore.summary6.totalProducts, 3);
    assert.equal(oppBefore.excludedCount, 0);

    const exRes = await KeywordResearchStore.toggleExcludedProduct(session.id, items[2].url, { storage });
    assert.ok(exRes && exRes.id === session.id);
    assert.deepEqual(exRes.excludedIds, [items[2].url]);
    assert.equal(exRes.summary.totalProducts, 2);

    const oppAfter = KeywordResearchStore.computeMarketOpportunity(session.items, exRes.excludedIds);
    assert.equal(oppAfter.summary6.totalProducts, 2);
    assert.equal(oppAfter.excludedCount, 1);
    assert.ok(oppAfter.summary6.marketSizeEst30d < oppBefore.summary6.marketSizeEst30d);

    // Uji kembalikan pengecualian (toggle kedua kali)
    const restoreRes = await KeywordResearchStore.toggleExcludedProduct(session.id, items[2].url, { storage });
    assert.deepEqual(restoreRes.excludedIds, []);
    // Kecualikan lagi untuk verifikasi CSV mengabaikan item dikecualikan
    await KeywordResearchStore.toggleExcludedProduct(session.id, items[2].url, { storage });

    // Uji ekspor CSV 16 kolom + UTF-8 BOM + RFC 4180 escaping
    const loadedSess = await KeywordResearchStore.getKeywordSession(session.id, { storage });
    const csv = KeywordResearchStore.buildMarketCsv(loadedSess);
    assert.ok(csv.startsWith('\uFEFF'), 'CSV wajib berawalan UTF-8 BOM agar aman di Excel');
    const lines = csv.slice(1).split(/\r?\n/);
    const headerCols = lines[0].split(',');
    assert.equal(headerCols.length, 16);
    assert.deepEqual(headerCols, KeywordResearchStore.CSV_COLUMNS);
    // 1 header + 2 item aktif (1 dikecualikan)
    assert.equal(lines.length, 3);
    assert.ok(csv.includes('"Hijab Voal ""Premium"", Motif A"'), 'Koma dan tanda kutip ganda wajib di-escape sesuai RFC 4180');

    // Uji generator Prompt Analisis AI
    const prompt = KeywordResearchStore.buildAiMarketPrompt(loadedSess);
    assert.ok(prompt.includes('hijab voal'));
    assert.ok(prompt.includes('SKOR PELUANG PASAR'));
    assert.ok(prompt.includes('DISTRIBUSI UMUR LISTING'));
    assert.ok(prompt.includes('DISTRIBUSI RENTANG HARGA'));
    assert.ok(prompt.includes('PRODUK TERATAS'));
});

test('v1.2.0 T5.15: Kepatuhan srp-inpage-overlay.js, manifest.json (9 script) & Service Worker CORS-safe relay', async () => {
    const overlaySrc = fs.readFileSync(path.join(__dirname, '..', 'extension/content/srp-inpage-overlay.js'), 'utf8');
    const manifestJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'extension/manifest.json'), 'utf8'));

    assert.equal(/\son(?:click|input|change|submit)\s*=/i.test(overlaySrc), false, 'srp-inpage-overlay.js wajib 0 inline event handler');
    assert.ok(overlaySrc.includes("attachShadow({ mode: 'open' })"), 'Wajib menggunakan Shadow DOM mode open (NFR-09)');
    assert.ok(overlaySrc.includes('si-srp-market-host'));
    assert.ok(overlaySrc.includes('si-srp-floating-pill'));

    const srpEntry = manifestJson.content_scripts[1];
    assert.deepEqual(srpEntry.js, [
        'shared/pdp-url-classifier.js',
        'shared/keyword-research-store.js',
        'manifest/marketplace-manifest/shopee.js',
        'manifest/marketplace-manifest/tokopedia.js',
        'manifest/marketplace-manifest/lazada.js',
        'manifest/marketplace-manifest/blibli.js',
        'content/native-search-parser.js',
        'content/srp-collector.js',
        'content/srp-inpage-overlay.js'
    ]);

    // Uji Service Worker CORS-safe relay (testExaConnection & runExaGeminiMarketValidation)
    const sw = require('../extension/background/service-worker.js');
    const storage = createMockStorage();
    await storage.set({ exaKey: 'test-exa-key', geminiKey: '' });

    const mockFetch = async (url) => {
        if (String(url).includes('api.exa.ai')) {
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    results: [
                        { title: 'Hijab Voal Tokopedia Rp 85.000', url: 'https://www.tokopedia.com/toko/hijab-voal', text: 'Harga Rp 85.000 kualitas bagus' }
                    ]
                })
            };
        }
        return { ok: false, status: 404, json: async () => ({}) };
    };

    const ping = await sw.testExaConnection({ storage, fetchFn: mockFetch });
    assert.equal(ping.ok, true);
    assert.equal(ping.status, 200);

    const val = await sw.runExaGeminiMarketValidation({
        sessionId: 'shopee::hijab voal',
        keyword: 'hijab voal',
        marketplace: 'shopee',
        marketSummary: { medianPrice: 95000, minPrice: 45000 },
        buckets: { ageBuckets: [], priceBuckets: [] },
        items: [],
        excludedIds: []
    }, { storage, fetchFn: mockFetch });

    assert.equal(val.ok, true);
    assert.ok(val.exaResults.length >= 1);
    assert.equal(val.exaResults[0].price, 85000);
    assert.equal(val.geminiInsight.status, 'FALLBACK_LOCAL');

    const storedSeller = await storage.get(['si_seller_keyword_research_v1']);
    assert.ok(storedSeller.si_seller_keyword_research_v1['shopee::hijab voal']);
    assert.equal(storedSeller.si_seller_keyword_research_v1['shopee::hijab voal'].exaCrossMarket.length, 1);
});
