/**
 * backend/src/services/discovery-router.js (Task T6.2)
 *
 * Discovery Router untuk pencarian produk lintas marketplace:
 *   Prioritas 1: Magpie Data API (magpie-provider.js, cache TTL 6 jam)
 *   Prioritas 2: Exa Neural Search Cloud API (EXA_API_KEY)
 *
 * Ekstraksi Shopee pada extension tetap menggunakan NativeSearchProtocol.
 */

const { defaultMagpieProvider } = require('../providers/magpie-provider.js');
const { searchWithExa } = require('../providers/exa-provider.js');

class DiscoveryRouter {
    /**
     * @param {object} [deps={}]
     */
    constructor(deps = {}) {
        this.magpie = deps.magpie || defaultMagpieProvider;
        this.exaSearch = deps.exaSearch || searchWithExa;
    }

    /**
     * Mencari kandidat produk pada satu marketplace dengan prioritas Magpie lalu Exa Cloud.
     * @param {string} marketplace
     * @param {string} query
     * @param {object} [options={}]
     * @returns {Promise<{ candidates: Array<object>, providerUsed: string, fromCache: boolean, delegatedToExtension?: boolean }>}
     */
    async search(marketplace, query, options = {}) {
        const market = String(marketplace || 'tokopedia').trim().toLowerCase();

        // Prioritas 1: Magpie Data API (TTL cache 6 jam)
        const magpieRes = await this.magpie.search(market, query, options);
        if (Array.isArray(magpieRes?.candidates) && magpieRes.candidates.length > 0) {
            return {
                candidates: magpieRes.candidates,
                providerUsed: 'magpie',
                fromCache: Boolean(magpieRes.fromCache)
            };
        }

        // Prioritas 2: Exa Neural Search Cloud API sebagai fallback.
        const exaCandidates = await this.exaSearch(market, query, options);
        const candidates = Array.isArray(exaCandidates) ? exaCandidates : [];
        return {
            candidates,
            providerUsed: candidates.length > 0 ? 'exa-cloud' : 'none',
            fromCache: false
        };
    }

    /**
     * Mencari lintas banyak marketplace secara paralel aman.
     * @param {string} query
     * @param {string[]} [marketplaces=['tokopedia', 'lazada', 'blibli', 'shopee']]
     * @param {object} [options={}]
     */
    async searchAcrossMarketplaces(query, marketplaces = ['tokopedia', 'lazada', 'blibli', 'shopee'], options = {}) {
        const settled = await Promise.allSettled(
            marketplaces.map(m => this.search(m, query, options))
        );
        const allCandidates = [];
        const metadata = {};

        settled.forEach((res, idx) => {
            const m = marketplaces[idx];
            if (res.status === 'fulfilled' && res.value) {
                allCandidates.push(...res.value.candidates);
                metadata[m] = {
                    providerUsed: res.value.providerUsed,
                    count: res.value.candidates.length,
                    fromCache: res.value.fromCache,
                    delegatedToExtension: Boolean(res.value.delegatedToExtension)
                };
            } else {
                metadata[m] = { providerUsed: 'error', count: 0 };
            }
        });

        return { candidates: allCandidates, metadata };
    }
}

const defaultDiscoveryRouter = new DiscoveryRouter();

module.exports = {
    DiscoveryRouter,
    defaultDiscoveryRouter
};
