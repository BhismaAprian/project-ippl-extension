/**
 * backend/test/discovery-priority.test.js (CR-20261130)
 * Validasi discovery Magpie -> Exa cloud serta endpoint sync/watchlist Phase 6.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const { MagpieProvider, DEFAULT_CACHE_TTL_MS } = require('../src/providers/magpie-provider.js');
const { DiscoveryRouter } = require('../src/services/discovery-router.js');
const { searchWithExa } = require('../src/providers/exa-provider.js');
const { InMemoryStore, createDataRepository } = require('../src/lib/supabase.js');
const { createApp } = require('../src/server.js');

describe('CR-20261130 — Cloud Discovery Router & Phase 6 Sync API', () => {
    it('MagpieProvider harus meng-cache hasil selama 6 jam', async () => {
        let now = 1000000;
        let httpCalls = 0;
        const magpie = new MagpieProvider({
            nowFn: () => now,
            httpGet: async () => {
                httpCalls++;
                return { data: { data: [{
                    id: 'mp-1',
                    title: 'Laptop ASUS Vivobook 14',
                    price: 7500000,
                    url: 'https://www.tokopedia.com/official/vivobook-14',
                    image: 'https://img.example.com/vivobook.jpg'
                }] } };
            }
        });

        const first = await magpie.search('tokopedia', 'asus vivobook 14', { apiKey: 'test-magpie-key' });
        assert.strictEqual(first.candidates.length, 1);
        assert.strictEqual(first.fromCache, false);
        assert.strictEqual(httpCalls, 1);

        now += 60 * 60 * 1000;
        const second = await magpie.search('tokopedia', 'asus vivobook 14', { apiKey: 'test-magpie-key' });
        assert.strictEqual(second.fromCache, true);
        assert.strictEqual(httpCalls, 1);

        now += DEFAULT_CACHE_TTL_MS;
        const third = await magpie.search('tokopedia', 'asus vivobook 14', { apiKey: 'test-magpie-key' });
        assert.strictEqual(third.fromCache, false);
        assert.strictEqual(httpCalls, 2);
    });

    it('DiscoveryRouter harus memakai Exa cloud setelah Magpie rate limit', async () => {
        const magpie = new MagpieProvider({
            httpGet: async () => {
                const error = new Error('Too Many Requests');
                error.response = { status: 429 };
                throw error;
            }
        });
        const exaCalls = [];
        const router = new DiscoveryRouter({
            magpie,
            exaSearch: async (marketplace, query, options) => {
                exaCalls.push({ marketplace, query, options });
                return [{ 
                    source: marketplace,
                    marketplace,
                    provenance: 'exa-cloud-api',
                    url: 'https://www.tokopedia.com/store/corsair-8gb',
                    title: 'RAM Corsair 8GB DDR4',
                    price: 420000
                }];
            }
        });

        const result = await router.search('tokopedia', 'corsair 8gb', { apiKey: 'test-magpie-key' });
        assert.strictEqual(result.providerUsed, 'exa-cloud');
        assert.strictEqual(result.candidates[0].provenance, 'exa-cloud-api');
        assert.deepStrictEqual(exaCalls.map(call => call.marketplace), ['tokopedia']);
    });

    it('ExaProvider memanggil endpoint Cloud API menggunakan EXA_API_KEY dan menghasilkan kandidat normal', async () => {
        let captured = null;
        const candidates = await searchWithExa('tokopedia', 'corsair ram 8gb', {
            apiKey: 'test-exa-key',
            httpPost: async (url, body, config) => {
                captured = { url, body, config };
                return { data: { results: [{
                    title: 'RAM Corsair 8GB DDR4',
                    url: 'https://www.tokopedia.com/store/corsair-8gb',
                    text: 'RAM Corsair DDR4 Rp 420.000',
                    image: 'https://img.example.com/ram.jpg'
                }] } };
            }
        });
        assert.strictEqual(captured.url, 'https://api.exa.ai/search');
        assert.strictEqual(captured.config.headers['x-api-key'], 'test-exa-key');
        assert.strictEqual(candidates.length, 1);
        assert.strictEqual(candidates[0].price, 420000);
        assert.strictEqual(candidates[0].provenance, 'exa-cloud-api');
    });

    it('DiscoveryRouter berakhir kosong jika Magpie dan Exa tidak menghasilkan kandidat', async () => {
        const router = new DiscoveryRouter({
            magpie: new MagpieProvider({ httpGet: async () => ({ data: { data: [] } }) }),
            exaSearch: async () => []
        });
        const result = await router.search('blibli', 'kursi kerja', { apiKey: 'test-magpie-key' });
        assert.strictEqual(result.providerUsed, 'none');
        assert.deepStrictEqual(result.candidates, []);
    });

    describe('Authenticated Sync & Watchlist Endpoints', () => {
        let server = null;
        let baseUrl = '';
        const store = new InMemoryStore();
        const repo = createDataRepository({ memoryStore: store });

        before(async () => {
            const app = createApp({
                repo,
                verifyToken: async token => token === 'valid-jwt' ? { id: 'user-auth-1', email: 'auth@example.com' } : null
            });
            await new Promise(resolve => {
                server = app.listen(0, '127.0.0.1', () => {
                    baseUrl = `http://127.0.0.1:${server.address().port}`;
                    resolve();
                });
            });
        });

        after(async () => {
            if (server) await new Promise(resolve => server.close(resolve));
        });

        it('Endpoint terautentikasi menolak request tanpa JWT valid', async () => {
            const response = await fetch(`${baseUrl}/api/watchlist`);
            assert.strictEqual(response.status, 401);
            const bad = await fetch(`${baseUrl}/api/sync/product`, {
                method: 'POST',
                headers: { Authorization: 'Bearer invalid', 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: 'https://tokopedia.com/a', title: 'A', marketplace: 'tokopedia' })
            });
            assert.strictEqual(bad.status, 401);
        });

        it('POST /api/sync/product dan POST/GET /api/watchlist menyimpan data Phase 6', async () => {
            const syncRes = await fetch(`${baseUrl}/api/sync/product`, {
                method: 'POST',
                headers: { Authorization: 'Bearer valid-jwt', 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    marketplace: 'tokopedia',
                    itemId: 'tp-555',
                    url: 'https://www.tokopedia.com/shop/kasur-central-160x200',
                    title: 'Kasur Springbed Central 160x200',
                    price: 3250000,
                    category: 'kasur'
                })
            });
            assert.strictEqual(syncRes.status, 200);
            const syncData = await syncRes.json();
            assert.strictEqual(syncData.success, true);
            assert.strictEqual(syncData.pricePoint.price, 3250000);

            const createRes = await fetch(`${baseUrl}/api/watchlist`, {
                method: 'POST',
                headers: { Authorization: 'Bearer valid-jwt', 'Content-Type': 'application/json' },
                body: JSON.stringify({ product_id: syncData.product.id, target_price: 2900000 })
            });
            assert.strictEqual(createRes.status, 201);

            const getRes = await fetch(`${baseUrl}/api/watchlist`, {
                headers: { Authorization: 'Bearer valid-jwt' }
            });
            assert.strictEqual(getRes.status, 200);
            const watchlist = await getRes.json();
            assert.strictEqual(watchlist.items.length, 1);
            assert.strictEqual(watchlist.items[0].target_price, 2900000);
            assert.strictEqual(watchlist.items[0].latest_price, 3250000);
        });
    });
});
