/**
 * extension/shared/price-history-store.js
 *
 * Penyelesaian Phase 5 secara local-first (T5.1-T5.4):
 * - T5.1: Riwayat harga lokal per URL kanonikal (si_price_history_v1) + metrik grafik SVG mini.
 * - T5.2: Fake Discount Detector deterministik (tanpa vonis hukum mutlak, NFR-14).
 * - T5.3: Local Watchlist target harga (si_local_watchlist_v1).
 * - T5.4: Evaluasi kondisi pemicu alert penurunan harga lokal.
 *
 * Pola modul: IIFE UMD-Lite (ADR-02).
 */

(function (root) {
    'use strict';

    const HISTORY_STORAGE_KEY = 'si_price_history_v1';
    const WATCHLIST_STORAGE_KEY = 'si_local_watchlist_v1';
    const MAX_TRACKED_PRODUCTS = 200;
    const MAX_POINTS_PER_PRODUCT = 60;
    const ALERT_COOLDOWN_MS = 12 * 60 * 60 * 1000; // 12 jam

    function canonicalizeUrl(rawUrl) {
        if (!rawUrl || typeof rawUrl !== 'string') return '';
        try {
            const parsed = new URL(rawUrl.trim());
            return (parsed.origin + parsed.pathname).replace(/\/+$/, '').toLowerCase();
        } catch (_) {
            return rawUrl.split('?')[0].replace(/\/+$/, '').toLowerCase();
        }
    }

    function getDefaultStorage() {
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
            return chrome.storage.local;
        }
        return null;
    }

    function computeMedian(values) {
        const nums = values.filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0).sort((a, b) => a - b);
        if (nums.length === 0) return null;
        const mid = Math.floor(nums.length / 2);
        return nums.length % 2 === 0 ? Math.round((nums[mid - 1] + nums[mid]) / 2) : nums[mid];
    }

    /**
     * T5.1: Mencatat observasi harga faktual ke si_price_history_v1
     */
    async function recordPriceObservation(product, storageOverride = null) {
        const storage = storageOverride || getDefaultStorage();
        const key = canonicalizeUrl(product?.url);
        const price = Number(product?.price);
        if (!storage || !key || !Number.isFinite(price) || price < 100) {
            return null;
        }

        const originalPriceRaw = Number(product?.originalPrice);
        const originalPrice = Number.isFinite(originalPriceRaw) && originalPriceRaw >= price
            ? Math.round(originalPriceRaw)
            : null;
        const discountPct = originalPrice && originalPrice > price
            ? Math.round(((originalPrice - price) / originalPrice) * 100)
            : (Number.isFinite(Number(product?.discountPct)) ? Math.max(0, Math.round(Number(product.discountPct))) : 0);

        const data = await storage.get([HISTORY_STORAGE_KEY]);
        const historyMap = (data && data[HISTORY_STORAGE_KEY] && typeof data[HISTORY_STORAGE_KEY] === 'object')
            ? { ...data[HISTORY_STORAGE_KEY] }
            : {};

        const nowIso = product?.observedAt || new Date().toISOString();
        const existing = historyMap[key] || {
            url: key,
            title: String(product?.title || '').slice(0, 140),
            marketplace: String(product?.source || product?.marketplace || 'unknown').toLowerCase(),
            points: [],
            updatedAt: nowIso
        };

        const points = Array.isArray(existing.points) ? [...existing.points] : [];
        const lastPoint = points[points.length - 1];
        const sameDaySamePrice = lastPoint
            && lastPoint.price === Math.round(price)
            && String(lastPoint.observedAt || '').slice(0, 10) === String(nowIso).slice(0, 10);

        if (sameDaySamePrice) {
            points[points.length - 1] = {
                ...lastPoint,
                originalPrice: originalPrice || lastPoint.originalPrice || null,
                discountPct: Math.max(discountPct, lastPoint.discountPct || 0),
                observedAt: nowIso
            };
        } else {
            points.push({
                price: Math.round(price),
                originalPrice,
                discountPct,
                observedAt: nowIso
            });
        }

        const trimmedPoints = points.slice(-MAX_POINTS_PER_PRODUCT);
        historyMap[key] = {
            url: key,
            title: String(product?.title || existing.title || '').slice(0, 140),
            marketplace: String(product?.source || product?.marketplace || existing.marketplace || 'unknown').toLowerCase(),
            points: trimmedPoints,
            updatedAt: nowIso
        };

        // LRU eviction agar kapasitas storage terkendali
        const allKeys = Object.keys(historyMap);
        if (allKeys.length > MAX_TRACKED_PRODUCTS) {
            allKeys
                .sort((a, b) => String(historyMap[a]?.updatedAt || '').localeCompare(String(historyMap[b]?.updatedAt || '')))
                .slice(0, allKeys.length - MAX_TRACKED_PRODUCTS)
                .forEach((oldKey) => { delete historyMap[oldKey]; });
        }

        await storage.set({ [HISTORY_STORAGE_KEY]: historyMap });
        return historyMap[key];
    }

    async function getPriceHistory(rawUrl, storageOverride = null) {
        const storage = storageOverride || getDefaultStorage();
        const key = canonicalizeUrl(rawUrl);
        if (!storage || !key) return null;
        const data = await storage.get([HISTORY_STORAGE_KEY]);
        return data?.[HISTORY_STORAGE_KEY]?.[key] || null;
    }

    /**
     * T5.2: Fake Discount Detector deterministik (bebas tuduhan hukum mutlak / NFR-14)
     */
    function detectFakeDiscount(pointsInput, currentPriceInput, claimedOriginalPriceInput = null) {
        const points = Array.isArray(pointsInput) ? pointsInput : [];
        const currentPrice = Number(currentPriceInput);
        const claimedOrig = Number(claimedOriginalPriceInput);
        const hasValidOrig = Number.isFinite(claimedOrig) && claimedOrig > currentPrice && currentPrice > 0;
        const claimedDiscountPct = hasValidOrig
            ? Math.round(((claimedOrig - currentPrice) / claimedOrig) * 100)
            : 0;

        const historicalPrices = points
            .map((p) => Number(p?.price))
            .filter((n) => Number.isFinite(n) && n >= 100);

        if (historicalPrices.length < 2) {
            return {
                status: 'INSUFFICIENT_HISTORY',
                badgeLabel: 'Riwayat Awal',
                claimedDiscountPct,
                medianPrice: historicalPrices[0] || (Number.isFinite(currentPrice) ? currentPrice : null),
                minPrice: historicalPrices[0] || (Number.isFinite(currentPrice) ? currentPrice : null),
                maxPrice: historicalPrices[0] || (Number.isFinite(currentPrice) ? currentPrice : null),
                observationCount: historicalPrices.length,
                explanation: 'Baru tercatat 1 observasi harga. Pantau beberapa hari untuk verifikasi tren diskon.'
            };
        }

        const medianPrice = computeMedian(historicalPrices);
        const minPrice = Math.min(...historicalPrices);
        const maxPrice = Math.max(...historicalPrices);
        const effectiveCurrent = Number.isFinite(currentPrice) && currentPrice > 0
            ? currentPrice
            : historicalPrices[historicalPrices.length - 1];

        // Sinyal 1: Harga coret dinaikkan > 25% di atas median historis sementara harga aktif tidak lebih rendah dari 97% median
        const inflatedSlash = hasValidOrig && medianPrice > 0
            && (claimedOrig >= medianPrice * 1.25)
            && (effectiveCurrent >= medianPrice * 0.97);

        // Sinyal 2: Klaim diskon >= 20% namun harga aktif tetap >= median historis
        const stagnantDiscount = claimedDiscountPct >= 20 && medianPrice > 0 && effectiveCurrent >= medianPrice * 0.98;

        if (inflatedSlash || stagnantDiscount) {
            return {
                status: 'SUSPICIOUS_MARKUP',
                badgeLabel: 'Indikasi Diskon Semu',
                claimedDiscountPct,
                medianPrice,
                minPrice,
                maxPrice,
                observationCount: historicalPrices.length,
                explanation: `Harga coret tercatat lebih tinggi dari median historis (Rp ${medianPrice.toLocaleString('id-ID')}), sedangkan harga jual saat ini setara harga normal sebelumnya.`
            };
        }

        if (medianPrice > 0 && effectiveCurrent <= medianPrice * 0.92) {
            const realDropPct = Math.round(((medianPrice - effectiveCurrent) / medianPrice) * 100);
            return {
                status: 'GENUINE_DISCOUNT',
                badgeLabel: `Diskon Riil -${realDropPct}%`,
                claimedDiscountPct,
                realDropPct,
                medianPrice,
                minPrice,
                maxPrice,
                observationCount: historicalPrices.length,
                explanation: `Harga saat ini ${realDropPct}% lebih rendah dari median historis lokal (Rp ${medianPrice.toLocaleString('id-ID')}).`
            };
        }

        return {
            status: 'NORMAL_PRICE',
            badgeLabel: 'Harga Stabil',
            claimedDiscountPct,
            medianPrice,
            minPrice,
            maxPrice,
            observationCount: historicalPrices.length,
            explanation: `Harga saat ini berada dalam rentang wajar historis (terendah Rp ${minPrice.toLocaleString('id-ID')}, tertinggi Rp ${maxPrice.toLocaleString('id-ID')}).`
        };
    }

    /**
     * T5.1: Menghitung koordinat polyline SVG mini (murni deterministik, tanpa library eksternal)
     */
    function buildSparklineMetrics(pointsInput, width = 240, height = 56, padding = 6) {
        const valid = (Array.isArray(pointsInput) ? pointsInput : [])
            .map((p) => ({ price: Number(p?.price), observedAt: p?.observedAt || '' }))
            .filter((p) => Number.isFinite(p.price) && p.price > 0);

        if (valid.length === 0) {
            return { valid: false, polyline: '', coords: [], min: null, max: null };
        }

        const prices = valid.map((p) => p.price);
        const min = Math.min(...prices);
        const max = Math.max(...prices);
        const span = max - min;
        const innerW = Math.max(10, width - padding * 2);
        const innerH = Math.max(10, height - padding * 2);

        const coords = valid.map((pt, idx) => {
            const x = valid.length === 1
                ? Math.round(width / 2)
                : Math.round((padding + (idx / (valid.length - 1)) * innerW) * 10) / 10;
            const normY = span === 0 ? 0.5 : (pt.price - min) / span;
            const y = Math.round((padding + innerH - normY * innerH) * 10) / 10;
            return { x, y, price: pt.price, observedAt: pt.observedAt };
        });

        const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
        return { valid: true, width, height, polyline, coords, min, max };
    }

    /**
     * T5.3: Operasi Local Watchlist di chrome.storage.local
     */
    async function listWatchlist(storageOverride = null) {
        const storage = storageOverride || getDefaultStorage();
        if (!storage) return [];
        const data = await storage.get([WATCHLIST_STORAGE_KEY]);
        return Array.isArray(data?.[WATCHLIST_STORAGE_KEY]) ? data[WATCHLIST_STORAGE_KEY] : [];
    }

    async function addToWatchlist(entry, storageOverride = null) {
        const storage = storageOverride || getDefaultStorage();
        const url = canonicalizeUrl(entry?.url);
        const currentPrice = Number(entry?.currentPrice || entry?.price);
        const targetPrice = Number(entry?.targetPrice);
        if (!storage || !url || !Number.isFinite(targetPrice) || targetPrice < 100) {
            return null;
        }

        const list = await listWatchlist(storage);
        const nowIso = new Date().toISOString();
        const existingIdx = list.findIndex((item) => canonicalizeUrl(item.url) === url);
        const normalized = {
            id: existingIdx >= 0 ? list[existingIdx].id : `wl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            url: entry.url.trim(),
            canonicalUrl: url,
            title: String(entry?.title || 'Produk').slice(0, 140),
            marketplace: String(entry?.marketplace || entry?.source || 'unknown').toLowerCase(),
            currentPrice: Number.isFinite(currentPrice) && currentPrice >= 100 ? Math.round(currentPrice) : Math.round(targetPrice),
            targetPrice: Math.round(targetPrice),
            imageUrl: entry?.imageUrl || null,
            alertEnabled: entry?.alertEnabled !== false,
            createdAt: existingIdx >= 0 ? list[existingIdx].createdAt : nowIso,
            lastCheckedAt: nowIso,
            lastNotifiedAt: existingIdx >= 0 ? (list[existingIdx].lastNotifiedAt || null) : null
        };

        const next = [...list];
        if (existingIdx >= 0) {
            next[existingIdx] = normalized;
        } else {
            next.unshift(normalized);
        }

        const capped = next.slice(0, 50);
        await storage.set({ [WATCHLIST_STORAGE_KEY]: capped });
        return normalized;
    }

    async function removeFromWatchlist(idOrUrl, storageOverride = null) {
        const storage = storageOverride || getDefaultStorage();
        if (!storage || !idOrUrl) return [];
        const list = await listWatchlist(storage);
        const normTarget = canonicalizeUrl(idOrUrl);
        const filtered = list.filter((item) => item.id !== idOrUrl && canonicalizeUrl(item.url) !== normTarget);
        await storage.set({ [WATCHLIST_STORAGE_KEY]: filtered });
        return filtered;
    }

    /**
     * T5.4: Evaluasi kelayakan pemicuan notifikasi penurunan harga dengan cooldown 12 jam
     */
    function evaluateWatchlistAlert(item, latestPrice, nowMs = Date.now()) {
        const priceNum = Number(latestPrice);
        if (!item || item.alertEnabled === false || !Number.isFinite(priceNum) || priceNum < 100) {
            return { shouldNotify: false, reason: 'INVALID_OR_DISABLED' };
        }
        if (priceNum > Number(item.targetPrice)) {
            return { shouldNotify: false, reason: 'ABOVE_TARGET' };
        }
        if (item.lastNotifiedAt) {
            const lastMs = Date.parse(item.lastNotifiedAt);
            if (Number.isFinite(lastMs) && (nowMs - lastMs) < ALERT_COOLDOWN_MS) {
                return { shouldNotify: false, reason: 'COOLDOWN_ACTIVE' };
            }
        }
        const savingsIdr = Math.max(0, Number(item.targetPrice) - priceNum);
        return {
            shouldNotify: true,
            latestPrice: Math.round(priceNum),
            targetPrice: Math.round(Number(item.targetPrice)),
            savingsIdr
        };
    }

    const api = {
        HISTORY_STORAGE_KEY,
        WATCHLIST_STORAGE_KEY,
        MAX_TRACKED_PRODUCTS,
        MAX_POINTS_PER_PRODUCT,
        ALERT_COOLDOWN_MS,
        canonicalizeUrl,
        recordPriceObservation,
        getPriceHistory,
        detectFakeDiscount,
        buildSparklineMetrics,
        listWatchlist,
        addToWatchlist,
        removeFromWatchlist,
        evaluateWatchlistAlert
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    const _win = typeof window !== 'undefined' ? window : root;
    if (_win) {
        _win.PriceHistoryStore = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
