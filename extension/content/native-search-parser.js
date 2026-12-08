/**
 * extension/content/native-search-parser.js
 * 
 * Content script pasif pada halaman pencarian marketplace (Shopee, Tokopedia, Lazada, Blibli).
 * Dijalankan dengan strategi Brief Active Window (ADR-04) dan dikendalikan oleh manifest deklaratif (ADR-06).
 * 
 * Karakteristik Ekstraksi Generik:
 * - Menggunakan string pattern yang dikonversi defensif via toRegExp() (ADR-03).
 * - Deteksi Hidrasi: Memastikan kartu memiliki link PDP terverifikasi dan memenuhi batas minTextLength.
 * - Anti-Iklan / Skeleton: Membuang kartu tanpa link PDP valid dan kartu promosi non-PDP.
 * - Hybrid Extraction: Atribut aria-label/title, regex harga/rating/terjual, dan selector modular.
 */

(function (root) {
'use strict';

/**
 * Mengonversi nilai ke RegExp jika memungkinkan, atau return null jika tidak valid
 * @param {RegExp|string|any} value 
 * @returns {RegExp|null}
 */
function toRegExp(value) {
    if (value instanceof RegExp) return value;
    if (typeof value === 'string' || value instanceof String) {
        let cleaned = String(value).trim();
        if (cleaned.startsWith('/') && /\/[gimsuy]*$/.test(cleaned)) {
            cleaned = cleaned.replace(/^\//, '').replace(/\/[gimsuy]*$/, '');
        }
        try {
            return new RegExp(cleaned);
        } catch (e) {
            console.warn('[SI] invalid regex pattern:', value);
            return null;
        }
    }
    return null;
}

/**
 * Memeriksa apakah halaman dicegat oleh challenge CAPTCHA atau login wall
 * @param {Document} doc 
 * @param {object} manifest 
 * @returns {boolean}
 */
function checkBlocked(doc, manifest) {
    const selectors = manifest?.blockedSelectors || [
        '.shopee-captcha',
        '.geetest_holder',
        '[class*="verify-wrap"]',
        '[class*="login-container"]',
        '[class*="modal-login"]',
        'form[action*="login"]',
        '[data-testid="challenge-container"]',
        '#nc_1_wrapper'
    ];

    for (const sel of selectors) {
        if (doc.querySelector && doc.querySelector(sel)) {
            return true;
        }
    }
    return false;
}

/**
 * Mengurai teks jumlah terjual secara seragam lintas 4 marketplace.
 * Menangani format Inggris ("29.8K sold" -> 29800) maupun Indonesia ("Terjual 3,4 rb" -> 3400).
 * @param {string|number} rawText
 * @param {{ allowBareUnit?: boolean }} [options]
 * @returns {number|null}
 */
function parseSoldText(rawText, options = {}) {
    if (typeof rawText === 'number') {
        return Number.isFinite(rawText) && rawText >= 0 ? Math.round(rawText) : null;
    }
    const text = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (!text) return null;

    const parseNumericWithUnit = (numRaw, unitRaw) => {
        const unit = String(unitRaw || '').toLowerCase().trim();
        let cleaned = String(numRaw || '').trim();
        if (!cleaned) return null;

        if (unit) {
            if (cleaned.includes(',') && cleaned.includes('.')) {
                cleaned = cleaned.replace(/,/g, '');
            } else if (cleaned.includes(',')) {
                cleaned = cleaned.replace(',', '.');
            } else if (/^\d+\.\d{3}$/.test(cleaned)) {
                cleaned = cleaned.replace(/\./g, '');
            }
            const base = parseFloat(cleaned);
            if (!Number.isFinite(base) || base < 0) return null;
            let mult = 1;
            if (unit === 'rb' || unit === 'k') mult = 1000;
            else if (unit === 'jt' || unit === 'm') mult = 1000000;
            return Math.round(base * mult);
        }

        const digits = cleaned.replace(/[^\d]/g, '');
        if (!digits) return null;
        const val = parseInt(digits, 10);
        return Number.isFinite(val) && val >= 0 ? val : null;
    };

    const prefixMatch = text.match(/\b(?:terjual|dibeli|sold)\s*[:.]?\s*([\d.,]+)\s*(rb|k|jt|m)?\+?/i);
    if (prefixMatch && prefixMatch[1]) {
        const parsed = parseNumericWithUnit(prefixMatch[1], prefixMatch[2]);
        if (parsed !== null) return parsed;
    }

    const suffixMatch = text.match(/([\d.,]+)\s*(rb|k|jt|m)?\+?\s*(?:terjual|sold|dibeli)\b/i);
    if (suffixMatch && suffixMatch[1]) {
        const parsed = parseNumericWithUnit(suffixMatch[1], suffixMatch[2]);
        if (parsed !== null) return parsed;
    }

    if (options.allowBareUnit) {
        const bareMatch = text.match(/^([\d.,]+)\s*(rb|k|jt|m)?\+?$/i);
        if (bareMatch && bareMatch[1]) {
            const parsed = parseNumericWithUnit(bareMatch[1], bareMatch[2]);
            if (parsed !== null) return parsed;
        }
    }

    return null;
}

/**
 * Memeriksa apakah elemen kartu merupakan slot iklan/sponsored yang harus dibuang.
 * @param {Element} card
 * @param {object} [manifest]
 * @returns {boolean}
 */
function isSponsoredCard(card, manifest) {
    if (!card) return false;
    const baseAdSelectors = [
        '[data-testid="topadsCPMWrapper"]',
        '[data-testid="CPMProductItem"]',
        'span.els-product-label.b-ads',
        '.b-ads',
        '.store-ads',
        '[data-qa-locator*="sponsored" i]'
    ];
    const manifestAdSelectors = Array.isArray(manifest?.sponsoredSelectors) ? manifest.sponsoredSelectors : [];
    const allSelectors = Array.from(new Set([...baseAdSelectors, ...manifestAdSelectors]));

    for (const sel of allSelectors) {
        try {
            if (typeof card.matches === 'function' && card.matches(sel)) return true;
            if (typeof card.closest === 'function' && card.closest(sel)) return true;
            if (typeof card.querySelector === 'function' && card.querySelector(sel)) return true;
        } catch (e) { }
    }
    return false;
}

const LAZADA_STAR_SCORE_MAP = {
    'Dy1nx': 1.0,
    'JhD+v': 0.9,
    'K8PID': 0.8,
    'i6t3-': 0.7,
    '+5T4q': 0.6,
    'B4Foa': 0.5,
    'fqfC4': 0.4,
    'TZlP8': 0.3,
    'yWGJ-': 0.2,
    '_4s-Xt': 0.1,
    'W1iJ5': 0.0
};

function extractLazadaStarRating(card) {
    if (!card || typeof card.querySelectorAll !== 'function') return null;
    try {
        const stars = Array.from(card.querySelectorAll('div.mdmmT i._9-ogB, i._9-ogB'));
        if (stars.length === 0) return null;
        let total = 0;
        let matched = 0;
        for (const star of stars) {
            const clsList = String(star.className || '').split(/\s+/);
            for (const c of clsList) {
                if (Object.prototype.hasOwnProperty.call(LAZADA_STAR_SCORE_MAP, c)) {
                    total += LAZADA_STAR_SCORE_MAP[c];
                    matched += 1;
                    break;
                }
            }
        }
        if (matched === 0) return null;
        const rounded = Math.round(total * 10) / 10;
        return rounded > 0 && rounded <= 5 ? rounded : null;
    } catch (e) {
        return null;
    }
}

function lookupJsonLdRating(doc, finalUrl, title) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return null;
    try {
        const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
        for (const script of scripts) {
            const text = (script.textContent || '').trim();
            if (!text) continue;
            if (!text.includes('aggregateRating')) continue;
            try {
                const parsedData = JSON.parse(text);
                const items = Array.isArray(parsedData)
                    ? parsedData
                    : (parsedData.itemListElement || [parsedData]);
                for (const item of items) {
                    const prod = item.item || item;
                    if (!prod) continue;
                    const itemUrl = String(prod.url || '');
                    const itemName = String(prod.name || '');
                    const urlMatched = itemUrl && finalUrl && (itemUrl === finalUrl || finalUrl.includes(itemUrl) || itemUrl.includes(finalUrl));
                    const nameMatched = title && itemName && (itemName.includes(title) || title.includes(itemName));
                    if (urlMatched || nameMatched) {
                        const rVal = parseFloat(String(prod.aggregateRating?.ratingValue || '').replace(',', '.'));
                        if (Number.isFinite(rVal) && rVal > 0 && rVal <= 5) {
                            return Math.round(rVal * 10) / 10;
                        }
                    }
                }
            } catch (e) { }
        }
    } catch (e) { }
    return null;
}

/**
 * Mengambil daftar kartu produk yang valid (telah terhidrasi dan bukan iklan/skeleton)
 * @param {Document} doc 
 * @param {object} manifest 
 * @returns {Array<Element>}
 */
function getValidCards(doc, manifest) {
    if (!doc || !manifest) return [];

    const minTextLength = manifest.hydrationCheck?.minTextLength || 30;
    const rejectRe = toRegExp(manifest.rejectPattern);
    const pdpRe = toRegExp(manifest.pdpPattern);

    // Cari kartu dengan selektor utama atau fallback
    const primarySelector = manifest.cardSelector || '[data-sqe="item"]';
    let rawCards = [];

    try {
        rawCards = Array.from(doc.querySelectorAll(primarySelector));
    } catch (e) {
        // Fallback jika selector :has() belum didukung lingkungan uji
        if (manifest.cardSelectorFallback) {
            try {
                rawCards = Array.from(doc.querySelectorAll(manifest.cardSelectorFallback));
            } catch (err) {
                rawCards = [];
            }
        }
    }

    if (rawCards.length === 0 && manifest.cardSelectorFallback) {
        try {
            rawCards = Array.from(doc.querySelectorAll(manifest.cardSelectorFallback));
        } catch (err) { }
    }

    const linkSelector = manifest.fields?.link?.selector || 'a[href]';

    return rawCards.filter(card => {
        if (!card) return false;
        if (isSponsoredCard(card, manifest)) {
            return false;
        }
        const linkEl = (typeof card.matches === 'function' && card.matches('a[href]'))
            ? card
            : (typeof card.querySelector === 'function' ? card.querySelector(linkSelector) : null);
        if (!linkEl) return false;

        const href = linkEl.getAttribute('href') || linkEl.href || '';
        if (!href) return false;

        if (rejectRe && rejectRe.test(href)) return false;
        if (pdpRe && !pdpRe.test(href)) return false;

        const text = (card.innerText || card.textContent || '').trim();
        if (text.length < minTextLength) return false;

        return true;
    });
}

/**
 * Helper: Menghasilkan base origin URL berdasarkan id marketplace
 * @param {string} marketplaceId 
 * @returns {string}
 */
function getMarketplaceOrigin(marketplaceId) {
    switch (marketplaceId) {
        case 'tokopedia': return 'https://www.tokopedia.com';
        case 'lazada': return 'https://www.lazada.co.id';
        case 'blibli': return 'https://www.blibli.com';
        case 'shopee':
        default: return 'https://shopee.co.id';
    }
}

/**
 * Mengekstrak field dari satu elemen kartu produk secara generik berdasarkan manifest
 * @param {Element} card 
 * @param {object} manifest 
 * @returns {object|null}
 */
function extractCard(card, manifest) {
    if (!card || !manifest) return null;
    if (isSponsoredCard(card, manifest)) {
        return null;
    }

    const linkSelector = manifest.fields?.link?.selector || 'a[href]';
    const linkEl = (typeof card.matches === 'function' && card.matches('a[href]'))
        ? card
        : (typeof card.querySelector === 'function' ? card.querySelector(linkSelector) : null);
    if (!linkEl) return null;

    let rawHref = linkEl.getAttribute('href') || linkEl.href || '';
    if (!rawHref) return null;

    const rejectRe = toRegExp(manifest.rejectPattern);
    const pdpRe = toRegExp(manifest.pdpPattern);

    // Tolak URL bukan PDP
    if (rejectRe && rejectRe.test(rawHref)) {
        return null;
    }
    if (pdpRe && !pdpRe.test(rawHref)) {
        return null;
    }

    // Bangun URL absolut
    let finalUrl = rawHref;
    if (finalUrl.startsWith('/')) {
        finalUrl = getMarketplaceOrigin(manifest.id) + finalUrl;
    }
    try {
        const parsed = new URL(finalUrl);
        // Bersihkan parameter tracking berlebih
        finalUrl = parsed.origin + parsed.pathname;
    } catch (e) { }

    const innerText = card.innerText || card.textContent || '';

    // 1. Ekstraksi Judul (Aria-label -> Selector -> Fallback Text)
    let title = '';
    const titleConfig = manifest.fields?.title || {};
    if (titleConfig.fromAriaLabel) {
        const ariaNode = card.getAttribute('aria-label')
            ? card
            : (typeof card.querySelector === 'function' ? card.querySelector('[aria-label^="Product card:"]') : null);
        const ariaLabel = ariaNode ? ariaNode.getAttribute('aria-label') : null;
        const ariaRe = toRegExp(titleConfig.fromAriaLabel);
        if (ariaLabel && ariaRe && ariaRe.test(ariaLabel)) {
            title = ariaLabel.replace(ariaRe, '').trim();
        } else if (ariaLabel) {
            title = ariaLabel.trim();
        }
    }

    if (!title && titleConfig.selector) {
        const titleEl = card.querySelector(titleConfig.selector);
        if (titleEl) {
            if (titleConfig.attribute) {
                title = (titleEl.getAttribute(titleConfig.attribute) || '').trim();
            }
            if (!title) {
                title = (titleEl.innerText || titleEl.textContent || '').trim();
            }
        }
    }

    if (!title && titleConfig.fallbackSelector) {
        const fbEl = card.querySelector(titleConfig.fallbackSelector);
        if (fbEl) {
            title = (fbEl.innerText || fbEl.textContent || '').trim();
        }
    }

    if (!title) {
        const lines = innerText.split('\n').map(l => l.trim()).filter(Boolean);
        title = lines[0] || '';
    }

    // 2. Ekstraksi Harga Akurat (v1.2.0: anti-diskon/voucher/cicilan/ongkir + rentang harga + kalibrasi rasio >= 5)
    let price = null;
    let priceMin = null;
    let priceMax = null;
    let hasPriceRange = false;

    const parseRangeFromText = (srcText) => {
        const str = String(srcText || '').replace(/\r/g, '');
        if (!str.trim()) return null;
        // Gabungkan "Rp\n12.000" yang terpecah span Shopee, lalu buang baris voucher/diskon/cicilan/ongkir
        const mergedRp = str.replace(/Rp\.?\s*\n+\s*([\d.]+)/gi, 'Rp$1');
        const cleanedLines = mergedRp
            .split(/\n+/)
            .filter((line) => !/\b(diskon|voucher|hemat|cashback|cicilan|angsuran|ongkir|gratis\s+ongkir|\/bln|per\s+bulan|koin|bonus)\b/i.test(line))
            .join(' ')
            .replace(/\s+/g, ' ');

        const normalizeVal = (rawDigits) => {
            const cleanDigits = String(rawDigits || '').replace(/\D/g, '');
            let pNum = parseInt(cleanDigits, 10);
            if (isNaN(pNum) || pNum < 100) return null;
            if (manifest.id === 'shopee' && pNum > 100000000) {
                pNum = Math.round(pNum / 100000);
            }
            return pNum >= 100 ? pNum : null;
        };

        const rangeMatch = cleanedLines.match(/Rp\.?\s*([\d.]+)\s*[-–—~]\s*Rp\.?\s*([\d.]+)/i);
        if (rangeMatch) {
            const pMin = normalizeVal(rangeMatch[1]);
            const pMax = normalizeVal(rangeMatch[2]);
            if (pMin && pMax && pMax >= pMin) {
                const calibrated = (pMax / pMin >= 5) ? pMax : pMin;
                return { price: calibrated, priceMin: pMin, priceMax: pMax, hasPriceRange: pMax > pMin };
            }
        }

        const priceRegex = toRegExp(manifest.fields?.price?.regex || 'Rp\\.?\\s*([\\d.]+)');
        const priceMatch = cleanedLines.match(priceRegex) || cleanedLines.match(/Rp\.?\s*([\d.]+)/i);
        if (priceMatch && priceMatch[manifest.fields?.price?.group || 1]) {
            const pSingle = normalizeVal(priceMatch[manifest.fields?.price?.group || 1]);
            if (pSingle) {
                return { price: pSingle, priceMin: pSingle, priceMax: pSingle, hasPriceRange: false };
            }
        }
        return null;
    };

    const priceConfig = manifest.fields?.price || {};
    let parsedPriceInfo = null;
    if (priceConfig.selector) {
        const priceEl = card.querySelector(priceConfig.selector);
        if (priceEl) {
            const pElText = priceEl.innerText || priceEl.textContent || '';
            parsedPriceInfo = parseRangeFromText(pElText);
            if (!parsedPriceInfo && manifest.id === 'blibli') {
                const bareDigits = pElText.replace(/\D/g, '');
                const bareVal = parseInt(bareDigits, 10);
                if (Number.isFinite(bareVal) && bareVal >= 100) {
                    parsedPriceInfo = { price: bareVal, priceMin: bareVal, priceMax: bareVal, hasPriceRange: false };
                }
            }
        }
    }
    if (!parsedPriceInfo) {
        let fallbackPriceText = innerText;
        if (typeof card.querySelectorAll === 'function') {
            const delEls = card.querySelectorAll('del, ._1m41m, .els-product__discount-price, .line-through, [class*="origin-price"], [data-testid="spnSRPProdPriceSlash"]');
            for (const delEl of delEls) {
                const dt = (delEl.innerText || delEl.textContent || '').trim();
                if (dt) fallbackPriceText = fallbackPriceText.replace(dt, ' ');
            }
        }
        parsedPriceInfo = parseRangeFromText(fallbackPriceText);
    }
    if (parsedPriceInfo) {
        price = parsedPriceInfo.price;
        priceMin = parsedPriceInfo.priceMin;
        priceMax = parsedPriceInfo.priceMax;
        hasPriceRange = parsedPriceInfo.hasPriceRange;
    }

    // Smart Fallback (CR-002 / ADR-09): Jika harga di kartu tidak ditemukan, cari dari <script type="application/ld+json"> di document
    if (price === null && typeof document !== 'undefined') {
        try {
            const scripts = document.querySelectorAll('script[type="application/ld+json"]');
            for (const script of scripts) {
                const text = script.textContent?.trim() || '';
                if (!text) continue;
                if (!text.includes(finalUrl) && (!title || !text.includes(title))) continue;
                try {
                    const parsedData = JSON.parse(text);
                    const items = Array.isArray(parsedData)
                        ? parsedData
                        : (parsedData.itemListElement || [parsedData]);

                    for (const item of items) {
                        const prod = item.item || item;
                        if (!prod) continue;
                        const itemUrl = prod.url || '';
                        const itemName = prod.name || '';
                        if (itemUrl === finalUrl || (title && itemName && itemName.includes(title))) {
                            const offer = Array.isArray(prod.offers) ? prod.offers[0] : prod.offers;
                            if (offer && offer.price) {
                                const pVal = Math.round(parseFloat(offer.price));
                                if (!isNaN(pVal) && pVal > 0) {
                                    price = pVal;
                                    break;
                                }
                            }
                        }
                    }
                } catch (e) { }
                if (price !== null) break;
            }
        } catch (e) { }
    }

    // 3. Ekstraksi Rating
    let rating = null;
    const ratingConfig = manifest.fields?.rating || {};
    if (ratingConfig.selector) {
        const ratingEl = card.querySelector(ratingConfig.selector);
        if (ratingEl) {
            const rText = ratingEl.innerText || ratingEl.textContent || '';
            const rRe = toRegExp(ratingConfig.fallbackRegex || '(\\d[.,]\\d)');
            const rMatch = rText.match(rRe);
            if (rMatch && rMatch[1]) {
                const rVal = parseFloat(rMatch[1].replace(',', '.'));
                if (!isNaN(rVal) && rVal >= 0 && rVal <= 5) rating = rVal;
            }
        }
    }

    if (rating === null && ratingConfig.afterSelector) {
        const starEl = card.querySelector(ratingConfig.afterSelector);
        if (starEl && starEl.nextElementSibling) {
            const nextText = starEl.nextElementSibling.innerText || '';
            const rVal = parseFloat(nextText.replace(',', '.'));
            if (!isNaN(rVal) && rVal >= 0 && rVal <= 5) rating = rVal;
        }
    }

    if (rating === null && manifest.id === 'lazada') {
        rating = extractLazadaStarRating(card);
        if (rating === null && card.ownerDocument) {
            rating = lookupJsonLdRating(card.ownerDocument, finalUrl, title);
        }
    }

    if (rating === null && ratingConfig.fallbackRegex) {
        const rMatch = innerText.match(toRegExp(ratingConfig.fallbackRegex));
        if (rMatch && rMatch[1]) {
            const rVal = parseFloat(rMatch[1].replace(',', '.'));
            if (!isNaN(rVal) && rVal >= 0 && rVal <= 5) rating = rVal;
        }
    }

    // 4. Ekstraksi Terjual (Sold - mendukung "29.8K sold", "Terjual 3,4 rb", "1,2RB+ terjual")
    let sold = null;
    const soldConfig = manifest.fields?.sold;
    if (soldConfig?.selector && typeof card.querySelector === 'function') {
        const soldEl = card.querySelector(soldConfig.selector);
        if (soldEl) {
            sold = parseSoldText(soldEl.innerText || soldEl.textContent || '', { allowBareUnit: true });
        }
    }
    if (sold === null) {
        sold = parseSoldText(innerText, { allowBareUnit: false });
    }
    if (sold === null && soldConfig) {
        const soldRegex = toRegExp(soldConfig.regex || '(\\d+)\\s*terjual');
        const soldMatch = innerText.match(soldRegex);
        if (soldMatch && soldMatch[soldConfig.group || 1]) {
            const sNum = parseSoldText(soldMatch[0], { allowBareUnit: true });
            if (sNum !== null) sold = sNum;
        }
    }

    // 5. Ekstraksi Lokasi Toko & 6. Nama Toko
    let location = null;
    let shopName = null;
    if (manifest.id === 'blibli' && typeof card.querySelectorAll === 'function') {
        const blibliSellerSpans = Array.from(card.querySelectorAll('.els-product__seller-left .els-product__seller-name'));
        if (blibliSellerSpans.length >= 1) {
            shopName = (blibliSellerSpans[0].innerText || blibliSellerSpans[0].textContent || '').trim() || null;
        }
        if (blibliSellerSpans.length >= 2) {
            location = (blibliSellerSpans[1].innerText || blibliSellerSpans[1].textContent || '').trim() || null;
        }
    }

    const locConfig = manifest.fields?.location;
    if (!location && locConfig?.selector && typeof card.querySelector === 'function') {
        const locEl = card.querySelector(locConfig.selector);
        if (locEl) {
            const ariaLoc = locEl.getAttribute?.('aria-label') || '';
            if (/^location-/i.test(ariaLoc)) {
                location = ariaLoc.replace(/^location-/i, '').trim() || null;
            }
            if (!location) {
                location = (locEl.innerText || locEl.textContent || '').trim() || null;
            }
        }
    }

    // 6. Ekstraksi Nama Toko (shopName)
    const shopConfig = manifest.fields?.shopName;
    if (!shopName && shopConfig && shopConfig.selector && typeof card.querySelector === 'function') {
        const shopEl = card.querySelector(shopConfig.selector);
        if (shopEl) {
            shopName = (shopEl.innerText || shopEl.textContent || '').trim() || null;
        }
    }

    // 7. Ekstraksi Gambar (imageUrl) (ADR-11)
    let imageUrl = null;
    const imageConfig = manifest.fields?.image;
    if (imageConfig?.selector) {
        let imgElements = [];
        if (typeof card.querySelectorAll === 'function') {
            try {
                imgElements = Array.from(card.querySelectorAll(imageConfig.selector));
            } catch (e) {
                imgElements = [];
            }
        }
        if (imgElements.length === 0 && typeof card.querySelector === 'function') {
            try {
                const singleImg = card.querySelector(imageConfig.selector);
                if (singleImg) imgElements = [singleImg];
            } catch (e) { }
        }

        const attributes = imageConfig.attributes || ['src', 'data-src', 'data-lazy-src', 'srcset'];
        const rejectPatterns = (imageConfig.rejectPatterns || ['data:image', 'blank', 'placeholder', '1x1'])
            .map(p => toRegExp(p))
            .filter(Boolean);
        const rejectAlts = new Set((imageConfig.rejectAltPatterns || [
            'custom-overlay', 'flag-label', 'rating-star', 'location-icon',
            'voucher-icon', 'promotion-label-icon', 'rating', 'shop badge', 'three dots', 'video sneakpeek'
        ]).map(a => String(a).toLowerCase()));
        const rejectClasses = (imageConfig.rejectClassPatterns || ['els-product__usp', 'els-product__seller-badge'])
            .map(c => String(c).toLowerCase());
        const isFileContext = typeof location !== 'undefined' && location && location.protocol === 'file:';

        for (const imgEl of imgElements) {
            if (String(imgEl.getAttribute?.('type') || '').toLowerCase() === 'thumb') continue;
            const imgCls = String(imgEl.className || '').toLowerCase();
            if (rejectClasses.some(rc => imgCls.includes(rc))) continue;
            const imgAlt = String(imgEl.getAttribute?.('alt') || '').trim().toLowerCase();
            if (imgAlt && rejectAlts.has(imgAlt)) continue;
            for (const attr of attributes) {
                let val = imgEl.getAttribute(attr);
                if (!val || typeof val !== 'string') continue;
                val = val.trim();
                if (!val) continue;
                if (/^data:image\//i.test(val) || val.toLowerCase().startsWith('data:image')) continue;

                if (attr === 'srcset' || val.includes(' ') || val.includes(',')) {
                    const firstPart = val.split(',')[0].trim().split(/\s+/)[0].trim();
                    if (firstPart) val = firstPart;
                }
                if (/^data:image\//i.test(val) || val.toLowerCase().startsWith('data:image')) continue;

                if (val.startsWith('//')) {
                    val = 'https:' + val;
                }

                const isRejected = rejectPatterns.some(rx => rx.test(val));
                if (isRejected) continue;

                if (/^https?:\/\//i.test(val) || (isFileContext && /\.(?:webp|jpe?g|png|avif)(?:[?#].*)?$/i.test(val))) {
                    imageUrl = val;
                    break;
                }
            }
            if (imageUrl) break;
        }
    }

    // 8. Fallback: Ekstraksi gambar generik dari tag <img> di dalam kartu jika selector manifest tidak menemukan hasil (CR-005)
    if (!imageUrl && card) {
        let fallbackImgEls = [];
        if (typeof card.querySelectorAll === 'function') {
            try {
                fallbackImgEls = Array.from(card.querySelectorAll('img'));
            } catch (e) {
                fallbackImgEls = [];
            }
        }
        const fallbackAttrs = ['src', 'data-src', 'data-lazy-src', 'srcset', 'data-orig-src'];
        const rejectPatterns = ['^data:image/', 'data:image', 'blank', 'placeholder', '1x1'].map(p => toRegExp(p)).filter(Boolean);
        const rejectAlts = new Set([
            'custom-overlay', 'flag-label', 'rating-star', 'location-icon',
            'voucher-icon', 'promotion-label-icon', 'rating', 'shop badge', 'three dots', 'video sneakpeek'
        ]);
        const isFileContext = typeof location !== 'undefined' && location && location.protocol === 'file:';

        for (const imgEl of fallbackImgEls) {
            if (String(imgEl.getAttribute?.('type') || '').toLowerCase() === 'thumb') continue;
            const imgCls = String(imgEl.className || '').toLowerCase();
            if (imgCls.includes('els-product__usp') || imgCls.includes('els-product__seller-badge')) continue;
            const imgAlt = String(imgEl.getAttribute?.('alt') || '').trim().toLowerCase();
            if (imgAlt && rejectAlts.has(imgAlt)) continue;
            for (const attr of fallbackAttrs) {
                let val = imgEl.getAttribute ? imgEl.getAttribute(attr) : null;
                if (!val || typeof val !== 'string') continue;
                val = val.trim();
                if (!val) continue;
                if (/^data:image\//i.test(val) || val.toLowerCase().startsWith('data:image')) continue;

                if (attr === 'srcset' || val.includes(' ') || val.includes(',')) {
                    const firstPart = val.split(',')[0].trim().split(/\s+/)[0].trim();
                    if (firstPart) val = firstPart;
                }
                if (/^data:image\//i.test(val) || val.toLowerCase().startsWith('data:image')) continue;

                if (val.startsWith('//')) {
                    val = 'https:' + val;
                }

                const isRejected = rejectPatterns.some(rx => rx.test(val));
                if (isRejected) continue;

                if (/^https?:\/\//i.test(val) || (isFileContext && /\.(?:webp|jpe?g|png|avif)(?:[?#].*)?$/i.test(val))) {
                    imageUrl = val;
                    break;
                }
            }
            if (imageUrl) break;
        }
    }

    return {
        title: title,
        price: price,
        priceMin: priceMin !== null ? priceMin : price,
        priceMax: priceMax !== null ? priceMax : price,
        hasPriceRange: hasPriceRange,
        url: finalUrl,
        imageUrl: imageUrl,
        rating: rating,
        sold: sold,
        location: location,
        shopName: shopName,
        source: manifest.id,
        provenance: 'native-assisted',
        raw: {
            innerTextSnippet: innerText.slice(0, 150)
        }
    };
}

// Alias untuk kompatibilitas ke belakang dengan test suite lama
const extractShopeeCard = extractCard;

/**
 * Menunggu hidrasi DOM selesai melalui polling 500ms dan mengekstrak kandidat
 * @param {Document} doc 
 * @param {object} manifest 
 * @param {Function} [onProgress] 
 * @returns {Promise<{ status: string, candidates?: Array<object>, reason?: string, count?: number }>}
 */
async function waitForHydrationAndExtract(doc, manifest, onProgress = null) {
    const minValidCards = manifest?.hydrationCheck?.minValidCards || 5;
    const timeoutMs = manifest?.hydrationCheck?.timeout || 15000;
    const pollingInterval = manifest?.hydrationCheck?.pollingInterval || 500;

    const startTime = Date.now();

    return new Promise((resolve) => {
        const intervalId = setInterval(() => {
            const elapsed = Date.now() - startTime;

            // 1. Cek Checkpoint Keamanan / CAPTCHA
            if (checkBlocked(doc, manifest)) {
                clearInterval(intervalId);
                return resolve({
                    status: 'BLOCKED',
                    reason: `Verifikasi keamanan / CAPTCHA terdeteksi di halaman ${manifest?.name || 'marketplace'}`
                });
            }

            // 2. Hitung Kartu Valid (bukan skeleton, ada link PDP)
            const validCards = getValidCards(doc, manifest);
            const count = validCards.length;

            if (typeof onProgress === 'function') {
                onProgress(count, minValidCards);
            }

            // 3. Syarat Selesai: Minimal kartu valid terhidrasi terpenuhi
            if (count >= minValidCards) {
                clearInterval(intervalId);

                const extracted = [];
                for (const card of validCards) {
                    const parsed = extractCard(card, manifest);
                    if (parsed && parsed.price !== null) {
                        extracted.push(parsed);
                    }
                }

                return resolve({
                    status: 'OK',
                    candidates: extracted,
                    count: extracted.length
                });
            }

            // 4. Syarat Timeout: Waktu habis (15 detik)
            if (elapsed >= timeoutMs) {
                clearInterval(intervalId);

                if (count > 0) {
                    const extracted = validCards
                        .map(c => extractCard(c, manifest))
                        .filter(p => p && p.price !== null);

                    return resolve({
                        status: 'OK',
                        candidates: extracted,
                        count: extracted.length
                    });
                }

                return resolve({
                    status: 'TIMEOUT',
                    reason: `Batas waktu hidrasi ${manifest?.name || 'marketplace'} habis (${timeoutMs / 1000}s) dengan kartu valid ${count}`
                });
            }
        }, pollingInterval);
    });
}

// Inisialisasi Chrome Runtime Listener jika berjalan di dalam browser tab (idempoten terhadap injeksi ulang)
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage && !root.__SI_NATIVE_SEARCH_LISTENER__) {
    root.__SI_NATIVE_SEARCH_LISTENER__ = true;
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'EXTRACT_SEARCH_RESULTS') {
            const manifest = request.manifest || (typeof window !== 'undefined' ? window.shopeeManifest : null);

            // Cek langsung jika langsung terblokir
            if (checkBlocked(document, manifest)) {
                sendResponse({ status: 'BLOCKED', reason: 'Tantangan keamanan terdeteksi' });
                return true;
            }

            waitForHydrationAndExtract(document, manifest, (current, total) => {
                try {
                    chrome.runtime.sendMessage({
                        action: 'SEARCH_PAGE_READY',
                        marketplace: manifest?.id || 'marketplace',
                        ready: true,
                        validCards: current
                    });
                } catch (e) { }
            }).then(result => {
                sendResponse(result);
            }).catch(err => {
                sendResponse({ status: 'ERROR', error: err.message });
            });

            return true; // Asynchronous sendResponse
        }
    });
}

const exportedParser = {
    toRegExp,
    parseSoldText,
    isSponsoredCard,
    checkBlocked,
    getValidCards,
    extractCard,
    extractShopeeCard,
    waitForHydrationAndExtract
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportedParser;
}
root.NativeSearchParser = exportedParser;
if (typeof window !== 'undefined') {
    window.NativeSearchParser = exportedParser;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
