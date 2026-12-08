/**
 * backend/src/providers/magpie-provider.js (Task T6.2)
 *
 * Prioritas 1 Discovery Provider: Magpie Data API dengan cache TTL 6 jam.
 * Router dapat beralih ke Exa Cloud saat request gagal, kosong, atau rate-limited.
 */

const axios = require('axios');
const { sanitizeQuery } = require('./base-client.js');
const { MAGPIE_SEARCH_URL, parseMagpieResponse } = require('./magpie-client.js');

const DEFAULT_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 jam

class MagpieProvider {
    /**
     * @param {object} [options={}]
     * @param {number} [options.ttlMs=21600000]
     * @param {Function} [options.httpGet]
     * @param {Function} [options.nowFn]
     */
    constructor(options = {}) {
        this.ttlMs = typeof options.ttlMs === 'number' ? options.ttlMs : DEFAULT_CACHE_TTL_MS;
        this.httpGet = options.httpGet || ((url, config) => axios.get(url, config));
        this.nowFn = options.nowFn || (() => Date.now());
        this.cache = new Map();
    }

    clearCache() {
        this.cache.clear();
    }

    buildCacheKey(marketplace, query) {
        return `${String(marketplace || 'all').trim().toLowerCase()}::${String(query || '').trim().toLowerCase()}`;
    }

    getCached(key) {
        const entry = this.cache.get(key);
        if (!entry) return null;
        if (this.nowFn() - entry.cachedAt >= this.ttlMs) {
            this.cache.delete(key);
            return null;
        }
        return entry.candidates;
    }

    setCached(key, candidates) {
        this.cache.set(key, {
            cachedAt: this.nowFn(),
            candidates
        });
    }

    /**
     * Mencari produk melalui Magpie Data API dengan cache 6 jam.
     * @param {string} marketplace
     * @param {string} query
     * @param {object} [options={}]
     * @returns {Promise<{ candidates: Array<object>, fromCache: boolean, rateLimited: boolean, error: string|null }>}
     */
    async search(marketplace, query, options = {}) {
        const apiKey = (options.apiKey ?? process.env.MAGPIE_API_KEY ?? '').trim();
        if (!apiKey) {
            return { candidates: [], fromCache: false, rateLimited: false, error: 'MAGPIE_API_KEY_MISSING' };
        }

        const cleanQuery = sanitizeQuery(query);
        if (!cleanQuery) {
            return { candidates: [], fromCache: false, rateLimited: false, error: 'EMPTY_QUERY' };
        }

        const cleanMarket = typeof marketplace === 'string' ? marketplace.trim().toLowerCase() : 'tokopedia';
        const cacheKey = this.buildCacheKey(cleanMarket, cleanQuery);

        if (!options.bypassCache) {
            const cached = this.getCached(cacheKey);
            if (cached) {
                return { candidates: cached, fromCache: true, rateLimited: false, error: null };
            }
        }

        try {
            const response = await this.httpGet(options.apiUrl || MAGPIE_SEARCH_URL, {
                params: {
                    query: cleanQuery,
                    marketplace: cleanMarket,
                    country: 'id',
                    limit: options.limit || 20
                },
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Accept': 'application/json'
                },
                timeout: options.timeoutMs || 15000
            });

            const candidates = parseMagpieResponse(cleanMarket, response?.data);
            if (candidates.length > 0) {
                this.setCached(cacheKey, candidates);
            }
            return { candidates, fromCache: false, rateLimited: false, error: null };
        } catch (err) {
            const status = err?.response?.status;
            const rateLimited = status === 429;
            console.warn(`[MagpieProvider] Request gagal (${err.message}), beralih ke fallback berikutnya.`);
            return {
                candidates: [],
                fromCache: false,
                rateLimited,
                error: rateLimited ? 'RATE_LIMITED' : (err.message || 'MAGPIE_ERROR')
            };
        }
    }
}

const defaultMagpieProvider = new MagpieProvider();

module.exports = {
    DEFAULT_CACHE_TTL_MS,
    MagpieProvider,
    defaultMagpieProvider
};
