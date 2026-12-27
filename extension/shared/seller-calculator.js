/**
 * extension/shared/seller-calculator.js
 *
 * Pilar 2 (Mode Penjual — Seller & Market Intelligence):
 * 100% deterministik lokal tanpa panggilan API (0 fetch):
 * - Peta sebaran harga (min, kuartil P25, median, P75, max, IQR) & rasio toko Official/Mall.
 * - Simulator Margin Bersih & Break-Even ROAS lintas marketplace Indonesia.
 *
 * Pola modul: IIFE UMD-Lite (ADR-02).
 */

(function (root) {
    'use strict';

    // Tarif referensi umum (dapat disesuaikan manual oleh penjual di Side Panel)
    const MARKETPLACE_FEE_PRESETS = {
        shopee: { label: 'Shopee (Estimasi)', adminFeePct: 8.0, promoFeePct: 4.0 },
        tokopedia: { label: 'Tokopedia (Estimasi)', adminFeePct: 6.5, promoFeePct: 3.5 },
        lazada: { label: 'Lazada (Estimasi)', adminFeePct: 7.0, promoFeePct: 3.0 },
        blibli: { label: 'Blibli (Estimasi)', adminFeePct: 6.0, promoFeePct: 2.0 },
        custom: { label: 'Kustom', adminFeePct: 5.0, promoFeePct: 0.0 }
    };

    function percentileSorted(sortedArr, pct) {
        if (!sortedArr.length) return null;
        if (sortedArr.length === 1) return sortedArr[0];
        const pos = (pct / 100) * (sortedArr.length - 1);
        const lower = Math.floor(pos);
        const upper = Math.ceil(pos);
        if (lower === upper) return sortedArr[lower];
        const weight = pos - lower;
        return Math.round(sortedArr[lower] * (1 - weight) + sortedArr[upper] * weight);
    }

    function detectMarketplaceKey(candidate) {
        const raw = String(candidate?.marketplace || candidate?.source || '').toLowerCase();
        if (raw.includes('shopee')) return 'shopee';
        if (raw.includes('tokopedia') || raw.includes('tokped')) return 'tokopedia';
        if (raw.includes('lazada')) return 'lazada';
        if (raw.includes('blibli')) return 'blibli';
        const url = String(candidate?.url || '').toLowerCase();
        if (url.includes('shopee.co.id')) return 'shopee';
        if (url.includes('tokopedia.com')) return 'tokopedia';
        if (url.includes('lazada.co.id')) return 'lazada';
        if (url.includes('blibli.com')) return 'blibli';
        return 'other';
    }

    function isOfficialCandidate(candidate) {
        if (candidate?.isOfficial === true) return true;
        const text = [
            candidate?.shopName,
            candidate?.seller,
            candidate?.title,
            Array.isArray(candidate?.badges) ? candidate.badges.join(' ') : ''
        ].filter(Boolean).join(' ').toLowerCase();
        return /\b(official\s*store|official|shopee\s*mall|lazmall|power\s*merchant\s*pro)\b/i.test(text);
    }

    /**
     * Menghitung peta sebaran harga & rasio Official/Mall dari daftar kandidat pasar.
     * @param {Array<object>} candidates
     * @returns {object} MarketPriceSpread
     */
    function computeMarketSpread(candidates) {
        const list = Array.isArray(candidates) ? candidates : [];
        const prices = [];
        let officialCount = 0;
        const perMarketplace = {
            shopee: { count: 0, min: null, median: null, prices: [] },
            tokopedia: { count: 0, min: null, median: null, prices: [] },
            lazada: { count: 0, min: null, median: null, prices: [] },
            blibli: { count: 0, min: null, median: null, prices: [] }
        };

        for (const item of list) {
            if (!item || typeof item !== 'object') continue;
            if (isOfficialCandidate(item)) officialCount += 1;

            const p = Number(item.price);
            const mKey = detectMarketplaceKey(item);
            if (Number.isFinite(p) && p >= 100) {
                const rounded = Math.round(p);
                prices.push(rounded);
                if (perMarketplace[mKey]) {
                    perMarketplace[mKey].count += 1;
                    perMarketplace[mKey].prices.push(rounded);
                }
            }
        }

        prices.sort((a, b) => a - b);

        for (const key of Object.keys(perMarketplace)) {
            const mp = perMarketplace[key];
            mp.prices.sort((a, b) => a - b);
            mp.min = mp.prices.length ? mp.prices[0] : null;
            mp.median = percentileSorted(mp.prices, 50);
            delete mp.prices;
        }

        const min = prices.length ? prices[0] : null;
        const p25 = percentileSorted(prices, 25);
        const median = percentileSorted(prices, 50);
        const p75 = percentileSorted(prices, 75);
        const max = prices.length ? prices[prices.length - 1] : null;
        const iqr = (p75 !== null && p25 !== null) ? (p75 - p25) : null;
        const totalCandidates = list.length;
        const officialRatioPct = totalCandidates > 0 ? Math.round((officialCount / totalCandidates) * 100) : 0;

        return {
            totalCandidates,
            pricedCount: prices.length,
            min,
            p25,
            median,
            p75,
            max,
            iqr,
            officialCount,
            nonOfficialCount: Math.max(0, totalCandidates - officialCount),
            officialRatioPct,
            perMarketplace
        };
    }

    /**
     * Simulator Margin Bersih, Laba Kontribusi, dan Break-Even ROAS deterministik (0 panggilan API).
     * @param {object} input - Parameter `sellingPrice`, `cogs`, `adminFeePct`, `promoFeePct`, `packagingCost`, `otherCost`, `targetProfitMarginPct`.
     * @returns {object} Rincian `totalPlatformFee`, `totalDirectCost`, `netContribution`, `netMarginPct`, `breakEvenRoas`, `targetRoas`, dan `maxCpaIdr`.
     */
    function calculateSellerUnitEconomics(input = {}) {
        const sellingPrice = Math.max(0, Number(input.sellingPrice) || 0);
        const cogs = Math.max(0, Number(input.cogs) || 0);
        const adminFeePct = Math.max(0, Math.min(50, Number(input.adminFeePct) || 0));
        const promoFeePct = Math.max(0, Math.min(50, Number(input.promoFeePct) || 0));
        const packagingCost = Math.max(0, Number(input.packagingCost) || 0);
        const otherCost = Math.max(0, Number(input.otherCost) || 0);
        const targetProfitMarginPct = Math.max(0, Math.min(80, Number(input.targetProfitMarginPct) || 0));

        const totalFeePct = Math.round((adminFeePct + promoFeePct) * 100) / 100;
        const totalPlatformFee = Math.round(sellingPrice * (totalFeePct / 100));
        const totalDirectCost = Math.round(cogs + totalPlatformFee + packagingCost + otherCost);
        const netContribution = Math.round(sellingPrice - totalDirectCost);
        const netMarginPct = sellingPrice > 0
            ? Math.round((netContribution / sellingPrice) * 1000) / 10
            : 0;

        let breakEvenRoas = null;
        if (sellingPrice > 0 && netContribution > 0) {
            breakEvenRoas = Math.round((sellingPrice / netContribution) * 100) / 100;
        }

        const maxCpaIdr = Math.max(0, netContribution);
        const targetProfitIdr = Math.round(sellingPrice * (targetProfitMarginPct / 100));
        const adBudgetAfterTargetIdr = Math.max(0, netContribution - targetProfitIdr);
        const targetRoas = (sellingPrice > 0 && adBudgetAfterTargetIdr > 0)
            ? Math.round((sellingPrice / adBudgetAfterTargetIdr) * 100) / 100
            : null;

        let healthStatus = 'INVALID';
        let healthNote = 'Masukkan harga jual dan HPP yang valid untuk menghitung margin.';
        if (sellingPrice > 0) {
            if (netContribution <= 0) {
                healthStatus = 'NEGATIVE_MARGIN';
                healthNote = 'Margin negatif atau impas sebelum iklan. Pertimbangkan menaikkan harga jual atau menekan HPP/biaya promo.';
            } else if (netMarginPct < 15) {
                healthStatus = 'TIGHT';
                healthNote = `Margin tipis (${netMarginPct}%). Ruang biaya iklan terbatas (Break-Even ROAS ${breakEvenRoas}x).`;
            } else {
                healthStatus = 'HEALTHY';
                healthNote = `Margin sehat (${netMarginPct}%). Iklan tetap impas selama ROAS >= ${breakEvenRoas}x.`;
            }
        }

        return {
            sellingPrice: Math.round(sellingPrice),
            cogs: Math.round(cogs),
            adminFeePct,
            promoFeePct,
            totalFeePct,
            totalPlatformFee,
            packagingCost: Math.round(packagingCost),
            otherCost: Math.round(otherCost),
            totalDirectCost,
            netContribution,
            netMarginPct,
            breakEvenRoas,
            targetRoas,
            maxCpaIdr,
            healthStatus,
            healthNote
        };
    }

    const api = {
        MARKETPLACE_FEE_PRESETS,
        computeMarketSpread,
        calculateSellerUnitEconomics
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    const _win = typeof window !== 'undefined' ? window : root;
    if (_win) {
        _win.SellerCalculator = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
