const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function createMockStorage(initial = {}) {
    const store = { ...initial };
    return {
        _store: store,
        async get(keys) {
            if (!keys) return { ...store };
            const arr = Array.isArray(keys) ? keys : [keys];
            const out = {};
            for (const k of arr) {
                if (Object.prototype.hasOwnProperty.call(store, k)) out[k] = store[k];
            }
            return out;
        },
        async set(obj) {
            Object.assign(store, obj);
        },
        async remove(keys) {
            const arr = Array.isArray(keys) ? keys : [keys];
            for (const k of arr) delete store[k];
        }
    };
}

test('ShopResearchBar.detectShopMeta: mengekstrak metadata ulasan & shopId akurat dari Contoh-Toko-Shopee.html', () => {
    const shopBar = require(path.join(ROOT, 'extension/content/shop-research-bar.js'));
    const html = fs.readFileSync(path.join(ROOT, 'Contoh-Toko-Shopee.html'), 'utf8');

    const overviewItems = [...html.matchAll(/<div class="section-seller-overview__item-text">([\s\S]{0,350}?)<\/div>\s*<\/div>/gi)]
        .map((m) => ({ textContent: m[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim() }));
    const prodHrefs = [...html.matchAll(/href="([^"]*-i\.\d+\.\d+[^"]*)"/g)]
        .slice(0, 5)
        .map((m) => ({ getAttribute: () => m[1] }));
    const h1Match = html.match(/<h1[^>]*class="[^"]*portrait-name[^"]*"[^>]*>([^<]+)<\/h1>/i);

    const mockDoc = {
        body: { innerText: 'Star+' },
        querySelector(sel) {
            if (sel.includes('portrait-name')) return h1Match ? { textContent: h1Match[1] } : null;
            return null;
        },
        querySelectorAll(sel) {
            if (sel.includes('section-seller-overview__item')) return overviewItems;
            if (sel.includes('-i.')) return prodHrefs;
            return [];
        }
    };

    const meta = shopBar.detectShopMeta(mockDoc, 'https://shopee.co.id/caoshop_', {
        marketplace: 'shopee',
        shopSlug: 'caoshop_'
    });

    assert.equal(meta.shopName, 'Caoshop_');
    assert.equal(meta.reportedTotalProducts, 140);
    assert.equal(meta.rating, 4.8);
    assert.equal(meta.reportedTotalReviews, 23000);
    assert.equal(meta.followerCount, 16800);
    assert.equal(meta.numericShopId, '541047791');
});

test('ShopResearchBar.detectShopMeta: mengekstrak metadata ulasan & tautan tab /review dari contoh-toko-tokopedia.html', () => {
    const shopBar = require(path.join(ROOT, 'extension/content/shop-research-bar.js'));
    const html = fs.readFileSync(path.join(ROOT, 'contoh-toko-tokopedia.html'), 'utf8');

    const nameMatch = html.match(/data-testid="shopNameHeader"[^>]*>([^<]+)</i);
    const rateIdx = html.indexOf('shopRatingDetailHeader');
    const rateChunk = rateIdx > -1 ? html.slice(rateIdx, rateIdx + 500).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
    const revHrefMatch = html.match(/href="(https:\/\/www\.tokopedia\.com\/[^"]+\/review)"/i);

    const mockDoc = {
        body: { innerText: 'YYTHome Official Store' },
        querySelector(sel) {
            if (sel.includes('shopNameHeader')) return nameMatch ? { textContent: nameMatch[1] } : null;
            if (sel.includes('shopRatingDetailHeader')) return { textContent: rateChunk };
            if (sel.includes('Ulasan') || sel.includes('/review')) return revHrefMatch ? { getAttribute: () => revHrefMatch[1] } : null;
            return null;
        },
        querySelectorAll() {
            return [];
        }
    };

    const meta = shopBar.detectShopMeta(mockDoc, 'https://www.tokopedia.com/yythome/product', {
        marketplace: 'tokopedia',
        shopSlug: 'yythome'
    });

    assert.equal(meta.shopName, 'YYTHome');
    assert.equal(meta.rating, 4.8);
    assert.equal(meta.reportedTotalReviews, 2863);
    assert.equal(meta.reportedTotalSold, 84000);
    assert.equal(meta.reviewTabUrl, 'https://www.tokopedia.com/yythome/review');
});

