/**
 * test/stale-spa-guard.test.js
 *
 * Regression tests untuk SPA Stale State Guard pada adapter & Side Panel:
 * 1. DOM memiliki <script type="application/ld+json"> lama ("Novilla Kasur IceMint")
 *    sementara window.location.href dan <h1> sudah berubah ke "ASUS ROG Strix G16 Laptop".
 *    Adapter wajib mengembalikan "ASUS ROG Strix G16 Laptop", bukan Novilla.
 * 2. cacheKeyFor & isCacheValidForTab di sidepanel.js menolak cache dari URL produk berbeda
 *    dan mendaftarkan listener chrome.tabs.onActivated + chrome.tabs.onUpdated.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

describe('SPA Stale State Guard & Side Panel Tab Synchronization', () => {
    it('ShopeeAdapter harus mengabaikan <script type="application/ld+json"> stale (Novilla) saat <h1> & URL adalah ASUS ROG Strix G16', () => {
        const prevWindow = global.window;
        const prevDoc = global.document;

        try {
            global.window = {
                location: new URL('https://shopee.co.id/ASUS-ROG-Strix-G16-Laptop-i.999888.777666')
            };

            const staleLdJson = JSON.stringify({
                '@type': 'Product',
                name: 'Novilla Kasur IceMint 90x200',
                url: 'https://shopee.co.id/Novilla-Kasur-i.1165288551.24918260613',
                offers: { price: '950000', priceCurrency: 'IDR' }
            });

            global.document = {
                title: 'ASUS ROG Strix G16 Laptop | Shopee Indonesia',
                querySelector(sel) {
                    if (sel === 'h1' || sel.includes('h1')) {
                        return { textContent: 'ASUS ROG Strix G16 Laptop' };
                    }
                    if (sel === '.product-briefing') {
                        return {};
                    }
                    return null;
                },
                querySelectorAll(sel) {
                    if (sel === 'script[type="application/ld+json"]') {
                        return [{ textContent: staleLdJson }];
                    }
                    return [];
                }
            };

            const { ShopeeAdapter } = require('../extension/adapters/shopee-adapter.js');
            const adapter = new ShopeeAdapter();
            const product = adapter.extractProduct();

            assert.ok(product);
            assert.strictEqual(product.title, 'ASUS ROG Strix G16 Laptop');
            assert.strictEqual(product.title.toLowerCase().includes('novilla'), false);
            assert.strictEqual(product.url, 'https://shopee.co.id/ASUS-ROG-Strix-G16-Laptop-i.999888.777666');
        } finally {
            global.window = prevWindow;
            global.document = prevDoc;
        }
    });

    it('Side Panel cacheKeyFor, isCacheValidForTab, dan listener chrome.tabs.onActivated/onUpdated harus mencegah stale product cache', () => {
        const { cacheKeyFor, isCacheValidForTab } = require('../extension/sidepanel/sidepanel.js');
        const js = fs.readFileSync(path.join(__dirname, '../extension/sidepanel/sidepanel.js'), 'utf8');

        const keyNovilla = cacheKeyFor({ id: 1, url: 'https://shopee.co.id/Novilla-Kasur-i.1165288551.24918260613' });
        const keyRog = cacheKeyFor({ id: 1, url: 'https://shopee.co.id/ASUS-ROG-Strix-G16-Laptop-i.999888.777666' });
        assert.notStrictEqual(keyNovilla, keyRog);

        assert.strictEqual(
            isCacheValidForTab(
                { product: { url: 'https://shopee.co.id/Novilla-Kasur-i.1165288551.24918260613', title: 'Novilla Kasur IceMint' } },
                { url: 'https://shopee.co.id/ASUS-ROG-Strix-G16-Laptop-i.999888.777666' }
            ),
            false
        );

        assert.strictEqual(
            isCacheValidForTab(
                { product: { url: 'https://shopee.co.id/ASUS-ROG-Strix-G16-Laptop-i.999888.777666', title: 'ASUS ROG Strix G16 Laptop' } },
                { url: 'https://shopee.co.id/ASUS-ROG-Strix-G16-Laptop-i.999888.777666?utm_source=test' }
            ),
            true
        );

        assert.ok(js.includes('chrome.tabs.onActivated'));
        assert.ok(js.includes('chrome.tabs.onUpdated'));
        assert.ok(js.includes('resetPanelState'));
    });
});
