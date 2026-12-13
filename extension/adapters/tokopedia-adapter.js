/**
 * extension/adapters/tokopedia-adapter.js
 *
 * Tokopedia Adapter (IIFE UMD-Lite, bebas tabrakan global BaseClass):
 * - Layer 1: Schema.org JSON-LD (<script type="application/ld+json">)
 * - Layer 2: OpenGraph Meta Tags (og:title, og:image, product:price:amount)
 * - Layer 3: Direct DOM Selectors ([data-testid="pdpProductName"], [data-testid="lblPDPDetailProductName"], [data-testid="pdpMainPrice"], dll.)
 * - Layer 4: Isolated-World Script Scan (__PAGE_TYPE__) & URL Path Slug Fallback
 *
 * Ground Truth: contohproduk-tokped.html
 */

(function (root) {
    'use strict';

const BaseClass = (typeof window !== 'undefined' && window.BaseAdapter)
    ? window.BaseAdapter
    : (typeof require !== 'undefined' ? require('./base-adapter.js').BaseAdapter : (root.BaseAdapter || class {}));

const TOKOPEDIA_IGNORED_FIRST_SEGMENTS = new Set([
    'discovery', 'cart', 'user', 'search', 'promo', 'help', 'order-list', 'p',
    'find', 'hot', 'pulsa', 'keuangan', 'mitra', 'events', 'play', 'login',
    'register', 'bantuan', 'reksadana', 'tokopedia-seru'
]);

class TokopediaAdapter extends BaseClass {
    get marketplaceName() {
        return 'tokopedia';
    }

    matchesUrl(url) {
        if (!url) return false;
        try {
            return new URL(url).hostname.includes('tokopedia.com');
        } catch (e) {
            return false;
        }
    }

    hasProductMarkers() {
        let hasValidPdpPath = false;
        try {
            const href = (typeof window !== 'undefined' && window.location) ? window.location.href : '';
            if (href) {
                const parsedUrl = new URL(href);
                const pathname = parsedUrl.pathname.toLowerCase();
                const segments = pathname.split('/').filter(Boolean);
                if (segments.length < 2) {
                    return false;
                }
                if (TOKOPEDIA_IGNORED_FIRST_SEGMENTS.has(segments[0]) || segments[1] === 'etalase') {
                    return false;
                }
                if (segments[1].length >= 4) {
                    hasValidPdpPath = true;
                }
            }
        } catch (e) {
            return false;
        }

        // 1. Cek variabel global langsung (bila tersedia) atau via <script> tag di isolated world
        if (typeof window !== 'undefined' && window.__PAGE_TYPE__ && String(window.__PAGE_TYPE__).includes('productdetailpage')) {
            return true;
        }

        if (typeof document !== 'undefined') {
            const scripts = document.querySelectorAll('script');
            for (const s of scripts) {
                const txt = s.textContent || '';
                if (txt.includes('__PAGE_TYPE__') && txt.includes('productdetailpage')) {
                    return true;
                }
            }

            // 2. Cek OpenGraph Meta Tag
            const ogType = document.querySelector('meta[property="og:type"]')?.getAttribute('content');
            if (ogType && (ogType.includes('product') || ogType === 'og:product')) {
                return true;
            }

            // 3. Fallback Selector DOM Khas Tokopedia
            const markers = (typeof window !== 'undefined' && window.PRODUCT_PAGE_MARKERS?.tokopedia) || [
                '[data-testid="pdpProductName"]',
                '[data-testid="lblPDPDetailProductName"]',
                '[data-testid="pdpMainPrice"]',
                '[data-testid="lblPDPDetailProductPrice"]',
                '[data-testid="pdpMainImage"]',
                '[data-testid="PDPImageMain"]',
                '.product-summary',
                'meta[property="og:type"][content="product"]',
                'h1'
            ];

            if (markers.some(selector => document.querySelector(selector) !== null)) {
                return true;
            }
        }

        return hasValidPdpPath;
    }

    extractProduct() {
        if (!this.hasProductMarkers()) return null;

        let productData = {
            marketplace: this.marketplaceName,
            source: this.marketplaceName,
            title: null,
            price: null,
            currency: 'IDR',
            rating: null,
            reviewCount: 0,
            seller: null,
            imageUrl: null,
            description: '',
            url: (typeof window !== 'undefined' && window.location) ? window.location.href : '',
            observedAt: new Date().toISOString()
        };

        if (typeof document !== 'undefined') {
            const findProduct = (node) => {
                if (!node) return null;
                if (Array.isArray(node)) {
                    for (const item of node) {
                        const found = findProduct(item);
                        if (found) return found;
                    }
                    return null;
                }
                if (node['@graph'] && Array.isArray(node['@graph'])) {
                    return findProduct(node['@graph']);
                }
                const t = node['@type'];
                if (t === 'Product' || t === 'https://schema.org/Product' || (Array.isArray(t) && t.includes('Product'))) {
                    return node;
                }
                return null;
            };

            // --- A. Ekstraksi dari JSON-LD (Schema.org) ---
            const jsonLdScripts = document.querySelectorAll('script[type="application/ld+json"]');
            for (const script of jsonLdScripts) {
                try {
                    const parsed = JSON.parse(script.textContent);
                    const data = findProduct(parsed);
                    if (data) {
                        if (this.isStaleSsrState(data.name ? String(data.name).trim() : null, data.url || data.sku || null)) {
                            continue;
                        }
                        productData.title = data.name || productData.title;
                        if (data.description && !productData.description) {
                            productData.description = String(data.description).trim();
                        }

                        if (data.image) {
                            const rawImg = Array.isArray(data.image)
                                ? data.image[0]
                                : (typeof data.image === 'object' ? data.image.url : data.image);
                            if (typeof rawImg === 'string' && rawImg.trim()) {
                                let cImg = rawImg.trim();
                                if (cImg.startsWith('//')) cImg = 'https:' + cImg;
                                if (/^https?:\/\//i.test(cImg)) productData.imageUrl = cImg;
                            }
                        }

                        if (data.offers) {
                            const offer = Array.isArray(data.offers) ? data.offers[0] : data.offers;
                            const pRaw = offer.price || offer.lowPrice;
                            if (pRaw !== undefined && pRaw !== null) {
                                const parsedP = parseFloat(pRaw);
                                if (!isNaN(parsedP) && parsedP > 0) productData.price = Math.round(parsedP);
                            }
                            productData.currency = offer.priceCurrency || 'IDR';
                            if (offer.seller?.name) productData.seller = offer.seller.name;
                        }

                        if (data.aggregateRating) {
                            const rVal = parseFloat(data.aggregateRating.ratingValue);
                            if (!isNaN(rVal)) productData.rating = rVal;
                            const rCount = parseInt(data.aggregateRating.reviewCount, 10);
                            if (!isNaN(rCount)) productData.reviewCount = rCount;
                        }
                    }
                } catch (e) { }
            }

            // --- B. Fallback ke Meta Tags (OpenGraph) ---
            if (!productData.title) {
                const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content');
                if (ogTitle) productData.title = ogTitle.split('|')[0].trim();
            }

            if (!productData.imageUrl) {
                const ogImg = document.querySelector('meta[property="og:image"]')?.getAttribute('content')
                    || document.querySelector('meta[property="og:image:secure_url"]')?.getAttribute('content')
                    || document.querySelector('meta[name="twitter:image"]')?.getAttribute('content');
                if (ogImg && typeof ogImg === 'string' && ogImg.trim()) {
                    let cImg = ogImg.trim();
                    if (cImg.startsWith('//')) cImg = 'https:' + cImg;
                    if (/^https?:\/\//i.test(cImg)) productData.imageUrl = cImg;
                }
            }

            if (!productData.price) {
                const priceMeta = document.querySelector('meta[property="product:price:amount"]')?.getAttribute('content')
                    || document.querySelector('meta[property="og:price:amount"]')?.getAttribute('content');
                if (priceMeta) {
                    const parsedP = parseFloat(priceMeta);
                    if (!isNaN(parsedP) && parsedP > 0) productData.price = Math.round(parsedP);
                }
            }

            // --- C. Fallback ke Direct DOM Selectors ---
            if (!productData.title) {
                const titleEl = document.querySelector('[data-testid="pdpProductName"]')
                    || document.querySelector('[data-testid="lblPDPDetailProductName"]')
                    || document.querySelector('h1');
                if (titleEl) productData.title = titleEl.textContent.trim();
            }

            if (!productData.price) {
                const priceEl = document.querySelector('[data-testid="pdpMainPrice"]')
                    || document.querySelector('[data-testid="lblPDPDetailProductPrice"]')
                    || document.querySelector('[data-testid="lblPDPSubTotalMain"]')
                    || document.querySelector('.price');
                if (priceEl) {
                    const cleanPrice = priceEl.textContent.replace(/[^0-9]/g, '');
                    if (cleanPrice) productData.price = parseInt(cleanPrice, 10);
                }
            }

            if (!productData.imageUrl) {
                const imgEl = document.querySelector('[data-testid="PDPImageMain"] img')
                    || document.querySelector('[data-testid="pdpMainImage"] img')
                    || document.querySelector('img[data-testid="PDPImageMain"]');
                const src = imgEl?.getAttribute('src') || imgEl?.getAttribute('data-src');
                if (src && /^https?:\/\//i.test(src.trim())) {
                    productData.imageUrl = src.trim();
                }
            }

            if (!productData.rating) {
                const ratingEl = document.querySelector('[data-testid="lblPDPDetailProductRatingNumber"]');
                if (ratingEl) {
                    const r = parseFloat(ratingEl.textContent.replace(',', '.'));
                    if (!isNaN(r) && r > 0 && r <= 5) productData.rating = r;
                }
            }

            if (!productData.reviewCount) {
                const revEl = document.querySelector('[data-testid="lblPDPDetailProductRatingCount"]');
                if (revEl) {
                    const digits = revEl.textContent.replace(/[^0-9]/g, '');
                    if (digits) productData.reviewCount = parseInt(digits, 10);
                }
            }

            if (!productData.description) {
                const descEl = document.querySelector('[data-testid="lblPDPDescriptionProduk"]');
                if (descEl) productData.description = descEl.textContent.trim();
            }

            if (!productData.seller) {
                const sellerEl = document.querySelector('[data-testid="llbPDPFooterShopName"]')
                    || document.querySelector('[data-testid="lblPDPShopName"]')
                    || document.querySelector('a[href*="/shop/"]');
                if (sellerEl) productData.seller = sellerEl.textContent.trim();
            }
        }

        // --- D. Fallback ke URL Path Slug jika DOM belum terhidrasi ---
        if (!productData.title && typeof window !== 'undefined' && window.location?.pathname) {
            try {
                const segments = window.location.pathname.split('/').filter(Boolean);
                if (segments.length >= 2) {
                    const slug = segments[1].replace(/-\d+(-\d+)?$/, '');
                    if (slug) {
                        productData.title = slug.replace(/-/g, ' ').trim();
                    }
                    if (!productData.seller && segments[0]) {
                        productData.seller = segments[0];
                    }
                }
            } catch (e) { }
        }

        return productData.title ? productData : null;
    }

    _extractJsonLdReviews(doc = document) {
        if (!doc || typeof doc.querySelectorAll !== 'function') return [];
        const out = [];
        const seen = new Set();
        try {
            const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
            for (const sc of Array.from(scripts || [])) {
                const raw = (sc.textContent || '').trim();
                if (!raw) continue;
                let parsed;
                try { parsed = JSON.parse(raw); } catch (_) { continue; }
                const stack = Array.isArray(parsed) ? [...parsed] : [parsed];
                while (stack.length > 0 && out.length < 25) {
                    const node = stack.shift();
                    if (!node || typeof node !== 'object') continue;
                    if (Array.isArray(node['@graph'])) stack.push(...node['@graph']);
                    const revs = Array.isArray(node.review) ? node.review : (node.review && typeof node.review === 'object' ? [node.review] : []);
                    for (let i = 0; i < revs.length && out.length < 25; i++) {
                        const r = revs[i];
                        const body = String(r?.reviewBody || r?.description || '').replace(/\s+/g, ' ').trim();
                        if (!body || body.length < 5 || seen.has(body)) continue;
                        seen.add(body);
                        const ratingVal = Number(r?.reviewRating?.ratingValue || r?.ratingValue || 5);
                        const starRating = Number.isFinite(ratingVal) && ratingVal >= 1 && ratingVal <= 5 ? Math.round(ratingVal) : 5;
                        const author = typeof r?.author === 'string' ? r.author : (r?.author?.name || 'Pembeli');
                        out.push({
                            id: `tokopedia-ld-${out.length + 1}`,
                            cmtId: null,
                            index: out.length,
                            author,
                            rating: starRating,
                            starRating,
                            starBucket: starRating <= 2 ? `${starRating}_star` : 'all',
                            variant: 'Varian Umum',
                            text: body.slice(0, 300),
                            comment: body.slice(0, 300),
                            createdAt: r?.datePublished || new Date().toISOString()
                        });
                    }
                }
            }
        } catch (_) { }
        return out;
    }

    async ensureReviewsLoaded(doc = document) {
        if (!doc || typeof doc.querySelectorAll !== 'function') return;
        const selector = 'article[data-testid="reviewCard"], [data-testid="lblItemUlasan"], section[data-testid="pdpReviewSection"] article, [data-e2e="review-item"]';
        if ((doc.querySelectorAll(selector)?.length || 0) > 0) return;
        const anchor = doc.querySelector('#pdp_comp-review, [data-testid="pdpReviewSection"], [data-testid="reviewList"], [data-e2e="pdp-review-section"]');
        if (!anchor || typeof anchor.scrollIntoView !== 'function') return;
        const prevY = typeof window !== 'undefined' && typeof window.scrollY === 'number' ? window.scrollY : 0;
        try {
            anchor.scrollIntoView({ behavior: 'instant', block: 'start' });
            if (typeof window !== 'undefined' && typeof Event === 'function') {
                window.dispatchEvent(new Event('scroll', { bubbles: true }));
            }
            const started = Date.now();
            while (Date.now() - started < 800) {
                await new Promise((r) => setTimeout(r, 150));
                if ((doc.querySelectorAll(selector)?.length || 0) > 0) break;
            }
        } catch (_) { }
        try {
            if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
                window.scrollTo({ top: prevY, behavior: 'instant' });
            }
        } catch (_) { }
    }

    /**
     * Ekstraksi ulasan pembeli DOM pasif untuk Tokopedia & TikTok Shop / Shop|Tokopedia (NFR-09, ADR-08).
     */
    async extractReviews(options = {}) {
        const doc = options?.doc || (typeof document !== 'undefined' ? document : null);
        if (!doc) return [];
        // ADR-08: berhenti aman tanpa memaksa ekstraksi bila halaman menampilkan tantangan keamanan
        if (doc.querySelector('[data-testid="challenge-container"], [id*="captcha-verify"], [class*="secsdk-captcha"]')) {
            return [];
        }
        if (!options?.skipEnsureLoaded) {
            await this.ensureReviewsLoaded(doc);
        }
        const reviews = [];
        const seen = new Set();
        const nodes = doc.querySelectorAll(
            'article[data-testid="reviewCard"], [data-testid="lblItemUlasan"], section[data-testid="pdpReviewSection"] article, [data-e2e="review-item"], [data-testid*="review"], [class*="ReviewItem"], [class*="review-card"]'
        );

        Array.from(nodes || []).slice(0, 35).forEach((node, idx) => {
            const textNode = node.querySelector?.('[data-testid="lblItemUlasan"], [class*="review-content"], [data-e2e="review-content"], p, span') || node;
            const rawText = String(textNode?.textContent || '')
                .replace(/\b(Lihat Balasan|Membantu|Selengkapnya|Laporkan)\b/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim();
            if (!rawText || rawText.length < 8 || seen.has(rawText)) return;
            seen.add(rawText);

            const varText = node.querySelector?.('[data-testid="lblVarian"], [class*="variant"], [class*="sku"]')?.textContent?.trim() || '';
            const variant = varText ? varText.replace(/^(?:varian|variasi|spec)\s*:\s*/i, '').trim().slice(0, 64) : 'Varian Umum';
            const starEl = node.querySelector?.('[data-testid="icnStarRating"], [aria-label*="bintang"], [aria-label*="star" i]');
            const aria = starEl?.getAttribute?.('aria-label') || '';
            const sm = aria.match(/([1-5])/);
            let starRating = sm ? parseInt(sm[1], 10) : 0;
            if (!starRating) {
                const activeStars = node.querySelectorAll?.('.star-active, [class*="star-fill"], svg[fill="#FFC400"], svg[fill="#FFB400"]')?.length || 0;
                starRating = activeStars >= 1 && activeStars <= 5 ? activeStars : 5;
            }

            reviews.push({
                id: `tokopedia-idx-${idx}`,
                cmtId: node.getAttribute?.('data-review-id') || null,
                index: idx,
                author: node.querySelector?.('[data-testid="lblReviewerName"], [data-e2e="reviewer-name"], .name')?.textContent?.trim() || 'Pembeli',
                rating: starRating,
                starRating,
                starBucket: starRating <= 2 ? `${starRating}_star` : 'all',
                variant,
                text: rawText.slice(0, 300),
                comment: rawText.slice(0, 300),
                createdAt: new Date().toISOString()
            });
        });

        if (reviews.length === 0) {
            return this._extractJsonLdReviews(doc);
        }
        return reviews;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { TokopediaAdapter };
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.TokopediaAdapter = TokopediaAdapter;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
