'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Setup mock Chrome globals before requiring extension modules
function installChromeMock() {
    const sessionStore = {};
    const localStore = {};

    global.chrome = {
        runtime: {
            getManifest: () => ({ version: '0.3.0' }),
            onMessage: { addListener: () => {} },
            sendMessage: () => Promise.resolve()
        },
        storage: {
            session: {
                get: async (keys) => {
                    if (Array.isArray(keys)) {
                        const out = {};
                        keys.forEach((k) => { if (k in sessionStore) out[k] = sessionStore[k]; });
                        return out;
                    }
                    return { ...sessionStore };
                },
                set: async (obj) => { Object.assign(sessionStore, obj); },
                remove: async (keys) => {
                    (Array.isArray(keys) ? keys : [keys]).forEach((k) => delete sessionStore[k]);
                }
            },
            local: {
                get: async (keys) => {
                    if (Array.isArray(keys)) {
                        const out = {};
                        keys.forEach((k) => { if (k in localStore) out[k] = localStore[k]; });
                        return out;
                    }
                    return { ...localStore };
                },
                set: async (obj) => { Object.assign(localStore, obj); },
                remove: async (keys) => {
                    (Array.isArray(keys) ? keys : [keys]).forEach((k) => delete localStore[k]);
                }
            },
            onChanged: { addListener: () => {} }
        },
        tabs: {
            onActivated: { addListener: () => {} },
            onUpdated: { addListener: () => {} },
            onRemoved: { addListener: () => {} }
        },
        alarms: {
            create: () => {},
            onAlarm: { addListener: () => {} }
        }
    };

    return { sessionStore, localStore };
}

function makeMockCard({ href, title, ariaLabel, priceText, ratingText, soldText, official = false, imgSrc = 'https://img.example.com/p.jpg' }) {
    const anchor = {
        tagName: 'A',
        href,
        matches: (sel) => sel === 'a[href]',
        getAttribute: (attr) => {
            if (attr === 'href') return href;
            if (attr === 'aria-label') return ariaLabel || `Product card: ${title}`;
            return null;
        }
    };
    const imgEl = {
        tagName: 'IMG',
        getAttribute: (attr) => {
            if (attr === 'src') return imgSrc;
            if (attr === 'alt') return official ? 'Official Store badge' : 'product image';
            if (attr === 'aria-label') return official ? 'Official' : '';
            return '';
        }
    };
    const textParts = [title, priceText, ratingText || '', soldText || '', official ? 'Official Store' : ''].filter(Boolean);
    return {
        innerText: textParts.join('\n'),
        textContent: textParts.join('\n'),
        matches: () => false,
        querySelector: (sel) => {
            if (!sel) return null;
            if (sel.includes('a[') || sel === 'a[href]') return anchor;
            if (sel === 'img') return imgEl;
            if (sel.includes('official') && official) return imgEl;
            return null;
        },
        querySelectorAll: (sel) => {
            if (sel && sel.includes('img')) return [imgEl];
            return [];
        }
    };
}

function makeMockSrpDoc({ cards = [], bodyText = 'Menampilkan 1-30 dari 240 produk', blocked = false }) {
    return {
        body: { innerText: bodyText, textContent: bodyText },
        querySelector: (sel) => {
            if (blocked && (sel.includes('captcha') || sel.includes('geetest') || sel.includes('verify-wrap'))) {
                return { tagName: 'DIV' };
            }
            return null;
        },
        querySelectorAll: (sel) => {
            if (sel && (sel.includes('[data-sqe="item"]') || sel.includes('divProductWrapper') || sel.includes('product-item') || sel.includes('blu-product'))) {
                return cards;
            }
            return [];
        }
    };
}

const { sessionStore } = installChromeMock();
const Sw = require('../extension/background/service-worker.js');
const Sidepanel = require('../extension/sidepanel/sidepanel.js');
const PdpUrlClassifier = require('../extension/shared/pdp-url-classifier.js');
const SrpCollector = require('../extension/content/srp-collector.js');

test('Bagian A: service-worker logs ephemeral tabs & pending URL into chrome.storage.session and sidepanel treats them as ephemeral', async () => {
    await Sw.markEphemeralUrlPending('https://shopee.co.id/search?keyword=laptop+rog');
    assert.equal(await Sidepanel.isEphemeralTab(999, 'https://shopee.co.id/search?keyword=laptop+rog'), true);
    assert.equal(await Sidepanel.isEphemeralTab(999, 'https://www.tokopedia.com/asus-rog'), false);

    await Sw.registerActiveTab(404);
    assert.ok(Array.isArray(sessionStore.si_ephemeral_tabs) && sessionStore.si_ephemeral_tabs.includes(404));
    assert.equal(await Sidepanel.isEphemeralTab(404, 'https://example.com'), true);

    await Sw.unregisterActiveTab(404);
    await Sw.clearEphemeralUrlPending();
    assert.equal(sessionStore.si_ephemeral_tabs.includes(404), false);
    assert.equal(await Sidepanel.isEphemeralTab(404, 'https://shopee.co.id/search?keyword=laptop+rog'), false);
});

