/**
 * backend/test/watchlist-alerts.test.js (Task T6.6)
 *
 * Menguji:
 * 1. Worker checkWatchlists memperbarui harga via DiscoveryRouter & mencatat price_history
 * 2. Pemicuan notifikasi Email & Web Push saat current_price <= target_price
 * 3. Tidak memicu alert saat harga di atas target atau masih dalam cooldown
 * 4. Integrasi GET /api/watchlist?refresh=true
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const { InMemoryStore, createDataRepository } = require('../src/lib/supabase.js');
const { checkWatchlists } = require('../src/jobs/watchlist-checker.js');
const { createApp } = require('../src/server.js');

describe('Task T6.6 — Smart Watchlist & Real-Time Alerts Test Suite', () => {
    it('checkWatchlists harus mencatat price_history dan memicu alert saat current_price <= target_price', async () => {
        const store = new InMemoryStore();
        const repo = createDataRepository({ memoryStore: store });
        await repo.ensureUser({ id: 'user-wl-1', email: 'wl@example.com' });

        const { product } = await repo.upsertProductAndPrice({
            marketplace: 'tokopedia',
            external_item_id: 'wl-item-1',
            url: 'https://www.tokopedia.com/official/monitor-27',
            title: 'Monitor IPS 27 Inch 144Hz',
            price: 2800000
        });

        await repo.upsertWatchlist({
            user_id: 'user-wl-1',
            product_id: product.id,
            target_price: 2500000,
            alert_enabled: true
        });

        const sentAlerts = [];
        const mockDispatcher = {
            sendAlert: async (payload) => {
                sentAlerts.push(payload);
                return { notified: true, deliveries: [{ channel: 'email', status: 'SENT' }, { channel: 'web_push', status: 'SENT' }] };
            }
        };

        // Simulasi 1: Harga masih di atas target (Rp 2.750.000 > Rp 2.500.000)
        const aboveReport = await checkWatchlists({
            repo,
            discoveryRouter: {
                search: async () => ({
                    candidates: [{
                        source: 'tokopedia',
                        itemId: 'wl-item-1',
                        url: 'https://www.tokopedia.com/official/monitor-27',
                        title: 'Monitor IPS 27 Inch 144Hz',
                        price: 2750000
                    }]
                })
            },
            notificationDispatcher: mockDispatcher
        });
        assert.strictEqual(aboveReport.alertsTriggered, 0);
        assert.strictEqual(sentAlerts.length, 0);

        // Simulasi 2: Harga turun di bawah target (Rp 2.390.000 <= Rp 2.500.000)
        const dropReport = await checkWatchlists({
            repo,
            discoveryRouter: {
                search: async () => ({
                    candidates: [{
                        source: 'tokopedia',
                        itemId: 'wl-item-1',
                        url: 'https://www.tokopedia.com/official/monitor-27',
                        title: 'Monitor IPS 27 Inch 144Hz',
                        price: 2390000
                    }]
                })
            },
            notificationDispatcher: mockDispatcher
        });
        assert.strictEqual(dropReport.alertsTriggered, 1);
        assert.strictEqual(sentAlerts.length, 1);
        assert.strictEqual(sentAlerts[0].currentPrice, 2390000);
        assert.deepStrictEqual(sentAlerts[0].channels, ['email', 'web_push']);

        // Verifikasi ledger price_history mencatat seluruh titik harga (awal + 2750000 + 2390000)
        const watchlists = await repo.listWatchlists('user-wl-1');
        assert.strictEqual(watchlists[0].price_history.length, 3);
        assert.ok(watchlists[0].last_notified_at, 'last_notified_at wajib terisi');
    });

    describe('GET /api/watchlist?refresh=true', () => {
        let server = null;
        let baseUrl = '';
        const store = new InMemoryStore();
        const repo = createDataRepository({ memoryStore: store });

        before(async () => {
            await repo.ensureUser({ id: 'user-wl-2', email: 'wl2@example.com' });
            const { product } = await repo.upsertProductAndPrice({
                marketplace: 'blibli',
                external_item_id: 'bl-10',
                url: 'https://www.blibli.com/p/ssd-1tb/10',
                title: 'SSD NVMe 1TB PCIe Gen4',
                price: 1200000
            });
            await repo.upsertWatchlist({
                user_id: 'user-wl-2',
                product_id: product.id,
                target_price: 1000000
            });

            const app = createApp({
                repo,
                verifyToken: async (t) => (t === 'valid-jwt' ? { id: 'user-wl-2', email: 'wl2@example.com' } : null),
                discoveryRouter: {
                    search: async () => ({
                        candidates: [{
                            source: 'blibli',
                            itemId: 'bl-10',
                            url: 'https://www.blibli.com/p/ssd-1tb/10',
                            title: 'SSD NVMe 1TB PCIe Gen4',
                            price: 980000
                        }]
                    })
                },
                notificationDispatcher: {
                    sendAlert: async () => ({ notified: true, deliveries: [{ channel: 'web_push', status: 'SENT' }] })
                }
            });

            await new Promise((resolve) => {
                server = app.listen(0, '127.0.0.1', () => {
                    baseUrl = `http://127.0.0.1:${server.address().port}`;
                    resolve();
                });
            });
        });

        after(async () => {
            if (server) await new Promise((resolve) => server.close(resolve));
        });

        it('GET /api/watchlist?refresh=true harus memperbarui harga dan memicu alert jika target tercapai', async () => {
            const res = await fetch(`${baseUrl}/api/watchlist?refresh=true`, {
                headers: { 'Authorization': 'Bearer valid-jwt' }
            });
            assert.strictEqual(res.status, 200);
            const data = await res.json();
            assert.strictEqual(data.checkReport.alertsTriggered, 1);
            assert.strictEqual(data.items[0].latest_price, 980000);
        });
    });
});
