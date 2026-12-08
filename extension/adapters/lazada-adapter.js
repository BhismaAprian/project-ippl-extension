/**
 * extension/adapters/lazada-adapter.js
 *
 * Lazada Adapter (IIFE UMD-Lite, bebas tabrakan global BaseClass):
 * - Layer 1: Schema.org JSON-LD (<script type="application/ld+json"> dengan @type Product)
 * - Layer 2: __moduleData__ inline script parsing (brand, desc, photo, skuInfos, tracking)
 * - Layer 3: OpenGraph Meta Tags & AppLink Meta Tag (al:ios:url / al:android:url) + URL price query
 * - Layer 4: Direct DOM Fallback (.pdp-mod-product-badge-title, .pdp-price, .seller-name__detail-name)
 *
 * Ground Truth: contohproduk-lazada.html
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

class LazadaAdapter extends BaseClass {
    get marketplaceName() {
        return 'lazada';
    }

    matchesUrl(url) {
        if (!url) return false;
        try {
            const parsedUrl = new URL(url);
            return parsedUrl.hostname.includes('lazada.co.id');
        } catch (e) {
            return false;
        }
    }

    hasProductMarkers() {
        try {
            const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
            if (/\/products\/.*-i\d+/i.test(pathname) || pathname.startsWith('/products/') || /-i\d+(-s\d+)?\.html/i.test(pathname)) {
                return true;
            }
            if (typeof document !== 'undefined') {
                const ogType = document.querySelector('meta[property="og:type"]')?.getAttribute('content');
                if (ogType === 'product') return true;
            }
        } catch (e) { }

        if (typeof document === 'undefined') return false;

        const markers = [
            'meta[property="og:type"][content="product"]',
            'script[type="application/ld+json"]',
            '.pdp-mod-product-badge-title',
            '.pdp-product-title',
            '#pdp-block-title',
            'h1.pdp-mod-product-badge-title',
            'h1'
        ];

        if (markers.some(selector => document.querySelector(selector) !== null)) {
            return true;
        }

        const scripts = document.querySelectorAll('script');
        for (const s of scripts) {
            if ((s.textContent || '').includes('__moduleData__')) {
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
            currency: 'IDR',
            rating: null,
            reviewCount: 0,
            seller: null,
            brand: null,
            imageUrl: null,
            description: '',
            url: (typeof window !== 'undefined' ? window.location.href : ''),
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

            // --- Layer 1: Schema.org JSON-LD (@type: Product) ---
            const jsonLdScripts = document.querySelectorAll('script[type="application/ld+json"]');
            for (const script of jsonLdScripts) {
                try {
                    const text = script.textContent?.trim();
                    if (!text) continue;
                    const parsed = JSON.parse(text);
                    const data = findProduct(parsed);
                    if (data) {
                        if (this.isStaleSsrState(data.name ? String(data.name).trim() : null, data.url || data.sku || null)) {
                            continue;
                        }
                        if (data.name) productData.title = String(data.name).trim();
                        if (data.description) productData.description = String(data.description).trim();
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
                        if (data.brand) {
                            productData.brand = typeof data.brand === 'object' ? (data.brand.name || null) : String(data.brand);
                        }
                        if (data.offers) {
                            const offer = Array.isArray(data.offers) ? data.offers[0] : data.offers;
                            const pRaw = offer.price !== undefined ? offer.price : offer.lowPrice;
                            if (pRaw !== undefined && pRaw !== null) {
                                const parsedP = parseFloat(pRaw);
                                if (!isNaN(parsedP) && parsedP > 0) productData.price = Math.round(parsedP);
                            }
                            if (offer.priceCurrency) productData.currency = offer.priceCurrency;
                            if (offer.url) productData.url = offer.url;
                            if (offer.seller?.name && offer.seller.name.trim()) {
                                productData.seller = offer.seller.name.trim();
                            }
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

            // --- Layer 2: __moduleData__ inline script state ---
            const allScripts = document.querySelectorAll('script');
            for (const s of allScripts) {
                const txt = s.textContent || '';
                if (!txt.includes('__moduleData__')) continue;
                const mod = extractBalancedJson(txt, '__moduleData__');
                const fields = mod?.data?.root?.fields;
                if (fields) {
                    if (!productData.title && fields.product?.title) {
                        productData.title = String(fields.product.title).trim();
                    }
                    if (!productData.brand && fields.product?.brand?.name) {
                        productData.brand = String(fields.product.brand.name).trim();
                    }
                    if (!productData.description && fields.product?.desc) {
                        productData.description = String(fields.product.desc).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                    }
                    if (!productData.imageUrl && fields.tracking?.pdt_photo) {
                        let img = String(fields.tracking.pdt_photo).trim();
                        if (img.startsWith('//')) img = 'https:' + img;
                        if (/^https?:\/\//i.test(img)) productData.imageUrl = img;
                    }
                    if (!productData.seller && fields.tracking?.seller_name && String(fields.tracking.seller_name).trim()) {
                        productData.seller = String(fields.tracking.seller_name).trim();
                    }
                    if (productData.price === null && fields.skuInfos) {
                        for (const sku of Object.values(fields.skuInfos)) {
                            const pVal = sku?.price?.salePrice?.value ?? sku?.price?.originalPrice?.value;
                            if (typeof pVal === 'number' && pVal >= 100) {
                                productData.price = Math.round(pVal);
                                break;
                            }
                        }
                    }
                    break;
                }
            }

            // --- Layer 3: OpenGraph & AppLink Meta Tags Fallback ---
            if (!productData.title) {
                const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content');
                if (ogTitle) productData.title = ogTitle.replace(/\s*\|\s*Lazada.*$/i, '').trim();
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

            if (productData.price === null) {
                const priceMeta = document.querySelector('meta[property="product:price:amount"]')?.getAttribute('content')
                    || document.querySelector('meta[property="og:price:amount"]')?.getAttribute('content');
                if (priceMeta) {
                    const parsedP = parseFloat(priceMeta);
                    if (!isNaN(parsedP) && parsedP > 0) productData.price = Math.round(parsedP);
                }
            }

            if (!productData.description) {
                productData.description = document.querySelector('meta[property="og:description"]')?.getAttribute('content') || '';
            }

            if (!productData.url || productData.url === 'about:blank') {
                const ogUrl = document.querySelector('meta[property="og:url"]')?.getAttribute('content');
                if (ogUrl) productData.url = ogUrl;
            }

            // Fallback harga dari AppLink Meta Tag (misal: lazada://id/d?...price%253A2799000...)
            if (productData.price === null) {
                const appLinkMeta = document.querySelector('meta[property="al:ios:url"]') ||
                    document.querySelector('meta[property="al:android:url"]');
                if (appLinkMeta) {
                    const content = appLinkMeta.getAttribute('content') || '';
                    try {
                        const decoded = decodeURIComponent(decodeURIComponent(content));
                        const priceMatch = decoded.match(/price[:=](\d+)/i);
                        if (priceMatch && priceMatch[1]) {
                            const parsed = parseInt(priceMatch[1], 10);
                            if (parsed > 0) productData.price = parsed;
                        }
                    } catch (e) { }
                }
            }

            // --- Layer 4: Direct DOM Fallback ---
            if (!productData.title) {
                const titleEl = document.querySelector('h1.pdp-mod-product-badge-title') || document.querySelector('h1');
                if (titleEl) productData.title = titleEl.textContent.trim();
            }

            if (productData.price === null) {
                const priceEl = document.querySelector('.pdp-price_type_normal')
                    || document.querySelector('.pdp-price')
                    || document.querySelector('.pdp-product-price')
                    || document.querySelector('.pdp-v2-product-price-content-salePrice-amount')
                    || document.querySelector('[class*="pdp-price"]');
                if (priceEl) {
                    const cleanDigits = priceEl.textContent.replace(/[^0-9]/g, '');
                    if (cleanDigits) productData.price = parseInt(cleanDigits, 10);
                }
            }

            if (!productData.seller) {
                const sellerEl = document.querySelector('.seller-name__detail-name')
                    || document.querySelector('[class*="seller-name"]');
                if (sellerEl && sellerEl.textContent.trim()) {
                    productData.seller = sellerEl.textContent.trim();
                }
            }

            if (!productData.rating) {
                const ratingEl = document.querySelector('.score-average')
                    || document.querySelector('[class*="score-average"]');
                if (ratingEl) {
                    const r = parseFloat(ratingEl.textContent.replace(',', '.'));
                    if (!isNaN(r) && r > 0 && r <= 5) productData.rating = r;
                }
            }
        }

        // Fallback harga dari query string URL Lazada jika HTML & DOM belum memuat harga
        if (productData.price === null && typeof window !== 'undefined' && window.location?.search) {
            try {
                const sp = new URLSearchParams(window.location.search);
                const rawQPrice = sp.get('price');
                if (rawQPrice) {
                    const num = Math.round(Number(rawQPrice));
                    if (!isNaN(num) && num >= 100) productData.price = num;
                }
                if (productData.rating === null && sp.get('ratingscore')) {
                    const r = parseFloat(sp.get('ratingscore'));
                    if (!isNaN(r) && r > 0 && r <= 5) productData.rating = Math.round(r * 10) / 10;
                }
                if (!productData.reviewCount && sp.get('review')) {
                    const rc = parseInt(sp.get('review'), 10);
                    if (!isNaN(rc) && rc >= 0) productData.reviewCount = rc;
                }
            } catch (_) { }
        }

        return productData.title ? productData : null;
    }

    /**
     * Ekstraksi ulasan pembeli DOM pasif untuk Lazada (NFR-09, non-blocking).
     */
    async extractReviews() {
        if (typeof document === 'undefined') return [];
        const reviews = [];
        const seen = new Set();
        const nodes = document.querySelectorAll(
            '.mod-reviews .item, .pdp-mod-review .item, [class*="review-item"]'
        );

        Array.from(nodes || []).slice(0, 25).forEach((node, idx) => {
            const textNode = node.querySelector?.('.item-content .content, .content, p') || node;
            const rawText = String(textNode?.textContent || '').replace(/\s+/g, ' ').trim();
            if (!rawText || rawText.length < 8 || seen.has(rawText)) return;
            seen.add(rawText);

            const skuText = node.querySelector?.('.skuInfo, [class*="sku"]')?.textContent?.trim() || '';
            const variant = skuText ? skuText.replace(/^(?:warna|color|variasi|sku)\s*:\s*/i, '').trim().slice(0, 64) : 'Varian Umum';
            const starNodes = node.querySelectorAll?.('.starCtn img[src*="TB19Zv"], .star-icon-active, [class*="star-fill"]').length || 0;
            const starRating = (starNodes >= 1 && starNodes <= 5) ? starNodes : 5;

            reviews.push({
                id: `lazada-idx-${idx}`,
                cmtId: node.getAttribute?.('data-review-id') || null,
                index: idx,
                author: node.querySelector?.('.middle span, .author')?.textContent?.trim() || null,
                rating: starRating,
                starRating,
                starBucket: starRating <= 2 ? `${starRating}_star` : 'all',
                variant,
                text: rawText.slice(0, 250)
            });
        });

        return reviews;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { LazadaAdapter };
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.LazadaAdapter = LazadaAdapter;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
