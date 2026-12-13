/**
 * extension/adapters/blibli-adapter.js
 *
 * Blibli Adapter (IIFE UMD-Lite, bebas tabrakan global BaseClass):
 * - Layer 1: Window State Hydration (__PRODUCT_DETAIL_INITIAL_STATE__) dengan balanced JSON extractor
 *            Menyimpan data lengkap: nama produk, harga offered/listed, brand, merchant, ulasan, garansi.
 * - Layer 2: Schema.org JSON-LD & OpenGraph Meta Tags (dengan guard anti-homepage generik Blibli)
 * - Layer 3: Direct DOM Fallback (data-testid, .pdp__info, #product-info, h1)
 *
 * Ground Truth: ContohProduk-BliBli.html
 */

(function (root) {
    'use strict';

const BaseClass = (typeof window !== 'undefined' && window.BaseAdapter)
    ? window.BaseAdapter
    : (typeof require !== 'undefined' ? require('./base-adapter.js').BaseAdapter : (root.BaseAdapter || class {}));

function extractBalancedJson(text, marker) {
    if (!text || !marker) return null;
    const idx = text.indexOf(marker);
    if (idx === -1) return null;
    const startBrace = text.indexOf('{', idx + marker.length);
    if (startBrace === -1) return null;

    let depth = 0;
    let inString = false;
    let escapeNext = false;
    for (let i = startBrace; i < text.length; i++) {
        const ch = text[i];
        if (escapeNext) {
            escapeNext = false;
            continue;
        }
        if (ch === '\\' && inString) {
            escapeNext = true;
            continue;
        }
        if (ch === '"') {
            inString = !inString;
            continue;
        }
        if (!inString) {
            if (ch === '{') depth++;
            else if (ch === '}') {
                depth--;
                if (depth === 0) {
                    try {
                        return JSON.parse(text.slice(startBrace, i + 1));
                    } catch (_) {
                        return null;
                    }
                }
            }
        }
    }
    return null;
}

class BlibliAdapter extends BaseClass {
    get marketplaceName() {
        return 'blibli';
    }

    matchesUrl(url) {
        if (!url) return false;
        try {
            const parsedUrl = new URL(url);
            return parsedUrl.hostname.includes('blibli.com');
        } catch (e) {
            return false;
        }
    }

    hasProductMarkers() {
        try {
            const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
            if (pathname.includes('/p/')) {
                return true;
            }
            if (typeof window !== 'undefined' && window.__PRODUCT_DETAIL_INITIAL_STATE__) {
                return true;
            }
        } catch (e) { }

        if (typeof document === 'undefined') return false;

        const markers = [
            '#product-info',
            '[data-testid="productInfo"]',
            '[data-testid="productTitle"]',
            '[data-testid="bagRetailContextualDisplayPrice"]',
            '.pdp__info',
            '.pdp__info__product-info',
            'meta[property="og:type"][content="product"]'
        ];

        if (markers.some(selector => document.querySelector(selector) !== null)) {
            return true;
        }

        const scripts = document.querySelectorAll('script');
        for (const s of scripts) {
            if ((s.textContent || '').includes('__PRODUCT_DETAIL_INITIAL_STATE__')) {
                return true;
            }
        }
        return false;
    }

    extractProduct() {
        if (!this.hasProductMarkers()) return null;

        let productData = {
            marketplace: this.marketplaceName,
            source: this.marketplaceName,
            title: null,
            price: null,
            originalPrice: null,
            currency: 'IDR',
            rating: null,
            reviewCount: 0,
            seller: null,
            brand: null,
            imageUrl: null,
            description: '',
            systemWarranty: null,
            url: (typeof window !== 'undefined' ? window.location.href : ''),
            observedAt: new Date().toISOString()
        };

        // --- Layer 1: window.__PRODUCT_DETAIL_INITIAL_STATE__ ---
        let summary = null;
        if (typeof window !== 'undefined' && window.__PRODUCT_DETAIL_INITIAL_STATE__) {
            summary = window.__PRODUCT_DETAIL_INITIAL_STATE__['productDetail.product/summary'];
        }

        // Di Content Script isolated world, baca dari <script> tag menggunakan balanced JSON parser
        if (!summary && typeof document !== 'undefined') {
            const scripts = document.querySelectorAll('script');
            for (const script of scripts) {
                const text = script.textContent || '';
                if (text.includes('__PRODUCT_DETAIL_INITIAL_STATE__')) {
                    const parsed = extractBalancedJson(text, '__PRODUCT_DETAIL_INITIAL_STATE__');
                    if (parsed && parsed['productDetail.product/summary']) {
                        summary = parsed['productDetail.product/summary'];
                        break;
                    }
                }
            }
        }

        if (summary && this.isStaleSsrState(summary.name ? String(summary.name).trim() : null, summary.url || summary.productCode || null)) {
            summary = null;
        }

        if (summary) {
            if (summary.name) productData.title = String(summary.name).trim();
            if (summary.url) productData.url = summary.url;
            if (summary.brand?.name) productData.brand = summary.brand.name;
            if (summary.merchant?.name) productData.seller = summary.merchant.name;
            if (summary.uniqueSellingPoint) {
                productData.description = String(summary.uniqueSellingPoint).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            }

            if (summary.warranty && (summary.warranty.type || summary.warranty.text || summary.warranty.duration)) {
                productData.systemWarranty = {
                    type: summary.warranty.type || summary.warranty.text || null,
                    period: summary.warranty.duration || summary.warranty.text || null
                };
            }

            if (summary.price) {
                const offered = summary.price.offered;
                const listed = summary.price.listed;
                if (typeof offered === 'number' && offered > 0) {
                    productData.price = offered;
                } else if (typeof listed === 'number' && listed > 0) {
                    productData.price = listed;
                }
                if (typeof listed === 'number' && listed > 0) {
                    productData.originalPrice = listed;
                }
            }

            if (summary.review) {
                const rVal = summary.review.decimalRating || summary.review.rating;
                if (typeof rVal === 'number' && !isNaN(rVal)) {
                    productData.rating = rVal;
                }
                if (typeof summary.review.count === 'number') {
                    productData.reviewCount = summary.review.count;
                }
            }

            if (Array.isArray(summary.images) && summary.images.length > 0) {
                productData.imageUrl = summary.images[0].full || summary.images[0].thumbnail || null;
            }
        }

        // --- Layer 2: Schema.org JSON-LD & OpenGraph Fallback (Anti-Homepage Guard) ---
        if (typeof document !== 'undefined') {
            if (!productData.title) {
                const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content');
                if (ogTitle && !/Online Mall Blibli\.com/i.test(ogTitle)) {
                    productData.title = ogTitle.replace(/\s*\|\s*Blibli.*$/i, '').trim();
                }
            }

            if (!productData.imageUrl) {
                const ogImg = document.querySelector('meta[property="og:image"]')?.getAttribute('content')
                    || document.querySelector('meta[property="og:image:secure_url"]')?.getAttribute('content')
                    || document.querySelector('meta[name="twitter:image"]')?.getAttribute('content');
                if (ogImg && typeof ogImg === 'string' && ogImg.trim() && !ogImg.includes('homepage_fb_rebranding')) {
                    let cImg = ogImg.trim();
                    if (cImg.startsWith('//')) cImg = 'https:' + cImg;
                    if (/^https?:\/\//i.test(cImg)) productData.imageUrl = cImg;
                }
            }

            if (!productData.description) {
                productData.description = document.querySelector('meta[property="og:description"]')?.getAttribute('content') || '';
            }

            if (!productData.url || productData.url === 'about:blank') {
                const ogUrl = document.querySelector('meta[property="og:url"]')?.getAttribute('content');
                if (ogUrl && !/^https?:\/\/www\.blibli\.com\/?$/i.test(ogUrl.trim())) {
                    productData.url = ogUrl;
                }
            }

            const jsonLdScripts = document.querySelectorAll('script[type="application/ld+json"]');
            for (const script of jsonLdScripts) {
                try {
                    const text = script.textContent?.trim();
                    if (!text) continue;
                    const data = JSON.parse(text);
                    if (data['@type'] === 'Product' || data['@type'] === 'https://schema.org/Product') {
                        if (!productData.title && data.name) productData.title = String(data.name).trim();
                        if (productData.price === null && data.offers) {
                            const offer = Array.isArray(data.offers) ? data.offers[0] : data.offers;
                            const pRaw = offer?.price !== undefined ? offer.price : offer?.lowPrice;
                            if (pRaw !== undefined && pRaw !== null) {
                                const parsed = Math.round(parseFloat(pRaw));
                                if (!isNaN(parsed) && parsed > 0) productData.price = parsed;
                            }
                        }
                        if (!productData.imageUrl && data.image) {
                            const rawImg = Array.isArray(data.image)
                                ? data.image[0]
                                : (typeof data.image === 'object' ? data.image.url : data.image);
                            if (typeof rawImg === 'string' && rawImg.trim()) {
                                let cImg = rawImg.trim();
                                if (cImg.startsWith('//')) cImg = 'https:' + cImg;
                                if (/^https?:\/\//i.test(cImg)) productData.imageUrl = cImg;
                            }
                        }
                    }
                } catch (e) { }
            }

            if (productData.price === null) {
                const priceMeta = document.querySelector('meta[property="product:price:amount"]')?.getAttribute('content')
                    || document.querySelector('meta[property="og:price:amount"]')?.getAttribute('content');
                if (priceMeta) {
                    const parsedP = Math.round(parseFloat(priceMeta));
                    if (!isNaN(parsedP) && parsedP > 0) productData.price = parsedP;
                }
            }

            // --- Layer 3: Direct DOM Fallback ---
            if (!productData.title) {
                const titleEl = document.querySelector('[data-testid="productTitle"]')
                    || document.querySelector('.product__title')
                    || document.querySelector('h1');
                if (titleEl) productData.title = titleEl.textContent.trim();
            }

            if (productData.price === null) {
                const priceEl = document.querySelector('[data-testid="bagRetailContextualDisplayPrice"]')
                    || document.querySelector('.pdp-price')
                    || document.querySelector('[class*="price"]');
                if (priceEl) {
                    const cleanDigits = priceEl.textContent.replace(/[^0-9]/g, '');
                    if (cleanDigits) productData.price = parseInt(cleanDigits, 10);
                }
            }

            if (!productData.imageUrl) {
                const imgEl = document.querySelector('[data-testid="productImage"] img')
                    || document.querySelector('img[data-testid="productImage"]');
                const src = imgEl?.getAttribute('src') || imgEl?.getAttribute('data-src');
                if (src && /^https?:\/\//i.test(src.trim())) productData.imageUrl = src.trim();
            }
        }

        // --- Layer 4: URL Path Slug Fallback ---
        if (!productData.title && typeof window !== 'undefined' && window.location?.pathname) {
            try {
                const segments = window.location.pathname.split('/').filter(Boolean);
                if (segments[0] === 'p' && segments[1]) {
                    productData.title = segments[1].replace(/-/g, ' ').trim();
                }
            } catch (_) { }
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
                        const body = String(r?.reviewBody || r?.description || r?.name || '').replace(/\s+/g, ' ').trim();
                        if (!body || body.length < 5 || seen.has(body)) continue;
                        seen.add(body);
                        const ratingVal = Number(r?.reviewRating?.ratingValue || r?.ratingValue || 5);
                        const starRating = Number.isFinite(ratingVal) && ratingVal >= 1 && ratingVal <= 5 ? Math.round(ratingVal) : 5;
                        const author = typeof r?.author === 'string' ? r.author : (r?.author?.name || 'Pembeli');
                        out.push({
                            id: `blibli-ld-${out.length + 1}`,
                            cmtId: null,
                            index: out.length,
                            author,
                            rating: starRating,
                            starRating,
                            starBucket: starRating <= 2 ? `${starRating}_star` : 'all',
                            variant: 'Varian Umum',
                            text: body.slice(0, 280),
                            comment: body.slice(0, 280),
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
        const selector = '[data-testid="pdp-review-item"], [data-testid="review-item"], .review__card, .review__item, .b-review-item, .review-card';
        if ((doc.querySelectorAll(selector)?.length || 0) > 0) return;
        const anchor = doc.querySelector('#product-review, .review-section, [data-testid="pdp-review-section"]');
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
     * Ekstraksi ulasan pembeli DOM pasif untuk Blibli (NFR-09, ADR-08, non-blocking).
     */
    async extractReviews(options = {}) {
        const doc = options?.doc || (typeof document !== 'undefined' ? document : null);
        if (!doc) return [];
        if (doc.querySelector('.cf-turnstile, [id*="captcha"], [class*="captcha"]')) {
            return [];
        }
        if (!options?.skipEnsureLoaded) {
            await this.ensureReviewsLoaded(doc);
        }
        const reviews = [];
        const seen = new Set();
        const nodes = doc.querySelectorAll(
            '[data-testid="pdp-review-item"], [data-testid="review-item"], .review__card, .review__item, .b-review-item, .review-card, [class*="review-item"]'
        );

        Array.from(nodes || []).slice(0, 30).forEach((node, idx) => {
            const textNode = node.querySelector?.('.review__content, [data-testid="review-content"], .review-content, p') || node;
            const rawText = String(textNode?.textContent || '').replace(/\s+/g, ' ').trim();
            if (!rawText || rawText.length < 8 || seen.has(rawText)) return;
            seen.add(rawText);

            const varText = node.querySelector?.('.review__variant, [class*="variant"]')?.textContent?.trim() || '';
            const variant = varText ? varText.replace(/^varian\s*:\s*/i, '').trim().slice(0, 64) : 'Varian Umum';
            const starNodes = node.querySelectorAll?.('.blu-icon-star-filled, [class*="star-active"], svg[class*="star"]').length || 0;
            const starRating = (starNodes >= 1 && starNodes <= 5) ? starNodes : 5;

            reviews.push({
                id: `blibli-idx-${idx}`,
                cmtId: node.getAttribute?.('data-review-id') || null,
                index: idx,
                author: node.querySelector?.('.review__author, [class*="author"]')?.textContent?.trim() || 'Pembeli',
                rating: starRating,
                starRating,
                starBucket: starRating <= 2 ? `${starRating}_star` : 'all',
                variant,
                text: rawText.slice(0, 280),
                comment: rawText.slice(0, 280),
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
    module.exports = { BlibliAdapter };
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.BlibliAdapter = BlibliAdapter;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
