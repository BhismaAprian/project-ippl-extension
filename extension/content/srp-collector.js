/**
 * extension/content/srp-collector.js
 *
 * Progressive SRP (Search Result Page) Candidate Collector.
 * Menjalankan ekstraksi bertahap kartu produk langsung di halaman hasil pencarian
 * marketplace tanpa membuka tab visual baru dan tanpa memutasi DOM halaman host (NFR-09).
 */

(function (root) {
    'use strict';

    if (typeof window !== 'undefined' && typeof module === 'undefined' && window.__SI_SRP_COLLECTOR_LOADED__) {
        return;
    }
    if (typeof window !== 'undefined' && typeof module === 'undefined') {
        window.__SI_SRP_COLLECTOR_LOADED__ = true;
    }

    const DEFAULT_BATCH_SIZE = 40;
    const MAX_SESSION_ITEMS = 240;
    const MIN_SCROLL_DELAY_MS = 800;
    const MAX_SCROLL_DELAY_MS = 1200;
    const SCROLL_DELAY_MS = 950; // Nilai tengah jeda sopan 800-1200ms antar scroll
    const MIN_RATE_LIMIT_BACKOFF_MS = 2500;
    const MAX_RATE_LIMIT_BACKOFF_MS = 4000;
    const MAX_STALE_SCROLLS = 3;
    const NEXT_PAGE_WAIT_MAX_MS = 8000;

    function normalizeKeyword(kw) {
        return String(kw || '').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function computePoliteDelay(minMs = MIN_SCROLL_DELAY_MS, maxMs = MAX_SCROLL_DELAY_MS, rng = Math.random) {
        const low = Math.max(0, Number(minMs) || MIN_SCROLL_DELAY_MS);
        const high = Math.max(low, Number(maxMs) || MAX_SCROLL_DELAY_MS);
        const r = typeof rng === 'function' ? rng() : Math.random();
        return Math.round(low + Math.min(1, Math.max(0, r)) * (high - low));
    }

    const state = {
        runId: 0,
        status: 'idle', // idle | collecting | paginating | paused | paused_rate_limit | waiting | completed | blocked | stopped
        marketplace: 'unknown',
        keyword: '',
        pageUrl: '',
        currentPage: 1,
        autoPaginate: false,
        targetCount: DEFAULT_BATCH_SIZE,
        estimatedTotal: 80,
        staleTicks: 0,
        notice: '',
        itemsMap: new Map(),
        pauseResolvers: []
    };

    function getParser() {
        if (root.NativeSearchParser) return root.NativeSearchParser;
        if (typeof window !== 'undefined' && window.NativeSearchParser) return window.NativeSearchParser;
        return null;
    }

    function getManifestForMarketplace(marketplace) {
        const key = String(marketplace || '').toLowerCase() + 'Manifest';
        if (root[key]) return root[key];
        if (typeof window !== 'undefined' && window[key]) return window[key];
        return null;
    }

    function toRegExpLocal(patternStr, defaultFlags) {
        const parser = getParser();
        if (parser && typeof parser.toRegExp === 'function') {
            return parser.toRegExp(patternStr, defaultFlags);
        }
        if (!patternStr) return null;
        if (patternStr instanceof RegExp) return patternStr;
        let str = String(patternStr);
        let flags = defaultFlags || '';
        if (str.startsWith('/') && /\/[gimsuy]*$/.test(str)) {
            const lastSlash = str.lastIndexOf('/');
            flags = str.slice(lastSlash + 1) || flags;
            str = str.slice(1, lastSlash);
        }
        try {
            return new RegExp(str, flags);
        } catch (e) {
            return null;
        }
    }

    function canonicalizeUrl(rawUrl, baseUrl) {
        if (!rawUrl || typeof rawUrl !== 'string') return '';
        let resolved = rawUrl.trim();
        if (resolved.startsWith('//')) resolved = 'https:' + resolved;
        try {
            const parsed = new URL(resolved, baseUrl || 'https://www.tokopedia.com');
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
            const stripParams = [
                'sp_atk', 'xptdk', 'aff_sid', 'src', 'extParam', 'utm_source',
                'utm_medium', 'utm_campaign', 'gclid', 'fbclid', 'is_from_signup'
            ];
            stripParams.forEach((p) => parsed.searchParams.delete(p));
            return parsed.origin + parsed.pathname + (parsed.search || '');
        } catch (e) {
            return '';
        }
    }

    function parsePriceRupiah(raw) {
        if (typeof raw === 'number' && Number.isFinite(raw)) {
            const normalized = raw > 100000000 ? Math.round(raw / 100000) : Math.round(raw);
            return normalized >= 1000 ? normalized : null;
        }
        if (!raw) return null;
        const clean = String(raw).replace(/\./g, '').replace(/[^\d]/g, '');
        let num = parseInt(clean, 10);
        if (!Number.isFinite(num)) return null;
        if (num > 100000000) num = Math.round(num / 100000);
        return num >= 1000 ? num : null;
    }

    /**
     * Parser harga kartu SRP akurat (v1.2.0):
     * Mengabaikan angka diskon/voucher/cicilan/ongkir, mengekstrak rentang (priceMin, priceMax, hasPriceRange),
     * dan mengkalibrasi harga unit utama jika rasio priceMax / priceMin >= 5.
     */
    function parseSrpPriceRange(rawText) {
        if (typeof rawText === 'number' && Number.isFinite(rawText)) {
            const p = parsePriceRupiah(rawText);
            return { price: p, priceMin: p, priceMax: p, hasPriceRange: false };
        }
        const text = String(rawText || '').replace(/\r/g, '');
        if (!text.trim()) return { price: null, priceMin: null, priceMax: null, hasPriceRange: false };

        const mergedRp = text.replace(/Rp\.?\s*\n+\s*([\d.]+)/gi, 'Rp$1');
        const cleanedLines = mergedRp
            .split(/\n+/)
            .filter((line) => !/\b(diskon|voucher|hemat|cashback|cicilan|angsuran|ongkir|gratis\s+ongkir|\/bln|per\s+bulan|koin|bonus)\b/i.test(line))
            .join(' ')
            .replace(/\s+/g, ' ');

        const rangeMatch = cleanedLines.match(/Rp\.?\s*([\d.]+)\s*[-–—~]\s*Rp\.?\s*([\d.]+)/i);
        if (rangeMatch) {
            const pMin = parsePriceRupiah(rangeMatch[1]);
            const pMax = parsePriceRupiah(rangeMatch[2]);
            if (pMin && pMax && pMax >= pMin) {
                const calibrated = (pMax / pMin >= 5) ? pMax : pMin;
                return { price: calibrated, priceMin: pMin, priceMax: pMax, hasPriceRange: pMax > pMin };
            }
        }

        const singleMatch = cleanedLines.match(/Rp\.?\s*([\d.]+)/i);
        if (singleMatch) {
            const p = parsePriceRupiah(singleMatch[1]);
            return { price: p, priceMin: p, priceMax: p, hasPriceRange: false };
        }

        return { price: null, priceMin: null, priceMax: null, hasPriceRange: false };
    }

    const ACTIVE_JOB_STORAGE_KEY = 'si_active_srp_job_v1';
    const SESSION_HARVEST_KEY = 'si_active_srp_harvest_v1';

    function detectPageNumber(pageUrl, marketplace) {
        try {
            const u = new URL(pageUrl || '');
            const pParam = u.searchParams.get('page');
            if (pParam !== null && pParam !== '') {
                const n = parseInt(pParam, 10);
                if (Number.isFinite(n) && n >= 0) {
                    // Shopee memakai page=0 untuk halaman 1
                    return marketplace === 'shopee' ? (n + 1) : Math.max(1, n);
                }
            }
        } catch (_) { }
        return 1;
    }

    async function saveActiveJob(jobPayload) {
        const normalizedPayload = jobPayload ? {
            ...jobPayload,
            keyword: normalizeKeyword(jobPayload.keyword || jobPayload.originalKeyword || ''),
            originalKeyword: String(jobPayload.originalKeyword || jobPayload.keyword || '')
        } : jobPayload;

        try {
            if (typeof window !== 'undefined' && window.sessionStorage?.setItem && normalizedPayload) {
                window.sessionStorage.setItem(SESSION_HARVEST_KEY, JSON.stringify(normalizedPayload));
            }
        } catch (_) { }

        if (typeof chrome === 'undefined' || !chrome.storage?.local?.set) return;
        try {
            await chrome.storage.local.set({ [ACTIVE_JOB_STORAGE_KEY]: normalizedPayload });
        } catch (_) { }
    }

    async function loadActiveJob() {
        let job = null;
        if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
            try {
                const res = await chrome.storage.local.get([ACTIVE_JOB_STORAGE_KEY]);
                if (res && res[ACTIVE_JOB_STORAGE_KEY]) {
                    job = res[ACTIVE_JOB_STORAGE_KEY];
                }
            } catch (_) { }
        }
        if (!job) {
            try {
                if (typeof window !== 'undefined' && window.sessionStorage?.getItem) {
                    const raw = window.sessionStorage.getItem(SESSION_HARVEST_KEY);
                    if (raw) job = JSON.parse(raw);
                }
            } catch (_) { }
        }
        return job || null;
    }

    async function clearActiveJob() {
        try {
            if (typeof window !== 'undefined' && window.sessionStorage?.removeItem) {
                window.sessionStorage.removeItem(SESSION_HARVEST_KEY);
            }
        } catch (_) { }

        if (typeof chrome === 'undefined' || !chrome.storage?.local?.remove) return;
        try {
            await chrome.storage.local.remove([ACTIVE_JOB_STORAGE_KEY]);
        } catch (_) { }
    }

    function findNextPageButton(doc) {
        if (!doc || typeof doc.querySelector !== 'function') return null;
        const selectors = [
            'button.shopee-mini-page-controller__next-btn:not([disabled]):not(.shopee-button-outline--disabled)',
            '.shopee-page-controller button.shopee-icon-button--right:not([disabled]):not(.shopee-button-solid--disabled)',
            'nav.shopee-page-controller button.shopee-icon-button--right:not([disabled]):not(.shopee-button-solid--disabled)',
            'nav.shopee-page-controller a.shopee-icon-button--right:not([aria-disabled="true"])',
            'a.shopee-mini-page-controller__next-btn:not([aria-disabled="true"])',
            '.shopee-icon-button--right:not([disabled])',
            'button.shopee-button-outline--next:not([disabled])',
            'a.shopee-icon-button--right',
            '[data-testid="divSRPLazyPagination"] button[aria-label*="Laman berikutnya" i]:not([disabled])',
            '[data-testid="divSRPLazyPagination"] button[aria-label*="Halaman berikutnya" i]:not([disabled])',
            '[data-testid="btnSRPNextPage"]:not([disabled])',
            'ul.ant-pagination li.ant-pagination-next:not(.ant-pagination-disabled) button',
            'ul.ant-pagination li.ant-pagination-next:not(.ant-pagination-disabled) a',
            'li.ant-pagination-next:not(.ant-pagination-disabled) button',
            'li.ant-pagination-next:not(.ant-pagination-disabled) a',
            '.blu-pagination > button.blu-pagination__button:last-child:not([disabled])',
            'a[rel="next"]',
            'button[aria-label*="Next" i]:not([disabled])',
            'button[aria-label*="Berikutnya" i]:not([disabled])',
            'a[aria-label*="Next" i]'
        ];
        for (const sel of selectors) {
            try {
                const el = doc.querySelector(sel);
                if (el && !el.disabled && el.getAttribute?.('aria-disabled') !== 'true' && !el.classList?.contains('shopee-button-solid--disabled')) {
                    return el;
                }
            } catch (_) { }
        }
        try {
            const pagBtns = doc.querySelectorAll?.('[data-testid="divSRPLazyPagination"] button:not([disabled])');
            if (pagBtns && pagBtns.length > 0) {
                const lastBtn = pagBtns[pagBtns.length - 1];
                if (lastBtn && lastBtn.getAttribute?.('aria-disabled') !== 'true') {
                    return lastBtn;
                }
            }
        } catch (_) { }
        return null;
    }

    function parseRatingValue(raw) {
        if (typeof raw === 'number' && Number.isFinite(raw)) {
            return raw > 0 && raw <= 5 ? raw : null;
        }
        if (!raw) return null;
        const m = String(raw).replace(',', '.').match(/([1-5](?:\.\d+)?)/);
        if (!m) return null;
        const val = parseFloat(m[1]);
        return Number.isFinite(val) && val > 0 && val <= 5 ? val : null;
    }

    function detectOfficialBadge(cardEl, rawText, marketplace) {
        if (marketplace === 'blibli' && cardEl && typeof cardEl.querySelectorAll === 'function') {
            const blibliSellerImgs = Array.from(cardEl.querySelectorAll('.els-product__seller-left img[alt], [class*="official"], [data-testid*="official"]'));
            for (const el of blibliSellerImgs) {
                const alt = String(el.getAttribute?.('alt') || '').toLowerCase();
                if (
                    alt.includes('official store') ||
                    alt.includes('fullfilled by blibli') ||
                    alt.includes('fulfilled by blibli') ||
                    alt.includes('blibli mall')
                ) {
                    return true;
                }
            }
            const t = String(rawText || '').toLowerCase();
            return t.includes('official store') || t.includes('blibli mall') || t.includes('fullfilled by blibli') || t.includes('fulfilled by blibli');
        }

        const text = String(rawText || '').toLowerCase();
        if (
            text.includes('official store') ||
            text.includes('official') ||
            text.includes('lazmall') ||
            text.includes('shopee mall') ||
            text.includes('dilayani tokopedia')
        ) {
            return true;
        }
        if (!cardEl || typeof cardEl.querySelectorAll !== 'function') return false;
        if (marketplace === 'lazada') {
            const badgeIcon = cardEl.querySelector('i.ic-dynamic-badge, [class*="ic-dynamic-badge"]');
            if (badgeIcon) {
                const badgeMeta = [
                    badgeIcon.className,
                    badgeIcon.getAttribute?.('alt'),
                    badgeIcon.getAttribute?.('style'),
                    badgeIcon.textContent
                ].join(' ').toLowerCase();
                if (!badgeMeta.includes('gratis') && !badgeMeta.includes('voucher')) {
                    return true;
                }
            }
        }
        const imgs = cardEl.querySelectorAll('img[alt], [aria-label]');
        for (const el of imgs) {
            const altVal = (el.getAttribute('alt') || '').toLowerCase();
            const label = (altVal || el.getAttribute('aria-label') || el.getAttribute('src') || '').toLowerCase();
            if (
                altVal === 'flag-label' ||
                altVal === 'shop badge' ||
                label.includes('official') ||
                label.includes('mall') ||
                label.includes('lazmall') ||
                label.includes('star+') ||
                label.includes('power merchant')
            ) {
                return true;
            }
        }
        return false;
    }

    function parseSoldText(rawText, options = {}) {
        if (typeof rawText === 'number') {
            return Number.isFinite(rawText) && rawText >= 0 ? Math.round(rawText) : null;
        }
        const text = String(rawText || '').replace(/\s+/g, ' ').trim();
        if (!text) return null;

        const parseNumericWithUnit = (numRaw, unitRaw) => {
            const unit = String(unitRaw || '').toLowerCase().trim();
            let cleaned = String(numRaw || '').trim();
            if (!cleaned) return null;

            if (unit) {
                if (cleaned.includes(',') && cleaned.includes('.')) {
                    cleaned = cleaned.replace(/,/g, '');
                } else if (cleaned.includes(',')) {
                    cleaned = cleaned.replace(',', '.');
                } else if (/^\d+\.\d{3}$/.test(cleaned)) {
                    cleaned = cleaned.replace(/\./g, '');
                }
                const base = parseFloat(cleaned);
                if (!Number.isFinite(base) || base < 0) return null;
                let mult = 1;
                if (unit === 'rb' || unit === 'k') mult = 1000;
                else if (unit === 'jt' || unit === 'm') mult = 1000000;
                return Math.round(base * mult);
            }

            const digits = cleaned.replace(/[^\d]/g, '');
            if (!digits) return null;
            const val = parseInt(digits, 10);
            return Number.isFinite(val) && val >= 0 ? val : null;
        };

        const prefixMatch = text.match(/\b(?:terjual|dibeli|sold)\s*[:.]?\s*([\d.,]+)\s*(rb|k|jt|m)?\+?/i);
        if (prefixMatch && prefixMatch[1]) {
            const parsed = parseNumericWithUnit(prefixMatch[1], prefixMatch[2]);
            if (parsed !== null) return parsed;
        }

        const suffixMatch = text.match(/([\d.,]+)\s*(rb|k|jt|m)?\+?\s*(?:terjual|sold|dibeli)\b/i);
        if (suffixMatch && suffixMatch[1]) {
            const parsed = parseNumericWithUnit(suffixMatch[1], suffixMatch[2]);
            if (parsed !== null) return parsed;
        }

        if (options.allowBareUnit) {
            const bareMatch = text.match(/^([\d.,]+)\s*(rb|k|jt|m)?\+?$/i);
            if (bareMatch && bareMatch[1]) {
                const parsed = parseNumericWithUnit(bareMatch[1], bareMatch[2]);
                if (parsed !== null) return parsed;
            }
        }

        return null;
    }

    const EXACT_CACHE_MAX = 800;
    const exactItemCache = new Map();

    /**
     * Mengekstrak kunci pasangan `shopId.itemId` kanonikal dari URL produk Shopee
     * (mendukung format `-i.<shopId>.<itemId>` maupun `/product/<shopId>/<itemId>`).
     * @param {string} rawUrl - URL produk kanonikal atau relatif.
     * @returns {string|null} Pasangan `"shopId.itemId"` atau `null`.
     */
    function extractShopeePairKey(rawUrl) {
        const s = String(rawUrl || '');
        const m1 = s.match(/-i\.(\d+)\.(\d+)/i);
        if (m1) return `${m1[1]}.${m1[2]}`;
        const m2 = s.match(/\/product\/(\d+)\/(\d+)/i);
        if (m2) return `${m2[1]}.${m2[2]}`;
        return null;
    }

    function extractRawSoldSnippet(rawText) {
        const s = String(rawText || '').replace(/\s+/g, ' ').trim();
        if (!s) return null;
        const m1 = s.match(/\b(?:terjual|dibeli|sold)\s*[:.]?\s*[\d.,]+\s*(?:rb|k|jt|m)?\+?/i);
        if (m1) return m1[0].trim();
        const m2 = s.match(/[\d.,]+\s*(?:rb|k|jt|m)?\+?\s*(?:terjual|sold|dibeli)\b/i);
        if (m2) return m2[0].trim();
        return null;
    }

    function isRoundedSoldLabel(soldText) {
        return /\+|rb|k|jt/i.test(String(soldText || ''));
    }

    function storeExactObserverItems(items) {
        if (!Array.isArray(items)) return;
        for (const entry of items) {
            if (!entry || !entry.itemKey) continue;
            if (exactItemCache.size >= EXACT_CACHE_MAX && !exactItemCache.has(entry.itemKey)) {
                const firstKey = exactItemCache.keys().next().value;
                if (firstKey) exactItemCache.delete(firstKey);
            }
            exactItemCache.set(String(entry.itemKey).toLowerCase(), entry);
        }
    }

    function lookupExactMeta(card) {
        if (!card || !card.url || exactItemCache.size === 0) return null;
        if (card.marketplace === 'shopee') {
            const pair = extractShopeePairKey(card.url);
            if (pair && exactItemCache.has(pair)) return exactItemCache.get(pair);
        }
        const normUrl = String(card.url).split('?')[0].replace(/\/+$/, '').toLowerCase();
        if (exactItemCache.has(normUrl)) return exactItemCache.get(normUrl);
        return null;
    }

    /**
     * Menggabungkan metrik aktual dari Passive SRP Network Observer (`sold` 30 hari,
     * `historical_sold`, `ctime`, `reviewCount`, `likesCount`, `shopName`) ke objek kartu SRP DOM.
     * Jika tidak ada kecocokan JSON, mempertahankan flag `soldRounded` dan `soldDataSource: 'dom_estimated'`.
     * @param {object} card - Objek kartu produk hasil ekstraksi DOM.
     * @param {object|null} exactMeta - Metadata aktual dari observer jaringan (opsional).
     * @param {number} [nowMs=Date.now()] - Timestamp referensi untuk kalkulasi umur `ctime`.
     * @returns {object} Objek kartu SRP yang telah diperkaya secara jujur.
     */
    function mergeExactMetricsIntoCard(card, exactMeta, nowMs = Date.now()) {
        if (!card || typeof card !== 'object') return card;
        const soldText = card.soldText || (typeof card.sold === 'string' ? card.sold : null);
        const domRounded = Boolean(card.soldRounded || isRoundedSoldLabel(soldText));

        if (!exactMeta || typeof exactMeta !== 'object') {
            return {
                ...card,
                soldText: soldText || null,
                soldRounded: domRounded,
                soldDataSource: 'dom_estimated',
                ageDataSource: 'estimated_tier'
            };
        }

        const out = { ...card };

        if (exactMeta.shopName && !out.shopName) out.shopName = exactMeta.shopName;
        if (exactMeta.location && !out.location) out.location = exactMeta.location;
        if (typeof exactMeta.isOfficial === 'boolean' && exactMeta.isOfficial) out.isOfficial = true;
        if (typeof exactMeta.rating === 'number' && exactMeta.rating > 0 && !out.rating) out.rating = exactMeta.rating;
        if (typeof exactMeta.reviewCount === 'number' && exactMeta.reviewCount >= 0) {
            out.reviewCount = exactMeta.reviewCount;
        }
        if (typeof exactMeta.likesCount === 'number' && exactMeta.likesCount >= 0) {
            out.likesCount = exactMeta.likesCount;
        }

        let hasExactAge = false;
        if (typeof exactMeta.ctime === 'number' && exactMeta.ctime > 1400000000) {
            const diffMonths = Math.max(0.5, (nowMs / 1000 - exactMeta.ctime) / (30 * 86400));
            out.listingAgeMonths = Number(diffMonths.toFixed(1));
            out.listedDate = new Date(exactMeta.ctime * 1000).toISOString().slice(0, 10);
            out.ageDataSource = 'exact_ctime';
            hasExactAge = true;
        } else {
            out.ageDataSource = 'estimated_tier';
        }

        const hasExactHist = typeof exactMeta.historicalSoldExact === 'number' && exactMeta.historicalSoldExact >= 0;
        const hasExactMonthly = typeof exactMeta.monthlySoldExact === 'number' && exactMeta.monthlySoldExact >= 0;

        if (hasExactHist || hasExactMonthly) {
            const totalSold = hasExactHist ? exactMeta.historicalSoldExact : exactMeta.monthlySoldExact;
            out.soldCount = totalSold;
            out.sold = totalSold;
            if (hasExactMonthly && exactMeta.monthlySoldExact > 0) {
                out.monthlySoldEst = exactMeta.monthlySoldExact;
            } else if (hasExactAge && totalSold > 0) {
                out.monthlySoldEst = Math.max(1, Math.round(totalSold / Math.max(1, out.listingAgeMonths)));
            } else if (hasExactMonthly) {
                out.monthlySoldEst = exactMeta.monthlySoldExact;
            }
            out.soldRounded = false;
            out.soldDataSource = 'exact_json';
            out.soldText = totalSold > 0 ? `${totalSold.toLocaleString('id-ID')} terjual` : (soldText || null);
        } else {
            const metaSoldText = exactMeta.soldText || soldText || null;
            out.soldText = metaSoldText;
            if (metaSoldText && (out.sold === null || out.sold === undefined)) {
                out.sold = parseSoldText(metaSoldText, { allowBareUnit: true });
            }
            out.soldRounded = Boolean(domRounded || isRoundedSoldLabel(metaSoldText));
            out.soldDataSource = 'dom_estimated';
        }

        return out;
    }

    function enrichCardsWithExactMetrics(cards, nowMs = Date.now()) {
        if (!Array.isArray(cards)) return [];
        if (exactItemCache.size === 0 && typeof window !== 'undefined' && typeof window.postMessage === 'function') {
            try {
                window.postMessage({ source: 'si-srp-collector-ready' }, window.location.origin);
            } catch (_) { /* ignore */ }
        }
        return cards.map((card) => mergeExactMetricsIntoCard(card, lookupExactMeta(card), nowMs));
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('message', (event) => {
            if (event.source !== window || event.origin !== window.location.origin) return;
            if (event.data && event.data.source === 'si-srp-network-observer' && Array.isArray(event.data.items)) {
                storeExactObserverItems(event.data.items);
            }
        });
        try {
            window.postMessage({ source: 'si-srp-collector-ready' }, window.location.origin);
        } catch (_) { /* ignore */ }
    }

    function isSponsoredCard(cardEl, manifest) {
        if (!cardEl) return false;
        const adSelectors = [
            '[data-testid="topadsCPMWrapper"]',
            '[data-testid="CPMProductItem"]',
            'span.els-product-label.b-ads',
            '.b-ads',
            '.store-ads',
            '[data-qa-locator*="sponsored" i]'
        ];
        if (Array.isArray(manifest?.sponsoredSelectors)) {
            manifest.sponsoredSelectors.forEach((sel) => {
                if (!adSelectors.includes(sel)) adSelectors.push(sel);
            });
        }
        for (const sel of adSelectors) {
            try {
                if (typeof cardEl.matches === 'function' && cardEl.matches(sel)) return true;
                if (typeof cardEl.closest === 'function' && cardEl.closest(sel)) return true;
                if (typeof cardEl.querySelector === 'function' && cardEl.querySelector(sel)) return true;
            } catch (_) { }
        }
        return false;
    }

    function extractProductImageUrl(cardEl, marketplace) {
        if (!cardEl || typeof cardEl.querySelectorAll !== 'function') return '';
        const nonProductAlts = new Set([
            'custom-overlay', 'flag-label', 'rating-star', 'location-icon',
            'voucher-icon', 'promotion-label-icon', 'rating', 'shop badge',
            'three dots', 'video sneakpeek', 'trash-icon', 'visibility'
        ]);
        const prioritySelector = marketplace === 'lazada'
            ? 'img[type="product"], img:not([type="thumb"])'
            : (marketplace === 'blibli'
                ? '.blu-product-image-carousel img.image.b-active, .blu-product-image-carousel img.image, img[data-testid="productImage"], img'
                : 'img');
        let imgs = [];
        try {
            imgs = Array.from(cardEl.querySelectorAll(prioritySelector));
        } catch (_) {
            imgs = [];
        }
        if (imgs.length === 0) {
            try {
                imgs = Array.from(cardEl.querySelectorAll('img'));
            } catch (_) {
                imgs = [];
            }
        }
        const attrs = ['src', 'data-src', 'data-lazy-src', 'srcset', 'data-orig-src'];

        for (const imgEl of imgs) {
            if (!imgEl) continue;
            if (String(imgEl.getAttribute?.('type') || '').toLowerCase() === 'thumb') continue;
            const cls = String(imgEl.className || '').toLowerCase();
            if (cls.includes('els-product__usp') || cls.includes('els-product__seller-badge')) continue;
            if (typeof imgEl.closest === 'function' && imgEl.closest('.els-product__seller-left')) continue;
            const alt = String(imgEl.getAttribute?.('alt') || '').trim().toLowerCase();
            if (alt && nonProductAlts.has(alt)) continue;

            for (const attr of attrs) {
                let raw = imgEl.getAttribute?.(attr);
                if (!raw || typeof raw !== 'string') continue;
                let cand = raw.trim();
                if (!cand) continue;
                // Tolak data:image/ sebelum membaca atau menormalkan atribut
                if (/^data:image\//i.test(cand) || cand.toLowerCase().startsWith('data:image')) continue;
                if (attr === 'srcset' || cand.includes(' ') || cand.includes(',')) {
                    const firstPart = cand.split(',')[0].trim().split(/\s+/)[0].trim();
                    if (firstPart) cand = firstPart;
                }
                if (/^data:image\//i.test(cand) || cand.toLowerCase().startsWith('data:image')) continue;
                if (/(?:blank|placeholder|1x1)(?:\.|$)/i.test(cand)) continue;
                if (cand.startsWith('//')) cand = 'https:' + cand;

                if (/^https?:\/\//i.test(cand) || /\.(?:webp|jpe?g|png|avif)(?:[?#].*)?$/i.test(cand)) {
                    return cand;
                }
            }
        }
        return '';
    }

    const LAZADA_STAR_SCORE_MAP = {
        'Dy1nx': 1.0,
        'JhD+v': 0.9,
        'K8PID': 0.8,
        'i6t3-': 0.7,
        '+5T4q': 0.6,
        'B4Foa': 0.5,
        'fqfC4': 0.4,
        'TZlP8': 0.3,
        'yWGJ-': 0.2,
        '_4s-Xt': 0.1,
        'W1iJ5': 0.0
    };

    function extractLazadaStarRating(cardEl, doc, url, title) {
        if (cardEl && typeof cardEl.querySelectorAll === 'function') {
            try {
                const stars = Array.from(cardEl.querySelectorAll('div.mdmmT i._9-ogB, i._9-ogB'));
                if (stars.length > 0) {
                    let sum = 0;
                    let matched = 0;
                    for (const star of stars) {
                        const tokens = String(star.className || '').split(/\s+/);
                        for (const tok of tokens) {
                            if (Object.prototype.hasOwnProperty.call(LAZADA_STAR_SCORE_MAP, tok)) {
                                sum += LAZADA_STAR_SCORE_MAP[tok];
                                matched += 1;
                                break;
                            }
                        }
                    }
                    if (matched > 0) {
                        const rounded = Math.round(sum * 10) / 10;
                        if (rounded > 0 && rounded <= 5) return rounded;
                    }
                }
            } catch (_) { }
        }
        if (doc && typeof doc.querySelectorAll === 'function') {
            try {
                const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
                for (const s of scripts) {
                    const txt = (s.textContent || '').trim();
                    if (!txt || !txt.includes('aggregateRating')) continue;
                    const parsed = JSON.parse(txt);
                    const list = Array.isArray(parsed) ? parsed : (parsed.itemListElement || [parsed]);
                    for (const entry of list) {
                        const prod = entry.item || entry;
                        if (!prod) continue;
                        const u = String(prod.url || '');
                        const n = String(prod.name || '');
                        if ((u && url && (u === url || url.includes(u) || u.includes(url))) || (title && n && (n.includes(title) || title.includes(n)))) {
                            const val = parseRatingValue(prod.aggregateRating?.ratingValue);
                            if (val !== null) return val;
                        }
                    }
                }
            } catch (_) { }
        }
        return null;
    }

    function checkSrpBlocked(doc, manifest) {
        if (!doc) return false;
        const parser = getParser();
        if (parser && typeof parser.checkBlocked === 'function') {
            if (parser.checkBlocked(doc, manifest)) return true;
        }
        const selectors = manifest && Array.isArray(manifest.blockedSelectors)
            ? manifest.blockedSelectors
            : ['.shopee-captcha', '.geetest_holder', '[class*="captcha"]', '[class*="verify-wrap"]'];
        for (const sel of selectors) {
            try {
                if (doc.querySelector(sel)) return true;
            } catch (e) { /* abaikan selektor invalid */ }
        }
        return false;
    }

    function checkRateLimitSignal(doc) {
        if (!doc) return false;
        const rateSelectors = [
            '[class*="rate-limit"]',
            '[class*="ratelimit"]',
            '[class*="too-many-request"]',
            '[data-testid="rate-limit-banner"]'
        ];
        for (const sel of rateSelectors) {
            try {
                if (doc.querySelector && doc.querySelector(sel)) return true;
            } catch (_) { }
        }
        const bodyText = String(doc.body?.innerText || doc.body?.textContent || '').toLowerCase();
        if (/(terlalu banyak permintaan|too many requests|coba lagi beberapa saat|request limit exceeded|akses dibatasi sementara)/i.test(bodyText)) {
            return true;
        }
        return false;
    }

    function estimateTotalFromDoc(doc, currentCount) {
        const baseline = Math.max(currentCount + 20, 60);
        if (!doc || !doc.body) return baseline;
        const bodyText = String(doc.body.innerText || doc.body.textContent || '');
        const patterns = [
            /(?:dari|of|menampilkan\s+\d+\s*[-–]\s*\d+\s+dari)\s+([\d.,]+)\s*\+?\s*(?:produk|barang|hasil|items?)/i,
            /([\d.,]+)\s*\+?\s*(?:produk|hasil|items?)\s*(?:ditemukan|found)/i
        ];
        for (const pat of patterns) {
            const match = bodyText.match(pat);
            if (match && match[1]) {
                const parsed = parseInt(match[1].replace(/[.,]/g, ''), 10);
                if (Number.isFinite(parsed) && parsed >= currentCount) {
                    return Math.min(parsed, 5000);
                }
            }
        }
        return baseline;
    }

    function extractFallbackCards(doc, manifest, pageUrl, marketplace) {
        const cards = [];
        const selectors = [];
        if (manifest && manifest.cardSelector) selectors.push(manifest.cardSelector);
        if (manifest && manifest.cardSelectorFallback) selectors.push(manifest.cardSelectorFallback);

        const defaultSelectors = {
            shopee: ['li.shopee-search-item-result__item[data-sqe="item"]', '[data-sqe="item"]', 'div.shopee-search-item-result__item', 'a[href*="-i."]'],
            tokopedia: ['[data-testid="divSRPContentProducts"] a[data-theme="default"][href]', 'div[data-testid="divProductWrapper"]', 'a[data-testid="lnkProductContainer"]', 'div[data-testid="master-product-card"]', 'div[data-testid="divSRPProductCard"]'],
            lazada: ['div[data-qa-locator="product-item"]', '.Bm3ON'],
            blibli: ['#productContentDiv a.elf-product-card[href*="/p/"]', '[data-testid="productCard"]', '.blu-product', '.product__card']
        };
        (defaultSelectors[marketplace] || []).forEach((s) => selectors.push(s));

        let cardElements = [];
        for (const sel of selectors) {
            try {
                const found = Array.from(doc.querySelectorAll(sel));
                if (found.length > 0) {
                    cardElements = found;
                    break;
                }
            } catch (e) { /* CSS selector :has() fallback */ }
        }

        const rejectRegex = manifest && manifest.rejectPattern ? toRegExpLocal(manifest.rejectPattern) : null;
        const pdpRegex = manifest && manifest.pdpPattern ? toRegExpLocal(manifest.pdpPattern) : null;

        for (const cardEl of cardElements) {
            if (!cardEl) continue;
            if (isSponsoredCard(cardEl, manifest)) {
                continue;
            }
            const linkSel = manifest?.fields?.link?.selector || 'a[href]';
            let anchor = null;
            try {
                anchor = cardEl.matches && cardEl.matches('a[href]') ? cardEl : cardEl.querySelector(linkSel) || cardEl.querySelector('a[href]');
            } catch (e) {
                anchor = cardEl.querySelector ? cardEl.querySelector('a[href]') : null;
            }
            const rawHref = anchor ? (anchor.getAttribute('href') || anchor.href) : '';
            if (String(rawHref || '').includes('ta.tokopedia.com')) continue;
            const url = canonicalizeUrl(rawHref, pageUrl);
            if (!url) continue;
            if (rejectRegex && rejectRegex.test(url)) continue;
            if (pdpRegex && !pdpRegex.test(url)) {
                // Pastikan link benar-benar menuju PDP jika pola tersedia
                const classifier = root.PdpUrlClassifier || (typeof window !== 'undefined' && window.PdpUrlClassifier);
                if (classifier && !classifier.classifyUrl(url).isPdp) continue;
            }

            const rawText = String(cardEl.innerText || cardEl.textContent || '').trim();
            let title = '';
            const cardAria = cardEl.getAttribute?.('aria-label')
                || anchor?.getAttribute?.('aria-label')
                || cardEl.querySelector?.('[aria-label^="Product card:"]')?.getAttribute?.('aria-label')
                || '';
            if (cardAria) {
                title = cardAria.replace(/^Product card:\s*/i, '').trim();
            }
            if (!title && manifest?.fields?.title?.selector) {
                const tEl = cardEl.querySelector(manifest.fields.title.selector);
                if (tEl) title = (tEl.getAttribute?.('title') || tEl.textContent || '').trim();
            }
            if (!title) {
                const titleNode = cardEl.querySelector('[class*="title"], [class*="name"], [class*="line-clamp"], span[title]');
                if (titleNode) title = (titleNode.getAttribute('title') || titleNode.textContent || '').trim();
            }
            if (!title) {
                const firstGoodLine = rawText.split('\n').map((s) => s.trim()).find((s) => s.length >= 6 && !/^Rp\s*\d/i.test(s) && !/^(diskon|hemat|cashback|produk baru)/i.test(s));
                title = firstGoodLine || '';
            }
            if (!title || title.length < 3) continue;

            // Pisahkan harga coret (del / .line-through / .els-product__discount-price) sebelum mem-parse harga aktif
            let originalPrice = null;
            const delTexts = [];
            if (typeof cardEl.querySelectorAll === 'function') {
                const delEls = cardEl.querySelectorAll('del, ._1m41m, .els-product__discount-price, .line-through, [class*="line-through"], [class*="origin-price"], [data-testid="spnSRPProdPriceSlash"]');
                for (const dEl of delEls) {
                    const dt = (dEl.textContent || '').trim();
                    if (dt) delTexts.push(dt);
                }
            }

            let priceTextClean = rawText;
            for (const dt of delTexts) {
                priceTextClean = priceTextClean.replace(dt, ' ');
            }

            let priceInfo = { price: null, priceMin: null, priceMax: null, hasPriceRange: false };
            if (manifest?.fields?.price?.selector) {
                const pEl = cardEl.querySelector(manifest.fields.price.selector);
                if (pEl) {
                    priceInfo = parseSrpPriceRange(pEl.textContent);
                    if (!priceInfo.price && marketplace === 'blibli') {
                        const bareP = parsePriceRupiah(pEl.textContent);
                        if (bareP) priceInfo = { price: bareP, priceMin: bareP, priceMax: bareP, hasPriceRange: false };
                    }
                }
            }
            if (!priceInfo.price) {
                priceInfo = parseSrpPriceRange(priceTextClean);
            }
            const price = priceInfo.price;
            if (!price) continue;

            for (const dt of delTexts) {
                const parsedDel = parsePriceRupiah(dt);
                if (parsedDel && parsedDel > price) {
                    originalPrice = parsedDel;
                    break;
                }
            }

            let rating = null;
            if (manifest?.fields?.rating?.selector) {
                const rEl = cardEl.querySelector(manifest.fields.rating.selector);
                if (rEl) rating = parseRatingValue(rEl.textContent);
            }
            if (rating === null && manifest?.fields?.rating?.afterSelector && typeof cardEl.querySelector === 'function') {
                const starIcon = cardEl.querySelector(manifest.fields.rating.afterSelector);
                const nextRatingText = starIcon?.nextElementSibling?.textContent || starIcon?.parentElement?.textContent || '';
                if (nextRatingText) rating = parseRatingValue(nextRatingText);
            }
            if (rating === null && marketplace === 'lazada') {
                rating = extractLazadaStarRating(cardEl, doc, url, title);
            }
            if (rating === null) {
                const rMatch = rawText.match(/(?:^|\n|\s)([45][.,]\d|[1-3][.,]\d)(?:\n|\s|$)/);
                if (rMatch) rating = parseRatingValue(rMatch[1]);
            }

            let sold = null;
            let soldText = null;
            if (manifest?.fields?.sold?.selector && typeof cardEl.querySelector === 'function') {
                const soldEl = cardEl.querySelector(manifest.fields.sold.selector);
                if (soldEl) {
                    const rawSoldElText = String(soldEl.textContent || '').trim();
                    const parsedEl = parseSoldText(rawSoldElText, { allowBareUnit: true });
                    if (parsedEl !== null) {
                        sold = parsedEl;
                        soldText = rawSoldElText;
                    }
                }
            }
            if (sold === null) {
                sold = parseSoldText(rawText, { allowBareUnit: false });
                if (sold !== null) soldText = extractRawSoldSnippet(rawText);
            }

            let shopName = null;
            let location = null;
            if (marketplace === 'blibli' && typeof cardEl.querySelectorAll === 'function') {
                const blibliSellerSpans = Array.from(cardEl.querySelectorAll('.els-product__seller-left .els-product__seller-name'));
                if (blibliSellerSpans.length >= 1) {
                    shopName = (blibliSellerSpans[0].textContent || '').trim() || null;
                }
                if (blibliSellerSpans.length >= 2) {
                    location = (blibliSellerSpans[1].textContent || '').trim() || null;
                }
            }

            if (!shopName && manifest?.fields?.shopName?.selector) {
                const shEl = cardEl.querySelector(manifest.fields.shopName.selector);
                if (shEl) shopName = (shEl.textContent || '').trim() || null;
            }
            if (!shopName && marketplace === 'tokopedia' && typeof cardEl.querySelector === 'function') {
                const badgeImg = cardEl.querySelector('img[alt="shop badge"]');
                const shopWrapText = (badgeImg?.parentElement?.parentElement?.textContent || badgeImg?.parentElement?.textContent || '').replace(/\s+/g, ' ').trim();
                if (shopWrapText && shopWrapText.length >= 2 && shopWrapText.length <= 60) {
                    shopName = shopWrapText;
                }
            }

            if (!location && typeof cardEl.querySelector === 'function') {
                const ariaLocEl = cardEl.querySelector('span[aria-label^="location-"]');
                const ariaLoc = ariaLocEl?.getAttribute?.('aria-label') || '';
                if (ariaLoc) {
                    location = ariaLoc.replace(/^location-/i, '').trim() || null;
                }
            }
            if (!location && manifest?.fields?.location?.selector && cardEl.querySelector) {
                const locEl = cardEl.querySelector(manifest.fields.location.selector);
                if (locEl) {
                    const al = locEl.getAttribute?.('aria-label') || '';
                    location = (/^location-/i.test(al) ? al.replace(/^location-/i, '').trim() : (locEl.textContent || '').trim()) || null;
                }
            }
            if (!location) {
                const locMatch = rawText.match(/\b(KOTA\s+[A-Z\s]{3,20}|KAB\.\s+[A-Z\s]{3,20}|Kab\.\s+[A-Za-z\s]{3,20}|Jakarta\s+\w+|Bandung|Surabaya|Tangerang|Bekasi|Depok|Medan|Semarang|Yogyakarta|Makassar)\b/i);
                if (locMatch) location = locMatch[1].trim();
            }

            let reviewCount = null;
            const revMatch = rawText.match(/\(([\d.,]+)\)\s*$|([\d.,]+)\s*(?:ulasan|penilaian)/i);
            if (revMatch && (revMatch[1] || revMatch[2])) {
                const rNum = parseInt(String(revMatch[1] || revMatch[2]).replace(/[.,]/g, ''), 10);
                if (Number.isFinite(rNum) && rNum >= 0) reviewCount = rNum;
            }
            if (reviewCount === null && marketplace === 'lazada' && typeof cardEl.querySelector === 'function') {
                const qzEl = cardEl.querySelector('span.qzqFw');
                const qzMatch = (qzEl?.textContent || '').match(/\(([\d.,]+)\)/);
                if (qzMatch && qzMatch[1]) {
                    const rNum = parseInt(qzMatch[1].replace(/[.,]/g, ''), 10);
                    if (Number.isFinite(rNum) && rNum >= 0) reviewCount = rNum;
                }
            }

            const imageUrl = extractProductImageUrl(cardEl, marketplace);

            cards.push({
                title,
                price,
                priceMin: priceInfo.priceMin,
                priceMax: priceInfo.priceMax,
                hasPriceRange: priceInfo.hasPriceRange,
                originalPrice,
                url,
                marketplace,
                imageUrl,
                rating,
                reviewCount,
                sold,
                soldText,
                soldRounded: isRoundedSoldLabel(soldText),
                location,
                shopName,
                isOfficial: detectOfficialBadge(cardEl, rawText, marketplace),
                source: 'srp_collector'
            });
        }
        return cards;
    }

    function extractSrpCards(doc, manifest, pageUrl, marketplaceOverride) {
        const docRef = doc || (typeof document !== 'undefined' ? document : null);
        if (!docRef) return [];

        const resolvedUrl = pageUrl || (typeof location !== 'undefined' ? location.href : 'https://www.tokopedia.com');
        const classifier = root.PdpUrlClassifier || (typeof window !== 'undefined' && window.PdpUrlClassifier);
        const pageInfo = classifier && typeof classifier.classifyPageType === 'function'
            ? classifier.classifyPageType(resolvedUrl)
            : { marketplace: 'unknown' };
        const marketplace = marketplaceOverride || (manifest && manifest.id) || pageInfo.marketplace || 'unknown';
        const activeManifest = manifest || getManifestForMarketplace(marketplace);

        const parser = getParser();
        if (parser && activeManifest && typeof parser.getValidCards === 'function' && typeof parser.extractCard === 'function') {
            try {
                const rawCards = parser.getValidCards(docRef, activeManifest);
                if (rawCards && rawCards.length > 0) {
                    const out = [];
                    for (const cardEl of rawCards) {
                        if (isSponsoredCard(cardEl, activeManifest)) continue;
                        const extracted = parser.extractCard(cardEl, activeManifest);
                        if (!extracted || !extracted.url || !extracted.title || !extracted.price) continue;
                        const url = canonicalizeUrl(extracted.url, resolvedUrl);
                        if (!url) continue;
                        const text = String(cardEl.innerText || cardEl.textContent || '');
                        const extractedPrice = parsePriceRupiah(extracted.price);
                        const parsedRange = extractedPrice
                            ? {
                                price: extractedPrice,
                                priceMin: extracted.priceMin ?? extractedPrice,
                                priceMax: extracted.priceMax ?? extractedPrice,
                                hasPriceRange: Boolean(extracted.hasPriceRange)
                            }
                            : parseSrpPriceRange(text);
                        const finalPrice = extractedPrice || parsedRange.price;
                        if (!finalPrice) continue;
                        const resolvedRating = parseRatingValue(extracted.rating)
                            ?? (marketplace === 'lazada' ? extractLazadaStarRating(cardEl, docRef, url, extracted.title) : null);
                        const resolvedImg = (extracted.imageUrl && !String(extracted.imageUrl).toLowerCase().startsWith('data:image'))
                            ? extracted.imageUrl
                            : extractProductImageUrl(cardEl, marketplace);
                        let resolvedReviewCount = null;
                        if (marketplace === 'lazada' && typeof cardEl.querySelector === 'function') {
                            const qzEl = cardEl.querySelector('span.qzqFw');
                            const qzMatch = (qzEl?.textContent || '').match(/\(([\d.,]+)\)/);
                            if (qzMatch && qzMatch[1]) {
                                const rNum = parseInt(qzMatch[1].replace(/[.,]/g, ''), 10);
                                if (Number.isFinite(rNum) && rNum >= 0) resolvedReviewCount = rNum;
                            }
                        }
                        const rawSoldText = typeof extracted.sold === 'string'
                            ? extracted.sold
                            : extractRawSoldSnippet(text);
                        const resolvedSold = extracted.sold !== undefined && extracted.sold !== null
                            ? (typeof extracted.sold === 'number' ? extracted.sold : parseSoldText(extracted.sold, { allowBareUnit: true }))
                            : parseSoldText(text, { allowBareUnit: false });
                        out.push({
                            title: extracted.title,
                            price: finalPrice,
                            priceMin: parsedRange.priceMin ?? finalPrice,
                            priceMax: parsedRange.priceMax ?? finalPrice,
                            hasPriceRange: Boolean(parsedRange.hasPriceRange),
                            url,
                            marketplace,
                            imageUrl: resolvedImg || '',
                            rating: resolvedRating,
                            reviewCount: resolvedReviewCount,
                            sold: resolvedSold,
                            soldText: rawSoldText,
                            soldRounded: isRoundedSoldLabel(rawSoldText),
                            location: extracted.location || null,
                            shopName: extracted.shopName || null,
                            isOfficial: detectOfficialBadge(cardEl, text, marketplace),
                            source: 'srp_collector'
                        });
                    }
                    if (out.length > 0) return enrichCardsWithExactMetrics(out);
                }
            } catch (e) {
                // Fall back ke ekstraktor generik bila struktur DOM berubah sebagian
            }
        }

        return enrichCardsWithExactMetrics(extractFallbackCards(docRef, activeManifest, resolvedUrl, marketplace));
    }

    function extractNaturalKeyword(doc, pageUrl, fallbackKeyword = '') {
        if (fallbackKeyword && String(fallbackKeyword).trim()) {
            return String(fallbackKeyword).replace(/\s+/g, ' ').trim();
        }
        try {
            const u = new URL(pageUrl || (typeof location !== 'undefined' ? location.href : ''));
            const q = u.searchParams.get('keyword') || u.searchParams.get('q') || '';
            if (q && q.trim()) return decodeURIComponent(q).replace(/\+/g, ' ').replace(/\s+/g, ' ').trim();
            const slugMatch = u.pathname.match(/\/(?:cari|tag)\/([^/?#]+)/i);
            if (slugMatch && slugMatch[1]) {
                return decodeURIComponent(slugMatch[1]).replace(/[-+]+/g, ' ').replace(/\s+/g, ' ').trim();
            }
        } catch (_) { }
        if (doc && typeof doc.querySelector === 'function') {
            const input = doc.querySelector('input.shopee-searchbar-input__input, input[name="keyword"], input[type="search"], [data-testid*="search"] input');
            const val = input && typeof input.value === 'string' ? input.value.trim() : '';
            if (val) return val.replace(/\s+/g, ' ').trim();
        }
        return '';
    }

    function buildProgressPayload(batchItems = null) {
        const items = Array.from(state.itemsMap.values());
        return {
            action: 'SRP_COLLECTION_PROGRESS',
            legacyAction: 'SRP_COLLECT_PROGRESS',
            runId: state.runId,
            status: state.status,
            statusMessage: state.notice || '',
            marketplace: state.marketplace,
            keyword: state.keyword,
            pageUrl: state.pageUrl,
            currentPage: state.currentPage || 1,
            autoPaginate: Boolean(state.autoPaginate),
            count: items.length,
            collectedCount: items.length,
            targetCount: state.targetCount,
            maxSessionItems: MAX_SESSION_ITEMS,
            estimatedTotal: Math.max(state.estimatedTotal, items.length),
            notice: state.notice || '',
            items,
            batchItems: Array.isArray(batchItems) ? batchItems : items
        };
    }

    function emitProgress(onProgress) {
        const payload = buildProgressPayload();
        if (typeof onProgress === 'function') {
            try { onProgress(payload); } catch (e) { /* abaikan callback error */ }
        }
        if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
            try {
                window.dispatchEvent(new CustomEvent('si:srp-progress', { detail: payload }));
            } catch (_) { }
        }
        if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
            try {
                const res = chrome.runtime.sendMessage(payload);
                if (res && typeof res.catch === 'function') res.catch(() => {});
            } catch (e) { /* abaikan saat popup/sidepanel tertutup */ }
        }
        return payload;
    }

    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    async function waitWhilePaused(runId) {
        if ((state.status !== 'paused' && state.status !== 'rate_limited_paused') || state.runId !== runId) return;
        await new Promise((resolve) => {
            state.pauseResolvers.push(resolve);
        });
    }

    function flushPauseResolvers() {
        const pending = state.pauseResolvers.splice(0, state.pauseResolvers.length);
        pending.forEach((fn) => fn());
    }

    async function collectProgressive(options = {}) {
        const docRef = options.doc || (typeof document !== 'undefined' ? document : null);
        const pageUrl = options.url || (typeof location !== 'undefined' ? location.href : '');
        const classifier = root.PdpUrlClassifier || (typeof window !== 'undefined' && window.PdpUrlClassifier);
        const pageInfo = classifier && typeof classifier.classifyPageType === 'function'
            ? classifier.classifyPageType(pageUrl)
            : { marketplace: 'unknown', keyword: '' };

        const marketplace = options.marketplace || pageInfo.marketplace || 'unknown';
        const keyword = extractNaturalKeyword(docRef, pageUrl, options.keyword || pageInfo.keyword || '');
        const manifest = options.manifest || getManifestForMarketplace(marketplace);
        const maxSessionItems = Math.min(400, Number(options.maxSessionItems) || MAX_SESSION_ITEMS);
        const maxPages = Math.min(10, Number(options.maxPages) || 8);
        const autoPaginate = Boolean(options.autoPaginate);
        const hasExplicitDelay = typeof options.scrollDelayMs === 'number';
        const getStepDelay = () => (hasExplicitDelay ? options.scrollDelayMs : computePoliteDelay(MIN_SCROLL_DELAY_MS, MAX_SCROLL_DELAY_MS));
        const reset = options.reset !== false;

        if (reset) {
            state.runId += 1;
            state.itemsMap.clear();
            state.targetCount = Math.min(maxSessionItems, options.targetBatch || options.targetCount || DEFAULT_BATCH_SIZE);
            state.staleTicks = 0;
            state.currentPage = Number(options.currentPage) || detectPageNumber(pageUrl, marketplace);
        } else if (options.additionalCount) {
            state.targetCount = Math.min(maxSessionItems, Math.max(state.targetCount, state.itemsMap.size) + options.additionalCount);
            state.staleTicks = 0;
            state.runId += 1;
        } else {
            state.runId += 1;
            if (options.targetBatch || options.targetCount) {
                state.targetCount = Math.min(maxSessionItems, options.targetBatch || options.targetCount);
            }
            if (options.currentPage) {
                state.currentPage = Number(options.currentPage) || state.currentPage;
            }
        }

        // Seed item dari halaman sebelumnya saat melanjutkan job auto-pagination (si_active_srp_job_v1)
        if (Array.isArray(options.seedItems) && options.seedItems.length > 0) {
            for (const item of options.seedItems) {
                if (item && item.url && !state.itemsMap.has(item.url) && state.itemsMap.size < maxSessionItems) {
                    state.itemsMap.set(item.url, item);
                }
            }
        }

        const myRunId = state.runId;
        state.marketplace = marketplace;
        state.keyword = keyword;
        state.pageUrl = pageUrl;
        state.autoPaginate = autoPaginate;
        state.status = 'collecting';
        state.notice = '';

        flushPauseResolvers();

        if (checkSrpBlocked(docRef, manifest)) {
            state.status = 'blocked';
            state.notice = 'Verifikasi halaman terdeteksi. Koleksi dihentikan sesuai kebijakan keamanan.';
            await clearActiveJob();
            return emitProgress(options.onProgress);
        }

        const harvestNow = () => {
            const extracted = extractSrpCards(docRef, manifest, pageUrl, marketplace);
            let added = 0;
            for (const item of extracted) {
                if (!item || !item.url || state.itemsMap.size >= state.targetCount) continue;
                if (!state.itemsMap.has(item.url)) {
                    state.itemsMap.set(item.url, item);
                    added += 1;
                }
            }
            state.estimatedTotal = estimateTotalFromDoc(docRef, state.itemsMap.size);
            return added;
        };

        const currentHref = () => (typeof location !== 'undefined' && location.href ? location.href : pageUrl);
        const getPageUrlFingerprint = () => {
            const cards = extractSrpCards(docRef, manifest, currentHref(), marketplace);
            return cards.slice(0, 6).map((c) => c.url).join('|');
        };
        const getMiniPageText = () => {
            try {
                return String(docRef?.querySelector?.('.shopee-mini-page-controller__current')?.textContent || '').trim();
            } catch (_) {
                return '';
            }
        };

        const persistHarvestState = async (pageNumber) => {
            if (!autoPaginate || state.itemsMap.size === 0) return;
            await saveActiveJob({
                active: true,
                marketplace,
                keyword: normalizeKeyword(keyword),
                originalKeyword: keyword,
                currentPage: pageNumber,
                targetCount: state.targetCount,
                maxSessionItems,
                autoPaginate: true,
                items: Array.from(state.itemsMap.values()),
                updatedAt: Date.now()
            });
        };

        harvestNow();
        await persistHarvestState(state.currentPage);
        emitProgress(options.onProgress);

        const staleLimit = autoPaginate ? 2 : MAX_STALE_SCROLLS;
        let scrollAttemptsThisPage = 0;

        const hasReachedViewportBottom = () => {
            if (options.disableScroll === true) return true;
            if (typeof window === 'undefined' || !docRef?.documentElement) return true;
            const scrollH = Number(docRef.documentElement.scrollHeight || 0);
            if (!scrollH) return true;
            const winH = Number(window.innerHeight || 800);
            const winY = Number(window.scrollY || window.pageYOffset || 0);
            return winY + winH >= scrollH - 240;
        };

        while (state.runId === myRunId && state.itemsMap.size < state.targetCount) {
            if (state.status === 'stopped' || state.status === 'blocked') break;
            if (state.status === 'paused') {
                await waitWhilePaused(myRunId);
                if (state.runId !== myRunId || state.status === 'stopped') break;
            }

            if (checkSrpBlocked(docRef, manifest)) {
                state.status = 'blocked';
                state.notice = 'Tantangan keamanan terdeteksi. Koleksi dihentikan.';
                await clearActiveJob();
                return emitProgress(options.onProgress);
            }

            if (checkRateLimitSignal(docRef)) {
                state.status = 'paused_rate_limit';
                state.notice = 'Dijeda sebentar...';
                emitProgress(options.onProgress);
                if (options.returnOnRateLimit === true) {
                    return buildProgressPayload();
                }
                const backoffMs = typeof options.rateLimitDelayMs === 'number'
                    ? options.rateLimitDelayMs
                    : computePoliteDelay(MIN_RATE_LIMIT_BACKOFF_MS, MAX_RATE_LIMIT_BACKOFF_MS);
                await sleep(backoffMs);
                if (state.runId !== myRunId || state.status === 'stopped') break;
                if (state.status === 'paused_rate_limit') {
                    state.status = 'collecting';
                    state.notice = '';
                }
            }

            if (typeof window !== 'undefined' && typeof window.scrollBy === 'function' && options.disableScroll !== true) {
                try {
                    const step = Math.max(520, Math.round((window.innerHeight || 800) * 0.85));
                    window.scrollBy({ top: step, behavior: 'smooth' });
                } catch (e) {
                    window.scrollBy(0, 650);
                }
            } else if (typeof options.onScrollStep === 'function') {
                await options.onScrollStep(state.itemsMap.size);
            }
            scrollAttemptsThisPage += 1;

            await sleep(getStepDelay());
            if (state.runId !== myRunId || state.status === 'stopped') break;

            if (state.status === 'paused' || state.status === 'rate_limited_paused') {
                await waitWhilePaused(myRunId);
                if (state.runId !== myRunId || state.status === 'stopped') break;
            }

            const added = harvestNow();
            if (added > 0) {
                await persistHarvestState(state.currentPage);
            }
            if (added === 0) {
                const reachedBottom = hasReachedViewportBottom();
                if (!reachedBottom && scrollAttemptsThisPage < 12) {
                    state.notice = `Menggulir ke bawah halaman ${state.currentPage} (${state.itemsMap.size} produk)...`;
                    emitProgress(options.onProgress);
                    continue;
                }
                state.staleTicks += 1;
                if (state.staleTicks >= staleLimit) {
                    // Coba Auto Next-Page jika autoPaginate aktif dan kuota belum tercapai
                    if (autoPaginate && state.itemsMap.size < state.targetCount && state.itemsMap.size < maxSessionItems && state.currentPage < maxPages) {
                        const nextBtn = findNextPageButton(docRef);
                        const hasNextHook = typeof options.onNextPage === 'function';
                        if (nextBtn || hasNextHook) {
                            const nextPageNum = state.currentPage + 1;
                            const prevFp = getPageUrlFingerprint();
                            const prevHref = currentHref();
                            const prevMiniPage = getMiniPageText();
                            state.status = 'paginating';
                            state.notice = `Berpindah ke Halaman ${nextPageNum}...`;
                            await persistHarvestState(nextPageNum);
                            emitProgress(options.onProgress);

                            const pageDelay = typeof options.pageDelayMs === 'number'
                                ? options.pageDelayMs
                                : computePoliteDelay(1000, 1500);
                            await sleep(pageDelay);
                            if (state.runId !== myRunId || state.status === 'stopped') break;

                            if (hasNextHook) {
                                await options.onNextPage(nextPageNum);
                            } else if (nextBtn && typeof nextBtn.click === 'function') {
                                try { nextBtn.click(); } catch (_) { }
                            }

                            // Tunggu DOM SPA berubah (hingga 8 detik via MutationObserver + polling)
                            const waitLimitMs = typeof options.pageWaitMs === 'number' ? options.pageWaitMs : NEXT_PAGE_WAIT_MAX_MS;
                            const waitRes = await waitForNextPageReady(docRef, {
                                manifest,
                                marketplace,
                                prevFp,
                                prevHref,
                                prevPageNum: state.currentPage,
                                prevMiniPage,
                                timeoutMs: waitLimitMs,
                                pageUrlFallback: pageUrl,
                                isCancelledFn: () => state.runId !== myRunId || state.status === 'stopped'
                            });

                            if (waitRes.blocked) {
                                state.status = 'blocked';
                                state.notice = 'Tantangan keamanan terdeteksi saat pindah halaman.';
                                await clearActiveJob();
                                return emitProgress(options.onProgress);
                            }

                            if (waitRes.changed && state.runId === myRunId && state.status !== 'stopped') {
                                const settleMs = typeof options.pageSettleMs === 'number'
                                    ? options.pageSettleMs
                                    : (hasExplicitDelay ? options.scrollDelayMs : computePoliteDelay(MIN_SCROLL_DELAY_MS, MAX_SCROLL_DELAY_MS));
                                if (settleMs > 0) await sleep(settleMs);
                                if (state.runId !== myRunId || state.status === 'stopped') break;

                                state.currentPage = nextPageNum;
                                state.staleTicks = 0;
                                scrollAttemptsThisPage = 0;
                                state.status = 'collecting';
                                state.notice = `Memindai Halaman ${state.currentPage}...`;
                                if (typeof window !== 'undefined' && typeof window.scrollTo === 'function' && options.disableScroll !== true) {
                                    try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (_) { }
                                }
                                harvestNow();
                                await persistHarvestState(state.currentPage);
                                emitProgress(options.onProgress);
                                continue;
                            }
                        }
                    }

                    state.status = 'completed';
                    state.notice = state.itemsMap.size > 0
                        ? `Selesai di ${state.itemsMap.size} produk (Halaman ${state.currentPage}).`
                        : 'Tidak ada kandidat baru yang termuat di halaman ini.';
                    await clearActiveJob();
                    return emitProgress(options.onProgress);
                }
                state.status = 'waiting';
                state.notice = 'Dijeda sebentar menunggu pemuatan halaman...';
                emitProgress(options.onProgress);
                await sleep(getStepDelay());
                if (state.runId === myRunId && state.status === 'waiting') {
                    state.status = 'collecting';
                    state.notice = '';
                }
            } else {
                state.staleTicks = 0;
                state.notice = '';
                emitProgress(options.onProgress);
            }
        }

        if (state.runId === myRunId && state.status !== 'stopped' && state.status !== 'blocked') {
            state.status = 'completed';
            state.notice = '';
            await clearActiveJob();
            return emitProgress(options.onProgress);
        }

        return buildProgressPayload();
    }

    function pauseCollection() {
        if (state.status === 'collecting' || state.status === 'waiting' || state.status === 'paginating') {
            state.status = 'paused';
            state.notice = 'Koleksi dijeda oleh pengguna.';
            return emitProgress();
        }
        return buildProgressPayload();
    }

    function resumeCollection() {
        if (state.status === 'paused' || state.status === 'paused_rate_limit' || state.status === 'rate_limited_paused') {
            state.status = 'collecting';
            state.notice = '';
            flushPauseResolvers();
            return emitProgress();
        }
        return buildProgressPayload();
    }

    function stopCollection() {
        state.runId += 1;
        state.status = 'stopped';
        state.notice = 'Koleksi dihentikan.';
        clearActiveJob();
        flushPauseResolvers();
        return emitProgress();
    }

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
        chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
            if (!request || typeof request.action !== 'string') return false;

            if (request.action === 'SRP_COLLECT_START' || request.action === 'SRP_START_COLLECT') {
                // Non-blocking ACK: progres dikirim live via SRP_COLLECTION_PROGRESS agar tidak kena IPC timeout 4 detik
                const jobOpts = {
                    reset: request.reset !== false,
                    targetCount: request.targetBatch || request.targetCount || DEFAULT_BATCH_SIZE,
                    maxSessionItems: request.maxSessionItems || MAX_SESSION_ITEMS,
                    autoPaginate: Boolean(request.autoPaginate),
                    seedItems: Array.isArray(request.seedItems) ? request.seedItems : undefined,
                    currentPage: request.currentPage,
                    url: request.url,
                    keyword: request.keyword,
                    marketplace: request.marketplace
                };
                collectProgressive(jobOpts).catch((err) => {
                    console.warn('[SrpCollector] collectProgressive error:', err);
                });
                sendResponse({ ok: true, started: true, state: buildProgressPayload() });
                return false;
            }

            if (request.action === 'SRP_COLLECT_MORE' || request.action === 'SRP_LOAD_MORE') {
                const jobOpts = {
                    reset: false,
                    additionalCount: request.increment || request.additionalCount || DEFAULT_BATCH_SIZE,
                    maxSessionItems: request.maxSessionItems || MAX_SESSION_ITEMS,
                    autoPaginate: request.autoPaginate !== false,
                    url: request.url,
                    keyword: request.keyword,
                    marketplace: request.marketplace
                };
                collectProgressive(jobOpts).catch((err) => {
                    console.warn('[SrpCollector] loadMore error:', err);
                });
                sendResponse({ ok: true, started: true, state: buildProgressPayload() });
                return false;
            }

            if (request.action === 'SRP_COLLECT_RESTART' || request.action === 'SRP_RESTART') {
                clearActiveJob();
                if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
                    try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (_) { }
                }
                const jobOpts = {
                    reset: true,
                    targetCount: request.targetBatch || request.targetCount || DEFAULT_BATCH_SIZE,
                    maxSessionItems: request.maxSessionItems || MAX_SESSION_ITEMS,
                    autoPaginate: Boolean(request.autoPaginate),
                    currentPage: 1,
                    url: request.url,
                    keyword: request.keyword,
                    marketplace: request.marketplace
                };
                collectProgressive(jobOpts).catch((err) => {
                    console.warn('[SrpCollector] restart error:', err);
                });
                sendResponse({ ok: true, started: true, state: buildProgressPayload() });
                return false;
            }

            if (request.action === 'SRP_COLLECT_PAUSE') {
                sendResponse({ ok: true, state: pauseCollection() });
                return false;
            }

            if (request.action === 'SRP_COLLECT_RESUME') {
                sendResponse({ ok: true, state: resumeCollection() });
                return false;
            }

            if (request.action === 'SRP_COLLECT_STOP') {
                sendResponse({ ok: true, state: stopCollection() });
                return false;
            }

            if (request.action === 'SRP_COLLECT_GET_STATE' || request.action === 'SRP_GET_CURRENT_DATA') {
                sendResponse({ ok: true, state: buildProgressPayload() });
                return false;
            }

            return false;
        });
    }

    function waitForNextPageReady(docRef, opts = {}) {
        const timeoutMs = typeof opts.timeoutMs === 'number' ? opts.timeoutMs : NEXT_PAGE_WAIT_MAX_MS;
        const manifest = opts.manifest || null;
        const marketplace = opts.marketplace || 'unknown';
        const prevFp = String(opts.prevFp || '');
        const prevHref = String(opts.prevHref || '');
        const prevPageNum = Number(opts.prevPageNum || 1);
        const prevMiniPage = String(opts.prevMiniPage || '');
        const fallbackUrl = opts.pageUrlFallback || '';
        const isCancelled = typeof opts.isCancelledFn === 'function' ? opts.isCancelledFn : () => false;

        return new Promise((resolve) => {
            let settled = false;
            let observer = null;
            let pollTimer = null;
            let timeoutTimer = null;

            const finish = (result) => {
                if (settled) return;
                settled = true;
                if (observer) {
                    try { observer.disconnect(); } catch (_) { }
                    observer = null;
                }
                if (pollTimer) {
                    clearInterval(pollTimer);
                    pollTimer = null;
                }
                if (timeoutTimer) {
                    clearTimeout(timeoutTimer);
                    timeoutTimer = null;
                }
                resolve(result);
            };

            const evaluate = () => {
                if (settled) return;
                if (isCancelled()) return finish({ changed: false, cancelled: true });
                if (checkSrpBlocked(docRef, manifest)) return finish({ changed: false, blocked: true });

                const nowHref = (typeof location !== 'undefined' && location.href) ? location.href : fallbackUrl;
                if (prevHref && nowHref && nowHref !== prevHref) {
                    return finish({ changed: true, reason: 'href' });
                }
                const nowPageNum = detectPageNumber(nowHref, marketplace);
                if (nowPageNum !== prevPageNum) {
                    return finish({ changed: true, reason: 'page_param' });
                }
                try {
                    const miniPage = String(docRef?.querySelector?.('.shopee-mini-page-controller__current')?.textContent || '').trim();
                    if (prevMiniPage && miniPage && miniPage !== prevMiniPage) {
                        return finish({ changed: true, reason: 'mini_page' });
                    }
                } catch (_) { }

                const cards = extractSrpCards(docRef, manifest, nowHref, marketplace);
                const curFp = cards.slice(0, 6).map((c) => c.url).join('|');
                if (curFp && curFp !== prevFp) {
                    return finish({ changed: true, reason: 'fingerprint' });
                }
            };

            try {
                if (typeof MutationObserver === 'function' && docRef?.body) {
                    observer = new MutationObserver(() => evaluate());
                    observer.observe(docRef.body, { childList: true, subtree: true });
                }
            } catch (_) { }

            pollTimer = setInterval(evaluate, 200);
            timeoutTimer = setTimeout(() => finish({ changed: false, timedOut: true }), Math.max(100, timeoutMs));
        });
    }

    // Auto-resume job auto-pagination apabila perpindahan halaman menyebabkan full page reload di browser
    if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof location !== 'undefined') {
        setTimeout(async () => {
            try {
                const job = await loadActiveJob();
                if (!job || !job.active || !job.autoPaginate) return;
                if (Date.now() - (job.updatedAt || 0) > 180000) {
                    await clearActiveJob();
                    return;
                }
                const classifier = root.PdpUrlClassifier || window.PdpUrlClassifier;
                const info = classifier?.classifyPageType ? classifier.classifyPageType(location.href) : null;
                if (!info || info.pageType !== 'SRP') return;
                const jobKw = normalizeKeyword(job.keyword || job.originalKeyword);
                const pageKw = normalizeKeyword(extractNaturalKeyword(document, location.href, info.keyword || ''));
                if (job.marketplace === info.marketplace && jobKw && pageKw && pageKw === jobKw) {
                    collectProgressive({
                        reset: false,
                        seedItems: job.items || [],
                        targetCount: job.targetCount || 200,
                        maxSessionItems: job.maxSessionItems || MAX_SESSION_ITEMS,
                        autoPaginate: true,
                        currentPage: job.currentPage || detectPageNumber(location.href, info.marketplace),
                        url: location.href,
                        keyword: job.originalKeyword || job.keyword || pageKw,
                        marketplace: info.marketplace
                    });
                } else {
                    // Guardrail #3: jangan bawa job dari keyword atau marketplace berbeda
                    await clearActiveJob();
                }
            } catch (_) { }
        }, 900);
    }

    const api = {
        DEFAULT_BATCH_SIZE,
        MAX_SESSION_ITEMS,
        ACTIVE_JOB_STORAGE_KEY,
        SESSION_HARVEST_KEY,
        MIN_SCROLL_DELAY_MS,
        MAX_SCROLL_DELAY_MS,
        SCROLL_DELAY_MS,
        NEXT_PAGE_WAIT_MAX_MS,
        normalizeKeyword,
        computePoliteDelay,
        extractNaturalKeyword,
        canonicalizeUrl,
        parsePriceRupiah,
        parseSrpPriceRange,
        parseSoldText,
        extractShopeePairKey,
        mergeExactMetricsIntoCard,
        isSponsoredCard,
        extractProductImageUrl,
        findNextPageButton,
        waitForNextPageReady,
        saveActiveJob,
        loadActiveJob,
        clearActiveJob,
        parseRatingValue,
        detectOfficialBadge,
        checkSrpBlocked,
        checkRateLimitSignal,
        estimateTotalFromDoc,
        extractSrpCards,
        collectProgressive,
        pauseCollection,
        resumeCollection,
        stopCollection,
        getState: buildProgressPayload
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    root.SrpCollector = api;
    if (typeof window !== 'undefined') {
        window.SrpCollector = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
