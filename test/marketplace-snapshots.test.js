/**
 * test/marketplace-snapshots.test.js
 *
 * Pengujian recovery multi-marketplace berbasis ground truth View Page Source:
 * 1. Simulasi pemuatan serentak seluruh content_scripts[0] di satu vm.createContext()
 *    (memastikan 0 SyntaxError tabrakan BaseClass di Chrome isolated world).
 * 2. Ekstraksi terisolasi (tanpa window.__PAGE_TYPE__ / window.__PRODUCT_DETAIL_INITIAL_STATE__)
 *    terhadap contohproduk-tokped.html, contohproduk-lazada.html, ContohProduk-BliBli.html,
 *    dan contohproduk-shopee.html.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function unwrapViewSource(filePath) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const urlMatch = raw.match(/saved from url=\(\d+\)(https?:\/\/[^\s>]+)/);
    const origUrl = urlMatch ? urlMatch[1] : null;
    if (!raw.includes('line-content')) return { origUrl, content: raw };

    const lines = [];
    const re = /<td class="line-content">([\s\S]*?)<\/td><\/tr>/g;
    let m;
    while ((m = re.exec(raw)) !== null) {
        const plain = m[1]
            .replace(/<[^>]+>/g, '')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/&amp;/g, '&');
        lines.push(plain);
    }
    return { origUrl, content: lines.join('\n') };
}

function buildIsolatedDoc(html) {
    const scriptBodies = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)].map(m => ({
        attrs: m[1],
        textContent: m[2]
    }));

    const metaAttrs = [...html.matchAll(/<meta\s+([^>]+)>/gi)].map(m => {
        const attrStr = m[1];
        const prop = (attrStr.match(/property=["']?([^"'\s>]+)/i) || [])[1] || '';
        const name = (attrStr.match(/name=["']?([^"'\s>]+)/i) || [])[1] || '';
        const content = (attrStr.match(/content=["']([^"']*)["']/i) || attrStr.match(/content=([^\s>]+)/i) || [])[1] || '';
        return { prop, name, content };
    });

    return {
        querySelector(sel) {
            const propMatch = sel.match(/^meta\[property="([^"]+)"\]$/);
            if (propMatch) {
                const found = metaAttrs.find(m => m.prop === propMatch[1]);
                return found ? { getAttribute: (k) => (k === 'content' ? found.content : null) } : null;
            }
            const nameMatch = sel.match(/^meta\[name="([^"]+)"\]$/);
            if (nameMatch) {
                const found = metaAttrs.find(m => m.name === nameMatch[1]);
                return found ? { getAttribute: (k) => (k === 'content' ? found.content : null) } : null;
            }
            if (sel === 'script[type="text/mfe-initial-data"]') {
                const found = scriptBodies.find(s => /text\/mfe-initial-data/i.test(s.attrs));
                return found ? { textContent: found.textContent } : null;
            }
            return null;
        },
        querySelectorAll(sel) {
            if (sel === 'script') {
                return scriptBodies.map(s => ({ textContent: s.textContent }));
            }
            if (sel === 'script[type="application/ld+json"]') {
                return scriptBodies.filter(s => /application\/ld\+json/i.test(s.attrs)).map(s => ({ textContent: s.textContent }));
            }
            if (sel === 'script[type="text/mfe-initial-data"]') {
                return scriptBodies.filter(s => /text\/mfe-initial-data/i.test(s.attrs)).map(s => ({ textContent: s.textContent }));
            }
            return [];
        }
    };
}

describe('Multi-Marketplace Content Script Isolation & Snapshot Extraction Recovery', () => {
    it('Seluruh content_scripts[0] harus dimuat bersamaan di satu vm.createContext tanpa SyntaxError BaseClass', () => {
        const sandbox = {
            console,
            setTimeout,
            clearTimeout,
            URL,
            URLSearchParams,
            chrome: { runtime: { onMessage: { addListener: () => { } } } },
            document: { querySelector: () => null, querySelectorAll: () => [], head: null }
        };
        sandbox.window = sandbox;
        sandbox.window.location = new URL('https://www.tokopedia.com/yiqii/produk-test');
        sandbox.globalThis = sandbox;
        sandbox.self = sandbox;

        const context = vm.createContext(sandbox);
        const contentScripts = [
            '../extension/shared/constant.js',
            '../extension/adapters/base-adapter.js',
            '../extension/adapters/shopee-adapter.js',
            '../extension/adapters/tokopedia-adapter.js',
            '../extension/adapters/lazada-adapter.js',
            '../extension/adapters/blibli-adapter.js',
            '../extension/shared/ai-client.js',
            '../extension/content/marketplace-detector.js'
        ];

        for (const rel of contentScripts) {
            const abs = path.join(__dirname, rel);
            vm.runInContext(fs.readFileSync(abs, 'utf8'), context, { filename: abs });
        }

        assert.strictEqual(typeof context.window.BaseAdapter, 'function');
        assert.strictEqual(typeof context.window.ShopeeAdapter, 'function');
        assert.strictEqual(typeof context.window.TokopediaAdapter, 'function');
        assert.strictEqual(typeof context.window.LazadaAdapter, 'function');
        assert.strictEqual(typeof context.window.BlibliAdapter, 'function');
        assert.strictEqual(typeof context.window.AIClient, 'function');
    });

    it('TokopediaAdapter harus mendeteksi CSR shell dari <script> __PAGE_TYPE__ di isolated world (tanpa window.__PAGE_TYPE__)', () => {
        const { origUrl, content } = unwrapViewSource(path.join(__dirname, '../contohproduk-tokped.html'));
        const prevWindow = global.window;
        const prevDoc = global.document;

        try {
            global.window = { location: new URL(origUrl) }; // sengaja TIDAK set __PAGE_TYPE__
            global.document = buildIsolatedDoc(content);
            const { TokopediaAdapter } = require('../extension/adapters/tokopedia-adapter.js');
            const adapter = new TokopediaAdapter();

            assert.strictEqual(adapter.matchesUrl(origUrl), true);
            assert.strictEqual(adapter.hasProductMarkers(), true);

            const product = adapter.extractProduct();
            assert.ok(product);
            assert.ok(product.title.toLowerCase().includes('lemari plastik lipat'));
            assert.strictEqual(product.seller, 'yiqii');
        } finally {
            global.window = prevWindow;
            global.document = prevDoc;
        }
    });

    it('LazadaAdapter harus mengekstrak judul, brand, foto, dan harga dari contohproduk-lazada.html (termasuk __moduleData__ + al:ios:url)', () => {
        const { origUrl, content } = unwrapViewSource(path.join(__dirname, '../contohproduk-lazada.html'));
        const prevWindow = global.window;
        const prevDoc = global.document;

        try {
            global.window = { location: new URL(origUrl) };
            global.document = buildIsolatedDoc(content);
            const { LazadaAdapter } = require('../extension/adapters/lazada-adapter.js');
            const adapter = new LazadaAdapter();

            assert.strictEqual(adapter.matchesUrl(origUrl), true);
            assert.strictEqual(adapter.hasProductMarkers(), true);

            const product = adapter.extractProduct();
            assert.ok(product);
            assert.ok(product.title.includes('OPPO A6c'));
            assert.strictEqual(product.brand, 'OPPO');
            assert.strictEqual(product.price, 2799000);
            assert.ok(product.imageUrl && product.imageUrl.startsWith('https://'));
        } finally {
            global.window = prevWindow;
            global.document = prevDoc;
        }
    });

    it('BlibliAdapter harus mengekstrak state dari <script> __PRODUCT_DETAIL_INITIAL_STATE__ di isolated world & menolak og:image homepage', () => {
        const { origUrl, content } = unwrapViewSource(path.join(__dirname, '../ContohProduk-BliBli.html'));
        const prevWindow = global.window;
        const prevDoc = global.document;

        try {
            global.window = { location: new URL(origUrl) }; // sengaja TIDAK set __PRODUCT_DETAIL_INITIAL_STATE__
            global.document = buildIsolatedDoc(content);
            const { BlibliAdapter } = require('../extension/adapters/blibli-adapter.js');
            const adapter = new BlibliAdapter();

            assert.strictEqual(adapter.matchesUrl(origUrl), true);
            assert.strictEqual(adapter.hasProductMarkers(), true);

            const product = adapter.extractProduct();
            assert.ok(product);
            assert.ok(product.title.includes('Seagate Harddisk Eksternal One Touch'));
            assert.strictEqual(product.price, 2799000);
            assert.strictEqual(product.originalPrice, 3899000);
            assert.strictEqual(product.brand, 'Seagate');
            assert.strictEqual(product.seller, 'Seagate Flagship Store');
            assert.strictEqual(product.rating, 5);
            assert.strictEqual(product.reviewCount, 38);
            assert.ok(product.imageUrl && !product.imageUrl.includes('homepage_fb_rebranding'));
            assert.ok(product.systemWarranty && product.systemWarranty.type === 'RESMI');
        } finally {
            global.window = prevWindow;
            global.document = prevDoc;
        }
    });

    it('ShopeeAdapter harus tetap mengekstrak contohproduk-shopee.html secara utuh setelah pembungkusan IIFE', () => {
        const { origUrl, content } = unwrapViewSource(path.join(__dirname, '../contohproduk-shopee.html'));
        const prevWindow = global.window;
        const prevDoc = global.document;

        try {
            global.window = { location: new URL(origUrl) };
            global.document = buildIsolatedDoc(content);
            const { ShopeeAdapter } = require('../extension/adapters/shopee-adapter.js');
            const adapter = new ShopeeAdapter();

            assert.strictEqual(adapter.matchesUrl(origUrl), true);
            assert.strictEqual(adapter.hasProductMarkers(), true);

            const product = adapter.extractProduct();
            assert.ok(product);
            assert.ok(product.title.includes('Novilla kasur IceMint'));
            assert.strictEqual(product.itemId, '24918260613');
            assert.strictEqual(product.shopId, '1165288551');
        } finally {
            global.window = prevWindow;
            global.document = prevDoc;
        }
    });
});
