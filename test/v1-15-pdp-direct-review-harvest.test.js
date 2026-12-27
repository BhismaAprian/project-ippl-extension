const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SellerProjectStore = require(path.join(ROOT, 'extension/shared/seller-project-store.js'));
const SW = require(path.join(ROOT, 'extension/background/service-worker.js'));

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function createMemoryStorage(initial = {}) {
    const store = { ...initial };
    return {
        _store: store,
        async get(keys) {
            if (Array.isArray(keys)) {
                const out = {};
                for (const k of keys) out[k] = store[k];
                return out;
            }
            return { ...store };
        },
        async set(patch) {
            Object.assign(store, patch);
        },
        async remove(keys) {
            for (const k of Array.isArray(keys) ? keys : [keys]) {
                delete store[k];
            }
        }
    };
}

test('CR-20261214-pdp-direct-review-harvest T20.1: SPEC.md keeps exact 14 headings, includes FR-56 + ADR-36, and CR exists', () => {
    const spec = readRel('SPEC.md');
    const h2Count = (spec.match(/^## /gm) || []).length;
    assert.equal(h2Count, 14, 'SPEC.md must keep exactly 14 level-2 headings');
    assert.ok(spec.includes('FR-56'));
    assert.ok(spec.includes('ADR-36'));
    assert.ok(fs.existsSync(path.join(ROOT, 'docs/changes/CR-20261214-pdp-direct-review-harvest.md')));
});

test('CR-20261214-pdp-direct-review-harvest T20.2: extractCanonicalProductKey matches Shopee -i.12345.67890?sp_atk=abc with /product/12345/67890', () => {
    const keySlug = SellerProjectStore.extractCanonicalProductKey(
        'https://shopee.co.id/Produk-Keren-i.12345.67890?sp_atk=abc&xptdk=xyz#hash',
        'shopee'
    );
    const keyProd = SellerProjectStore.extractCanonicalProductKey(
        'https://shopee.co.id/product/12345/67890?xptdk=999',
        'shopee'
    );
    assert.equal(keySlug, 'shopee:12345.67890');
    assert.equal(keyProd, 'shopee:12345.67890');
    assert.equal(keySlug, keyProd);

    const tk1 = SellerProjectStore.extractCanonicalProductKey('http://www.TOKOPEDIA.com/tokoA/baju-kerja/?extParam=123#top');
    const tk2 = SellerProjectStore.extractCanonicalProductKey('https://www.tokopedia.com/tokoA/baju-kerja');
    assert.equal(tk1, tk2);
});

test('CR-20261214-pdp-direct-review-harvest T20.2: attachHarvestedReviewsToProject binds reviews to SKU across URL formats & marks harvested', async () => {
    const storage = createMemoryStorage({
        si_seller_projects_v1: {
            activeProjectId: 'proj_jaket',
            projects: [{
                id: 'proj_jaket',
                name: 'Jaket Kerja',
                products: [{
                    id: 'https://shopee.co.id/Jaket-Pria-Waterproof-i.12345.67890',
                    url: 'https://shopee.co.id/Jaket-Pria-Waterproof-i.12345.67890',
                    marketplace: 'shopee',
                    title: 'Jaket Pria Waterproof',
                    price: 149000,
                    reviewHarvestStatus: 'pending',
                    lowStarReviews: [],
                    positiveReviews: []
                }]
            }]
        }
    });

    const res = await SellerProjectStore.attachHarvestedReviewsToProject(
        {
            projectId: 'proj_jaket',
            productId: '',
            url: 'https://shopee.co.id/product/12345/67890?sp_atk=xyz',
            title: 'Jaket Pria Waterproof',
            marketplace: 'shopee',
            lowStarReviews: [{ text: 'Resleting saku agak seret', starRating: 2, variant: 'Hitam XL' }],
            positiveReviews: [{ text: 'Bahan tebal dan anti angin', starRating: 5, variant: 'Navy L' }],
            ratingDistribution: { '1': 0, '2': 1, '3': 0, '4': 0, '5': 1 }
        },
        { storage }
    );

    assert.equal(res.ok, true);
    assert.equal(res.matchedCount, 1);
    assert.equal(res.canonicalKey, 'shopee:12345.67890');
    const sku = storage._store.si_seller_projects_v1.projects[0].products[0];
    assert.equal(sku.reviewHarvestStatus, 'harvested');
    assert.ok(sku.reviewHarvestedAt);
    assert.equal(sku.lowStarReviews.length, 1);
    assert.equal(sku.positiveReviews.length, 1);
    assert.equal(sku.ratingDistribution['2'], 1);
});

test('CR-20261214-pdp-direct-review-harvest T20.3: Service Worker OPEN_PDP_AND_HARVEST_REVIEWS, SYNC_HARVESTED_PDP_REVIEWS & FOCUS_OR_OPEN_DASHBOARD_RISET_PRODUK', async () => {
    const storage = createMemoryStorage({
        si_seller_projects_v1: {
            activeProjectId: 'proj_1',
            projects: [{
                id: 'proj_1',
                name: 'Folder Utama',
                products: [{
                    id: 'https://shopee.co.id/Tas-i.111.222',
                    url: 'https://shopee.co.id/Tas-i.111.222',
                    marketplace: 'shopee',
                    title: 'Tas Kanvas',
                    price: 99000,
                    reviewHarvestStatus: 'pending',
                    lowStarReviews: []
                }]
            }]
        }
    });

    // 1. openPdpAndHarvestReviews stores intent & opens active non-ephemeral tab with hash
    let openedTabOpts = null;
    const openRes = await SW.openPdpAndHarvestReviews(
        {
            projectId: 'proj_1',
            productId: 'https://shopee.co.id/Tas-i.111.222',
            url: 'https://shopee.co.id/Tas-i.111.222?sp_atk=1',
            title: 'Tas Kanvas',
            marketplace: 'shopee',
            dashboardOrigin: 'https://app.example.com'
        },
        {
            storage,
            tabsApi: {
                async create(opts) {
                    openedTabOpts = opts;
                    return { id: 321 };
                }
            }
        }
    );
    assert.equal(openRes.ok, true);
    assert.equal(openedTabOpts.active, true);
    assert.ok(openedTabOpts.url.includes('#si_harvest_review=1'));
    assert.equal(storage._store[SW.PENDING_PDP_HARVEST_STORAGE_KEY].canonicalKey, 'shopee:111.222');

    // 2. syncHarvestedPdpReviews binds to project & syncs dual-layer to SupabaseCloudClient
    let reviewUpserted = false;
    let projectUpserted = false;
    const syncRes = await SW.syncHarvestedPdpReviews(
        {
            projectId: 'proj_1',
            url: 'https://shopee.co.id/product/111/222',
            title: 'Tas Kanvas',
            marketplace: 'shopee',
            reviews: [
                { rating: 2, comment: 'Tali kurang panjang untuk badan tinggi', variant: 'Hitam' },
                { rating: 5, comment: 'Jahitan rapi dan kain kanvas tebal', variant: 'Coklat' }
            ]
        },
        {
            storage,
            cloudClient: {
                async upsertReviewIntelligence() {
                    reviewUpserted = true;
                    return { ok: true };
                },
                async upsertSellerProject() {
                    projectUpserted = true;
                    return { ok: true };
                }
            }
        }
    );
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.capturedCount, 2);
    assert.equal(syncRes.matchedProjects, 1);
    assert.equal(reviewUpserted, true);
    assert.equal(projectUpserted, true);
    assert.equal(storage._store[SW.PENDING_PDP_HARVEST_STORAGE_KEY].status, 'done');

    // 3. focusOrOpenDashboardRisetProduk focuses existing /riset-produk tab instead of duplicating
    const focusCalls = [];
    const focusRes = await SW.focusOrOpenDashboardRisetProduk(
        { dashboardOrigin: 'https://app.example.com' },
        {
            storage,
            tabsApi: {
                async query() {
                    return [
                        { id: 10, windowId: 1, url: 'https://shopee.co.id/product/111/222' },
                        { id: 20, windowId: 2, url: 'https://app.example.com/riset-produk' }
                    ];
                },
                async update(id, opts) { focusCalls.push(`tab:${id}:active=${opts.active}`); }
            },
            windowsApi: {
                async update(wid, opts) { focusCalls.push(`win:${wid}:focused=${opts.focused}`); }
            }
        }
    );
    assert.equal(focusRes.ok, true);
    assert.equal(focusRes.focusedExisting, true);
    assert.deepEqual(focusCalls, ['tab:20:active=true', 'win:2:focused=true']);
});

test('CR-20261214-pdp-direct-review-harvest T20.4-T20.6: Contracts, Direct Harvest UI buttons, Focus Sync & Zero Inline Handlers', () => {
    const swSrc = readRel('extension/background/service-worker.js');
    assert.ok(swSrc.includes("request?.action === 'OPEN_PDP_AND_HARVEST_REVIEWS'"));
    assert.ok(swSrc.includes("request?.action === 'SYNC_HARVESTED_PDP_REVIEWS'"));
    assert.ok(swSrc.includes("request?.action === 'FOCUS_OR_OPEN_DASHBOARD_RISET_PRODUK'"));

    const bridgeSrc = readRel('web/src/lib/extension-bridge.ts');
    assert.ok(bridgeSrc.includes('export async function openMarketplaceToHarvestReviews('));
    assert.ok(bridgeSrc.includes('OPEN_PDP_AND_HARVEST_REVIEWS'));
    assert.ok(bridgeSrc.includes('si_harvest_review'));

    const ctxSrc = readRel('web/src/components/WorkspaceContext.tsx');
    assert.ok(ctxSrc.includes('openProductMarketplaceToHarvest'));
    assert.ok(ctxSrc.includes("window.addEventListener('focus'"));
    assert.ok(ctxSrc.includes("document.addEventListener('visibilitychange'"));

    const rpSrc = readRel('web/src/app/riset-produk/page.tsx');
    assert.ok(rpSrc.includes('Ke Marketplace & Ambil Ulasan'));
    assert.ok(rpSrc.includes('Perbarui Ulasan di Marketplace'));

    const detailPageSrc = readRel('web/src/app/riset-produk/detail/page.tsx');
    assert.ok(detailPageSrc.includes('ProductDetailWorkspace'));
    const detailSrc = readRel('web/src/components/ProductDetailWorkspace.tsx');
    assert.ok(detailSrc.includes('Ke Marketplace & Ambil Ulasan'));
    assert.ok(detailSrc.includes('Perbarui Ulasan di Marketplace'));

    const pdpBarSrc = readRel('extension/content/pdp-action-bar.js');
    assert.ok(pdpBarSrc.includes('Panen Ulasan Sekarang'));
    assert.ok(pdpBarSrc.includes('Kembali ke Riset Produk'));
    assert.ok(pdpBarSrc.includes('SYNC_HARVESTED_PDP_REVIEWS'));
    assert.ok(pdpBarSrc.includes('FOCUS_OR_OPEN_DASHBOARD_RISET_PRODUK'));
    assert.equal(/\bon(?:click|change|input|submit)\s*=/i.test(pdpBarSrc), false, 'Zero inline event handlers allowed in pdp-action-bar.js');

    for (const rel of [
        'extension/shared/seller-project-store.js',
        'extension/content/pdp-action-bar.js',
        'web/src/app/riset-produk/page.tsx',
        'web/src/app/riset-produk/detail/page.tsx'
    ]) {
        const src = readRel(rel);
        assert.equal(src.includes('\u2014'), false, `Zero em-dash allowed in ${rel}`);
        assert.equal(src.includes('ledger-focus-card'), false, `Zero full-orange card allowed in ${rel}`);
    }
});