test('ShopResearchBar.extractTokopediaShopReviewsFromDom: ekstrak ulasan /review dengan productTitle & berhenti pada CAPTCHA ADR-08', () => {
    const shopBar = require(path.join(ROOT, 'extension/content/shop-research-bar.js'));
    const card1 = {
        querySelector(sel) {
            if (sel.includes('lblItemUlasan')) return { textContent: 'Bahannya adem tapi warna agak beda dari foto. Membantu' };
            if (sel.includes('icnStarRating')) return { getAttribute: () => 'bintang 2' };
            if (sel.includes('lblProductName')) {
                return { textContent: 'Hijab Voal Premium Laser Cut', getAttribute: () => 'https://www.tokopedia.com/yythome/hijab-voal' };
            }
            if (sel.includes('lblVarian')) return { textContent: 'Varian: Hitam' };
            if (sel.includes('lblReviewerName')) return { textContent: 'Sari' };
            return null;
        },
        querySelectorAll: () => []
    };

    const normalDoc = {
        querySelector: () => null,
        querySelectorAll(sel) {
            if (sel.includes('reviewCard')) return [card1];
            return [];
        }
    };
    const reviews = shopBar.extractTokopediaShopReviewsFromDom(normalDoc);
    assert.equal(reviews.length, 1);
    assert.equal(reviews[0].rating, 2);
    assert.equal(reviews[0].productTitle, 'Hijab Voal Premium Laser Cut');
    assert.equal(reviews[0].variant, 'Hitam');
    assert.equal(reviews[0].comment.includes('Membantu'), false);

    // ADR-08: jika halaman menampilkan challenge CAPTCHA, wajib return []
    const blockedDoc = {
        querySelector(sel) {
            if (sel.includes('captcha') || sel.includes('challenge')) return {};
            return null;
        },
        querySelectorAll: () => [card1]
    };
    const blockedRevs = shopBar.extractTokopediaShopReviewsFromDom(blockedDoc);
    assert.equal(blockedRevs.length, 0);
});

