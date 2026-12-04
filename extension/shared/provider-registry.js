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
     * Orkestrasi Cloud-First Standalone 4-API Discovery (CR-20261204 / ADR-07 & ADR-17):
     * 1. Jalankan ExaProvider (Prioritas 2) dan MagpieProvider (Prioritas 3) secara paralel.
     * 2. Deduplikasi kanonikal (mengutamakan item dengan harga valid & imageUrl).
     * 3. Hidrasi selektif PDP Shopee yang price === null via Magpie /v1/shopee/get_pc.
     *
     * @param {string|object} queryOrFp
     * @param {object} [options={}]
     * @returns {Promise<{ candidates: Array<object>, telemetry: object }>}
     */
    async discoverCrossMarketCandidates(queryOrFp, options = {}) {
        const exa = options.exaProvider || this.getProvider('exa');
        const magpie = options.magpieProvider || this.getProvider('magpie');
        const normalizer = options.normalizer
            || (typeof require !== 'undefined' ? require('./candidate-normalizer.js') : (typeof window !== 'undefined' ? window.CandidateNormalizer : null));

        const telemetry = {
            exaCount: 0,
            magpieCount: 0,
            hydratedCount: 0,
            exaError: null,
            magpieStatus: null
        };

        const exaPromise = (async () => {
            if (!exa) return [];
            const avail = await Promise.resolve(exa.isAvailable(options));
            if (!avail) return [];
            return await exa.search(queryOrFp, options);
        })();

        const magpiePromise = (async () => {
            if (!magpie) return [];
            const avail = await Promise.resolve(magpie.isAvailable(options));
            if (!avail) return [];
            return await magpie.search(queryOrFp, options);
        })();

        const [exaSettled, magpieSettled] = await Promise.allSettled([exaPromise, magpiePromise]);

        let rawExa = exaSettled.status === 'fulfilled' && Array.isArray(exaSettled.value) ? exaSettled.value : [];
        if (exaSettled.status === 'rejected') {
            telemetry.exaError = exaSettled.reason?.message || 'Exa search failed';
        }

        // Jika hasil Exa auto tidak memiliki harga valid (< 2 kandidat berharga), aktifkan Exa Deep-Lite fallback
        const exaPricedCount = rawExa.filter(it => it && it.price && Number(it.price) >= 100).length;
        if (exa && typeof exa.searchDeep === 'function' && options.enableDeepFallback !== false && exaPricedCount < 2) {
            try {
                const exaAvail = await Promise.resolve(exa.isAvailable(options));
                if (exaAvail) {
                    const deepItems = await exa.searchDeep(queryOrFp, options);
                    if (Array.isArray(deepItems) && deepItems.length > 0) {
                        rawExa = [...deepItems, ...rawExa];
                        telemetry.exaDeepUsed = true;
                    }
                }
            } catch (deepErr) {
                telemetry.exaDeepError = deepErr?.message || 'Exa deep search failed';
            }
        }

        const rawMagpie = magpieSettled.status === 'fulfilled' && Array.isArray(magpieSettled.value) ? magpieSettled.value : [];
        if (magpie?.lastStatus) {
            telemetry.magpieStatus = magpie.lastStatus;
        } else if (magpieSettled.status === 'rejected') {
            telemetry.magpieStatus = { ok: false, error: magpieSettled.reason?.message };
        }

        telemetry.exaCount = rawExa.length;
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
            // Utamakan item yang memiliki harga valid atau gambar jika duplikat
            const existingScore = (existing.price && existing.price >= 100 ? 2 : 0) + (existing.imageUrl ? 1 : 0);
            const newScore = (cand.price && cand.price >= 100 ? 2 : 0) + (cand.imageUrl ? 1 : 0);
            if (newScore > existingScore) {
                mergedMap.set(canon, {
                    ...existing,
                    ...cand,
                    imageUrl: cand.imageUrl || existing.imageUrl || null,
                    price: (cand.price && cand.price >= 100) ? cand.price : existing.price
                });
            }
        };

        for (const item of rawExa) {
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

        // Hidrasi selektif PDP Shopee yang masih price === null menggunakan Magpie get_pc (jika tersedia)
        if (magpie && typeof magpie.hydrateShopeePdp === 'function') {
            const magpieAvail = await Promise.resolve(magpie.isAvailable(options));
            if (magpieAvail) {
                const maxHydrate = Math.min(2, Number(options.maxShopeeHydrate) || 2);
                let hydrated = 0;
                for (const cand of candidates) {
                    if (hydrated >= maxHydrate) break;
                    const isShopee = (cand.source || cand.marketplace || '').toLowerCase().includes('shopee')
                        || (cand.url || '').toLowerCase().includes('shopee.co.id');
                    if (isShopee && (cand.price === null || cand.price === undefined)) {
                        try {
                            const detail = await magpie.hydrateShopeePdp(cand.url, options);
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
                                hydrated++;
                                telemetry.hydratedCount++;
                            }
                        } catch (_) { }
                    }
                }
            }
        }

        return { candidates, telemetry };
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
