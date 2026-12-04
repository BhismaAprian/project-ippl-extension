/**
 * test/magpie-provider.test.js
 *
 * Unit test suite untuk MagpieProvider (CR-20261204 / ADR-17):
 * 1. Kontrak BaseSearchProvider (name: 'magpie', provenance: 'magpie-scraping-api', priority: 3).
 * 2. Larangan keras endpoint approval-gated (/v1/shopee/search-items, merchant-items, app/search-items, variant_sold_*).
 * 3. Lazada non-gated product-search payload (waitForCompletion=true&autoCancelAfterSec=15).
 * 4. Tokopedia search/bulk submit -> retrieve polling & normalisasi.
 * 5. Shopee get_pc PDP hydrator (termasuk konversi micro-unit harga Shopee).
 * 6. Hard polling budget <= 8 detik & abort cepat pada HTTP 401/402/503 tanpa menghambat pipeline.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const {
    MagpieProvider,
    assertNonGatedEndpoint,
    FORBIDDEN_GATED_PATHS,
    DEFAULT_POLL_BUDGET_MS
} = require('../extension/shared/providers/magpie-provider.js');

describe('MagpieProvider — Non-Gated Scraping API & 8s Polling Cap', () => {
    it('harus memenuhi kontrak BaseSearchProvider dan prioritas 3', async () => {
        const provider = new MagpieProvider();
        assert.strictEqual(provider.getName(), 'magpie');
        assert.strictEqual(provider.getProvenance(), 'magpie-scraping-api');
        assert.strictEqual(provider.getPriority(), 3);
        assert.strictEqual(await provider.isAvailable({ skipStorage: true }), false);

        provider.setApiKey('test-magpie-key');
        assert.strictEqual(await provider.isAvailable({ skipStorage: true }), true);
    });

    it('assertNonGatedEndpoint harus memblokir seluruh endpoint approval-gated', () => {
        assert.ok(FORBIDDEN_GATED_PATHS.length >= 6);
        for (const forbidden of FORBIDDEN_GATED_PATHS) {
            assert.throws(
                () => assertNonGatedEndpoint(`https://api.magpieiq.com/scraping${forbidden}/submit`),
                /approval-gated dilarang/i
            );
        }
        assert.doesNotThrow(() => assertNonGatedEndpoint('https://api.magpieiq.com/scraping/v1/lazada/product-search'));
        assert.doesNotThrow(() => assertNonGatedEndpoint('https://api.magpieiq.com/scraping/v1/tokopedia/search/bulk/submit'));
        assert.doesNotThrow(() => assertNonGatedEndpoint('https://api.magpieiq.com/scraping/v1/shopee/get_pc/submit'));
    });

    it('harus menjalankan Lazada product-search (waitForCompletion=true) dan Tokopedia search/bulk (submit -> retrieve)', async () => {
        const requestsSeen = [];
        let tokpedPollCount = 0;

        const mockFetch = async (url, init = {}) => {
            requestsSeen.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });

            if (url.includes('/v1/lazada/product-search')) {
                assert.ok(url.includes('waitForCompletion=true'));
                assert.ok(url.includes('autoCancelAfterSec=15'));
                return {
                    ok: true,
                    json: async () => ({
                        status: 'completed',
                        upstream: {
                            mods: {
                                listItems: [
                                    {
                                        name: 'ASUS Vivobook 14 A1404ZA i3 8GB 512GB',
                                        productUrl: 'https://www.lazada.co.id/products/asus-vivobook-14-i111-s222.html',
                                        price: '6299000',
                                        ratingScore: '4.9',
                                        sellerName: 'ASUS Official Store',
                                        itemId: '111',
                                        image: 'https://laz-img-cdn.alicdn.com/p/vivobook.jpg'
                                    }
                                ]
                            }
                        }
                    })
                };
            }

            if (url.includes('/v1/tokopedia/search/bulk/submit')) {
                return {
                    ok: true,
                    json: async () => ({ job_id: 'tokped-job-1', status: 'queued' })
                };
            }

            if (url.includes('/v1/tokopedia/search/bulk/retrieve/tokped-job-1')) {
                tokpedPollCount++;
                if (tokpedPollCount === 1) {
                    return { ok: true, json: async () => ({ status: 'PROCESSING' }) };
                }
                return {
                    ok: true,
                    json: async () => ({
                        status: 'COMPLETED',
                        items: [
                            {
                                title: 'Laptop ASUS Vivobook 14 A1404ZA Core i3 8GB 512GB',
                                url: 'https://www.tokopedia.com/asus-id/asus-vivobook-14-a1404za',
                                price: 6350000,
                                rating: 4.8,
                                shop_name: 'ASUS Store ID',
                                image_url: 'https://images.tokopedia.net/img/vivobook.jpg'
                            }
                        ]
                    })
                };
            }

            throw new Error(`Unexpected URL: ${url}`);
        };

        const provider = new MagpieProvider({
            apiKey: 'test-magpie-key',
            fetchFn: mockFetch,
            sleepFn: async () => { }
        });

        const results = await provider.search('ASUS Vivobook 14', {
            rawProduct: { title: 'ASUS Vivobook 14 A1404ZA i3 8GB 512GB', price: 6500000 },
            skipStorage: true
        });

        assert.strictEqual(results.length, 2);
        assert.strictEqual(tokpedPollCount, 2);
        assert.strictEqual(results[0].provenance, 'magpie-scraping-api');
        assert.ok(results.some(r => r.source === 'lazada' && r.price === 6299000));
        assert.ok(results.some(r => r.source === 'tokopedia' && r.price === 6350000));

        const lazadaCall = requestsSeen.find(r => r.url.includes('/v1/lazada/product-search'));
        assert.strictEqual(lazadaCall.body.cleanResponseBody, true);
        assert.strictEqual(lazadaCall.body.language, 'id');
        assert.ok(lazadaCall.body.requests[0].url.startsWith('https://www.lazada.co.id/catalog/?q='));
    });

    it('hydrateShopeePdp harus memanggil /v1/shopee/get_pc/submit + retrieve dan menormalkan harga micro-unit', async () => {
        const mockFetch = async (url) => {
            if (url.includes('/v1/shopee/get_pc/submit')) {
                return { ok: true, json: async () => ({ task_id: 'shopee-task-9', status: 'QUEUED' }) };
            }
            if (url.includes('/v1/shopee/get_pc/retrieve/shopee-task-9')) {
                return {
                    ok: true,
                    json: async () => ({
                        status: 'COMPLETED',
                        data: {
                            item: {
                                name: 'ASUS Vivobook 14 A1404ZA',
                                price: 649900000000,
                                item_rating: { rating_star: 4.9 },
                                shop_name: 'Shopee Mall ASUS',
                                images: ['abc123img'],
                                models: [{ name: '8GB/512GB', price: 649900000000 }]
                            }
                        }
                    })
                };
            }
            throw new Error(`Unexpected URL: ${url}`);
        };

        const provider = new MagpieProvider({
            apiKey: 'test-magpie-key',
            fetchFn: mockFetch,
            sleepFn: async () => { }
        });

        const detail = await provider.hydrateShopeePdp('https://shopee.co.id/ASUS-Vivobook-14-i.1001.2002');
        assert.ok(detail);
        assert.strictEqual(detail.price, 6499000);
        assert.strictEqual(detail.rating, 4.9);
        assert.strictEqual(detail.shopName, 'Shopee Mall ASUS');
        assert.strictEqual(detail.imageUrl, 'https://down-id.img.susercontent.com/file/abc123img');
        assert.strictEqual(detail.enrichmentSource, 'magpie-shopee-get-pc');
    });

    it('harus menghentikan polling pada batas keras <= 8 detik dan menangani HTTP 402/503 tanpa crash', async () => {
        assert.strictEqual(DEFAULT_POLL_BUDGET_MS, 8000);

        let nowMs = 0;
        let pollAttempts = 0;

        const slowProvider = new MagpieProvider({
            apiKey: 'test-magpie-key',
            nowFn: () => nowMs,
            sleepFn: async (ms) => { nowMs += ms; },
            fetchFn: async (url) => {
                if (url.includes('/v1/lazada/product-search')) {
                    return { ok: false, status: 402, json: async () => ({}) };
                }
                if (url.includes('/v1/tokopedia/search/bulk/submit')) {
                    return { ok: true, json: async () => ({ job_id: 'slow-job-1', status: 'queued' }) };
                }
                if (url.includes('/v1/tokopedia/search/bulk/retrieve/slow-job-1')) {
                    pollAttempts++;
                    return { ok: true, json: async () => ({ status: 'PROCESSING' }) };
                }
                return { ok: false, status: 503, json: async () => ({}) };
            }
        });

        const res = await slowProvider.search('Laptop Asus', { skipStorage: true });
        assert.deepStrictEqual(res, []);
        assert.ok(nowMs <= 8000, `Durasi simulasi polling tidak boleh melampaui 8000ms (aktual: ${nowMs}ms)`);
        assert.ok(pollAttempts <= 6, `Polling harus berhenti setelah budget 8 detik (attempts: ${pollAttempts})`);
    });

    it('ProviderRegistry.discoverCrossMarketCandidates harus menggabungkan Exa + Magpie dan menghidrasi PDP Shopee yang price===null', async () => {
        const { ProviderRegistry } = require('../extension/shared/provider-registry.js');
        const { ExaProvider } = require('../extension/shared/providers/exa-provider.js');

        const registry = new ProviderRegistry();
        const exa = new ExaProvider({
            apiKey: 'test-exa-key',
            fetchFn: async (url, init) => {
                const body = JSON.parse(init.body);
                if (body.includeDomains[0] === 'shopee.co.id') {
                    return {
                        ok: true,
                        json: async () => ({
                            results: [
                                {
                                    title: 'ASUS Vivobook 14 A1404ZA i3 8GB 512GB',
                                    url: 'https://shopee.co.id/ASUS-Vivobook-14-i.11.22',
                                    highlights: ['Laptop ASUS Vivobook 14 resmi'] // tanpa harga
                                }
                            ]
                        })
                    };
                }
                return { ok: true, json: async () => ({ results: [] }) };
            }
        });

        const magpie = new MagpieProvider({
            apiKey: 'test-magpie-key',
            sleepFn: async () => { },
            fetchFn: async (url) => {
                if (url.includes('/v1/lazada/product-search')) {
                    return {
                        ok: true,
                        json: async () => ({
                            status: 'completed',
                            upstream: {
                                mods: {
                                    listItems: [
                                        {
                                            name: 'ASUS Vivobook 14 A1404ZA i3 8GB 512GB Lazada',
                                            productUrl: 'https://www.lazada.co.id/products/asus-vivobook-14-i55-s66.html',
                                            price: '6250000'
                                        }
                                    ]
                                }
                            }
                        })
                    };
                }
                if (url.includes('/v1/tokopedia/search/bulk/submit')) {
                    return { ok: true, json: async () => ({ job_id: 'tp-1', status: 'queued' }) };
                }
                if (url.includes('/v1/tokopedia/search/bulk/retrieve/tp-1')) {
                    return { ok: true, json: async () => ({ status: 'COMPLETED', items: [] }) };
                }
                if (url.includes('/v1/shopee/get_pc/submit')) {
                    return { ok: true, json: async () => ({ task_id: 'sp-1', status: 'QUEUED' }) };
                }
                if (url.includes('/v1/shopee/get_pc/retrieve/sp-1')) {
                    return {
                        ok: true,
                        json: async () => ({
                            status: 'COMPLETED',
                            data: {
                                item: {
                                    price: 639900000000,
                                    item_rating: { rating_star: 4.9 },
                                    shop_name: 'ASUS Shopee Mall'
                                }
                            }
                        })
                    };
                }
                throw new Error(`Unexpected URL: ${url}`);
            }
        });

        registry.registerProvider(exa);
        registry.registerProvider(magpie);

        const out = await registry.discoverCrossMarketCandidates(
            { title: 'ASUS Vivobook 14 A1404ZA i3 8GB 512GB', price: 6500000 },
            { rawProduct: { title: 'ASUS Vivobook 14 A1404ZA i3 8GB 512GB', price: 6500000 }, skipStorage: true }
        );

        assert.strictEqual(out.candidates.length, 2);
        const shopeeCand = out.candidates.find(c => c.source === 'shopee');
        assert.ok(shopeeCand);
        assert.strictEqual(shopeeCand.price, 6399000);
        assert.strictEqual(shopeeCand.enrichmentSource, 'magpie-shopee-get-pc');
        assert.strictEqual(out.telemetry.hydratedCount, 1);
    });

    it('searchTokopedia harus mampu membaca download_url JSONL dan checkHealthAndAccount harus melaporkan status 200/402', async () => {
        const provider = new MagpieProvider({
            apiKey: 'test-magpie-key',
            sleepFn: async () => { },
            fetchFn: async (url) => {
                if (url.includes('/v1/tokopedia/search/bulk/submit')) {
                    return { ok: true, json: async () => ({ job_id: 'dl-job-1', status: 'queued' }) };
                }
                if (url.includes('/v1/tokopedia/search/bulk/retrieve/dl-job-1')) {
                    return {
                        ok: true,
                        json: async () => ({
                            status: 'COMPLETED',
                            download_url: 'https://storage.googleapis.com/magpie-signed/out.jsonl'
                        })
                    };
                }
                if (url.includes('storage.googleapis.com/magpie-signed/out.jsonl')) {
                    return {
                        ok: true,
                        headers: { get: () => 'text/plain' },
                        text: async () => [
                            JSON.stringify({ items: [{ title: 'ASUS Vivobook 14 8GB', url: 'https://www.tokopedia.com/toko/asus-vivobook-14', price: 6200000 }] })
                        ].join('\n')
                    };
                }
                if (url.endsWith('/scraping/health')) {
                    return { ok: true, status: 200, json: async () => ({ status: 'ok' }) };
                }
                if (url.endsWith('/data/v1/account')) {
                    return { ok: false, status: 402, json: async () => ({ detail: 'insufficient credits' }) };
                }
                throw new Error(`Unexpected URL: ${url}`);
            }
        });

        const res = await provider.search('ASUS Vivobook 14', {
            marketplaces: ['tokopedia'],
            rawProduct: { title: 'ASUS Vivobook 14', price: 6500000 },
            skipStorage: true
        });
        assert.strictEqual(res.length, 1);
        assert.strictEqual(res[0].price, 6200000);

        const health = await provider.checkHealthAndAccount({ skipStorage: true });
        assert.strictEqual(health.scrapingHealthy, true);
        assert.strictEqual(health.ok, false);
        assert.strictEqual(health.httpStatus, 402);
        assert.ok(health.error.includes('402'));
    });

    it('Cascade Union (Resep H) harus menggabungkan Passive HTML <head> rescue, Native Fallback (<2 berharga), dan cache Side Panel 15 kandidat', async () => {
        const { ProviderRegistry } = require('../extension/shared/provider-registry.js');
        const { ExaProvider } = require('../extension/shared/providers/exa-provider.js');
        const { MAX_DISPLAY_CANDIDATES, getCachedProductUnderstanding } = require('../extension/sidepanel/sidepanel.js');

        assert.strictEqual(MAX_DISPLAY_CANDIDATES, 15);

        const registry = new ProviderRegistry();
        const mockFetch = async (url, init = {}) => {
            if (String(url).includes('api.exa.ai/search')) {
                const body = JSON.parse(init.body);
                if (body.type === 'deep-lite') {
                    return { ok: true, json: async () => ({ results: [], output: { content: { products: [] } } }) };
                }
                if (body.includeDomains[0] === 'blibli.com') {
                    return {
                        ok: true,
                        json: async () => ({
                            results: [{
                                title: 'ASUS Vivobook 14 A1404ZA Resmi',
                                url: 'https://www.blibli.com/p/asus-vivobook-14-a1404za/ps--ASU-10001',
                                text: 'Laptop resmi tanpa nominal harga di indeks'
                            }]
                        })
                    };
                }
                return { ok: true, json: async () => ({ results: [] }) };
            }
            if (String(url).includes('blibli.com/p/asus-vivobook-14-a1404za')) {
                return {
                    ok: true,
                    text: async () => '<html><head><meta property="og:price:amount" content="6350000"></head></html>'
                };
            }
            return { ok: false, status: 404 };
        };

        registry.registerProvider(new ExaProvider({ apiKey: 'test-exa-key', fetchFn: mockFetch }));
        registry.registerProvider({
            getName: () => 'shopee-native',
            getPriority: () => 4,
            isAvailable: async () => true,
            search: async () => ([
                { title: 'ASUS Vivobook 14 Native Shopee', url: 'https://shopee.co.id/ASUS-Vivobook-14-i.11.99', price: 6299000 }
            ])
        });

        const res = await registry.discoverCrossMarketCandidates(
            { title: 'ASUS Vivobook 14 A1404ZA', price: 6499000 },
            {
                rawProduct: { title: 'ASUS Vivobook 14 A1404ZA', price: 6499000 },
                fetchFn: mockFetch,
                enableNativeFallback: true,
                nativeFallbackMarkets: ['shopee']
            }
        );

        const blibliCand = res.candidates.find(c => c.url.includes('blibli.com'));
        assert.ok(blibliCand);
        assert.strictEqual(blibliCand.price, 6350000);
        assert.strictEqual(res.telemetry.passiveHtmlRescued, 1);
        assert.strictEqual(res.telemetry.nativeFallbackCount, 1);

        let llmCallCount = 0;
        const fakeAi = {
            understandProduct: async () => {
                llmCallCount++;
                return { clean_query: 'ASUS Vivobook 14 A1404ZA' };
            }
        };
        const p = { url: 'https://www.tokopedia.com/asus/vivobook-14?extParam=src' };
        const first = await getCachedProductUnderstanding(p, fakeAi, { groqKey: 'k' });
        const second = await getCachedProductUnderstanding(p, fakeAi, { groqKey: 'k' });
        assert.strictEqual(llmCallCount, 1);
        assert.strictEqual(first.clean_query, second.clean_query);
    });
});