test('Service Worker: harvestShopReviewsInBackground memanen Tokopedia /review & Shopee Top-4 PDP serta sinkron ke Cloud', async () => {
    const sw = require(path.join(ROOT, 'extension/background/service-worker.js'));
    const cloudCalls = [];
    const mockCloud = {
        async upsertReviewIntelligence(rec) {
            cloudCalls.push({ table: 'review_intelligence', key: rec.entityKey, count: rec.reviews.length });
            return { ok: true };
        },
        async upsertShopSnapshot(shop) {
            cloudCalls.push({ table: 'shop_research_snapshots', id: shop.id, complaints: shop.lowStarComplaints.length });
            return { ok: true };
        }
    };

    // 1. Tokopedia /review path
    const tpStorage = createMockStorage({
        si_shop_research_v1: {
            'tokopedia::yythome': {
                id: 'tokopedia::yythome',
                marketplace: 'tokopedia',
                shopSlug: 'yythome',
                shopName: 'YYTHome',
                lowStarComplaints: []
            }
        }
    });
    const visitedTp = [];
    const tpRes = await sw.harvestShopReviewsInBackground(
        {
            marketplace: 'tokopedia',
            shopId: 'tokopedia::yythome',
            shopSlug: 'yythome',
            shopName: 'YYTHome',
            shopUrl: 'https://www.tokopedia.com/yythome/product',
            reviewTabUrl: 'https://www.tokopedia.com/yythome/review',
            reportedTotalReviews: 2863,
            topProducts: [{ title: 'Rak Dapur', url: 'https://www.tokopedia.com/yythome/rak-dapur', soldCount: 500 }]
        },
        {
            storage: tpStorage,
            cloudClient: mockCloud,
            async harvestUrlFn(url, mode) {
                visitedTp.push({ url, mode });
                return {
                    blocked: false,
                    reviews: [
                        { author: 'A', rating: 5, comment: 'Pengiriman sangat cepat dan kemasan rapi banget', productTitle: 'Rak Dapur' },
                        { author: 'B', rating: 1, comment: 'Packing tipis sehingga dus penyok saat tiba di rumah', productTitle: 'Rak Dapur' },
                        { author: 'C', rating: 4, comment: 'Kualitas bahan kokoh sesuai deskripsi', productTitle: 'Rak Sepatu' },
                        { author: 'D', rating: 2, comment: 'Salah kirim warna pesan hitam dikirim abu-abu', productTitle: 'Rak Sepatu' },
                        { author: 'E', rating: 5, comment: 'Seller ramah dan respon chat sangat cepat', productTitle: 'Rak Dapur' }
                    ]
                };
            }
        }
    );

    assert.equal(tpRes.ok, true);
    assert.equal(tpRes.totalCaptured, 5);
    assert.equal(tpRes.lowStarCount, 2);
    assert.equal(tpRes.cloudSynced, true);
    assert.equal(visitedTp[0].url, 'https://www.tokopedia.com/yythome/review');
    assert.equal(visitedTp[0].mode, 'tokopedia-shop-review');
    assert.equal(tpStorage._store.si_shop_research_v1['tokopedia::yythome'].lowStarComplaints.length, 2);

    // 2. Shopee Top-4 PDP multi-star path
    const spStorage = createMockStorage({
        si_shop_research_v1: {
            'shopee::caoshop_': {
                id: 'shopee::caoshop_',
                marketplace: 'shopee',
                shopSlug: 'caoshop_',
                shopName: 'Caoshop_',
                lowStarComplaints: []
            }
        }
    });
    const visitedSp = [];
    const spRes = await sw.harvestShopReviewsInBackground(
        {
            marketplace: 'shopee',
            shopId: 'shopee::caoshop_',
            shopSlug: 'caoshop_',
            shopName: 'Caoshop_',
            shopUrl: 'https://shopee.co.id/caoshop_',
            topProducts: [
                { title: 'Hijab Voal A', url: 'https://shopee.co.id/Hijab-A-i.541047791.111', soldCount: 2500 },
                { title: 'Pashmina B', url: 'https://shopee.co.id/Pashmina-B-i.541047791.222', soldCount: 1800 }
            ]
        },
        {
            storage: spStorage,
            cloudClient: mockCloud,
            async harvestUrlFn(url, mode) {
                visitedSp.push({ url, mode });
                return {
                    blocked: false,
                    reviews: [
                        { author: 'Dina', rating: 5, text: `Bahan adem lembut untuk ${url.slice(-3)}` },
                        { author: 'Lia', rating: 2, text: `Jahitan tepi agak kurang rapi pada ${url.slice(-3)}` }
                    ]
                };
            }
        }
    );

    assert.equal(spRes.ok, true);
    assert.equal(spRes.productsScanned, 2);
    assert.equal(spRes.totalCaptured, 4);
    assert.equal(spRes.lowStarCount, 2);
    assert.equal(visitedSp.every((v) => v.mode === 'shopee-pdp'), true);
    assert.ok(spRes.record.reviews.every((r) => Boolean(r.productTitle)), 'Setiap ulasan Shopee dari top produk wajib bertag productTitle');
    assert.ok(cloudCalls.some((c) => c.table === 'review_intelligence' && c.key === 'shop:shopee:shopee::caoshop_'));
});

test('Web Dashboard: ReviewAuditStudio & /riset-toko memuat Bedah Aspek Operasional, Performa Per-Produk & productTitle', () => {
    const storeSrc = fs.readFileSync(path.join(ROOT, 'web/src/lib/review-intelligence-store.ts'), 'utf8');
    const studioSrc = fs.readFileSync(path.join(ROOT, 'web/src/components/ReviewAuditStudio.tsx'), 'utf8');
    const risetTokoSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/riset-toko/page.tsx'), 'utf8');
    const auditorSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/api/ai/review-auditor/route.ts'), 'utf8');

    assert.match(storeSrc, /export function computeShopReviewBreakdown/);
    assert.match(storeSrc, /productTitle\?: string \| null/);
    assert.match(studioSrc, /Bedah Aspek Operasional Toko/);
    assert.match(studioSrc, /Performa Ulasan per Produk Toko/);
    assert.match(studioSrc, /rev\.productTitle/);
    assert.match(risetTokoSrc, /activeShopReviewCount/);
    assert.match(auditorSrc, /computeShopReviewBreakdown/);

    // Pastikan 0 em-dash pada UI baru/diubah
    assert.equal(studioSrc.includes('—'), false, 'ReviewAuditStudio.tsx dilarang mengandung em-dash');
});
