/**
 * backend/src/providers/base-client.js
 *
 * Shared query and NormalizedCandidate utilities for cloud discovery providers.
 */


const DEFAULT_PLACEHOLDER_IMAGE = 'https://placehold.co/300x300/F1F5F9/64748B?text=Produk';

const QUERY_NOISE_WORDS = new Set([
    'promo', 'diskon', 'murah', 'cod', 'terlaris', 'gratis', 'ongkir', 'terbaru',
    'ready', 'stock', 'stok', 'bisa', 'termurah', 'original', 'ori', 'garansi',
    'resmi', 'sale', 'best', 'seller', 'terpercaya', 'cashback', 'voucher', 'jual'
]);


/**
 * Shortens and cleans long product titles into 3-4 high-signal search words.
 * Prevents marketplace APIs from returning 0-2 results on overly specific sentences.
 * @param {string} query
 * @param {number} [maxWords=4]
 * @returns {string}
 */
function sanitizeQuery(query, maxWords = 4) {
    if (typeof query !== 'string') return '';
    const stripped = query
        .replace(/\[[^\]]*\]|\([^\)]*\)|\{[^\}]*\}/g, ' ')
        .replace(/[^\w\s.\-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (!stripped) return '';

    const rawTokens = stripped.split(' ').filter(Boolean);
    const meaningful = rawTokens.filter(t => !QUERY_NOISE_WORDS.has(t.toLowerCase()));
    const selected = (meaningful.length > 0 ? meaningful : rawTokens).slice(0, maxWords);
    return selected.join(' ').trim();
}


/**
 * Parses numeric or Rupiah-formatted price strings into integer IDR (>= 100),
 * or returns null when parsing fails (without discarding the candidate).
 * @param {number|string|null|undefined} priceInput
 * @returns {number|null}
 */
function parsePrice(priceInput) {
    if (priceInput === null || priceInput === undefined || priceInput === '') {
        return null;
    }
    if (typeof priceInput === 'number') {
        if (isNaN(priceInput) || priceInput <= 0) return null;
        const normalized = priceInput > 100000000 ? Math.round(priceInput / 100000) : Math.round(priceInput);
        return normalized >= 100 ? normalized : null;
    }
    if (typeof priceInput !== 'string') return null;

    const clean = priceInput
        .trim()
        .toLowerCase()
        .replace(/\u00a0/g, ' ');

    if (!clean) return null;

    const jtMatch = clean.match(/(?:rp|idr)?\s*(\d+(?:[.,]\d+)?)\s*(?:jt|juta)\b/i);
    if (jtMatch && jtMatch[1]) {
        const floatVal = parseFloat(jtMatch[1].replace(',', '.'));
        if (!isNaN(floatVal) && floatVal > 0) {
            return Math.round(floatVal * 1000000);
        }
    }

    const firstPart = clean
        .split(/[-–]/)[0]
        .replace(/^(?:rp|idr)\s*/i, '')
        .replace(/([.,]00|,-)\s*$/i, '')
        .trim();

    const digitsOnly = firstPart.replace(/[^\d]/g, '');
    if (!digitsOnly) return null;

    let num = parseInt(digitsOnly, 10);
    if (isNaN(num) || num <= 0) return null;
    if (num > 100000000) num = Math.round(num / 100000);
    return num >= 100 ? num : null;
}

/**
 * Normalizes rating values into range [0, 5] or null.
 * @param {number|string|null|undefined} ratingInput
 * @returns {number|null}
 */
function parseRating(ratingInput) {
    if (ratingInput === null || ratingInput === undefined || ratingInput === '') {
        return null;
    }
    const val = typeof ratingInput === 'number'
        ? ratingInput
        : parseFloat(String(ratingInput).replace(',', '.'));
    if (isNaN(val) || val <= 0) return null;
    return Math.min(5, Math.max(0, Math.round(val * 10) / 10));
}

/**
 * Resolves protocol-relative or path-relative marketplace URLs.
 * @param {string} rawUrl
 * @param {string} baseOrigin
 * @returns {string|null}
 */
function normalizeUrl(rawUrl, baseOrigin) {
    if (typeof rawUrl !== 'string') return null;
    let clean = rawUrl.trim();
    if (!clean) return null;

    if (clean.startsWith('//')) {
        clean = 'https:' + clean;
    } else if (clean.startsWith('/') && baseOrigin) {
        clean = baseOrigin.replace(/\/+$/, '') + clean;
    }

    return /^https?:\/\//i.test(clean) ? clean : null;
}

/**
 * Normalizes image URLs and falls back to DEFAULT_PLACEHOLDER_IMAGE when empty/invalid.
 * @param {string} rawImg
 * @returns {string}
 */
function normalizeImageUrl(rawImg) {
    if (typeof rawImg !== 'string') return DEFAULT_PLACEHOLDER_IMAGE;
    let clean = rawImg.trim();
    if (!clean) return DEFAULT_PLACEHOLDER_IMAGE;

    if (clean.startsWith('//')) {
        clean = 'https:' + clean;
    }
    if (!/^https?:\/\//i.test(clean)) return DEFAULT_PLACEHOLDER_IMAGE;

    const lower = clean.toLowerCase();
    if (lower.includes('placeholder') || lower.includes('1x1')) {
        return DEFAULT_PLACEHOLDER_IMAGE;
    }

    return clean;
}

/**
 * Builds a NormalizedCandidate conforming to SPEC.md Section 7.
 * Retains products even when price is null or imageUrl uses the placeholder fallback.
 * @param {object} params
 * @returns {object|null}
 */
function buildNormalizedCandidate({
    source,
    url,
    title,
    price,
    rating = null,
    shopName = null,
    itemId = null,
    imageUrl = null,
    baseOrigin = '',
    raw = null
}) {
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanUrl = normalizeUrl(url, baseOrigin);

    if (!cleanTitle || !cleanUrl) {
        return null;
    }

    const cleanPrice = parsePrice(price);
    const cleanImageUrl = normalizeImageUrl(imageUrl);

    return {
        source,
        marketplace: source,
        provenance: 'cloud-api',
        url: cleanUrl,
        title: cleanTitle,
        price: cleanPrice,
        rating: parseRating(rating),
        shopName: (typeof shopName === 'string' && shopName.trim()) ? shopName.trim() : null,
        itemId: itemId !== null && itemId !== undefined ? String(itemId).trim() : null,
        imageUrl: cleanImageUrl,
        observedAt: new Date().toISOString(),
        matchScore: 0,
        matchType: 'UNKNOWN',
        raw
    };
}

module.exports = {
    DEFAULT_PLACEHOLDER_IMAGE,
    sanitizeQuery,

    parsePrice,
    parseRating,
    normalizeUrl,
    normalizeImageUrl,
    buildNormalizedCandidate
};
