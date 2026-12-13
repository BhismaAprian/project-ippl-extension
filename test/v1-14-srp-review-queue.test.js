const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const QueueMod = require(path.join(ROOT, 'extension/shared/review-harvest-queue.js'));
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
        }
    };
}

test('CR-20261214 T19.1: SPEC.md keeps exact 14 headings, includes FR-55 + ADR-35, and CR doc exists', () => {
    const spec = readRel('SPEC.md');
    const h2Count = (spec.match(/^## /gm) || []).length;
    assert.equal(h2Count, 14, 'SPEC.md must keep exactly 14 level-2 headings');
    assert.ok(spec.includes('FR-55'));
    assert.ok(spec.includes('ADR-35'));
    assert.ok(fs.existsSync(path.join(ROOT, 'docs/changes/CR-20261214-srp-review-queue.md')));
});

test('CR-20261214 T19.2: 24-hour cache skips fresh URLs (0 tab opened) and harvests stale URLs', async () => {
    const now = Date.parse('2026-12-14T02:00:00.000Z');
    const freshTs = new Date(now - 2 * 60 * 60 * 1000).toISOString(); // 2h ago
    const staleTs = new Date(now - 30 * 60 * 60 * 1000).toISOString(); // 30h ago

    const storage = createMemoryStorage({
        [QueueMod.CACHE_STORAGE_KEY]: {
            'https://shopee.co.id/produk-fresh-i.1.2': {
                url: 'https://shopee.co.id/produk-fresh-i.1.2',
                reviews: [{ rating: 2, comment: 'Jahitan agak lepas di bagian ujung', variant: 'Hitam' }],
                harvestedAt: freshTs
            },
            'https://shopee.co.id/produk-stale-i.1.3': {
                url: 'https://shopee.co.id/produk-stale-i.1.3',
                reviews: [{ rating: 1, comment: 'Komentar lama lebih dari 24 jam', variant: 'Putih' }],
                harvestedAt: staleTs
            }
        }
    });

    const openedTabs = [];
    const harvestedEvents = [];

    const controller = QueueMod.createReviewHarvestQueue({
        storage,
        nowMs: () => now,
        delayFn: async () => {},
        harvestViaTab: async (item) => {
            openedTabs.push(item.url);
            return {
                blocked: false,
                reviews: [{ rating: 2, comment: 'Ulasan baru hasil panen DOM', variant: 'Navy' }]
            };
        },
        onItemHarvested: async (ev) => {
            harvestedEvents.push(ev);
        }
    });

    const enq = await controller.enqueue({
        projectId: 'proj_test',
        items: [
            { id: '1', url: 'https://shopee.co.id/produk-fresh-i.1.2?sp_atk=abc', title: 'Produk Fresh', marketplace: 'shopee' },
            { id: '2', url: 'https://shopee.co.id/produk-stale-i.1.3', title: 'Produk Stale', marketplace: 'shopee' }
        ]
    });
    const finalStatus = await enq.loopPromise;

    assert.deepEqual(openedTabs, ['https://shopee.co.id/produk-stale-i.1.3'], 'Fresh URL must be served from 24h cache without opening a tab');
    assert.equal(finalStatus.status, 'completed');
    assert.equal(finalStatus.skippedCache, 1);
    assert.equal(finalStatus.succeeded, 2);
    assert.equal(harvestedEvents[0].fromCache, true);
    assert.equal(harvestedEvents[1].fromCache, false);
});

test('CR-20261214 T19.2: Sequential 1-tab execution with polite 1500-2500ms random delays', async () => {
    const storage = createMemoryStorage();
    let inFlight = 0;
    let maxInFlight = 0;
    const recordedDelays = [];

    const controller = QueueMod.createReviewHarvestQueue({
        storage,
        rng: () => 0.42,
        delayFn: async (ms) => {
            recordedDelays.push(ms);
        },
        harvestViaTab: async () => {
            inFlight += 1;
            maxInFlight = Math.max(maxInFlight, inFlight);
            await new Promise((r) => setTimeout(r, 5));
            inFlight -= 1;
            return {
                blocked: false,
                reviews: [{ rating: 2, comment: 'Kemasan penyok saat sampai ke tujuan', variant: 'XL' }]
            };
        }
    });

    const enq = await controller.enqueue({
        projectId: 'proj_seq',
        items: [
            { id: 'a', url: 'https://shopee.co.id/item-a-i.1.10', title: 'Item A', marketplace: 'shopee' },
            { id: 'b', url: 'https://shopee.co.id/item-b-i.1.11', title: 'Item B', marketplace: 'shopee' },
            { id: 'c', url: 'https://shopee.co.id/item-c-i.1.12', title: 'Item C', marketplace: 'shopee' }
        ]
    });
    const finalStatus = await enq.loopPromise;

    assert.equal(maxInFlight, 1, 'Queue must strictly open at most 1 tab at a time');
    assert.equal(finalStatus.status, 'completed');
    assert.equal(finalStatus.processed, 3);
    assert.equal(recordedDelays.length, 2, 'Polite delay must run between sequential items');
    for (const d of recordedDelays) {
        assert.ok(d >= 1500 && d <= 2500, `Delay ${d}ms must be within 1500-2500ms`);
    }
});

test('CR-20261214 T19.2: Immediate queue halt with BLOCKED status when CAPTCHA is detected (ADR-08)', async () => {
    const storage = createMemoryStorage();
    const visited = [];
    const blockedEvents = [];

    const controller = QueueMod.createReviewHarvestQueue({
        storage,
        delayFn: async () => {},
        harvestViaTab: async (item) => {
            visited.push(item.url);
            return { blocked: true, reviews: [] };
        },
        onItemBlocked: async (ev) => {
            blockedEvents.push(ev);
        }
    });

    const enq = await controller.enqueue({
        projectId: 'proj_cap',
        items: [
            { id: '1', url: 'https://shopee.co.id/cap-1-i.1.1', title: 'Item 1', marketplace: 'shopee' },
            { id: '2', url: 'https://shopee.co.id/cap-2-i.1.2', title: 'Item 2', marketplace: 'shopee' },
            { id: '3', url: 'https://shopee.co.id/cap-3-i.1.3', title: 'Item 3', marketplace: 'shopee' }
        ]
    });
    const finalStatus = await enq.loopPromise;

    assert.equal(visited.length, 1, 'Queue must stop immediately after first BLOCKED detection');
    assert.equal(finalStatus.status, 'blocked');
    assert.ok(finalStatus.blockedReason && finalStatus.blockedReason.includes('ADR-08'));
    assert.equal(blockedEvents.length, 1);
});

test('CR-20261214 T19.3: Brief Active Window saves originTabId, closes temp tab in finally even on error, and restores focus', async () => {
    const callOrder = [];
    const mockTabsApi = {
        async query() {
            callOrder.push('query');
            return [{ id: 77 }];
        },
        async create(opts) {
            callOrder.push(`create:active=${opts.active}`);
            return { id: 901 };
        },
        async remove(id) {
            callOrder.push(`remove:${id}`);
        },
        async update(id, opts) {
            callOrder.push(`update:${id}:active=${opts.active}`);
        }
    };
    const mockScriptingApi = {
        async executeScript() {
            callOrder.push('executeScript:throw');
            throw new Error('Simulated script failure');
        }
    };

    const res = await SW.harvestProductReviewsViaBriefActiveTab(
        { url: 'https://shopee.co.id/test-i.10.20', marketplace: 'shopee' },
        {
            tabsApi: mockTabsApi,
            scriptingApi: mockScriptingApi,
            waitForTabComplete: async () => true,
            hydrationDelayMs: 0
        }
    );

    assert.equal(res.blocked, false);
    assert.deepEqual(callOrder, [
        'query',
        'create:active=true',
        'executeScript:throw',
        'remove:901',
        'update:77:active=true'
    ]);
});

test('CR-20261214 T19.3: Lapis 1 silentEnrichProjectProductViaExa resolves production Vercel origin (0 localhost) and syncs review_intelligence', async () => {
    const emptyStorage = createMemoryStorage();
    const emptyOrigin = await SW.resolveDynamicBackendOrigin({ storage: emptyStorage });
    assert.equal(
        emptyOrigin,
        'https://shopping-intelligence-pi.vercel.app',
        'Must fallback directly to production Vercel URL when si_web_app_base_url_v1 is not stored'
    );

    const staleLocalStorage = createMemoryStorage({
        si_web_app_base_url_v1: 'http://localhost:3001'
    });
    const healedOrigin = await SW.resolveDynamicBackendOrigin({ storage: staleLocalStorage });
    assert.equal(healedOrigin, 'https://shopping-intelligence-pi.vercel.app', 'Must reject localhost:3001 and fallback to Vercel');
    assert.equal(staleLocalStorage._store.si_web_app_base_url_v1, 'https://shopping-intelligence-pi.vercel.app', 'Must auto-heal stale localhost cache');

    const storage = createMemoryStorage({
        si_web_app_base_url_v1: 'https://app.shopping-intel.example',
        si_seller_projects_v1: {
            activeProjectId: 'proj_1',
            projects: [{
                id: 'proj_1',
                name: 'Tes Folder',
                products: [{
                    id: 'https://shopee.co.id/tas-i.1.99',
                    url: 'https://shopee.co.id/tas-i.1.99',
                    marketplace: 'shopee',
                    title: 'Tas Selempang Anti Air',
                    price: 89000,
                    reviewHarvestStatus: 'pending',
                    lowStarReviews: []
                }]
            }]
        }
    });

    let calledUrl = '';
    let cloudReviewUpserted = false;
    let cloudProjectUpserted = false;

    const res = await SW.silentEnrichProjectProductViaExa(
        {
            projectId: 'proj_1',
            product: {
                url: 'https://shopee.co.id/tas-i.1.99',
                title: 'Tas Selempang Anti Air',
                marketplace: 'shopee',
                price: 89000
            }
        },
        {
            storage,
            fetchFn: async (url) => {
                calledUrl = url;
                return {
                    ok: true,
                    status: 200,
                    async json() {
                        return {
                            ok: true,
                            reviewRecord: {
                                entityType: 'product',
                                entityKey: 'product:shopee:https://shopee.co.id/tas-i.1.99',
                                entityTitle: 'Tas Selempang Anti Air',
                                marketplace: 'shopee',
                                sourceUrl: 'https://shopee.co.id/tas-i.1.99',
                                reviews: [
                                    { rating: 2, comment: 'Resleting agak seret saat dipakai hujan', variant: 'Hitam' }
                                ]
                            }
                        };
                    }
                };
            },
            cloudClient: {
                async upsertReviewIntelligence() {
                    cloudReviewUpserted = true;
                    return { ok: true };
                },
                async upsertSellerProject() {
                    cloudProjectUpserted = true;
                    return { ok: true };
                }
            }
        }
    );

    assert.equal(calledUrl, 'https://app.shopping-intel.example/api/ai/review-auditor');
    assert.equal(res.ok, true);
    assert.equal(res.enriched, true);
    assert.equal(cloudReviewUpserted, true);
    assert.equal(cloudProjectUpserted, true);
    assert.equal(storage._store.si_seller_projects_v1.projects[0].products[0].reviewHarvestStatus, 'enriched_exa');
});

test('CR-20261214 T19.4-T19.6: Message contracts, SRP overlay CSP safety, Web badges & DESIGN.md invariants', () => {
    const queueSrc = readRel('extension/shared/review-harvest-queue.js');
    assert.equal(/^\s*(import|export)\s/m.test(queueSrc), false, 'review-harvest-queue.js must be UMD-Lite IIFE (ADR-02)');

    const bridgeSrc = readRel('web/src/lib/extension-bridge.ts');
    assert.ok(bridgeSrc.includes('ENQUEUE_PROJECT_REVIEWS'));
    assert.ok(bridgeSrc.includes('GET_REVIEW_QUEUE_STATUS'));
    assert.ok(bridgeSrc.includes('CANCEL_REVIEW_QUEUE'));

    const swSrc = readRel('extension/background/service-worker.js');
    assert.ok(swSrc.includes("request?.action === 'ENQUEUE_PROJECT_REVIEWS'"));
    assert.ok(swSrc.includes("request?.action === 'GET_REVIEW_QUEUE_STATUS'"));
    assert.ok(swSrc.includes("request?.action === 'CANCEL_REVIEW_QUEUE'"));

    const srpSrc = readRel('extension/content/srp-inpage-overlay.js');
    assert.ok(srpSrc.includes('Auto-panen ulasan saat simpan'));
    assert.ok(srpSrc.includes('cancel-review-queue'));
    assert.equal(/\bon(?:click|change|input|submit)\s*=/i.test(srpSrc), false, 'Zero inline event handlers allowed in SRP overlay');

    const rpSrc = readRel('web/src/app/riset-produk/page.tsx');
    assert.ok(rpSrc.includes('Ulasan: Siap'));
    assert.ok(rpSrc.includes('Ulasan: Belum dipanen'));
    assert.ok(rpSrc.includes('Panen Ulasan Semua Produk'));

    for (const rel of [
        'extension/shared/review-harvest-queue.js',
        'extension/content/srp-inpage-overlay.js',
        'web/src/app/riset-produk/page.tsx',
        'web/src/app/riset-produk/detail/page.tsx'
    ]) {
        const src = readRel(rel);
        assert.equal(src.includes('\u2014'), false, `Zero em-dash allowed in ${rel}`);
        assert.equal(src.includes('ledger-focus-card'), false, `Zero full-orange card allowed in ${rel}`);
    }
});

test('CR-20261214 Audit Fix: Shopee URL normalization (-i.shopId.itemId vs /product/shopId/itemId) matches cache & project SKU', async () => {
    const dashUrl = 'https://shopee.co.id/Tas-Selempang-Pria-Anti-Air-i.123456.789012345?sp_atk=abc123&xptdk=xyz999';
    const prodUrl = 'https://shopee.co.id/product/123456/789012345?xptdk=other';

    const pairA = QueueMod.extractShopeeProductPair(dashUrl);
    const pairB = QueueMod.extractShopeeProductPair(prodUrl);
    assert.deepEqual(pairA, { shopId: '123456', itemId: '789012345', canonicalKey: 'shopee:123456:789012345' });
    assert.deepEqual(pairB, pairA);
    assert.equal(
        QueueMod.extractProductMatchKey(dashUrl, 'shopee'),
        QueueMod.extractProductMatchKey(prodUrl, 'shopee')
    );

    // 1. Cache hit lintas format URL (0 tab dibuka)
    const now = Date.parse('2026-12-14T03:00:00.000Z');
    const storage = createMemoryStorage({
        [QueueMod.CACHE_STORAGE_KEY]: {
            'shopee:123456:789012345': {
                url: 'https://shopee.co.id/product/123456/789012345',
                marketplace: 'shopee',
                reviews: [{ rating: 2, comment: 'Resleting kurang mulus pada varian hitam', variant: 'Hitam' }],
                harvestedAt: new Date(now - 3600 * 1000).toISOString()
            }
        },
        si_seller_projects_v1: {
            activeProjectId: 'proj_shopee',
            projects: [{
                id: 'proj_shopee',
                name: 'Folder Shopee',
                products: [{
                    id: 'https://shopee.co.id/Tas-Selempang-Pria-Anti-Air-i.123456.789012345',
                    url: 'https://shopee.co.id/Tas-Selempang-Pria-Anti-Air-i.123456.789012345',
                    marketplace: 'shopee',
                    title: 'Tas Selempang Pria Anti Air',
                    price: 75000,
                    reviewHarvestStatus: 'pending',
                    lowStarReviews: []
                }]
            }]
        }
    });

    let tabOpened = 0;
    const controller = QueueMod.createReviewHarvestQueue({
        storage,
        nowMs: () => now,
        delayFn: async () => {},
        harvestViaTab: async () => {
            tabOpened += 1;
            return { blocked: false, reviews: [] };
        }
    });
    const enq = await controller.enqueue({
        projectId: 'proj_shopee',
        items: [{ id: dashUrl, url: dashUrl, title: 'Tas Selempang Pria Anti Air', marketplace: 'shopee' }]
    });
    const finalStatus = await enq.loopPromise;
    assert.equal(tabOpened, 0, 'Cache must match across /product/shop/item and -i.shop.item formats');
    assert.equal(finalStatus.skippedCache, 1);

    // 2. patchProjectProductReviewData mencocokkan SKU -i.shop.item saat dipanen via /product/shop/item
    const patchRes = await SW.patchProjectProductReviewData(
        'proj_shopee',
        prodUrl,
        {
            marketplace: 'shopee',
            lowStarReviews: [{ text: 'Resleting kurang mulus', starRating: 2, variant: 'Hitam' }],
            reviewHarvestStatus: 'harvested',
            reviewHarvestedAt: new Date(now).toISOString()
        },
        { storage }
    );
    assert.equal(patchRes.ok, true);
    const updatedSku = storage._store.si_seller_projects_v1.projects[0].products[0];
    assert.equal(updatedSku.reviewHarvestStatus, 'harvested');
    assert.equal(updatedSku.lowStarReviews.length, 1);
});

test('CR-20261214 Audit Fix: Brief Active Tab injects missing adapters, detects /buyer/login (LOGIN_REQUIRED), and runs deep scroll', async () => {
    // 1. Injeksi adapter saat probe melaporkan hasAdapter=false
    const injectedFiles = [];
    const mockTabsOk = {
        async query() { return [{ id: 12 }]; },
        async create() { return { id: 404 }; },
        async remove() {},
        async update() {}
    };
    let execCount = 0;
    const mockScriptingInject = {
        async executeScript(opts) {
            if (Array.isArray(opts.files)) {
                injectedFiles.push(...opts.files);
                return [{ result: true }];
            }
            execCount += 1;
            if (execCount === 1) {
                return [{ result: { hasAdapter: false, isLoginUrl: false, href: 'https://shopee.co.id/x-i.1.2' } }];
            }
            return [{ result: { blocked: false, reviews: [{ rating: 2, comment: 'Kain agak tipis', variant: 'M' }] } }];
        }
    };
    const resInject = await SW.harvestProductReviewsViaBriefActiveTab(
        { url: 'https://shopee.co.id/x-i.1.2', marketplace: 'shopee' },
        { tabsApi: mockTabsOk, scriptingApi: mockScriptingInject, waitForTabComplete: async () => true, hydrationDelayMs: 0 }
    );
    assert.ok(injectedFiles.includes('adapters/shopee-adapter.js'), 'Must inject adapter files when missing');
    assert.equal(resInject.reviews.length, 1);

    // 2. Deteksi eksplisit /buyer/login -> LOGIN_REQUIRED + tetap tutup tab & pulihkan fokus
    const loginOps = [];
    const resLogin = await SW.harvestProductReviewsViaBriefActiveTab(
        { url: 'https://shopee.co.id/x-i.1.2', marketplace: 'shopee' },
        {
            tabsApi: {
                async query() { return [{ id: 55 }]; },
                async create() { return { id: 888 }; },
                async remove(id) { loginOps.push(`remove:${id}`); },
                async update(id, o) { loginOps.push(`update:${id}:active=${o.active}`); }
            },
            scriptingApi: {
                async executeScript() {
                    return [{ result: { hasAdapter: false, isLoginUrl: true, href: 'https://shopee.co.id/buyer/login' } }];
                }
            },
            waitForTabComplete: async () => true,
            hydrationDelayMs: 0
        }
    );
    assert.equal(resLogin.blocked, true);
    assert.equal(resLogin.reasonCode, 'LOGIN_REQUIRED');
    assert.deepEqual(loginOps, ['remove:888', 'update:55:active=true']);

    // 3. Verifikasi Progressive Deep Scroll (4.500 ms), Jalur Utama Tab Ekstensi (0 fallback diam-diam Exa), & normalisasi Shopee
    const swSrc = readRel('extension/background/service-worker.js');
    assert.ok(swSrc.includes('.product-rating-overview__filters'));
    assert.ok(swSrc.includes('.shopee-product-comment-list'));
    assert.ok(swSrc.includes('[data-testid="pdpFlexWrapperReview"]'));
    assert.ok(swSrc.includes('MAX_HYDRATION_MS = 4500'));

    const ctxSrc = readRel('web/src/components/WorkspaceContext.tsx');
    assert.ok(ctxSrc.includes("status: 'extension_required'"), 'Must emit extension_required instead of silent Exa fallback');
    assert.ok(ctxSrc.includes('chrome://extensions'), 'Must guide user to reload extension in chrome://extensions');
    assert.ok(ctxSrc.includes('refreshExtensionData: syncFromExtension'), 'Must expose refreshExtensionData');
    assert.equal(ctxSrc.includes("mode: 'exa-fallback'"), false, 'Must NOT silently fall back to Exa when user clicks Panen Ulasan');

    const rpSrc = readRel('web/src/app/riset-produk/page.tsx');
    assert.ok(rpSrc.includes('Buka tab PDP langsung:'));
    assert.ok(rpSrc.includes('Coba Sambungkan Ulang Ekstensi'));

    const webStoreSrc = readRel('web/src/lib/review-intelligence-store.ts');
    assert.ok(webStoreSrc.includes('export function extractShopeeProductPair('));
    assert.ok(webStoreSrc.includes('export function extractProductMatchKey('));
});

