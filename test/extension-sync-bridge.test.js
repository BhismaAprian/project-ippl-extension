/**
 * test/extension-sync-bridge.test.js (Task T6.7)
 *
 * Menguji:
 * 1. Validitas manifest.json (externally_connectable Chrome MV3, alarms permission)
 * 2. Ketahanan MV3 Service Worker (onMessageExternal SYNC_AUTH_SESSION, chrome.alarms fallback polling
 *    GET /api/bundles/pending-checkout, handleReadyForCheckoutBundle tanpa auto-checkout)
 * 3. Integrasi Side Panel (tombol Simpan ke Watchlist, tautan Web Command Center, active Realtime WS)
 * 4. Kepatuhan UMD-Lite (nol ESM import/export di extension/shared/ & extension/adapters/)
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

describe('Task T6.7 — Chrome Extension Sync Bridge & MV3 Resilience Test Suite', () => {
    it('extension/manifest.json harus memiliki externally_connectable URL MV3 valid dan permission alarms', () => {
        const manifestPath = path.join(__dirname, '../extension/manifest.json');
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

        assert.ok(manifest.permissions.includes('alarms'), 'Permission alarms wajib terdaftar untuk fallback MV3');
        assert.ok(manifest.externally_connectable, 'externally_connectable wajib ada');
        assert.ok(Array.isArray(manifest.externally_connectable.matches));

        for (const pattern of manifest.externally_connectable.matches) {
            assert.match(pattern, /^https?:\/\/[^*]+(\/\*)?$/, `Pola externally_connectable harus valid MV3: ${pattern}`);
        }
        assert.ok(manifest.externally_connectable.matches.includes('http://localhost:3001/*'));
        assert.ok(manifest.externally_connectable.matches.includes('http://127.0.0.1:3001/*'));
    });

    it('handleReadyForCheckoutBundle & pollPendingCheckoutBundles harus membuka tab produk tanpa auto-checkout dan mencegah duplikasi', async () => {
        const {
            handleReadyForCheckoutBundle,
            pollPendingCheckoutBundles
        } = require('../extension/background/service-worker.js');

        const memStorage = {};
        const createdTabs = [];
        const sentMessages = [];

        const deps = {
            session: { accessToken: 'jwt-ext-1' },
            storage: {
                get: async (keys) => {
                    const out = {};
                    for (const k of keys) out[k] = memStorage[k];
                    return out;
                },
                set: async (obj) => Object.assign(memStorage, obj)
            },
            tabs: {
                create: async (opts) => {
                    const id = createdTabs.length + 10;
                    createdTabs.push({ id, ...opts });
                    return { id };
                }
            },
            runtime: {
                sendMessage: (msg) => sentMessages.push(msg)
            },
            fetchFn: async (url) => {
                assert.ok(url.endsWith('/bundles/pending-checkout'));
                return {
                    ok: true,
                    json: async () => ({
                        success: true,
                        bundles: [{
                            id: 'bundle-ready-1',
                            status: 'READY_FOR_CHECKOUT',
                            title: 'Paket Kamar Tidur',
                            items: [
                                {
                                    title: 'Kasur Springbed 160x200',
                                    marketplace: 'tokopedia',
                                    product_url: 'https://www.tokopedia.com/a/kasur',
                                    price: 2900000,
                                    role_label: 'Kasur Utama'
                                },
                                {
                                    title: 'Bantal Hotel',
                                    marketplace: 'lazada',
                                    product_url: 'https://www.lazada.co.id/p/bantal.html',
                                    price: 120000,
                                    role_label: 'Bantal'
                                }
                            ]
                        }]
                    })
                };
            }
        };

        const poll1 = await pollPendingCheckoutBundles(deps);
        assert.strictEqual(poll1.checked, true);
        assert.strictEqual(poll1.handledCount, 1);
        assert.strictEqual(createdTabs.length, 2, 'Harus membuka 2 tab produk dalam paket');
        assert.strictEqual(createdTabs[0].active, false);
        assert.strictEqual(sentMessages[0].action, 'BUNDLE_CHECKLIST_READY');
        assert.ok(memStorage.activeBundleChecklist);

        // Polling ulang untuk bundle ID yang sama tidak boleh membuka tab ganda
        const poll2 = await pollPendingCheckoutBundles(deps);
        assert.strictEqual(poll2.handledCount, 0);
        assert.strictEqual(createdTabs.length, 2);

        // Draft bundle tidak boleh diproses
        const draftOutcome = await handleReadyForCheckoutBundle({ id: 'b-draft', status: 'DRAFT', items: [] }, deps);
        assert.strictEqual(draftOutcome.handled, false);
    });

    it('syncProductToWatchlist harus mengirim POST /api/sync/product dan POST /api/watchlist', async () => {
        const { syncProductToWatchlist } = require('../extension/background/service-worker.js');
        const calls = [];

        const res = await syncProductToWatchlist(
            {
                product: {
                    source: 'shopee',
                    itemId: '9911',
                    url: 'https://shopee.co.id/Product-i.1.9911',
                    title: 'RAM DDR4 8GB',
                    price: 400000
                },
                targetPrice: 350000
            },
            {
                session: { accessToken: 'jwt-ext-2' },
                fetchFn: async (url, opts) => {
                    calls.push({ url, body: JSON.parse(opts.body) });
                    if (url.endsWith('/sync/product')) {
                        return { ok: true, json: async () => ({ success: true, product: { id: 'prod-uuid-1' } }) };
                    }
                    return { ok: true, json: async () => ({ success: true, watchlist: { id: 'wl-uuid-1', target_price: 350000 } }) };
                }
            }
        );

        assert.strictEqual(res.success, true);
        assert.strictEqual(calls.length, 2);
        assert.strictEqual(calls[1].body.product_id, 'prod-uuid-1');
        assert.strictEqual(calls[1].body.target_price, 350000);
    });

    it('syncProductToWatchlist harus memakai fallback dev-local-bypass-token untuk backend lokal Phase 6', async () => {
        const { syncProductToWatchlist } = require('../extension/background/service-worker.js');
        const authHeadersSeen = [];

        const localRes = await syncProductToWatchlist(
            {
                product: {
                    source: 'shopee',
                    itemId: '7788',
                    url: 'https://shopee.co.id/Product-i.1.7788',
                    title: 'Mouse Wireless Silent',
                    price: 180000
                }
            },
            {
                session: null,
                backendBaseUrl: 'http://localhost:3001/api',
                fetchFn: async (url, opts) => {
                    authHeadersSeen.push(opts.headers.Authorization);
                    if (url.endsWith('/sync/product')) {
                        return { ok: true, json: async () => ({ success: true, product: { id: 'prod-local-1' } }) };
                    }
                    return { ok: true, json: async () => ({ success: true, watchlist: { id: 'wl-local-1' } }) };
                }
            }
        );

        assert.strictEqual(localRes.success, true);
        assert.deepStrictEqual(authHeadersSeen, ['Bearer dev-local-bypass-token', 'Bearer dev-local-bypass-token']);

        // Pastikan backend non-lokal TIDAK memakai dev-local-bypass-token
        const remoteRes = await syncProductToWatchlist(
            {
                product: {
                    source: 'shopee',
                    url: 'https://shopee.co.id/Product-i.1.7788',
                    title: 'Mouse Wireless Silent',
                    price: 180000
                }
            },
            {
                session: null,
                backendBaseUrl: 'https://api.shopping-intelligence.app/api',
                fetchFn: async () => ({ ok: true, json: async () => ({}) })
            }
        );
        assert.strictEqual(remoteRes.success, false);
        assert.strictEqual(remoteRes.needsAuth, true);
    });

    it('Side Panel HTML & JS harus memiliki tombol Simpan ke Watchlist, Web Command Center, dan Realtime listener aktif', () => {
        const html = fs.readFileSync(path.join(__dirname, '../extension/sidepanel/sidepanel.html'), 'utf8');
        const js = fs.readFileSync(path.join(__dirname, '../extension/sidepanel/sidepanel.js'), 'utf8');

        assert.ok(html.includes('id="saveToWatchlistBtn"'));
        assert.ok(html.includes('id="openWebCommandCenterLink"'));
        assert.ok(html.includes('http://localhost:3001/assistant'));
        assert.ok(html.includes('id="assistiveCartSection"'));
        assert.ok(js.includes('connectSidepanelRealtime'));
        assert.ok(js.includes('onSaveToWatchlistClick'));

        // Pastikan tidak ada sintaks ESM import/export di extension/shared & extension/adapters (ADR-02)
        const dirs = [
            path.join(__dirname, '../extension/shared'),
            path.join(__dirname, '../extension/adapters')
        ];
        for (const dir of dirs) {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isFile() && entry.name.endsWith('.js')) {
                    const code = fs.readFileSync(path.join(dir, entry.name), 'utf8');
                    assert.ok(!/^\s*(import|export)\s+/m.test(code), `${entry.name} dilarang memakai ES Module import/export`);
                }
            }
        }
    });
});