test('Bagian A: shouldKeepPinnedSessionOnTabSwitch protects pinned or in-progress analysis', () => {
    // 1. Ephemeral background tab -> always ignore
    assert.deepEqual(
        Sidepanel.shouldKeepPinnedSessionOnTabSwitch({
            newTab: { id: 50 },
            pinned: { tabId: 10, isLocked: true },
            isBusy: false,
            isEphemeral: true
        }),
        { action: 'ignore', reason: 'ephemeral_tab' }
    );

    // 2. Manual tab switch while analysis is locked -> show non-destructive banner
    assert.deepEqual(
        Sidepanel.shouldKeepPinnedSessionOnTabSwitch({
            newTab: { id: 22 },
            pinned: { tabId: 10, isLocked: true, analysis: { product: {} } },
            isBusy: false,
            isEphemeral: false
        }),
        { action: 'show_banner', reason: 'pinned_session_active' }
    );

    // 3. Manual tab switch while analysis is actively running -> show non-destructive banner
    assert.deepEqual(
        Sidepanel.shouldKeepPinnedSessionOnTabSwitch({
            newTab: { id: 22 },
            pinned: { tabId: 10, isLocked: false },
            isBusy: true,
            isEphemeral: false
        }),
        { action: 'show_banner', reason: 'pinned_session_active' }
    );

    // 4. Returning back to pinned tab -> same_tab
    assert.deepEqual(
        Sidepanel.shouldKeepPinnedSessionOnTabSwitch({
            newTab: { id: 10 },
            pinned: { tabId: 10, isLocked: true },
            isBusy: false,
            isEphemeral: false
        }),
        { action: 'same_tab', reason: 'same_pinned_tab' }
    );

    // 5. No pinned session and idle -> safe to switch directly
    assert.deepEqual(
        Sidepanel.shouldKeepPinnedSessionOnTabSwitch({
            newTab: { id: 22 },
            pinned: { tabId: null, isLocked: false, analysis: null },
            isBusy: false,
            isEphemeral: false
        }),
        { action: 'switch', reason: 'no_pinned_session' }
    );
});

test('Bagian B: PdpUrlClassifier.classifyPageType distinguishes SRP, PDP, and OTHER across 4 marketplaces', () => {
    assert.deepEqual(
        { ...PdpUrlClassifier.classifyPageType('https://shopee.co.id/search?keyword=laptop+rog+strix') },
        { pageType: 'SRP', marketplace: 'shopee', keyword: 'laptop rog strix', reason: 'Halaman pencarian Shopee (SRP)' }
    );

    const tokpedSrp = PdpUrlClassifier.classifyPageType('https://www.tokopedia.com/search?st=product&q=mouse%20wireless');
    assert.equal(tokpedSrp.pageType, 'SRP');
    assert.equal(tokpedSrp.marketplace, 'tokopedia');
    assert.equal(tokpedSrp.keyword, 'mouse wireless');

    const lazadaSrp = PdpUrlClassifier.classifyPageType('https://www.lazada.co.id/catalog/?q=mechanical%20keyboard');
    assert.equal(lazadaSrp.pageType, 'SRP');
    assert.equal(lazadaSrp.marketplace, 'lazada');
    assert.equal(lazadaSrp.keyword, 'mechanical keyboard');

    const blibliSrp = PdpUrlClassifier.classifyPageType('https://www.blibli.com/cari/ssd%20nvme%201tb');
    assert.equal(blibliSrp.pageType, 'SRP');
    assert.equal(blibliSrp.marketplace, 'blibli');
    assert.equal(blibliSrp.keyword, 'ssd nvme 1tb');

    assert.equal(PdpUrlClassifier.classifyPageType('https://shopee.co.id/ASUS-ROG-Strix-G16-i.12345.67890').pageType, 'PDP');
    assert.equal(PdpUrlClassifier.classifyPageType('https://example.com/article').pageType, 'OTHER');
});

