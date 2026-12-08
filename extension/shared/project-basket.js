/**
 * extension/shared/project-basket.js
 *
 * Project Basket: Keranjang perbandingan multi-produk lintas marketplace
 * disimpan secara lokal di chrome.storage.local (si_project_basket_v1)
 * dengan ringkasan estimasi biaya serta ekspor CSV (RFC 4180) dan JSON.
 *
 * Pola modul: IIFE UMD-Lite (ADR-02).
 */

(function (root) {
    'use strict';

    const BASKET_STORAGE_KEY = 'si_project_basket_v1';
    const MAX_BASKET_ITEMS = 100;

    function canonicalizeUrl(rawUrl) {
        if (!rawUrl || typeof rawUrl !== 'string') return '';
        try {
            const u = new URL(rawUrl.trim());
            return (u.origin + u.pathname).replace(/\/+$/, '').toLowerCase();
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

    function escapeCsvCell(val) {
        const s = String(val === null || val === undefined ? '' : val);
        if (/[",\r\n]/.test(s)) {
            return `"${s.replace(/"/g, '""')}"`;
        }
        return s;
    }

    async function listItems(storageOverride = null) {
        const storage = storageOverride || getDefaultStorage();
        if (!storage) return [];
        const data = await storage.get([BASKET_STORAGE_KEY]);
        return Array.isArray(data?.[BASKET_STORAGE_KEY]) ? data[BASKET_STORAGE_KEY] : [];
    }

    async function addItem(rawItem, storageOverride = null) {
        const storage = storageOverride || getDefaultStorage();
        const url = String(rawItem?.url || '').trim();
        const title = String(rawItem?.title || '').trim();
        if (!storage || !url || !title) return null;

        const normUrl = canonicalizeUrl(url);
        const list = await listItems(storage);
        const projectName = String(rawItem?.projectName || 'Proyek Belanja').trim().slice(0, 60) || 'Proyek Belanja';
        const priceNum = Number(rawItem?.price);
        const price = Number.isFinite(priceNum) && priceNum >= 100 ? Math.round(priceNum) : null;
        const ratingNum = Number(rawItem?.rating);
        const rating = Number.isFinite(ratingNum) && ratingNum > 0 && ratingNum <= 5
            ? Math.round(ratingNum * 10) / 10
            : null;
        const quantity = Math.max(1, Math.min(99, Math.round(Number(rawItem?.quantity) || 1)));

        const existingIdx = list.findIndex((it) => canonicalizeUrl(it.url) === normUrl && it.projectName === projectName);
        const record = {
            id: existingIdx >= 0 ? list[existingIdx].id : `pb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            projectName,
            url,
            canonicalUrl: normUrl,
            title: title.slice(0, 160),
            marketplace: String(rawItem?.marketplace || rawItem?.source || 'unknown').toLowerCase(),
            price,
            quantity,
            rating,
            seller: rawItem?.seller || rawItem?.shopName || null,
            notes: String(rawItem?.notes || '').slice(0, 140),
            addedAt: existingIdx >= 0 ? list[existingIdx].addedAt : new Date().toISOString()
        };

        const next = [...list];
        if (existingIdx >= 0) {
            next[existingIdx] = record;
        } else {
            next.unshift(record);
        }

        const capped = next.slice(0, MAX_BASKET_ITEMS);
        await storage.set({ [BASKET_STORAGE_KEY]: capped });
        return record;
    }

    async function removeItem(itemId, storageOverride = null) {
        const storage = storageOverride || getDefaultStorage();
        if (!storage || !itemId) return [];
        const list = await listItems(storage);
        const filtered = list.filter((it) => it.id !== itemId);
        await storage.set({ [BASKET_STORAGE_KEY]: filtered });
        return filtered;
    }

    async function clearBasket(storageOverride = null) {
        const storage = storageOverride || getDefaultStorage();
        if (!storage) return [];
        await storage.set({ [BASKET_STORAGE_KEY]: [] });
        return [];
    }

    function computeBasketSummary(itemsInput) {
        const items = Array.isArray(itemsInput) ? itemsInput : [];
        let totalEstimatedIdr = 0;
        let pricedCount = 0;
        const byMarketplace = {};
        const projects = new Set();

        for (const it of items) {
            if (!it) continue;
            if (it.projectName) projects.add(it.projectName);
            const m = String(it.marketplace || 'unknown').toLowerCase();
            byMarketplace[m] = (byMarketplace[m] || 0) + 1;
            const p = Number(it.price);
            const qty = Math.max(1, Number(it.quantity) || 1);
            if (Number.isFinite(p) && p >= 100) {
                totalEstimatedIdr += Math.round(p * qty);
                pricedCount += 1;
            }
        }

        return {
            itemCount: items.length,
            pricedCount,
            totalEstimatedIdr,
            byMarketplace,
            projects: Array.from(projects)
        };
    }

    function exportBasketCsv(itemsInput) {
        const items = Array.isArray(itemsInput) ? itemsInput : [];
        const header = ['Proyek', 'Marketplace', 'Judul', 'Harga_IDR', 'Qty', 'Subtotal_IDR', 'Rating', 'Penjual', 'URL', 'Ditambahkan'];
        const rows = [header.map(escapeCsvCell).join(',')];

        for (const it of items) {
            const p = Number.isFinite(Number(it?.price)) ? Math.round(Number(it.price)) : '';
            const qty = Math.max(1, Number(it?.quantity) || 1);
            const sub = typeof p === 'number' ? p * qty : '';
            rows.push([
                it?.projectName || 'Proyek Belanja',
                it?.marketplace || '',
                it?.title || '',
                p,
                qty,
                sub,
                it?.rating ?? '',
                it?.seller || '',
                it?.url || '',
                it?.addedAt || ''
            ].map(escapeCsvCell).join(','));
        }
        return rows.join('\n');
    }

    function exportBasketJson(itemsInput) {
        const items = Array.isArray(itemsInput) ? itemsInput : [];
        return JSON.stringify({
            exportedAt: new Date().toISOString(),
            summary: computeBasketSummary(items),
            items
        }, null, 2);
    }

    const api = {
        BASKET_STORAGE_KEY,
        MAX_BASKET_ITEMS,
        listItems,
        addItem,
        removeItem,
        clearBasket,
        computeBasketSummary,
        exportBasketCsv,
        exportBasketJson
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    const _win = typeof window !== 'undefined' ? window : root;
    if (_win) {
        _win.ProjectBasket = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
