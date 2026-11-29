/**
 * backend/src/providers/magpie-client.js (CR-011 / ADR-17)
 *
 * Magpie Data API Client (Prioritas 1).
 * Memanggil https://api.magpieiq.com/v1/search dengan Bearer Token dari process.env.MAGPIE_API_KEY.
 */

const axios = require('axios');
const { sanitizeQuery, buildNormalizedCandidate } = require('./base-client.js');

const MAGPIE_SEARCH_URL = process.env.MAGPIE_API_URL || 'https://api.magpieiq.com/v1/search';

/**
 * Mem-parsing respons JSON Magpie Data API (`data` atau `items`) ke NormalizedCandidate[].
 * @param {string} marketplace
 * @param {object} responseData
 * @returns {Array<object>}
 */
function parseMagpieResponse(marketplace, responseData) {
    const rawItems = responseData?.data || responseData?.items || responseData?.results;
    if (!Array.isArray(rawItems)) return [];

    const candidates = [];
    for (const item of rawItems) {
        if (!item || typeof item !== 'object') continue;
        const source = String(item.marketplace || item.platform || marketplace || 'tokopedia').toLowerCase();
        const candidate = buildNormalizedCandidate({
            source,
            url: item.url || item.product_url || item.link,
            title: item.title || item.name,
            price: item.price ?? item.price_idr ?? item.sale_price,
            rating: item.rating ?? item.stars ?? null,
            shopName: item.shop_name || item.seller || item.merchant || null,
            itemId: item.id || item.item_id || item.sku || null,
            imageUrl: item.image || item.image_url || item.imageUrl || item.thumbnail || null,
            raw: item
        });
        if (candidate) {
            candidate.provenance = 'magpie-data-api';
            candidates.push(candidate);
        }
    }
    return candidates;
}

/**
 * Mencari produk melalui Magpie Data API.
 * Mengembalikan [] jika MAGPIE_API_KEY tidak tersedia atau request gagal.
 * @param {string} marketplace
 * @param {string} query
 * @param {object} [options={}]
 * @returns {Promise<Array<object>>}
 */
async function searchWithMagpie(marketplace, query, options = {}) {
    const apiKey = options.apiKey || process.env.MAGPIE_API_KEY || '';
    if (!apiKey.trim()) return [];

    const cleanQuery = sanitizeQuery(query);
    if (!cleanQuery) return [];

    const cleanMarket = typeof marketplace === 'string' ? marketplace.trim().toLowerCase() : 'tokopedia';

    try {
        const response = await axios.get(MAGPIE_SEARCH_URL, {
            params: {
                query: cleanQuery,
                marketplace: cleanMarket,
                country: 'id',
                limit: options.limit || 20
            },
            headers: {
                'Authorization': `Bearer ${apiKey.trim()}`,
                'Accept': 'application/json'
            },
            timeout: options.timeoutMs || 15000
        });

        return parseMagpieResponse(cleanMarket, response?.data);
    } catch (err) {
        console.warn(`[Magpie] Request gagal (${err.message}), beralih ke fallback berikutnya.`);
        return [];
    }
}

module.exports = {
    MAGPIE_SEARCH_URL,
    parseMagpieResponse,
    searchWithMagpie
};