test('Bagian B: SrpCollector extracts, deduplicates progressively, and halts immediately on BLOCKED', async () => {
    const cards = [
        makeMockCard({
            href: 'https://shopee.co.id/ASUS-ROG-G16-i.101.201?sp_atk=abc',
            title: 'ASUS ROG Strix G16 RTX 4060',
            priceText: 'Rp 24.500.000',
            ratingText: '4.9',
            soldText: '12 terjual',
            official: true
        }),
        makeMockCard({
            href: 'https://shopee.co.id/ASUS-ROG-G16-i.101.201?sp_atk=xyz', // duplicate canonical URL
            title: 'ASUS ROG Strix G16 RTX 4060',
            priceText: 'Rp 24.500.000',
            ratingText: '4.9'
        }),
        makeMockCard({
            href: 'https://shopee.co.id/find_similar_products/i.101.202', // rejectPattern
            title: 'Produk Serupa',
            priceText: 'Rp 100.000'
        }),
        makeMockCard({
            href: 'https://shopee.co.id/ASUS-TUF-A15-i.101.203',
            title: 'ASUS TUF Gaming A15 Ryzen 7',
            priceText: 'Rp 15.900.000',
            ratingText: '4.7',
            soldText: '30 terjual'
        })
    ];

    const shopeeManifest = require('../extension/manifest/marketplace-manifest/shopee.js');
    const doc = makeMockSrpDoc({ cards });

    const extracted = SrpCollector.extractSrpCards(doc, shopeeManifest, 'https://shopee.co.id/search?keyword=laptop+asus', 'shopee');
    assert.equal(extracted.length, 3); // before map dedup; find_similar rejected

    const progressEvents = [];
    const finalState = await SrpCollector.collectProgressive({
        doc,
        manifest: shopeeManifest,
        url: 'https://shopee.co.id/search?keyword=laptop+asus',
        marketplace: 'shopee',
        keyword: 'laptop asus',
        targetCount: 2,
        scrollDelayMs: 5,
        disableScroll: true,
        onProgress: (p) => progressEvents.push(p)
    });

    assert.equal(finalState.status, 'completed');
    assert.equal(finalState.count, 2); // Deduplicated by canonical URL!
    assert.equal(finalState.estimatedTotal, 240);
    assert.ok(progressEvents.length >= 1);

    // Security / CAPTCHA check stops immediately (ADR-08)
    const blockedDoc = makeMockSrpDoc({ cards: [], blocked: true });
    const blockedState = await SrpCollector.collectProgressive({
        doc: blockedDoc,
        manifest: shopeeManifest,
        url: 'https://shopee.co.id/search?keyword=laptop',
        scrollDelayMs: 5,
        disableScroll: true
    });
    assert.equal(blockedState.status, 'blocked');
    assert.equal(blockedState.count, 0);
});

test('Bagian B: Sidepanel stats, quick filters, keyword history chips (2-step delete), CSV, and CSP/copy hygiene', () => {
    const items = [
        { title: 'Laptop ROG Strix G16', price: 24000000, rating: 4.9, sold: '10 terjual', marketplace: 'shopee', isOfficial: true, url: 'https://shopee.co.id/a-i.1.2' },
        { title: 'Laptop ROG Zephyrus', price: 28000000, rating: 4.3, sold: '4 terjual', marketplace: 'tokopedia', isOfficial: false, url: 'https://www.tokopedia.com/s/b' },
        { title: 'Laptop TUF Gaming', price: 16000000, rating: 4.6, sold: '20 terjual', marketplace: 'blibli', isOfficial: true, url: 'https://www.blibli.com/p/c/ps--123' }
    ];

    const stats = Sidepanel.computeSrpStats(items);
    assert.deepEqual(stats, { count: 3, validPriceCount: 3, min: 16000000, median: 24000000, max: 28000000 });

    const onlyOfficialHighRating = Sidepanel.filterSrpCandidates(items, { official: true, ratingHigh: true }, 'laptop');
    assert.equal(onlyOfficialHighRating.length, 2);

    let history = Sidepanel.saveSrpHistoryEntry([], { keyword: 'laptop rog', marketplace: 'shopee', url: 'https://shopee.co.id/search?keyword=laptop+rog', count: 30 });
    history = Sidepanel.saveSrpHistoryEntry(history, { keyword: 'mouse wireless', marketplace: 'tokopedia', url: 'https://www.tokopedia.com/search?q=mouse', count: 25 });
    assert.equal(history.length, 2);
    assert.equal(history[0].keyword, 'mouse wireless');

    history = Sidepanel.deleteSrpHistoryEntry(history, 'shopee::laptop rog');
    assert.equal(history.length, 1);
    assert.equal(history[0].marketplace, 'tokopedia');

    const csv = Sidepanel.buildSrpCsv(items);
    assert.ok(csv.startsWith('"Judul","Harga","Marketplace","Rating","Terjual","Official","URL"'));
    assert.ok(csv.includes('"Laptop ROG Strix G16"'));

    // Security & Antislop hygiene on sidepanel.html & sidepanel.js
    const html = fs.readFileSync(path.join(__dirname, '..', 'extension', 'sidepanel', 'sidepanel.html'), 'utf8');
    const js = fs.readFileSync(path.join(__dirname, '..', 'extension', 'sidepanel', 'sidepanel.js'), 'utf8');
    assert.equal(/\son[a-z]+\s*=/i.test(html), false, 'sidepanel.html must have zero inline event handlers (MV3 CSP)');
    assert.equal(html.includes('\u2014'), false, 'sidepanel.html must contain zero em dashes');
    assert.equal(js.includes('\u2014'), false, 'sidepanel.js UI copy must contain zero em dashes');
});
