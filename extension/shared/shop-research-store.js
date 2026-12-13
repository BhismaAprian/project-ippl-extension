/**
 * extension/shared/shop-research-store.js
 *
 * Penyimpanan lokal snapshot Riset Toko kompetitor (si_shop_research_v1) di chrome.storage.local.
 * Menghitung jumlah produk aktif, estimasi penjualan/omzet bulanan toko, distribusi kategori & rentang harga,
 * produk terlaris toko, serta menampung audit keluhan bintang 1-2.
 * Pola UMD-Lite IIFE (ADR-02), Zero PII & Zero Login (NFR-15).
 */

(function (root) {
    'use strict';

    const STORAGE_KEY = 'si_shop_research_v1';
    const HISTORY_STORAGE_KEY = 'si_shop_history_v1';
    const MAX_SHOPS = 20;
    const MAX_SNAPSHOTS_PER_KEY = 20;
    const MAX_HISTORY_TOP_ITEMS = 30;
    const DEDUP_WINDOW_MS = 5 * 60 * 1000;

    function resolveStorage(deps = {}) {
        if (deps.storage) return deps.storage;
        if (typeof chrome !== 'undefined' && chrome.storage?.local) return chrome.storage.local;
        return null;
    }

    function buildShopId(marketplace, shopSlug) {
        const mkt = String(marketplace || 'shopee').toLowerCase().trim() || 'shopee';
        const slug = String(shopSlug || 'toko').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'toko';
        return `${mkt}::${slug}`;
    }

    function parseSoldSafe(val) {
        if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, Math.round(val));
        const s = String(val || '').toLowerCase().replace(/\s+/g, ' ').trim();
        if (!s) return 0;
        const m = s.match(/(?:terjual|dibeli|sold)?\s*[:.]?\s*([\d.,]+)\s*(rb|k|jt|m)?\+?/i);
        if (!m || !m[1]) return 0;
        const unit = (m[2] || '').toLowerCase();
        let cleaned = String(m[1]).trim();
        if (unit) {
            if (cleaned.includes(',') && cleaned.includes('.')) cleaned = cleaned.replace(/,/g, '');
            else if (cleaned.includes(',')) cleaned = cleaned.replace(',', '.');
            else if (/^\d+\.\d{3}$/.test(cleaned)) cleaned = cleaned.replace(/\./g, '');
            const num = parseFloat(cleaned);
            if (!Number.isFinite(num) || num < 0) return 0;
            let mult = 1;
            if (unit === 'rb' || unit === 'k') mult = 1000;
            else if (unit === 'jt' || unit === 'm') mult = 1000000;
            return Math.max(0, Math.round(num * mult));
        }
        const digits = cleaned.replace(/[^\d]/g, '');
        const v = digits ? parseInt(digits, 10) : 0;
        return Number.isFinite(v) && v > 0 ? v : 0;
    }

    function extractCategoryLabel(title) {
        const stopWords = new Set(['dan', 'atau', 'yang', 'untuk', 'dengan', 'promo', 'murah', 'terlaris', 'ori', 'original', 'terbaru', 'free', 'gratis', 'cod', 'bisa', 'premium', 'series']);
        const tokens = String(title || '')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !stopWords.has(t));
        if (tokens.length === 0) return 'Lainnya';
        const label = tokens.slice(0, 2).join(' ');
        return label.charAt(0).toUpperCase() + label.slice(1);
    }

    function buildShopPriceBuckets(products = []) {
        const defs = [
            { label: '<25rb', min: 0, max: 25000 },
            { label: '25–50rb', min: 25000, max: 50000 },
            { label: '50–100rb', min: 50000, max: 100000 },
            { label: '100–250rb', min: 100000, max: 250000 },
            { label: '250–500rb', min: 250000, max: 500000 },
            { label: '500rb+', min: 500000, max: null }
        ];
        const buckets = defs.map((d) => ({ label: d.label, min: d.min, max: d.max, count: 0, revenue30d: 0 }));

        for (const p of products) {
            const price = Number(p?.price) || 0;
            if (price < 100) continue;
            const b = buckets.find((x) => price >= x.min && (x.max === null || price < x.max)) || buckets[buckets.length - 1];
            b.count += 1;
            b.revenue30d += Number(p?.monthlyRevenueEst) || 0;
        }
        return buckets.map(({ label, count, revenue30d }) => ({ label, count, revenue30d }));
    }

    function analyzeStoreParetoAndHealth(products = [], reportedTotal = null) {
        const list = Array.isArray(products) ? products.filter(Boolean) : [];
        if (list.length === 0) {
            return {
                paretoTop1Pct: 0,
                paretoTop3Pct: 0,
                paretoTop5Pct: 0,
                healthScore: 0,
                healthStatus: 'MODERAT',
                dependencyLabel: 'Belum ada data produk',
                entryGapSummary: 'Analisa katalog toko untuk melihat konsentrasi omzet Pareto 80/20.'
            };
        }

        const sorted = [...list].sort((a, b) => (Number(b.monthlyRevenueEst) || 0) - (Number(a.monthlyRevenueEst) || 0));
        const totalRev = sorted.reduce((acc, p) => acc + (Number(p.monthlyRevenueEst) || 0), 0);
        const top1Rev = Number(sorted[0]?.monthlyRevenueEst) || 0;
        const top3Rev = sorted.slice(0, 3).reduce((acc, p) => acc + (Number(p.monthlyRevenueEst) || 0), 0);
        const top5Rev = sorted.slice(0, 5).reduce((acc, p) => acc + (Number(p.monthlyRevenueEst) || 0), 0);

        const paretoTop1Pct = totalRev > 0 ? Math.round((top1Rev / totalRev) * 1000) / 10 : 0;
        const paretoTop3Pct = totalRev > 0 ? Math.round((top3Rev / totalRev) * 1000) / 10 : 0;
        const paretoTop5Pct = totalRev > 0 ? Math.round((top5Rev / totalRev) * 1000) / 10 : 0;

        const diversificationScore = totalRev > 0
            ? Math.max(0, Math.min(25, Math.round(25 * (1 - Math.max(0, paretoTop3Pct - 35) / 60))))
            : 10;
        const sellingCount = sorted.filter((p) => (Number(p.monthlySoldEst) || Number(p.soldCount) || 0) > 0).length;
        const activeSkuRatioScore = Math.round(25 * (sellingCount / sorted.length));
        const inStockCount = sorted.filter((p) => !p.isOutOfStock).length;
        const stockAvailabilityScore = Math.round(25 * (inStockCount / sorted.length));

        const rated = sorted.map((p) => Number(p.rating)).filter((r) => Number.isFinite(r) && r > 0);
        const avgRating = rated.length > 0 ? rated.reduce((s, r) => s + r, 0) / rated.length : null;
        const ratingQualityScore = avgRating !== null
            ? Math.max(0, Math.min(25, Math.round(((avgRating - 3.5) / 1.5) * 25)))
            : 16;

        const healthScore = Math.max(0, Math.min(100, diversificationScore + activeSkuRatioScore + stockAvailabilityScore + ratingQualityScore));
        const healthStatus = paretoTop3Pct > 75 ? 'HIGH_DEPENDENCY' : (healthScore >= 70 ? 'SEHAT' : 'MODERAT');
        const dependencyLabel = healthStatus === 'HIGH_DEPENDENCY'
            ? 'Rentan / High Dependency - Terjebak 80/20'
            : (healthStatus === 'SEHAT' ? 'Terdiversifikasi Sehat' : 'Terkonsentrasi Moderat');

        const topTitle = String(sorted[0]?.title || 'SKU utama').slice(0, 48);
        const totalRef = Number(reportedTotal) > list.length ? Number(reportedTotal) : list.length;
        const entryGapSummary = healthStatus === 'HIGH_DEPENDENCY'
            ? `${paretoTop3Pct}% omzet bertumpu pada Top-3 SKU ("${topTitle}"); masuk lewat pembeda varian pada 3 produk teratas.`
            : `Distribusi omzet dari ${totalRef} SKU relatif merata (Top-3 menyumbang ${paretoTop3Pct}%).`;

        return {
            paretoTop1Pct,
            paretoTop3Pct,
            paretoTop5Pct,
            healthScore,
            healthStatus,
            dependencyLabel,
            entryGapSummary
        };
    }

    function computeShopAnalytics(rawShop = {}, rawProducts = [], lowStarComplaints = [], nowIso = new Date().toISOString()) {
        const marketplace = String(rawShop.marketplace || 'shopee').toLowerCase();
        const shopSlug = String(rawShop.shopSlug || rawShop.shopName || 'toko').trim();
        const shopName = String(rawShop.shopName || shopSlug || 'Toko Marketplace').trim();
        const id = buildShopId(marketplace, shopSlug);

        const dedup = new Map();
        for (const raw of (Array.isArray(rawProducts) ? rawProducts : [])) {
            if (!raw || !raw.url) continue;
            const cleanUrl = String(raw.url).split('?')[0];
            const price = Number(raw.price);
            if (!Number.isFinite(price) || price < 100) continue;
            const normPrice = Math.round(price);
            const soldCount = parseSoldSafe(raw.soldCount ?? raw.sold);
            const ageMonths = Number(raw.listingAgeMonths) > 0
                ? parseFloat(Number(raw.listingAgeMonths).toFixed(1))
                : (soldCount < 50 ? 2 : soldCount < 300 ? 5 : soldCount < 1500 ? 11 : 18);
            const monthlySoldEst = Number(raw.monthlySoldEst) > 0
                ? Math.round(Number(raw.monthlySoldEst))
                : (soldCount > 0 ? Math.max(1, Math.round(soldCount / Math.max(1, ageMonths))) : 0);
            const monthlyRevenueEst = Number(raw.monthlyRevenueEst) > 0
                ? Math.round(Number(raw.monthlyRevenueEst))
                : normPrice * monthlySoldEst;
            const ratingNum = Number(raw.rating);

            dedup.set(cleanUrl, {
                id: cleanUrl,
                url: cleanUrl,
                marketplace,
                title: String(raw.title || 'Produk Toko').trim(),
                price: normPrice,
                originalPrice: Number(raw.originalPrice) > normPrice ? Math.round(Number(raw.originalPrice)) : null,
                rating: Number.isFinite(ratingNum) && ratingNum > 0 && ratingNum <= 5 ? parseFloat(ratingNum.toFixed(1)) : null,
                reviewCount: Math.max(0, Math.round(Number(raw.reviewCount) || 0)),
                soldCount,
                monthlySoldEst,
                monthlyRevenueEst,
                listingAgeMonths: ageMonths,
                isOutOfStock: Boolean(raw.isOutOfStock),
                shopName,
                location: rawShop.location || raw.location || null,
                imageUrl: raw.imageUrl || null,
                addedAt: nowIso
            });
        }

        const allProducts = Array.from(dedup.values())
            .sort((a, b) => (b.monthlyRevenueEst - a.monthlyRevenueEst) || (b.soldCount - a.soldCount));
        const outOfStockCount = allProducts.filter((p) => p.isOutOfStock).length;
        const includeOutOfStock = Boolean(rawShop.includeOutOfStock);
        const inStockProducts = allProducts.filter((p) => !p.isOutOfStock);
        const products = (includeOutOfStock || inStockProducts.length === 0) ? allProducts : inStockProducts;

        const estMonthlySold = products.reduce((acc, p) => acc + (p.monthlySoldEst || 0), 0);
        const estMonthlyRevenueIdr = products.reduce((acc, p) => acc + (p.monthlyRevenueEst || 0), 0);

        const catMap = new Map();
        for (const p of products) {
            const cat = extractCategoryLabel(p.title);
            catMap.set(cat, (catMap.get(cat) || 0) + 1);
        }
        const totalAnalyzed = Math.max(1, products.length);
        const categoryDistribution = Array.from(catMap.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([category, count]) => ({
                category,
                count,
                sharePct: Math.round((count / totalAnalyzed) * 100)
            }));

        const ratings = products.map((p) => Number(p.rating)).filter((r) => Number.isFinite(r) && r > 0);
        const explicitRating = Number(rawShop.rating);
        const rating = Number.isFinite(explicitRating) && explicitRating > 0 && explicitRating <= 5
            ? parseFloat(explicitRating.toFixed(1))
            : (ratings.length > 0 ? parseFloat((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)) : null);

        const reportedTotalProducts = Number(rawShop.reportedTotalProducts) > 0
            ? Math.round(Number(rawShop.reportedTotalProducts))
            : null;
        const pareto = analyzeStoreParetoAndHealth(allProducts, reportedTotalProducts);

        return {
            id,
            marketplace,
            shopSlug,
            shopName,
            shopUrl: String(rawShop.shopUrl || '').trim(),
            location: rawShop.location ? String(rawShop.location).trim() : null,
            badge: rawShop.badge ? String(rawShop.badge).trim() : null,
            rating,
            totalActiveProducts: Math.max(allProducts.length, Number(rawShop.totalActiveProducts) || 0),
            reportedTotalProducts,
            reportedTotalReviews: Number(rawShop.reportedTotalReviews) > 0 ? Math.round(Number(rawShop.reportedTotalReviews)) : null,
            followerCount: Number(rawShop.followerCount) > 0 ? Math.round(Number(rawShop.followerCount)) : null,
            reportedTotalSold: Number(rawShop.reportedTotalSold) > 0 ? Math.round(Number(rawShop.reportedTotalSold)) : null,
            numericShopId: rawShop.numericShopId ? String(rawShop.numericShopId) : null,
            reviewTabUrl: rawShop.reviewTabUrl ? String(rawShop.reviewTabUrl) : null,
            outOfStockCount,
            catalogComplete: Boolean(rawShop.catalogComplete),
            lastHarvestedPage: Math.max(1, Number(rawShop.lastHarvestedPage) || 1),
            includeOutOfStock,
            paretoTop1Pct: pareto.paretoTop1Pct,
            paretoTop3Pct: pareto.paretoTop3Pct,
            paretoTop5Pct: pareto.paretoTop5Pct,
            healthScore: pareto.healthScore,
            healthStatus: pareto.healthStatus,
            dependencyLabel: pareto.dependencyLabel,
            entryGapSummary: pareto.entryGapSummary,
            estMonthlySold,
            estMonthlyRevenueIdr,
            priceDistribution: buildShopPriceBuckets(products),
            categoryDistribution,
            topProducts: allProducts.slice(0, 250),
            lowStarComplaints: Array.isArray(lowStarComplaints)
                ? lowStarComplaints.slice(0, 20).map((c) => ({
                    text: String(c?.text || '').trim().slice(0, 240),
                    starRating: Number(c?.starRating ?? c?.rating) || 1,
                    variant: c?.variant ? String(c.variant).trim() : null,
                    productTitle: c?.productTitle ? String(c.productTitle).trim() : undefined
                })).filter((c) => c.text)
                : [],
            updatedAt: nowIso
        };
    }

    async function readMap(deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return {};
        try {
            const res = await storage.get([STORAGE_KEY]);
            const raw = res?.[STORAGE_KEY];
            return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? { ...raw } : {};
        } catch (_) {
            return {};
        }
    }

    async function writeMap(map, deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return false;
        const entries = Object.values(map || {})
            .filter((s) => s && s.id)
            .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
            .slice(0, MAX_SHOPS);
        const trimmed = {};
        for (const s of entries) trimmed[s.id] = s;
        try {
            await storage.set({ [STORAGE_KEY]: trimmed });
            return true;
        } catch (_) {
            return false;
        }
    }

    function buildShopHistorySnapshot(shopSnapshot, options = {}) {
        const src = shopSnapshot || {};
        const marketplace = String(src.marketplace || 'shopee').toLowerCase().trim() || 'shopee';
        const shopSlug = String(src.shopSlug || 'toko').toLowerCase().trim() || 'toko';
        const shopKey = String(src.id || buildShopId(marketplace, shopSlug));
        const capturedMs = options.capturedAt ? Date.parse(options.capturedAt) : (Number(options.nowMs) || Date.now());
        const capturedAt = options.capturedAt && Number.isFinite(capturedMs)
            ? new Date(capturedMs).toISOString()
            : new Date(Number.isFinite(capturedMs) ? capturedMs : Date.now()).toISOString();

        const products = Array.isArray(src.topProducts) ? src.topProducts : [];
        const avgPrice = products.length > 0
            ? Math.round(products.reduce((s, p) => s + (Number(p?.price) || 0), 0) / products.length)
            : 0;
        const topItems = [...products]
            .sort((a, b) => (Number(b?.monthlyRevenueEst) || 0) - (Number(a?.monthlyRevenueEst) || 0) || (Number(b?.soldCount ?? b?.sold) || 0) - (Number(a?.soldCount ?? a?.sold) || 0))
            .slice(0, MAX_HISTORY_TOP_ITEMS)
            .map((p, idx) => ({
                itemKey: String(p?.url || p?.id || `${shopKey}:${idx}:${p?.title}`),
                rank: idx + 1,
                title: String(p?.title || 'Produk').slice(0, 140),
                price: Number(p?.price) || 0,
                sold: parseSoldSafe(p?.soldCount ?? p?.sold),
                rating: p?.rating ?? null,
                productUrl: p?.url || ''
            }));

        const slugId = shopKey.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
        return {
            snapshotId: String(options.snapshotId || `sh_${slugId}_${Date.parse(capturedAt)}_${Math.random().toString(36).slice(2, 6)}`),
            shopKey,
            marketplace,
            shopSlug,
            shopName: String(src.shopName || shopSlug),
            capturedAt,
            totalActiveProducts: Number(src.totalActiveProducts) || products.length,
            estMonthlySold: Number(src.estMonthlySold) || 0,
            estMonthlyRevenueIdr: Number(src.estMonthlyRevenueIdr) || 0,
            avgPrice,
            topItems
        };
    }

    async function readHistoryMap(deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return {};
        try {
            const res = await storage.get([HISTORY_STORAGE_KEY]);
            const raw = res?.[HISTORY_STORAGE_KEY];
            return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? { ...raw } : {};
        } catch (_) {
            return {};
        }
    }

    async function writeHistoryMap(map, deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return false;
        const clean = {};
        for (const [k, list] of Object.entries(map || {})) {
            if (!Array.isArray(list) || list.length === 0) continue;
            clean[k] = [...list]
                .filter((s) => s && s.snapshotId)
                .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')))
                .slice(0, MAX_SNAPSHOTS_PER_KEY);
        }
        try {
            await storage.set({ [HISTORY_STORAGE_KEY]: clean });
            return true;
        } catch (_) {
            return false;
        }
    }

    async function recordShopSnapshot(shopSnapshot, options = {}, deps = {}) {
        const snap = buildShopHistorySnapshot(shopSnapshot, { ...options, nowMs: deps.nowMs || options.nowMs });
        if (!snap.shopKey) return null;
        const map = await readHistoryMap(deps);
        const existing = Array.isArray(map[snap.shopKey]) ? [...map[snap.shopKey]] : [];
        existing.sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')));

        const hasExplicitTimestamp = Boolean(options.capturedAt);
        const force = Boolean(options.forceSnapshot);
        const newMs = Date.parse(snap.capturedAt) || Date.now();

        if (!force && !hasExplicitTimestamp && existing.length > 0) {
            const latestMs = Date.parse(existing[0].capturedAt) || 0;
            if (Math.abs(newMs - latestMs) < DEDUP_WINDOW_MS) {
                existing[0] = { ...snap, snapshotId: existing[0].snapshotId || snap.snapshotId };
                map[snap.shopKey] = existing.slice(0, MAX_SNAPSHOTS_PER_KEY);
                await writeHistoryMap(map, deps);
                return existing[0];
            }
        }

        map[snap.shopKey] = [snap, ...existing.filter((s) => s.snapshotId !== snap.snapshotId)]
            .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')))
            .slice(0, MAX_SNAPSHOTS_PER_KEY);
        await writeHistoryMap(map, deps);
        return snap;
    }

    async function getShopHistory(shopKey, deps = {}) {
        const k = String(shopKey || '').trim().toLowerCase();
        if (!k) return [];
        const map = await readHistoryMap(deps);
        const list = Array.isArray(map[k]) ? map[k] : [];
        return [...list].sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')));
    }

    async function getAllShopHistory(deps = {}) {
        return readHistoryMap(deps);
    }

    async function upsertShopHistoryMap(incomingMap, deps = {}) {
        if (!incomingMap || typeof incomingMap !== 'object') return {};
        const current = await readHistoryMap(deps);
        const merged = { ...current };
        for (const [k, list] of Object.entries(incomingMap)) {
            if (!Array.isArray(list)) continue;
            const byId = new Map();
            const existing = Array.isArray(merged[k]) ? merged[k] : [];
            for (const item of [...existing, ...list]) {
                if (!item || !item.snapshotId) continue;
                byId.set(item.snapshotId, item);
            }
            merged[k] = Array.from(byId.values())
                .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')))
                .slice(0, MAX_SNAPSHOTS_PER_KEY);
        }
        await writeHistoryMap(merged, deps);
        return merged;
    }

    async function upsertShopSnapshot(snapshot, deps = {}) {
        if (!snapshot || !snapshot.id) return null;
        const nowIso = new Date(deps.nowMs || Date.now()).toISOString();
        const map = await readMap(deps);
        const saved = { ...snapshot, updatedAt: nowIso };
        map[saved.id] = saved;
        await writeMap(map, deps);
        await recordShopSnapshot(saved, {
            forceSnapshot: Boolean(deps.forceSnapshot),
            capturedAt: deps.capturedAt
        }, deps).catch(() => null);
        return saved;
    }

    async function getAllShopSnapshots(deps = {}) {
        const map = await readMap(deps);
        return Object.values(map)
            .filter((s) => s && s.id)
            .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    }

    async function getShopSnapshot(id, deps = {}) {
        if (!id) return null;
        const map = await readMap(deps);
        return map[id] || null;
    }

    async function deleteShopSnapshot(id, deps = {}) {
        if (!id) return false;
        const map = await readMap(deps);
        if (!(id in map)) return false;
        delete map[id];
        await writeMap(map, deps);
        return true;
    }

    const api = {
        STORAGE_KEY,
        HISTORY_STORAGE_KEY,
        MAX_SHOPS,
        MAX_SNAPSHOTS_PER_KEY,
        MAX_HISTORY_TOP_ITEMS,
        parseSoldSafe,
        buildShopId,
        analyzeStoreParetoAndHealth,
        computeShopAnalytics,
        buildShopHistorySnapshot,
        recordShopSnapshot,
        getShopHistory,
        getAllShopHistory,
        upsertShopHistoryMap,
        upsertShopSnapshot,
        getAllShopSnapshots,
        getShopSnapshot,
        deleteShopSnapshot
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    const _win = typeof window !== 'undefined' ? window : root;
    if (_win) {
        _win.ShopResearchStore = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
