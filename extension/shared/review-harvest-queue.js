/**
 * extension/shared/review-harvest-queue.js
 *
 * Mesin antrean panen ulasan produk sekuensial (1 tab aktif per waktu, ADR-04 + ADR-08)
 * dengan deduplikasi cache 24 jam (si_review_cache_v1), state persisten
 * (si_review_harvest_queue_v1), jeda sopan acak 1.500-2.500 ms, dan rem darurat
 * saat tantangan keamanan / CAPTCHA terdeteksi.
 *
 * Pola UMD-Lite IIFE (ADR-02), Zero ESM, Zero external dependencies.
 */

(function (root) {
    'use strict';

    const QUEUE_STORAGE_KEY = 'si_review_harvest_queue_v1';
    const CACHE_STORAGE_KEY = 'si_review_cache_v1';
    const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
    const MAX_CACHE_ENTRIES = 200;
    const MIN_DELAY_MS = 1500;
    const MAX_DELAY_MS = 2500;

    function canonicalizeUrl(rawUrl) {
        const str = String(rawUrl || '').trim();
        if (!str) return '';
        try {
            const u = new URL(str);
            return (u.origin + u.pathname).replace(/\/+$/, '');
        } catch (_) {
            return str.split('?')[0].split('#')[0].replace(/\/+$/, '');
        }
    }

    /**
     * Ekstrak pasangan ID kanonikal Shopee (shopId + itemId) lintas format URL:
     * - https://shopee.co.id/Judul-Produk-i.123456.789012345?sp_atk=...&xptdk=...
     * - https://shopee.co.id/product/123456/789012345?xptdk=...
     */
    function extractShopeeProductPair(rawUrl) {
        const clean = canonicalizeUrl(rawUrl);
        if (!clean || !/shopee\.co\.id/i.test(clean)) return null;
        const dashMatch = clean.match(/-i\.(\d+)\.(\d+)(?:$|[/?#])/i);
        if (dashMatch) {
            return {
                shopId: dashMatch[1],
                itemId: dashMatch[2],
                canonicalKey: `shopee:${dashMatch[1]}:${dashMatch[2]}`
            };
        }
        const prodMatch = clean.match(/\/product\/(\d+)\/(\d+)(?:$|[/?#])/i);
        if (prodMatch) {
            return {
                shopId: prodMatch[1],
                itemId: prodMatch[2],
                canonicalKey: `shopee:${prodMatch[1]}:${prodMatch[2]}`
            };
        }
        return null;
    }

    function extractProductMatchKey(rawUrl, marketplace = '') {
        const pair = extractShopeeProductPair(rawUrl);
        if (pair) return pair.canonicalKey;
        const clean = canonicalizeUrl(rawUrl).toLowerCase();
        if (!clean) return '';
        const mp = String(marketplace || '').toLowerCase().trim();
        return mp ? `${mp}:${clean}` : clean;
    }

    function computeRatingDistribution(reviews) {
        const dist = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
        if (!Array.isArray(reviews)) return dist;
        for (const r of reviews) {
            const raw = Math.round(Number(r?.rating ?? r?.starRating ?? 5));
            const clamped = String(Math.max(1, Math.min(5, Number.isFinite(raw) ? raw : 5)));
            dist[clamped] = (dist[clamped] || 0) + 1;
        }
        return dist;
    }

    function normalizeHarvestedReviews(rawReviews) {
        if (!Array.isArray(rawReviews)) return [];
        const seen = new Set();
        const out = [];
        for (const raw of rawReviews) {
            if (!raw) continue;
            const comment = String(raw.comment ?? raw.text ?? raw.content ?? '')
                .replace(/\s+/g, ' ')
                .trim();
            if (!comment || comment.length < 4) continue;
            const key = comment.toLowerCase().slice(0, 120);
            if (seen.has(key)) continue;
            seen.add(key);
            const numRating = Number(raw.rating ?? raw.starRating ?? 5);
            const rating = Number.isFinite(numRating) ? Math.max(1, Math.min(5, Math.round(numRating))) : 5;
            out.push({
                author: raw.author ? String(raw.author).slice(0, 60) : null,
                rating,
                starRating: rating,
                text: comment.slice(0, 320),
                comment: comment.slice(0, 500),
                variant: raw.variant || raw.variantName ? String(raw.variant || raw.variantName).slice(0, 80) : null,
                productTitle: raw.productTitle ? String(raw.productTitle).slice(0, 140) : null,
                createdAt: raw.createdAt ? String(raw.createdAt) : null,
                source: raw.source ? String(raw.source) : 'pdp-queue'
            });
            if (out.length >= 60) break;
        }
        return out;
    }

    function splitReviewsForProject(reviews) {
        const clean = normalizeHarvestedReviews(reviews);
        const lowStarReviews = clean
            .filter((r) => r.rating <= 2)
            .slice(0, 15)
            .map((r) => ({
                text: r.text.slice(0, 260),
                starRating: r.rating,
                variant: r.variant || null
            }));
        const positiveReviews = clean
            .filter((r) => r.rating >= 4)
            .slice(0, 20)
            .map((r) => ({
                text: r.text.slice(0, 260),
                starRating: r.rating,
                variant: r.variant || null
            }));
        return {
            reviews: clean,
            lowStarReviews,
            positiveReviews,
            ratingDistribution: computeRatingDistribution(clean)
        };
    }

    function isFreshCacheEntry(entry, nowMs = Date.now(), ttlMs = CACHE_TTL_MS) {
        if (!entry || typeof entry !== 'object') return false;
        if (!Array.isArray(entry.reviews) || entry.reviews.length === 0) return false;
        const ts = Date.parse(entry.harvestedAt || entry.updatedAt || '');
        if (!Number.isFinite(ts) || ts <= 0) return false;
        return (nowMs - ts) >= 0 && (nowMs - ts) < ttlMs;
    }

    function computePoliteDelayMs(rng = Math.random) {
        const r = typeof rng === 'function' ? Number(rng()) : Math.random();
        const clamped = Number.isFinite(r) ? Math.max(0, Math.min(0.999999, r)) : 0.5;
        return MIN_DELAY_MS + Math.floor(clamped * (MAX_DELAY_MS - MIN_DELAY_MS + 1));
    }

    function createIdleState() {
        return {
            status: 'idle',
            projectId: null,
            total: 0,
            processed: 0,
            succeeded: 0,
            skippedCache: 0,
            failed: 0,
            currentItem: null,
            blockedReason: null,
            startedAt: null,
            updatedAt: new Date().toISOString()
        };
    }

    function createReviewHarvestQueue(deps = {}) {
        const resolveStorage = () => {
            if (deps.storage) return deps.storage;
            if (typeof chrome !== 'undefined' && chrome.storage?.local) return chrome.storage.local;
            return null;
        };
        const getNow = () => (typeof deps.nowMs === 'function' ? deps.nowMs() : Date.now());
        const delayFn = typeof deps.delayFn === 'function'
            ? deps.delayFn
            : (ms) => new Promise((r) => setTimeout(r, ms));
        const rng = typeof deps.rng === 'function' ? deps.rng : Math.random;
        const cacheTtlMs = Number(deps.cacheTtlMs) > 0 ? Number(deps.cacheTtlMs) : CACHE_TTL_MS;

        let state = createIdleState();
        let pendingQueue = [];
        let queuedUrls = new Set();
        let isRunning = false;
        let cancelRequested = false;
        let activeLoopPromise = null;

        async function persistState() {
            state.updatedAt = new Date(getNow()).toISOString();
            const storage = resolveStorage();
            if (storage?.set) {
                try {
                    await storage.set({ [QUEUE_STORAGE_KEY]: { ...state } });
                } catch (_) { }
            }
        }

        async function readCacheMap() {
            const storage = resolveStorage();
            if (!storage?.get) return {};
            try {
                const res = await storage.get([CACHE_STORAGE_KEY]);
                const raw = res?.[CACHE_STORAGE_KEY];
                return raw && typeof raw === 'object' ? { ...raw } : {};
            } catch (_) {
                return {};
            }
        }

        async function writeCacheEntry(canonicalUrl, entry) {
            const storage = resolveStorage();
            if (!storage?.get || !storage?.set || !canonicalUrl) return;
            try {
                const map = await readCacheMap();
                map[canonicalUrl] = entry;
                const sorted = Object.entries(map)
                    .sort((a, b) => String(b[1]?.harvestedAt || '').localeCompare(String(a[1]?.harvestedAt || '')))
                    .slice(0, MAX_CACHE_ENTRIES);
                await storage.set({ [CACHE_STORAGE_KEY]: Object.fromEntries(sorted) });
            } catch (_) { }
        }

        async function readCachedReviews(canonicalUrl, marketplace) {
            if (!canonicalUrl) return null;
            const now = getNow();
            const matchKey = extractProductMatchKey(canonicalUrl, marketplace);
            const cacheMap = await readCacheMap();
            const direct =
                cacheMap[matchKey] ||
                cacheMap[canonicalUrl] ||
                Object.values(cacheMap).find(
                    (entry) =>
                        entry &&
                        matchKey &&
                        extractProductMatchKey(entry.url || entry.canonicalUrl, entry.marketplace || marketplace) === matchKey
                );
            if (isFreshCacheEntry(direct, now, cacheTtlMs)) {
                return direct;
            }
            // Cek juga store review_intelligence lokal jika sudah dipanen <= 24 jam
            const storage = resolveStorage();
            if (storage?.get) {
                try {
                    const res = await storage.get(['si_review_intelligence_v1']);
                    const revMap = res?.si_review_intelligence_v1;
                    if (revMap && typeof revMap === 'object') {
                        const mp = String(marketplace || 'shopee').toLowerCase();
                        const keyGuess = `product:${mp}:${canonicalUrl.toLowerCase()}`;
                        const hit = revMap[keyGuess] || Object.values(revMap).find((rec) => {
                            if (!rec) return false;
                            if (canonicalizeUrl(rec.sourceUrl) === canonicalUrl) return true;
                            if (matchKey && extractProductMatchKey(rec.sourceUrl || rec.entityKey, rec.marketplace || mp) === matchKey) {
                                return true;
                            }
                            return false;
                        });
                        if (hit && isFreshCacheEntry({ reviews: hit.reviews, harvestedAt: hit.updatedAt }, now, cacheTtlMs)) {
                            return {
                                url: canonicalUrl,
                                reviews: hit.reviews,
                                ratingDistribution: hit.ratingDistribution || computeRatingDistribution(hit.reviews),
                                harvestedAt: hit.updatedAt
                            };
                        }
                    }
                } catch (_) { }
            }
            return null;
        }

        async function runLoop() {
            isRunning = true;
            cancelRequested = false;
            state.status = 'running';
            state.blockedReason = null;
            if (!state.startedAt) state.startedAt = new Date(getNow()).toISOString();
            await persistState();

            try {
                while (pendingQueue.length > 0) {
                    if (cancelRequested) {
                        state.status = 'cancelled';
                        state.currentItem = null;
                        pendingQueue = [];
                        queuedUrls.clear();
                        await persistState();
                        return { ...state };
                    }

                    const entry = pendingQueue.shift();
                    if (!entry) continue;
                    const canonUrl = entry.canonicalUrl;
                    const matchKey = entry.matchKey || extractProductMatchKey(canonUrl, entry.marketplace);
                    queuedUrls.delete(matchKey || canonUrl);

                    state.currentItem = {
                        id: entry.id,
                        url: entry.url,
                        title: entry.title,
                        marketplace: entry.marketplace
                    };
                    await persistState();

                    // 1. Cek cache 24 jam lebih dulu agar tidak membuka tab ulang
                    const cached = await readCachedReviews(canonUrl, entry.marketplace);
                    if (cached) {
                        const split = splitReviewsForProject(cached.reviews);
                        const harvestedAt = cached.harvestedAt || new Date(getNow()).toISOString();
                        if (typeof deps.onItemHarvested === 'function') {
                            try {
                                await deps.onItemHarvested({
                                    projectId: entry.projectId,
                                    item: entry,
                                    ...split,
                                    fromCache: true,
                                    harvestedAt
                                });
                            } catch (_) { }
                        }
                        state.processed += 1;
                        state.succeeded += 1;
                        state.skippedCache += 1;
                        await persistState();
                        continue;
                    }

                    // 2. Panen sekuensial 1 tab aktif via handler Service Worker (ADR-04)
                    let harvestRes = { blocked: false, reviews: [] };
                    try {
                        if (typeof deps.harvestViaTab === 'function') {
                            harvestRes = await deps.harvestViaTab(entry);
                        }
                    } catch (err) {
                        harvestRes = { blocked: false, reviews: [], error: err?.message || 'HARVEST_FAILED' };
                    }

                    // 3. Pengaman Anti-Bot / Login Wall ADR-08: Hentikan seluruh antrean seketika saat BLOCKED / LOGIN_REQUIRED
                    if (harvestRes && harvestRes.blocked === true) {
                        const reasonCode = harvestRes.reasonCode || 'BLOCKED';
                        const reason = harvestRes.reason || (
                            reasonCode === 'LOGIN_REQUIRED'
                                ? 'Halaman meminta login marketplace (/buyer/login). Silakan masuk di browser terlebih dahulu atau gunakan fallback Exa (LOGIN_REQUIRED).'
                                : 'Tantangan keamanan atau CAPTCHA terdeteksi. Antrean panen ulasan dihentikan otomatis demi keamanan akun (ADR-08).'
                        );
                        state.status = 'blocked';
                        state.blockedReason = reason;
                        state.blockedCode = reasonCode;
                        state.processed += 1;
                        state.failed += 1;
                        state.currentItem = null;
                        pendingQueue = [];
                        queuedUrls.clear();
                        if (typeof deps.onItemBlocked === 'function') {
                            try {
                                await deps.onItemBlocked({ projectId: entry.projectId, item: entry, reason, reasonCode });
                            } catch (_) { }
                        }
                        await persistState();
                        return { ...state };
                    }

                    const split = splitReviewsForProject(harvestRes?.reviews || []);
                    const harvestedAt = new Date(getNow()).toISOString();

                    if (split.reviews.length > 0) {
                        const cacheKey = matchKey || canonUrl;
                        await writeCacheEntry(cacheKey, {
                            url: canonUrl,
                            canonicalKey: matchKey,
                            marketplace: entry.marketplace,
                            reviews: split.reviews,
                            ratingDistribution: split.ratingDistribution,
                            harvestedAt
                        });
                        if (typeof deps.onItemHarvested === 'function') {
                            try {
                                await deps.onItemHarvested({
                                    projectId: entry.projectId,
                                    item: entry,
                                    ...split,
                                    fromCache: false,
                                    harvestedAt
                                });
                            } catch (_) { }
                        }
                        state.processed += 1;
                        state.succeeded += 1;
                    } else {
                        state.processed += 1;
                        state.failed += 1;
                    }
                    await persistState();

                    // 4. Jeda acak sopan 1.500-2.500 ms antar-produk
                    if (pendingQueue.length > 0 && !cancelRequested) {
                        const waitMs = computePoliteDelayMs(rng);
                        await delayFn(waitMs);
                    }
                }

                state.status = cancelRequested ? 'cancelled' : 'completed';
                state.currentItem = null;
                await persistState();
                return { ...state };
            } finally {
                isRunning = false;
                activeLoopPromise = null;
            }
        }

        async function enqueue(payload = {}) {
            const projectId = String(payload.projectId || '').trim() || null;
            const rawItems = Array.isArray(payload.items) ? payload.items : [];
            const added = [];

            if (!isRunning) {
                state = createIdleState();
                state.projectId = projectId;
                state.startedAt = new Date(getNow()).toISOString();
                pendingQueue = [];
                queuedUrls.clear();
            } else if (projectId && !state.projectId) {
                state.projectId = projectId;
            }

            for (const raw of rawItems) {
                if (!raw || !raw.url) continue;
                const canonUrl = canonicalizeUrl(raw.url);
                const marketplace = String(raw.marketplace || 'shopee').toLowerCase();
                const matchKey = extractProductMatchKey(canonUrl, marketplace) || canonUrl;
                if (!canonUrl || queuedUrls.has(matchKey)) continue;
                queuedUrls.add(matchKey);
                const item = {
                    projectId: raw.projectId || projectId,
                    id: raw.id || canonUrl,
                    url: canonUrl,
                    canonicalUrl: canonUrl,
                    matchKey,
                    title: String(raw.title || 'Produk Marketplace').slice(0, 200),
                    marketplace,
                    imageUrl: raw.imageUrl || null
                };
                pendingQueue.push(item);
                added.push(item);
                state.total += 1;
            }

            if (added.length === 0 && !isRunning) {
                return { ok: true, enqueuedCount: 0, status: { ...state }, loopPromise: Promise.resolve({ ...state }) };
            }

            if (!isRunning) {
                activeLoopPromise = runLoop();
            } else {
                await persistState();
            }

            return {
                ok: true,
                enqueuedCount: added.length,
                status: { ...state },
                loopPromise: activeLoopPromise
            };
        }

        async function getStatus() {
            if (isRunning) {
                return { ...state };
            }
            const storage = resolveStorage();
            if (storage?.get) {
                try {
                    const res = await storage.get([QUEUE_STORAGE_KEY]);
                    if (res?.[QUEUE_STORAGE_KEY] && typeof res[QUEUE_STORAGE_KEY] === 'object') {
                        return { ...res[QUEUE_STORAGE_KEY] };
                    }
                } catch (_) { }
            }
            return { ...state };
        }

        async function cancel() {
            cancelRequested = true;
            pendingQueue = [];
            queuedUrls.clear();
            if (state.status === 'running') {
                state.status = 'cancelled';
                state.currentItem = null;
                await persistState();
            }
            return { ok: true, status: { ...state } };
        }

        return {
            enqueue,
            getStatus,
            cancel
        };
    }

    const api = {
        QUEUE_STORAGE_KEY,
        CACHE_STORAGE_KEY,
        CACHE_TTL_MS,
        MIN_DELAY_MS,
        MAX_DELAY_MS,
        canonicalizeUrl,
        extractShopeeProductPair,
        extractProductMatchKey,
        computeRatingDistribution,
        normalizeHarvestedReviews,
        splitReviewsForProject,
        isFreshCacheEntry,
        computePoliteDelayMs,
        createIdleState,
        createReviewHarvestQueue
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    const _win = typeof window !== 'undefined' ? window : root;
    if (_win) {
        _win.ReviewHarvestQueue = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
