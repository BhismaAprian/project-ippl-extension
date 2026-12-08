/**
 * extension/shared/providers/magpie-provider.js
 *
 * Magpie Scraping API Provider (Prioritas 3, Provenance: 'magpie-scraping-api').
 * Menggunakan HANYA endpoint non-gated 24/7:
 * - Lazada Search: POST /v1/lazada/product-search?waitForCompletion=true&autoCancelAfterSec=15
 * - Tokopedia Search: POST /v1/tokopedia/search/bulk/submit -> GET /v1/tokopedia/search/bulk/retrieve/{job_id}
 * - Shopee PDP Hydrator: POST /v1/shopee/get_pc/submit -> GET /v1/shopee/get_pc/retrieve/{task_id}
 *
 * DILARANG KERAS memanggil endpoint approval-gated (search-items, merchant-items,
 * app/search-items, variant_sold_*) pada jalur real-time.
 * Batas polling keras: <= 8000 ms (interval 1500 ms).
 */

(function (root) {
    'use strict';

const BaseProviderClass = typeof require !== 'undefined'
    ? require('../base-search-provider.js').BaseSearchProvider
    : (typeof window !== 'undefined' ? window.BaseSearchProvider : (root.BaseSearchProvider || class {}));

const _queryBuilder = typeof require !== 'undefined'
    ? require('../query-builder.js')
    : (typeof window !== 'undefined' ? window.QueryBuilder : null);

const _pdpClassifier = typeof require !== 'undefined'
    ? require('../pdp-url-classifier.js')
    : (typeof window !== 'undefined' ? window.PdpUrlClassifier : null);

const _gatekeeper = typeof require !== 'undefined'
    ? require('../gatekeeper.js')
    : (typeof window !== 'undefined' ? window.Gatekeeper : null);

const _normalizer = typeof require !== 'undefined'
    ? require('../candidate-normalizer.js')
    : (typeof window !== 'undefined' ? window.CandidateNormalizer : null);

const MAGPIE_SCRAPING_BASE = 'https://api.magpieiq.com/scraping';
const DEFAULT_POLL_BUDGET_MS = 8000;
const DEFAULT_POLL_INTERVAL_MS = 1500;

const FORBIDDEN_GATED_PATHS = [
    '/v1/shopee/search-items',
    '/v1/shopee/merchant-items',
    '/v1/shopee/app/search-items',
    '/v1/shopee/app/ratings',
    '/v1/shopee/variant_sold_v1',
    '/v1/shopee/variant_sold_alt'
];

const FATAL_HTTP_STATUSES = new Set([401, 402, 403, 404, 422, 502, 503]);
const PENDING_JOB_STATUSES = new Set([
    'QUEUED', 'SUBMITTED', 'PENDING', 'INITIALIZING', 'PROCESSING'
]);
const TERMINAL_FAILURE_STATUSES = new Set([
    'AWAITING_APPROVAL', 'FAILED', 'REJECTED', 'CANCELED', 'CANCELLED', 'TERMINATED'
]);

/**
 * Menjaga agar endpoint approval-gated tidak pernah dipanggil pada jalur real-time.
 * @param {string} urlOrPath
 */
function assertNonGatedEndpoint(urlOrPath) {
    const lower = String(urlOrPath || '').toLowerCase();
    for (const forbidden of FORBIDDEN_GATED_PATHS) {
        if (lower.includes(forbidden)) {
            throw new Error(`Endpoint Magpie approval-gated dilarang di jalur real-time: ${forbidden}`);
        }
    }
}

function defaultSleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeImageUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    let clean = rawUrl.trim();
    if (!clean) return null;
    if (clean.startsWith('//')) clean = 'https:' + clean;
    if (clean.startsWith('http://')) clean = 'https://' + clean.slice(7);
    if (/^https:\/\//i.test(clean)) return clean;
    return null;
}

class MagpieProvider extends BaseProviderClass {
    /**
     * @param {object} [config={}]
     */
    constructor(config = {}) {
        super();
        this.apiKey = config.apiKey || null;
        this.baseUrl = config.baseUrl || MAGPIE_SCRAPING_BASE;
        this.fetchFn = config.fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
        this.sleepFn = config.sleepFn || defaultSleep;
        this.nowFn = config.nowFn || (() => Date.now());
        this.maxPollMs = Math.min(DEFAULT_POLL_BUDGET_MS, Number(config.maxPollMs) || DEFAULT_POLL_BUDGET_MS);
        this.pollIntervalMs = Number(config.pollIntervalMs) || DEFAULT_POLL_INTERVAL_MS;
        this.lastStatus = null;
    }

    setApiKey(key) {
        this.apiKey = key || null;
    }

    getName() {
        return 'magpie';
    }

    getProvenance() {
        return 'magpie-scraping-api';
    }

    getPriority() {
        return 3;
    }

    async isAvailable(options = {}) {
        const key = await this._resolveApiKey(options);
        return Boolean(key);
    }

    async _resolveApiKey(options = {}) {
        const direct = options.apiKey || this.apiKey;
        if (direct && typeof direct === 'string' && direct.trim()) {
            return direct.trim();
        }
        if (!options.skipStorage && typeof chrome !== 'undefined' && chrome.storage?.local) {
            try {
                const stored = await chrome.storage.local.get(['magpieKey']);
                if (stored?.magpieKey && typeof stored.magpieKey === 'string' && stored.magpieKey.trim()) {
                    return stored.magpieKey.trim();
                }
            } catch (_) { }
        }
        return null;
    }

    _resolveQuery(queryOrFingerprint, options = {}) {
        let query = '';
        if (typeof queryOrFingerprint === 'string') {
            query = queryOrFingerprint.trim();
        } else if (queryOrFingerprint && typeof queryOrFingerprint === 'object') {
            const fp = queryOrFingerprint;
            const hasContent = (fp.brand && fp.brand.trim())
                || (fp.model && fp.model.trim())
                || (fp.title && fp.title.replace(/[^\w]/g, '').trim())
                || (fp.category && fp.category.trim());
            if (hasContent && _queryBuilder && typeof _queryBuilder.buildQueries === 'function') {
                const queries = _queryBuilder.buildQueries(fp);
                const tier = options.tier || 'tier1';
                query = (queries[tier] || queries.tier1 || queries.tier2 || queries.tier3 || '').trim();
            } else {
                query = (fp.title || fp.model || fp.brand || '').trim();
            }
        }
        return query.replace(/(?:^|\s)-\w+/g, ' ').replace(/[^\w\s-]/gi, ' ').replace(/\s+/g, ' ').trim();
    }

    async _fetchJson(url, init = {}, budgetMs = DEFAULT_POLL_BUDGET_MS, fetchFn = null) {
        assertNonGatedEndpoint(url);
        const activeFetch = fetchFn || this.fetchFn || globalThis.fetch;
        if (typeof activeFetch !== 'function') {
            throw new Error('Fetch function tidak tersedia.');
        }

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timeoutId = null;
        if (controller && budgetMs > 0) {
            timeoutId = setTimeout(() => {
                try { controller.abort(); } catch (_) { }
            }, budgetMs);
        }

        try {
            const res = await activeFetch(url, {
                ...init,
                ...(controller ? { signal: controller.signal } : {})
            });
            if (!res.ok) {
                const err = new Error(`Magpie HTTP ${res.status}`);
                err.httpStatus = res.status;
                err.fatal = FATAL_HTTP_STATUSES.has(res.status);
                throw err;
            }
            const data = await res.json();
            return data;
        } finally {
            if (timeoutId) clearTimeout(timeoutId);
        }
    }

    /**
     * Polling terikat budget <= 8 detik dengan interval 1.5 detik.
     */
    async _pollRetrieve(retrieveUrl, apiKey, startTime, maxBudgetMs, intervalMs, options = {}) {
        assertNonGatedEndpoint(retrieveUrl);
        const fetchFn = options.fetchFn || this.fetchFn;
        const sleepFn = options.sleepFn || this.sleepFn;

        while (true) {
            const elapsed = this.nowFn() - startTime;
            const remaining = maxBudgetMs - elapsed;
            if (remaining <= 0) {
                return { timedOut: true, data: null };
            }

            const waitMs = Math.min(intervalMs, remaining);
            if (waitMs > 0) {
                await sleepFn(waitMs);
            }

            const postSleepRemaining = maxBudgetMs - (this.nowFn() - startTime);
            if (postSleepRemaining <= 0) {
                return { timedOut: true, data: null };
            }

            let data;
            try {
                data = await this._fetchJson(retrieveUrl, {
                    method: 'GET',
                    headers: {
                        'Authorization': `Bearer ${apiKey}`,
                        'Accept': 'application/json'
                    }
                }, postSleepRemaining, fetchFn);
            } catch (err) {
                if (err.fatal || err.name === 'AbortError') {
                    return { error: err, data: null };
                }
                throw err;
            }

            const statusStr = String(data?.status || data?.job_status || '').toUpperCase();
            if (TERMINAL_FAILURE_STATUSES.has(statusStr)) {
                return { failedStatus: statusStr, data: null };
            }

            if (!statusStr || !PENDING_JOB_STATUSES.has(statusStr)) {
                return { timedOut: false, data };
            }
        }
    }

    /**
     * Memetakan respons Lazada /v1/lazada/product-search ke daftar item mentah.
     */
    _extractLazadaItems(payload) {
        if (!payload || typeof payload !== 'object') return [];
        const upstream = payload.upstream || payload.data || payload;
        const rawList = upstream?.mods?.listItems
            || upstream?.listItems
            || upstream?.items
            || upstream?.results
            || (Array.isArray(upstream?.data) ? upstream.data : null)
            || (Array.isArray(payload.results) ? payload.results : null)
            || [];

        if (!Array.isArray(rawList)) return [];

        return rawList.map((item) => {
            if (!item || typeof item !== 'object') return null;
            let url = item.productUrl || item.itemUrl || item.url || item.link || '';
            if (url.startsWith('//')) url = 'https:' + url;
            else if (url.startsWith('/')) url = 'https://www.lazada.co.id' + url;

            const title = item.name || item.title || '';
            const price = item.price ?? item.priceShow ?? item.utLogMap?.price ?? null;
            const rating = item.ratingScore ?? item.rating ?? null;
            const shopName = item.sellerName || item.shopName || item.seller || null;
            const itemId = item.itemId || item.nid || item.id || null;
            const imageUrl = normalizeImageUrl(item.image || item.imageUrl || item.img);

            return { url, title, price, rating, shopName, itemId, imageUrl, raw: item };
        }).filter(Boolean);
    }

    /**
     * Memetakan respons Tokopedia /v1/tokopedia/search/bulk ke daftar item mentah.
     */
    _extractTokopediaItems(payload) {
        if (!payload || typeof payload !== 'object') return [];
        const root = payload.upstream || payload.data || payload;
        const rawList = (Array.isArray(root) ? root : null)
            || root?.products
            || root?.items
            || root?.results
            || root?.data?.products
            || payload?.items
            || payload?.results
            || [];

        if (!Array.isArray(rawList)) return [];

        return rawList.map((item) => {
            if (!item || typeof item !== 'object') return null;
            let url = item.url || item.product_url || item.link || '';
            if (url.startsWith('/')) url = 'https://www.tokopedia.com' + url;

            const title = item.name || item.title || '';
            const price = item.price?.number ?? item.price?.text ?? item.price ?? item.price_idr ?? null;
            const rating = item.ratingAverage ?? item.rating ?? null;
            const shopName = item.shop?.name || item.shop_name || item.shopName || item.seller || null;
            const itemId = item.id || item.product_id || item.item_id || null;
            const imageUrl = normalizeImageUrl(item.imageUrl || item.image_url || item.image || item.mediaUrl?.image);

            return { url, title, price, rating, shopName, itemId, imageUrl, raw: item };
        }).filter(Boolean);
    }

    /**
     * Pencarian Lazada non-gated 24/7 via waitForCompletion=true&autoCancelAfterSec=15.
     */
    async searchLazada(query, apiKey, options = {}, startTime = this.nowFn(), maxBudgetMs = this.maxPollMs) {
        const endpoint = `${this.baseUrl}/v1/lazada/product-search?waitForCompletion=true&autoCancelAfterSec=15`;
        const searchUrl = `https://www.lazada.co.id/catalog/?q=${encodeURIComponent(query)}`;
        const remaining = maxBudgetMs - (this.nowFn() - startTime);
        if (remaining <= 0) return [];

        const data = await this._fetchJson(endpoint, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                cleanResponseBody: true,
                language: 'id',
                requests: [{ url: searchUrl }]
            })
        }, remaining, options.fetchFn);

        const directItems = this._extractLazadaItems(data);
        if (directItems.length > 0) {
            return directItems;
        }

        const taskId = data?.task_id || data?.job_id;
        if (taskId) {
            const pollUrl = `${this.baseUrl}/v1/lazada/retrieve/${encodeURIComponent(taskId)}`;
            const polled = await this._pollRetrieve(pollUrl, apiKey, startTime, maxBudgetMs, options.pollIntervalMs || this.pollIntervalMs, options);
            if (polled?.data) {
                return this._extractLazadaItems(polled.data);
            }
        }

        return [];
    }

    /**
     * Pencarian Tokopedia non-gated 24/7 via search/bulk submit + retrieve polling (<= 8 detik).
     */
    async searchTokopedia(query, apiKey, options = {}, startTime = this.nowFn(), maxBudgetMs = this.maxPollMs) {
        const submitEndpoint = `${this.baseUrl}/v1/tokopedia/search/bulk/submit`;
        const searchUrl = `https://www.tokopedia.com/search?st=product&q=${encodeURIComponent(query)}`;
        const remaining = maxBudgetMs - (this.nowFn() - startTime);
        if (remaining <= 0) return [];

        const submitData = await this._fetchJson(submitEndpoint, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                requests: [{ url: searchUrl }]
            })
        }, remaining, options.fetchFn);

        const directItems = this._extractTokopediaItems(submitData);
        if (directItems.length > 0) {
            return directItems;
        }

        const jobId = submitData?.job_id || submitData?.task_id;
        if (!jobId) return [];

        const retrieveUrl = `${this.baseUrl}/v1/tokopedia/search/bulk/retrieve/${encodeURIComponent(jobId)}`;
        const polled = await this._pollRetrieve(retrieveUrl, apiKey, startTime, maxBudgetMs, options.pollIntervalMs || this.pollIntervalMs, options);
        if (!polled?.data) return [];

        const inlineItems = this._extractTokopediaItems(polled.data);
        if (inlineItems.length > 0) {
            return inlineItems;
        }

        const downloadUrl = polled.data?.download_url || polled.data?.results?.[0]?.download_url || null;
        if (downloadUrl && typeof downloadUrl === 'string') {
            const rem = maxBudgetMs - (this.nowFn() - startTime);
            if (rem > 0) {
                return await this._fetchDownloadUrlItems(downloadUrl, apiKey, rem, options.fetchFn, 'tokopedia');
            }
        }

        return [];
    }

    /**
     * Mengunduh file hasil JSON / JSONL (atau gzip jika DecompressionStream tersedia) dari signed download_url Magpie.
     */
    async _fetchDownloadUrlItems(downloadUrl, apiKey, budgetMs, fetchFn = null, market = 'tokopedia') {
        const activeFetch = fetchFn || this.fetchFn || globalThis.fetch;
        if (typeof activeFetch !== 'function') return [];

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timeoutId = null;
        if (controller && budgetMs > 0) {
            timeoutId = setTimeout(() => {
                try { controller.abort(); } catch (_) { }
            }, budgetMs);
        }

        try {
            const needsBearer = downloadUrl.includes('api.magpieiq.com');
            const res = await activeFetch(downloadUrl, {
                method: 'GET',
                headers: needsBearer ? { 'Authorization': `Bearer ${apiKey}` } : {},
                ...(controller ? { signal: controller.signal } : {})
            });
            if (!res || !res.ok) return [];

            let rawText = '';
            const contentEnc = String(res.headers?.get?.('content-encoding') || '').toLowerCase();
            const isGzipUrl = downloadUrl.toLowerCase().includes('.gz') || contentEnc.includes('gzip');

            if (isGzipUrl && res.body && typeof DecompressionStream === 'function') {
                const decompressed = res.body.pipeThrough(new DecompressionStream('gzip'));
                rawText = await new Response(decompressed).text();
            } else if (typeof res.text === 'function') {
                rawText = await res.text();
            } else if (typeof res.json === 'function') {
                const parsed = await res.json();
                return market === 'tokopedia' ? this._extractTokopediaItems(parsed) : this._extractLazadaItems(parsed);
            }

            rawText = String(rawText || '').trim();
            if (!rawText) return [];

            try {
                const asJson = JSON.parse(rawText);
                return market === 'tokopedia' ? this._extractTokopediaItems(asJson) : this._extractLazadaItems(asJson);
            } catch (_) {
                const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
                const collected = [];
                for (const line of lines) {
                    try {
                        const row = JSON.parse(line);
                        const extracted = market === 'tokopedia'
                            ? this._extractTokopediaItems(row)
                            : this._extractLazadaItems(row);
                        collected.push(...extracted);
                    } catch (_e) { }
                }
                return collected;
            }
        } catch (_) {
            return [];
        } finally {
            if (timeoutId) clearTimeout(timeoutId);
        }
    }

    /**
     * Diagnostik nyata status API key & saldo kredit Magpie (GET /scraping/health + GET /data/v1/account).
     * @param {object} [options={}]
     * @returns {Promise<{ ok: boolean, httpStatus: number|null, scrapingHealthy: boolean, account: object|null, error: string|null }>}
     */
    async checkHealthAndAccount(options = {}) {
        const apiKey = await this._resolveApiKey(options);
        const activeFetch = options.fetchFn || this.fetchFn || globalThis.fetch;
        if (typeof activeFetch !== 'function') {
            return { ok: false, httpStatus: null, scrapingHealthy: false, account: null, error: 'Fetch tidak tersedia.' };
        }

        let scrapingHealthy = false;
        try {
            const hRes = await activeFetch(`${this.baseUrl}/health`, { method: 'GET' });
            scrapingHealthy = Boolean(hRes && hRes.ok);
        } catch (_) { }

        if (!apiKey) {
            return { ok: false, httpStatus: null, scrapingHealthy, account: null, error: 'Magpie API Key belum diisi.' };
        }

        const accountBase = this.baseUrl.replace(/\/scraping\/?$/, '/data');
        try {
            const accRes = await activeFetch(`${accountBase}/v1/account`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Accept': 'application/json'
                }
            });
            const status = accRes?.status ?? null;
            if (!accRes.ok) {
                let errMsg = `HTTP ${status}`;
                if (status === 401) errMsg = 'Token Magpie tidak valid (401)';
                else if (status === 402) errMsg = 'Saldo kredit Magpie habis (402)';
                else if (status === 403) errMsg = 'Akses token ditolak (403)';
                else if (status === 503) errMsg = 'Layanan Magpie tidak tersedia (503)';
                return { ok: false, httpStatus: status, scrapingHealthy, account: null, error: errMsg };
            }
            const account = await accRes.json();
            return { ok: true, httpStatus: status, scrapingHealthy, account, error: null };
        } catch (err) {
            return { ok: false, httpStatus: null, scrapingHealthy, account: null, error: err.message || 'Gagal menghubungi Magpie API' };
        }
    }

    /**
     * Menjalankan pencarian lintas marketplace non-gated (Lazada + Tokopedia) dalam budget <= 8 detik.
     * @param {string|object} queryOrFingerprint
     * @param {object} [options={}]
     * @returns {Promise<Array<object>>}
     */
    async search(queryOrFingerprint, options = {}) {
        const apiKey = await this._resolveApiKey(options);
        if (!apiKey) {
            this.lastStatus = { ok: false, reason: 'API_KEY_MISSING' };
            return [];
        }

        const query = this._resolveQuery(queryOrFingerprint, options);
        if (!query || query.length < 2) {
            this.lastStatus = { ok: false, reason: 'EMPTY_QUERY' };
            return [];
        }

        const startTime = this.nowFn();
        const maxBudgetMs = Math.min(DEFAULT_POLL_BUDGET_MS, Number(options.maxPollMs) || this.maxPollMs);
        const targetMarkets = Array.isArray(options.marketplaces)
            ? options.marketplaces.map(m => String(m).toLowerCase())
            : ['lazada', 'tokopedia'];

        const tasks = [];
        if (targetMarkets.includes('lazada')) {
            tasks.push(
                this.searchLazada(query, apiKey, options, startTime, maxBudgetMs)
                    .then(items => ({ marketplace: 'lazada', items, status: 'OK' }))
                    .catch(err => ({ marketplace: 'lazada', items: [], status: err.httpStatus ? `HTTP_${err.httpStatus}` : 'ERROR', error: err.message }))
            );
        }
        if (targetMarkets.includes('tokopedia')) {
            tasks.push(
                this.searchTokopedia(query, apiKey, options, startTime, maxBudgetMs)
                    .then(items => ({ marketplace: 'tokopedia', items, status: 'OK' }))
                    .catch(err => ({ marketplace: 'tokopedia', items: [], status: err.httpStatus ? `HTTP_${err.httpStatus}` : 'ERROR', error: err.message }))
            );
        }

        const settled = await Promise.all(tasks);
        const rawProduct = options.rawProduct || (typeof queryOrFingerprint === 'object' ? queryOrFingerprint : null);
        const aiData = options.aiData || null;
        const isProductUrlFn = _pdpClassifier?.isProductUrl || (() => true);
        const isCatMatchFn = _gatekeeper?.isCategoryMatch || (() => true);
        const normalizeFn = _normalizer?.normalizeCandidate;

        const candidates = [];
        const seenUrls = new Set();
        const statusSummary = {};

        for (const res of settled) {
            statusSummary[res.marketplace] = res.status;
            for (const item of res.items) {
                if (!item || !item.url || seenUrls.has(item.url)) continue;
                if (!isProductUrlFn(item.url, res.marketplace)) continue;

                const parsedPrice = _normalizer?.parseCandidatePrice
                    ? _normalizer.parseCandidatePrice(item.price)
                    : (Number(item.price) || null);

                if (!isCatMatchFn(item.title, aiData, rawProduct, parsedPrice)) continue;

                const norm = typeof normalizeFn === 'function'
                    ? normalizeFn({ ...item, price: parsedPrice }, res.marketplace, this.getProvenance(), { allowNullPrice: true })
                    : { ...item, source: res.marketplace, provenance: this.getProvenance(), price: parsedPrice };

                if (norm) {
                    seenUrls.add(norm.url);
                    candidates.push(norm);
                }
            }
        }

        this.lastStatus = {
            ok: candidates.length > 0,
            elapsedMs: this.nowFn() - startTime,
            markets: statusSummary
        };

        return candidates;
    }

    /**
     * Hydrator PDP Shopee non-gated (/v1/shopee/get_pc/submit -> retrieve/{task_id}).
     * Hanya dipanggil saat kandidat Exa memiliki price === null atau membutuhkan detail varian.
     *
     * @param {string} productUrl
     * @param {object} [options={}]
     * @returns {Promise<object|null>}
     */
    async hydrateShopeePdp(productUrl, options = {}) {
        if (!productUrl || typeof productUrl !== 'string') return null;
        if (_pdpClassifier?.isProductUrl && !_pdpClassifier.isProductUrl(productUrl, 'shopee')) {
            return null;
        }

        const apiKey = await this._resolveApiKey(options);
        if (!apiKey) return null;

        const startTime = this.nowFn();
        const maxBudgetMs = Math.min(DEFAULT_POLL_BUDGET_MS, Number(options.maxPollMs) || this.maxPollMs);
        const submitEndpoint = `${this.baseUrl}/v1/shopee/get_pc/submit`;

        const idMatch = productUrl.match(/-i\.(\d+)\.(\d+)/i) || productUrl.match(/\/product\/(\d+)\/(\d+)/i);
        const bodyPayload = { url: productUrl };
        if (idMatch) {
            bodyPayload.shop_id = idMatch[1];
            bodyPayload.item_id = idMatch[2];
            bodyPayload.country = 'id';
        }

        try {
            const submitData = await this._fetchJson(submitEndpoint, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(bodyPayload)
            }, maxBudgetMs, options.fetchFn);

            let detailPayload = submitData;
            const taskId = submitData?.task_id || submitData?.job_id;
            const statusStr = String(submitData?.status || submitData?.job_status || '').toUpperCase();

            if (taskId && (!detailPayload?.data && !detailPayload?.item && PENDING_JOB_STATUSES.has(statusStr || 'QUEUED'))) {
                const retrieveUrl = `${this.baseUrl}/v1/shopee/get_pc/retrieve/${encodeURIComponent(taskId)}`;
                const polled = await this._pollRetrieve(
                    retrieveUrl,
                    apiKey,
                    startTime,
                    maxBudgetMs,
                    options.pollIntervalMs || this.pollIntervalMs,
                    options
                );
                if (!polled?.data) return null;
                detailPayload = polled.data;
            }

            const itemObj = detailPayload?.data?.item || detailPayload?.item || detailPayload?.data || detailPayload?.result || detailPayload;
            if (!itemObj || typeof itemObj !== 'object') return null;

            const rawPrice = itemObj.price ?? itemObj.price_min ?? itemObj.price_before_discount ?? null;
            const price = _normalizer?.parseCandidatePrice ? _normalizer.parseCandidatePrice(rawPrice) : (Number(rawPrice) || null);
            const rawRating = itemObj.item_rating?.rating_star ?? itemObj.rating_star ?? itemObj.rating ?? null;
            const rating = _normalizer?.parseCandidateRating ? _normalizer.parseCandidateRating(rawRating) : (Number(rawRating) || null);

            const shopName = itemObj.shop_name
                || itemObj.shop_detailed?.name
                || detailPayload?.data?.shop_detailed?.name
                || null;

            let imageUrl = normalizeImageUrl(itemObj.image_url || itemObj.imageUrl);
            if (!imageUrl && Array.isArray(itemObj.images) && itemObj.images.length > 0) {
                const firstImg = itemObj.images[0];
                imageUrl = normalizeImageUrl(firstImg) || (typeof firstImg === 'string' && !firstImg.includes('/') ? `https://down-id.img.susercontent.com/file/${firstImg}` : null);
            } else if (!imageUrl && typeof itemObj.image === 'string' && itemObj.image.trim()) {
                imageUrl = normalizeImageUrl(itemObj.image) || (!itemObj.image.includes('/') ? `https://down-id.img.susercontent.com/file/${itemObj.image.trim()}` : null);
            }

            const variants = Array.isArray(itemObj.models)
                ? itemObj.models.map(m => ({ name: m.name, price: _normalizer?.parseCandidatePrice ? _normalizer.parseCandidatePrice(m.price) : m.price }))
                : (Array.isArray(itemObj.tier_variations) ? itemObj.tier_variations : []);

            if (price === null && rating === null && !imageUrl && !shopName && variants.length === 0) {
                return null;
            }

            return {
                price,
                rating,
                shopName,
                imageUrl,
                variants,
                title: itemObj.name || itemObj.title || null,
                enrichmentSource: 'magpie-shopee-get-pc'
            };
        } catch (err) {
            return null;
        }
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        MagpieProvider,
        assertNonGatedEndpoint,
        FORBIDDEN_GATED_PATHS,
        DEFAULT_POLL_BUDGET_MS,
        DEFAULT_POLL_INTERVAL_MS
    };
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.MagpieProvider = MagpieProvider;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
