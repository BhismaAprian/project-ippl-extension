const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const SrpNetworkObserver = require(path.join(ROOT, 'extension/content/srp-network-observer.js'));
const SrpCollector = require(path.join(ROOT, 'extension/content/srp-collector.js'));
const KeywordResearchStore = require(path.join(ROOT, 'extension/shared/keyword-research-store.js'));

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function loadMarketAnalyticsAgeFn() {
    const src = readRel('web/src/lib/market-analytics.ts');
    const match = src.match(/export function estimateAgeMonths[\s\S]*?\n\}/);
    assert.ok(match, 'estimateAgeMonths harus ada di market-analytics.ts');
    const ts = require(path.join(ROOT, 'web/node_modules/typescript'));
    const js = ts.transpileModule(match[0].replace('export ', ''), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
    }).outputText;
    const ctx = {};
    vm.runInNewContext(`${js}; this.estimateAgeMonths = estimateAgeMonths;`, ctx);
    return ctx.estimateAgeMonths;
}

test('v1.20 Passive SRP Network Observer: extracts exact Shopee sold/historical_sold/ctime & eliminates identical 455', () => {
    const nowMs = Date.parse('2026-12-14T06:00:00Z');
    const secPerMonth = 30 * 86400;

    // 3 produk yang di DOM Shopee semuanya tampil "10RB+ terjual", tapi punya data aktual berbeda
    const shopeeApiPayload = {
        items: [
            {
                item_basic: {
                    shopid: 101,
                    itemid: 1001,
                    sold: 1850,
                    historical_sold: 42300,
                    ctime: Math.floor(nowMs / 1000 - 14.5 * secPerMonth),
                    cmt_count: 12450,
                    liked_count: 8900,
                    shop_name: 'Hijab Official A',
                    shop_location: 'Jakarta Selatan',
                    shopee_verified: true,
                    item_rating: { rating_star: 4.92 }
                }
            },
            {
                item_basic: {
                    shopid: 202,
                    itemid: 2002,
                    sold: 620,
                    historical_sold: 15200,
                    ctime: Math.floor(nowMs / 1000 - 28.0 * secPerMonth),
                    cmt_count: 4100,
                    liked_count: 2300,
                    shop_name: 'Ciput Store B',
                    shop_location: 'Bandung',
                    is_official_shop: true
                }
            },
            {
                item_basic: {
                    shopid: 303,
                    itemid: 3003,
                    sold: 3400,
                    historical_sold: 91000,
                    ctime: Math.floor(nowMs / 1000 - 2.3 * secPerMonth),
                    cmt_count: 24500,
                    liked_count: 19000,
                    shop_name: 'Grosir Rajut C'
                }
            }
        ]
    };

    const parsed = SrpNetworkObserver.extractShopeeItemsFromJson(shopeeApiPayload);
    assert.equal(parsed.length, 3);
    assert.equal(parsed[0].itemKey, '101.1001');
    assert.equal(parsed[0].monthlySoldExact, 1850);
    assert.equal(parsed[0].historicalSoldExact, 42300);

    const merged = parsed.map((meta, idx) => {
        const domCard = {
            url: `https://shopee.co.id/Ciput-Rajut-${idx}-i.${meta.shopId}.${meta.itemId}`,
            title: `Ciput Rajut ${idx}`,
            price: 25000,
            sold: 10000,
            soldText: '10RB+ terjual',
            soldRounded: true,
            marketplace: 'shopee'
        };
        const enriched = SrpCollector.mergeExactMetricsIntoCard(domCard, meta, nowMs);
        return KeywordResearchStore.normalizeItem(enriched, 'shopee', nowMs);
    });

    // Tidak boleh ada lagi 455 kembar! Ketiganya wajib punya angka bulanan & umur aktual berbeda
    assert.deepEqual(
        merged.map((m) => m.monthlySoldEst),
        [1850, 620, 3400]
    );
    assert.deepEqual(
        merged.map((m) => m.soldCount),
        [42300, 15200, 91000]
    );
    assert.equal(merged[0].listingAgeMonths, 14.5);
    assert.equal(merged[1].listingAgeMonths, 28);
    assert.equal(merged[2].listingAgeMonths, 2.3);
    assert.equal(merged[0].soldDataSource, 'exact_json');
    assert.equal(merged[0].ageDataSource, 'exact_ctime');
    assert.equal(merged[0].soldRounded, false);
    assert.equal(merged[0].shopName, 'Hijab Official A');
    assert.equal(merged[0].reviewCount, 12450);
});

test('v1.20 DOM fallback preserves soldRounded & unified age tiers match between extension and web', () => {
    const domOnly = SrpCollector.mergeExactMetricsIntoCard(
        {
            url: 'https://shopee.co.id/Produk-DOM-i.11.22',
            title: 'Produk DOM Only',
            price: 39000,
            sold: 10000,
            soldText: '10RB+ terjual',
            marketplace: 'shopee'
        },
        null
    );
    const normalized = KeywordResearchStore.normalizeItem(domOnly, 'shopee');
    assert.equal(normalized.soldDataSource, 'dom_estimated');
    assert.equal(normalized.ageDataSource, 'estimated_tier');
    assert.equal(normalized.soldRounded, true);
    assert.equal(normalized.soldText, '10RB+ terjual');

    const webEstimateAge = loadMarketAnalyticsAgeFn();
    for (const soldSample of [0, 5, 25, 60, 150, 400, 900, 2000, 4500, 10000, 50000]) {
        const extAge = KeywordResearchStore.estimateListingAgeMonths({ soldCount: soldSample });
        const webAge = webEstimateAge({ soldCount: soldSample });
        assert.equal(extAge, webAge, `Tier umur harus identik antara ekstensi & web untuk soldCount=${soldSample}`);
    }
});

test('v1.20 Manifest MAIN world registration, ADR-08 compliance & UI transparency', () => {
    const manifest = JSON.parse(readRel('extension/manifest.json'));
    assert.deepEqual(manifest.permissions, ['activeTab', 'tabs', 'storage', 'scripting', 'sidePanel', 'alarms']);

    const observerEntry = manifest.content_scripts.find(
        (cs) => Array.isArray(cs.js) && cs.js.includes('content/srp-network-observer.js')
    );
    assert.ok(observerEntry, 'srp-network-observer.js wajib terdaftar di manifest.json');
    assert.equal(observerEntry.world, 'MAIN');
    assert.equal(observerEntry.run_at, 'document_start');

    const observerSrc = readRel('extension/content/srp-network-observer.js');
    assert.equal(observerSrc.includes('localhost'), false, 'Zero localhost literal');
    assert.ok(observerSrc.includes('resp.clone().json()'), 'Observer wajib pasif read-only via clone()');

    const workspaceSrc = readRel('web/src/components/MarketResearchWorkspace.tsx');
    assert.ok(workspaceSrc.includes('isLowerBoundDomSold'));
    assert.ok(workspaceSrc.includes('Data Aktual 30 Hari'));
    assert.equal(workspaceSrc.includes('\u2014'), false, 'Zero em-dash di MarketResearchWorkspace.tsx');

    const overlaySrc = readRel('extension/content/srp-inpage-overlay.js');
    assert.ok(overlaySrc.includes('soldDataSource'));
    assert.equal(overlaySrc.includes('\u2014'), false, 'Zero em-dash di srp-inpage-overlay.js');
});
