/**
 * extension/shared/provider-registry.js
 * 
 * Registry modular untuk mendaftarkan dan mengorkestrasi seluruh search provider.
 * Menyediakan pengurutan berbasis prioritas dan pengecekan ketersediaan provider.
 */

(function (root) {
    'use strict';

class ProviderRegistry {
    constructor() {
        this.providers = new Map();
    }

    /**
     * Mendaftarkan provider baru ke dalam registry
     * @param {object} provider - Objek yang mengimplementasikan BaseSearchProvider
     */
    registerProvider(provider) {
        if (!provider || typeof provider.getName !== 'function') {
            throw new Error('Provider must implement getName()');
        }

        const name = provider.getName();
        if (!name || typeof name !== 'string' || !name.trim()) {
            throw new Error('Provider getName() must return a non-empty string');
        }

        if (typeof provider.getPriority !== 'function') {
            throw new Error('Provider must implement getPriority()');
        }

        if (typeof provider.isAvailable !== 'function') {
            throw new Error('Provider must implement isAvailable()');
        }

        if (typeof provider.search !== 'function') {
            throw new Error('Provider must implement search()');
        }

        this.providers.set(name.trim().toLowerCase(), provider);
    }

    /**
     * Mengambil instance provider berdasarkan nama
     * @param {string} name 
     * @returns {object|undefined}
     */
    getProvider(name) {
        if (!name || typeof name !== 'string') return undefined;
        return this.providers.get(name.trim().toLowerCase());
    }

    /**
     * Mengambil seluruh provider terdaftar, terurut ascending berdasarkan prioritas.
     * @returns {Array<object>}
     */
    getProvidersByPriority() {
        return Array.from(this.providers.values()).sort((a, b) => {
            const pA = Number(a.getPriority()) || 999;
            const pB = Number(b.getPriority()) || 999;
            return pA - pB;
        });
    }

    /**
     * Mengambil provider yang saat ini siap digunakan (isAvailable === true),
     * tetap terurut ascending berdasarkan prioritas.
     * @returns {Promise<Array<object>>}
     */
    async getAvailableProviders() {
        const sorted = this.getProvidersByPriority();
        const available = [];

        for (const provider of sorted) {
            try {
                const isReady = await Promise.resolve(provider.isAvailable());
                if (isReady === true) {
                    available.push(provider);
                }
            } catch (err) {
                // Provider melempar error saat availability check, abaikan provider ini
            }
        }

        return available;
    }

    /**
     * Mengosongkan seluruh provider terdaftar (berguna untuk testing/reset)
     */
    clear() {
        this.providers.clear();
    }

    /**
     * Menjalankan pencarian bertingkat terstratifikasi per marketplace (ADR-12 / T4.14)
     * Kuota: Minimal 4 kandidat mentah per marketplace.
     * Fallback Scoped: Memanggil ExaProvider dengan includeDomains spesifik jika provider native
     * mengembalikan status BLOCKED, TIMEOUT, atau menghasilkan kurang dari 2 kandidat.
     * 
     * @param {string|object} queryOrFp - Kueri atau fingerprint produk
     * @param {object} [options={}] - Opsi pencarian { exaProvider, targetMarketplaces, minCandidatesPerPlatform }
     * @returns {Promise<Array<object>>} Kandidat terstratifikasi dan terdeduplikasi kanonikal
     */
    async searchStratified(queryOrFp, options = {}) {
        const targetMarketplaces = options.targetMarketplaces || ['shopee', 'tokopedia', 'lazada', 'blibli'];
        const minCandidates = options.minCandidatesPerPlatform || 4;
        const domainMap = {
            shopee: ['shopee.co.id'],
            tokopedia: ['tokopedia.com'],
            lazada: ['lazada.co.id'],
            blibli: ['blibli.com']
        };

        const exa = options.exaProvider || this.getProvider('exa');
        const resultsByMarketplace = {};
        for (const m of targetMarketplaces) {
            resultsByMarketplace[m] = [];
        }

        // 1. Jalankan pencarian native; Exa menangani fallback lintas domain di bawah.
        for (const m of targetMarketplaces) {
            if (resultsByMarketplace[m].length === 0) {
                const nativeProv = this.getProvider(`${m}-native`) || this.getProvider(m);
                if (nativeProv) {
                    try {
                        const isAvail = await Promise.resolve(nativeProv.isAvailable(options));
                        if (isAvail) {
                            const items = await nativeProv.search(queryOrFp, options);
                            if (Array.isArray(items)) {
                                resultsByMarketplace[m].push(...items);
                            }
                        }
                    } catch (err) {
                        console.info(`[ProviderRegistry] Provider ${m} terkendala (${err.status || err.message}). Menyiapkan Scoped Fallback.`);
                    }
                }
            }

            // 2. Evaluasi kuota kandidat: jika < 2 atau provider gagal, jalankan Scoped Fallback Exa
            if (resultsByMarketplace[m].length < 2 && exa) {
                try {
                    const exaAvail = await Promise.resolve(exa.isAvailable(options));
                    if (exaAvail) {
                        const scopedDomains = domainMap[m] || [`${m}.co.id`, `${m}.com`];
                        const exaOptions = {
                            ...options,
                            includeDomains: scopedDomains,
                            numResults: Math.max(10, minCandidates * 2)
                        };
                        const fallbackItems = await exa.search(queryOrFp, exaOptions);
                        if (Array.isArray(fallbackItems)) {
                            for (const fbItem of fallbackItems) {
                                if (!fbItem.provenance) fbItem.provenance = 'exa-scoped-fallback';
                                fbItem.marketplace = m;
                            }
                            resultsByMarketplace[m].push(...fallbackItems);
                        }
                    }
                } catch (exaErr) {
                    console.warn(`[ProviderRegistry] Scoped Fallback Exa untuk ${m} gagal:`, exaErr.message);
                }
            }
        }

        // 3. Alokasi kuota berimbang per marketplace (minimal 4 kandidat per platform) & Deduplikasi Kanonikal
        const seenUrls = new Set();
        const mergedCandidates = [];

        // Ronde 1: Ambil hingga minCandidates (minimal 4) per marketplace
        for (const m of targetMarketplaces) {
            const list = resultsByMarketplace[m] || [];
            const quota = list.slice(0, Math.max(minCandidates, 4));
            for (const item of quota) {
                const canonUrl = canonicalizeUrl(item.url);
                if (canonUrl && !seenUrls.has(canonUrl)) {
                    seenUrls.add(canonUrl);
                    item.canonicalUrl = canonUrl;
                    mergedCandidates.push(item);
                }
            }
        }

        // Ronde 2: Tambahkan sisa kandidat jika ada
        for (const m of targetMarketplaces) {
            const list = resultsByMarketplace[m] || [];
            if (list.length > minCandidates) {
                for (const item of list.slice(minCandidates)) {
                    const canonUrl = canonicalizeUrl(item.url);
                    if (canonUrl && !seenUrls.has(canonUrl)) {
                        seenUrls.add(canonUrl);
                        item.canonicalUrl = canonUrl;
                        mergedCandidates.push(item);
                    }
                }
            }
        }

        return mergedCandidates;
    }

    /**
     * Ekstraksi harga pasif dari <meta og:price:amount / product:price:amount / al:ios:url>
     * dan <script type="application/ld+json"> via HTTP GET standar (timeout <= 2500ms, ADR-08).
     */
    async _fetchPassiveMetadataPrice(candidate, referencePrice, exaProvider, fetchFn, timeoutMs = 2500) {
        if (!candidate || !candidate.url || typeof fetchFn !== 'function') return null;
        const mkt = (candidate.source || candidate.marketplace || '').toLowerCase();
        const urlLow = candidate.url.toLowerCase();
        const isEligibleMarket = ['blibli', 'lazada', 'tokopedia'].some(m => mkt.includes(m) || urlLow.includes(m));
        if (!isEligibleMarket) return null;

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timerId = controller
            ? setTimeout(() => { try { controller.abort(); } catch (_) { } }, Math.min(2500, timeoutMs || 2500))
            : null;

        const extractFn = (txt) => {
            if (exaProvider && typeof exaProvider.extractPriceExtended === 'function') {
                return exaProvider.extractPriceExtended(txt, referencePrice || 0);
            }
            if (exaProvider && typeof exaProvider.extractPrice === 'function') {
                return exaProvider.extractPrice(txt, referencePrice || 0);
            }
            return null;
        };

        try {
            const res = await fetchFn(candidate.url, {
                method: 'GET',
                headers: { 'Accept': 'text/html,application/xhtml+xml' },
                ...(controller ? { signal: controller.signal } : {})
            });
            if (!res || !res.ok || typeof res.text !== 'function') return null;
            const html = await res.text();
            if (!html || html.length < 50) return null;

            const metaMatch = html.match(/<meta[^>]+(?:property|name)=["'](?:og:price:amount|product:price:amount)["'][^>]+content=["']([^"']+)["']/i)
                || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:price:amount|product:price:amount)["']/i);
            if (metaMatch?.[1]) {
                const mp = extractFn(`Rp ${metaMatch[1]}`);
                if (mp && mp >= 100) return mp;
            }

            const iosMatch = html.match(/<meta[^>]+property=["']al:ios:url["'][^>]+content=["']([^"']+)["']/i);
            if (iosMatch?.[1]) {
                let decoded = iosMatch[1];
                try { decoded = decodeURIComponent(decodeURIComponent(decoded)); } catch (_) { }
                const pMatch = decoded.match(/[?&]price=(\d{4,9})/i);
                if (pMatch?.[1]) {
                    const lp = parseInt(pMatch[1], 10);
                    if (lp >= 1000) return lp;
                }
            }

            for (const ld of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
                const ldPrice = extractFn(ld[1]);
                if (ldPrice && ldPrice >= 100) return ldPrice;
            }

            return extractFn(html.slice(0, 60000));
        } catch (_) {
            return null;
        } finally {
            if (timerId) clearTimeout(timerId);
        }
    }

    /**
     * Orkestrasi Cascade Union (Resep H Penuh):
     * 1. Paralel: Partitioned Exa deep-lite x2 (Resep E) + Wide Exa auto (8-10/domain) + Magpie 24/7.
     * 2. Deduplikasi kanonikal (harga valid menimpa price === null).
     * 3. Price Rescue paralel: Passive HTML <head>/JSON-LD Fetch (<= 2500ms untuk Blibli/Lazada/Tokped)
     *    + Magpie /v1/shopee/get_pc (maks 3 URL Shopee, cap polling <= 8000ms).
     * 4. Opsional Native Tab Fallback untuk marketplace dengan < 2 kandidat berharga valid (<= 15000ms total).
     *
     * @param {string|object} queryOrFp
     * @param {object} [options={}]
     * @returns {Promise<{ candidates: Array<object>, telemetry: object }>}
     */
    async discoverCrossMarketCandidates(queryOrFp, options = {}) {
        const startedAt = Date.now();
        const totalBudgetMs = Math.min(15000, Number(options.totalBudgetMs) || 15000);
        const exa = options.exaProvider || this.getProvider('exa');
        const magpie = options.magpieProvider || this.getProvider('magpie');
        const normalizer = options.normalizer
            || (typeof require !== 'undefined' ? require('./candidate-normalizer.js') : (typeof window !== 'undefined' ? window.CandidateNormalizer : null));
        const activeFetch = options.fetchFn || exa?.fetchFn || (typeof fetch !== 'undefined' ? fetch : null);

        const telemetry = {
            exaCount: 0,
            exaDeepCount: 0,
            magpieCount: 0,
            passiveHtmlRescued: 0,
            hydratedCount: 0,
            nativeFallbackCount: 0,
            exaError: null,
            exaDeepError: null,
            magpieStatus: null,
            elapsedMs: 0
        };

        const exaAvail = exa ? await Promise.resolve(exa.isAvailable(options)).catch(() => false) : false;
        const magpieAvail = magpie ? await Promise.resolve(magpie.isAvailable(options)).catch(() => false) : false;

        const exaDeepPromise = (exaAvail && typeof exa.searchDeep === 'function' && options.enableDeepSearch !== false)
            ? exa.searchDeep(queryOrFp, { ...options, partitioned: options.partitioned !== false })
            : Promise.resolve([]);

        const exaAutoPromise = exaAvail
            ? exa.search(queryOrFp, { ...options, numResultsPerDomain: options.numResultsPerDomain || 8 })
            : Promise.resolve([]);

        const magpiePromise = magpieAvail
            ? magpie.search(queryOrFp, options)
            : Promise.resolve([]);

        const [deepSettled, autoSettled, magpieSettled] = await Promise.allSettled([
            exaDeepPromise,
            exaAutoPromise,
            magpiePromise
        ]);

        const rawDeep = deepSettled.status === 'fulfilled' && Array.isArray(deepSettled.value) ? deepSettled.value : [];
        if (deepSettled.status === 'rejected') {
            telemetry.exaDeepError = deepSettled.reason?.message || 'Exa deep search failed';
        }

        const rawAuto = autoSettled.status === 'fulfilled' && Array.isArray(autoSettled.value) ? autoSettled.value : [];
        if (autoSettled.status === 'rejected') {
            telemetry.exaError = autoSettled.reason?.message || 'Exa auto search failed';
        }

        const rawMagpie = magpieSettled.status === 'fulfilled' && Array.isArray(magpieSettled.value) ? magpieSettled.value : [];
        if (magpie?.lastStatus) {
            telemetry.magpieStatus = magpie.lastStatus;
        } else if (magpieSettled.status === 'rejected') {
            telemetry.magpieStatus = { ok: false, error: magpieSettled.reason?.message };
        }

        telemetry.exaDeepCount = rawDeep.length;
        telemetry.exaCount = rawDeep.length + rawAuto.length;
        telemetry.magpieCount = rawMagpie.length;

        const mergedMap = new Map();
        const mergeItem = (cand) => {
            if (!cand || !cand.url) return;
            const canon = canonicalizeUrl(cand.url);
            if (!canon) return;
            cand.canonicalUrl = canon;
            const existing = mergedMap.get(canon);
            if (!existing) {
                mergedMap.set(canon, cand);
                return;
            }
            const existingPriceValid = existing.price && existing.price >= 100;
            const incomingPriceValid = cand.price && cand.price >= 100;
            const mergedPrice = incomingPriceValid && !existingPriceValid
                ? cand.price
                : (existingPriceValid ? existing.price : (incomingPriceValid ? cand.price : null));

            mergedMap.set(canon, {
                ...existing,
                ...(incomingPriceValid && !existingPriceValid ? cand : {}),
                title: (existing.title && existing.title.length >= (cand.title || '').length) ? existing.title : (cand.title || existing.title),
                price: mergedPrice,
                shopName: existing.shopName || cand.shopName || null,
                rating: existing.rating || cand.rating || null,
                imageUrl: existing.imageUrl || cand.imageUrl || null,
                snippet: existing.snippet || cand.snippet || null,
                provenance: existing.provenance || cand.provenance
            });
        };

        for (const item of rawDeep) {
            const norm = typeof normalizer?.normalizeCandidate === 'function'
                ? normalizer.normalizeCandidate(item, item.marketplace || 'exa', 'exa-deep-lite', { allowNullPrice: true })
                : item;
            if (norm) {
                if (item.snippet && !norm.snippet) norm.snippet = item.snippet;
                mergeItem(norm);
            }
        }

        for (const item of rawAuto) {
            const norm = typeof normalizer?.normalizeCandidate === 'function'
                ? normalizer.normalizeCandidate(item, item.marketplace || 'exa', exa?.getProvenance?.() || 'exa-fallback', { allowNullPrice: true })
                : item;
            if (norm) {
                if (item.snippet && !norm.snippet) norm.snippet = item.snippet;
                mergeItem(norm);
            }
        }

        for (const item of rawMagpie) {
            const norm = typeof normalizer?.normalizeCandidate === 'function'
                ? normalizer.normalizeCandidate(item, item.source || item.marketplace || 'lazada', magpie?.getProvenance?.() || 'magpie-scraping-api', { allowNullPrice: true })
                : item;
            if (norm) {
                mergeItem(norm);
            }
        }

        const candidates = Array.from(mergedMap.values());
        const refPrice = options.rawProduct?.price || (typeof queryOrFp === 'object' ? queryOrFp?.price : 0) || 0;

        // Tahap Rescue Harga Paralel: Passive HTML <head>/JSON-LD + Magpie Shopee get_pc (maks 3 URL)
        const rescueTasks = [];

        if (options.enablePassiveHtmlRescue !== false && typeof activeFetch === 'function') {
            const htmlTargets = candidates
                .filter(c => c.price === null || c.price === undefined)
                .filter(c => {
                    const src = (c.source || c.marketplace || '').toLowerCase();
                    return ['blibli', 'lazada', 'tokopedia'].includes(src)
                        || /blibli\.com|lazada\.co\.id|tokopedia\.com/i.test(c.url || '');
                })
                .slice(0, 8);

            if (htmlTargets.length > 0) {
                rescueTasks.push(
                    Promise.allSettled(
                        htmlTargets.map(async (cand) => {
                            const remaining = totalBudgetMs - (Date.now() - startedAt);
                            if (remaining <= 500) return false;
                            const found = await this._fetchPassiveMetadataPrice(
                                cand,
                                refPrice,
                                exa,
                                activeFetch,
                                Math.min(2500, remaining)
                            );
                            if (found && found >= 100) {
                                cand.price = found;
                                cand.enrichmentSource = cand.enrichmentSource || 'passive-html-meta';
                                telemetry.passiveHtmlRescued++;
                                return true;
                            }
                            return false;
                        })
                    )
                );
            }
        }

        if (magpieAvail && typeof magpie.hydrateShopeePdp === 'function') {
            const maxHydrate = Math.min(3, Number(options.maxShopeeHydrate) || 3);
            const shopeeTargets = candidates
                .filter(c => c.price === null || c.price === undefined)
                .filter(c => (c.source || c.marketplace || '').toLowerCase().includes('shopee')
                    || (c.url || '').toLowerCase().includes('shopee.co.id'))
                .slice(0, maxHydrate);

            if (shopeeTargets.length > 0) {
                rescueTasks.push(
                    Promise.allSettled(
                        shopeeTargets.map(async (cand) => {
                            const remaining = totalBudgetMs - (Date.now() - startedAt);
                            if (remaining <= 1000) return false;
                            const detail = await magpie.hydrateShopeePdp(cand.url, {
                                ...options,
                                maxPollMs: Math.min(8000, remaining)
                            });
                            if (detail) {
                                if (detail.price && detail.price >= 100) cand.price = detail.price;
                                if (detail.rating && !cand.rating) cand.rating = detail.rating;
                                if (detail.shopName && !cand.shopName) cand.shopName = detail.shopName;
                                if (detail.imageUrl && !cand.imageUrl) cand.imageUrl = detail.imageUrl;
                                if (Array.isArray(detail.variants) && detail.variants.length > 0) {
                                    cand.variants = detail.variants;
                                }
                                cand.enriched = true;
                                cand.enrichmentSource = detail.enrichmentSource || 'magpie-shopee-get-pc';
                                telemetry.hydratedCount++;
                                return true;
                            }
                            return false;
                        })
                    )
                );
            }
        }

        if (rescueTasks.length > 0) {
            await Promise.allSettled(rescueTasks);
        }

        // Hitung distribusi kandidat berharga valid per marketplace sebelum mengevaluasi Native Tab Fallback
        const countPricedByMarket = () => {
            const counts = { shopee: 0, tokopedia: 0, lazada: 0, blibli: 0 };
            for (const c of mergedMap.values()) {
                if (!c.price || c.price < 100) continue;
                const m = (c.source || c.marketplace || '').toLowerCase();
                for (const key of Object.keys(counts)) {
                    if (m.includes(key) || (c.url || '').toLowerCase().includes(key)) {
                        counts[key]++;
                        break;
                    }
                }
            }
            return counts;
        };

        // Native Tab Fallback selektif untuk marketplace yang kandidat berharga validnya masih < 2 (prioritas Blibli & Shopee)
        if (options.enableNativeFallback === true) {
            const remainingBudget = totalBudgetMs - (Date.now() - startedAt);
            if (remainingBudget >= 2500) {
                const pricedCounts = countPricedByMarket();
                const fallbackMarkets = (options.nativeFallbackMarkets || ['blibli', 'shopee', 'lazada', 'tokopedia'])
                    .filter(m => (pricedCounts[m] || 0) < 2);

                const nativeTasks = [];
                for (const m of fallbackMarkets) {
                    const nativeProv = this.getProvider(`${m}-native`);
                    if (!nativeProv) continue;
                    nativeTasks.push((async () => {
                        try {
                            const avail = await Promise.resolve(nativeProv.isAvailable(options));
                            if (!avail) return;
                            const nativeItems = await nativeProv.search(queryOrFp, {
                                ...options,
                                timeout: Math.min(remainingBudget - 500, Number(options.nativeTimeoutMs) || 6000)
                            });
                            if (!Array.isArray(nativeItems)) return;
                            for (const item of nativeItems) {
                                const norm = typeof normalizer?.normalizeCandidate === 'function'
                                    ? normalizer.normalizeCandidate(item, m, 'native-assisted', { allowNullPrice: true })
                                    : item;
                                if (norm) {
                                    mergeItem(norm);
                                    telemetry.nativeFallbackCount++;
                                }
                            }
                        } catch (_) { }
                    })());
                }
                if (nativeTasks.length > 0) {
                    await Promise.allSettled(nativeTasks);
                }
            }
        }

        const finalCandidates = Array.from(mergedMap.values());
        telemetry.marketCounts = countPricedByMarket();
        telemetry.elapsedMs = Date.now() - startedAt;

        return { candidates: finalCandidates, telemetry };
    }
}

/**
 * Deduplikasi dan kanonikalisasi URL (mengabaikan parameter tracking) (ADR-12 / T4.14)
 * @param {string} url 
 * @returns {string}
 */
function canonicalizeUrl(url) {
    if (!url || typeof url !== 'string') return '';
    try {
        const u = new URL(url);
        const trackingParams = ['spm', 'src', 'extparam', 'track', 'wh_pid', 'scm', 'laz_token', 'click_id'];
        const toDelete = [];
        for (const [k] of u.searchParams.entries()) {
            const lowerK = k.toLowerCase();
            if (lowerK.startsWith('utm_') || trackingParams.includes(lowerK)) {
                toDelete.push(k);
            }
        }
        for (const k of toDelete) {
            u.searchParams.delete(k);
        }
        let pathname = u.pathname;
        if (pathname.length > 1 && pathname.endsWith('/')) {
            pathname = pathname.slice(0, -1);
        }
        const searchStr = u.searchParams.toString();
        return u.origin + pathname + (searchStr ? '?' + searchStr : '');
    } catch (e) {
        return url.split('?')[0].replace(/\/+$/, '');
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ProviderRegistry, canonicalizeUrl };
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.ProviderRegistry = ProviderRegistry;
    _win.canonicalizeUrl = canonicalizeUrl;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
