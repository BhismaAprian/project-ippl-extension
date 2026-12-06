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
        if (typeof chrome === 'undefined' || !chrome.storage?.local?.set) return;
        try {
            await chrome.storage.local.set({ [ACTIVE_JOB_STORAGE_KEY]: jobPayload });
        } catch (_) { }
    }

    async function loadActiveJob() {
        if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) return null;
        try {
            const res = await chrome.storage.local.get([ACTIVE_JOB_STORAGE_KEY]);
            return res?.[ACTIVE_JOB_STORAGE_KEY] || null;
        } catch (_) {
            return null;
        }
    }

    async function clearActiveJob() {
        if (typeof chrome === 'undefined' || !chrome.storage?.local?.remove) return;
        try {
            await chrome.storage.local.remove([ACTIVE_JOB_STORAGE_KEY]);
        } catch (_) { }
    }

    function findNextPageButton(doc) {
        if (!doc || typeof doc.querySelector !== 'function') return null;
        const selectors = [
            '.shopee-icon-button--right:not([disabled])',
            'button.shopee-button-outline--next:not([disabled])',
            'a.shopee-icon-button--right',
            'a[rel="next"]',
            '[data-testid="btnSRPNextPage"]:not([disabled])',
            'li.ant-pagination-next:not(.ant-pagination-disabled) button',
            'li.ant-pagination-next:not(.ant-pagination-disabled) a',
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
        const text = String(rawText || '').toLowerCase();
        if (text.includes('official store') || text.includes('official') || text.includes('lazmall') || text.includes('shopee mall')) {
            return true;
        }
        if (!cardEl || typeof cardEl.querySelectorAll !== 'function') return false;
        const imgs = cardEl.querySelectorAll('img[alt], [aria-label]');
        for (const el of imgs) {
            const label = (el.getAttribute('alt') || el.getAttribute('aria-label') || el.getAttribute('src') || '').toLowerCase();
            if (
                label.includes('official') ||
                label.includes('mall') ||
                label.includes('lazmall') ||
                label.includes('star+') ||
                label.includes('power merchant')
            ) {
                return true;
            }
        }
        if (marketplace === 'blibli' && cardEl.querySelector('[class*="official"], [data-testid*="official"]')) {
            return true;
        }
        return false;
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
            /([\d.,]+)\s*\+?\s*(?:produk|hasil)\s+ditemukan/i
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
            shopee: ['[data-sqe="item"]', 'li.shopee-search-item-result__item', 'div.shopee-search-item-result__item', 'a[href*="-i."]'],
            tokopedia: ['div[data-testid="divProductWrapper"]', 'a[data-testid="lnkProductContainer"]', 'div[data-testid="master-product-card"]', 'div[data-testid="divSRPProductCard"]'],
            lazada: ['div[data-qa-locator="product-item"]', '.Bm3ON'],
            blibli: ['.blu-product', '[data-testid="productCard"]', '[data-testid="product-card"]', '.product__card']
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
            const linkSel = manifest?.fields?.link?.selector || 'a[href]';
            let anchor = null;
            try {
                anchor = cardEl.matches && cardEl.matches('a[href]') ? cardEl : cardEl.querySelector(linkSel) || cardEl.querySelector('a[href]');
            } catch (e) {
                anchor = cardEl.querySelector ? cardEl.querySelector('a[href]') : null;
            }
            const rawHref = anchor ? (anchor.getAttribute('href') || anchor.href) : '';
            const url = canonicalizeUrl(rawHref, pageUrl);
            if (!url) continue;
            if (rejectRegex && rejectRegex.test(url)) continue;
            if (pdpRegex && !pdpRegex.test(url)) {
                // Pastikan link benar-benar menuju PDP jika pola tersedia
                const classifier = root.PdpUrlClassifier || (typeof window !== 'undefined' && window.PdpUrlClassifier);
                if (classifier && !classifier.classify(url).isPdp) continue;
            }

            const rawText = String(cardEl.innerText || cardEl.textContent || '').trim();
            let title = '';
            if (anchor && anchor.getAttribute('aria-label')) {
                title = anchor.getAttribute('aria-label').replace(/^Product card:\s*/i, '').trim();
            }
            if (!title && manifest?.fields?.title?.selector) {
                const tEl = cardEl.querySelector(manifest.fields.title.selector);
                if (tEl) title = (tEl.textContent || '').trim();
            }
            if (!title) {
                const titleNode = cardEl.querySelector('[class*="title"], [class*="name"], [class*="line-clamp"], span[title]');
                if (titleNode) title = (titleNode.getAttribute('title') || titleNode.textContent || '').trim();
            }
            if (!title) {
                const firstGoodLine = rawText.split('\n').map((s) => s.trim()).find((s) => s.length >= 6 && !/^Rp\s*\d/i.test(s));
                title = firstGoodLine || '';
            }
            if (!title || title.length < 3) continue;

            let priceInfo = { price: null, priceMin: null, priceMax: null, hasPriceRange: false };
            if (manifest?.fields?.price?.selector) {
                const pEl = cardEl.querySelector(manifest.fields.price.selector);
                if (pEl) priceInfo = parseSrpPriceRange(pEl.textContent);
            }
            if (!priceInfo.price) {
                priceInfo = parseSrpPriceRange(rawText);
            }
            const price = priceInfo.price;
            if (!price) continue;

            let rating = null;
            if (manifest?.fields?.rating?.selector) {
                const rEl = cardEl.querySelector(manifest.fields.rating.selector);
                if (rEl) rating = parseRatingValue(rEl.textContent);
            }
            if (rating === null) {
                const rMatch = rawText.match(/(?:^|\n|\s)([45]\.\d|[1-3]\.\d)(?:\n|\s|$)/);
                if (rMatch) rating = parseRatingValue(rMatch[1]);
            }

            let sold = null;
            const sMatch = rawText.match(/([\d.,]+(?:\s*(?:rb|k))?\+?)\s*terjual/i);
            if (sMatch) sold = sMatch[1].trim() + ' terjual';

            let shopName = null;
            if (manifest?.fields?.shopName?.selector) {
                const shEl = cardEl.querySelector(manifest.fields.shopName.selector);
                if (shEl) shopName = (shEl.textContent || '').trim() || null;
            }

            let originalPrice = null;
            const delEl = cardEl.querySelector ? cardEl.querySelector('del, .line-through, [class*="line-through"], [class*="origin-price"]') : null;
            if (delEl) {
                const parsedDel = parsePriceRupiah(delEl.textContent);
                if (parsedDel && parsedDel > price) originalPrice = parsedDel;
            }

            let location = null;
            if (manifest?.fields?.location?.selector && cardEl.querySelector) {
                const locEl = cardEl.querySelector(manifest.fields.location.selector);
                if (locEl) location = (locEl.textContent || '').trim() || null;
            }
            if (!location) {
                const locMatch = rawText.match(/\b(KOTA\s+[A-Z\s]{3,20}|KAB\.\s+[A-Z\s]{3,20}|Jakarta\s+\w+|Bandung|Surabaya|Tangerang|Bekasi|Depok|Medan|Semarang|Yogyakarta|Makassar)\b/i);
                if (locMatch) location = locMatch[1].trim();
            }

            let reviewCount = null;
            const revMatch = rawText.match(/\(([\d.,]+)\)\s*$|([\d.,]+)\s*(?:ulasan|penilaian)/i);
            if (revMatch && (revMatch[1] || revMatch[2])) {
                const rNum = parseInt(String(revMatch[1] || revMatch[2]).replace(/[.,]/g, ''), 10);
                if (Number.isFinite(rNum) && rNum >= 0) reviewCount = rNum;
            }

            const imgEl = cardEl.querySelector('img');
            const imageUrl = imgEl ? (imgEl.getAttribute('src') || imgEl.getAttribute('data-src') || '') : '';

            cards.push({
                title,
                price,
                priceMin: priceInfo.priceMin,
                priceMax: priceInfo.priceMax,
                hasPriceRange: priceInfo.hasPriceRange,
                originalPrice,
                url,
                marketplace,
                imageUrl: imageUrl && !imageUrl.startsWith('data:image') ? imageUrl : '',
                rating,
                reviewCount,
                sold,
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
                        const extracted = parser.extractCard(cardEl, activeManifest);
                        if (!extracted || !extracted.url || !extracted.title || !extracted.price) continue;
                        const url = canonicalizeUrl(extracted.url, resolvedUrl);
                        if (!url) continue;
                        const text = String(cardEl.innerText || cardEl.textContent || '');
                        const parsedRange = parseSrpPriceRange(text);
                        const finalPrice = parsedRange.price || parsePriceRupiah(extracted.price);
                        if (!finalPrice) continue;
                        out.push({
                            title: extracted.title,
                            price: finalPrice,
                            priceMin: extracted.priceMin ?? parsedRange.priceMin ?? finalPrice,
                            priceMax: extracted.priceMax ?? parsedRange.priceMax ?? finalPrice,
                            hasPriceRange: Boolean(extracted.hasPriceRange || parsedRange.hasPriceRange),
                            url,
                            marketplace,
                            imageUrl: extracted.imageUrl || '',
                            rating: parseRatingValue(extracted.rating),
                            sold: extracted.sold || null,
                            location: extracted.location || null,
                            shopName: extracted.shopName || null,
                            isOfficial: detectOfficialBadge(cardEl, text, marketplace),
                            source: 'srp_collector'
                        });
                    }
                    if (out.length > 0) return out;
                }
            } catch (e) {
                // Fall back ke ekstraktor generik bila struktur DOM berubah sebagian
            }
        }

        return extractFallbackCards(docRef, activeManifest, resolvedUrl, marketplace);
    }

    function extractNaturalKeyword(doc, pageUrl, fallbackKeyword = '') {
        if (fallbackKeyword && String(fallbackKeyword).trim()) {
            return String(fallbackKeyword).replace(/\s+/g, ' ').trim();
        }
        try {
            const u = new URL(pageUrl || (typeof location !== 'undefined' ? location.href : ''));
            const q = u.searchParams.get('keyword') || u.searchParams.get('q') || '';
            if (q && q.trim()) return decodeURIComponent(q).replace(/\+/g, ' ').replace(/\s+/g, ' ').trim();
            const cariMatch = u.pathname.match(/\/cari\/([^/?#]+)/i);
            if (cariMatch && cariMatch[1]) {
                return decodeURIComponent(cariMatch[1]).replace(/[-+]+/g, ' ').replace(/\s+/g, ' ').trim();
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

        const getPageUrlFingerprint = () => {
            const cards = extractSrpCards(docRef, manifest, pageUrl, marketplace);
            return cards.slice(0, 6).map((c) => c.url).join('|');
        };

        harvestNow();
        emitProgress(options.onProgress);

        const staleLimit = autoPaginate ? 2 : MAX_STALE_SCROLLS;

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

            await sleep(getStepDelay());
            if (state.runId !== myRunId || state.status === 'stopped') break;

            if (state.status === 'paused' || state.status === 'rate_limited_paused') {
                await waitWhilePaused(myRunId);
                if (state.runId !== myRunId || state.status === 'stopped') break;
            }

            const added = harvestNow();
            if (added === 0) {
                state.staleTicks += 1;
                if (state.staleTicks >= staleLimit) {
                    // Coba Auto Next-Page jika autoPaginate aktif dan kuota belum tercapai
                    if (autoPaginate && state.itemsMap.size < state.targetCount && state.itemsMap.size < maxSessionItems && state.currentPage < maxPages) {
                        const nextBtn = findNextPageButton(docRef);
                        const hasNextHook = typeof options.onNextPage === 'function';
                        if (nextBtn || hasNextHook) {
                            const nextPageNum = state.currentPage + 1;
                            const prevFp = getPageUrlFingerprint();
                            state.status = 'paginating';
                            state.notice = `Berpindah ke Halaman ${nextPageNum}...`;
                            await saveActiveJob({
                                active: true,
                                marketplace,
                                keyword,
                                currentPage: nextPageNum,
                                targetCount: state.targetCount,
                                maxSessionItems,
                                autoPaginate: true,
                                items: Array.from(state.itemsMap.values()),
                                updatedAt: Date.now()
                            });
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

                            // Tunggu DOM SPA berubah (hingga 4.5 detik); jika full page reload, skrip baru akan resume dari si_active_srp_job_v1
                            const waitLimitMs = typeof options.pageWaitMs === 'number' ? options.pageWaitMs : 4500;
                            const waitStart = Date.now();
                            let pageChanged = false;
                            while (Date.now() - waitStart < waitLimitMs) {
                                await sleep(250);
                                if (state.runId !== myRunId || state.status === 'stopped') break;
                                if (checkSrpBlocked(docRef, manifest)) {
                                    state.status = 'blocked';
                                    state.notice = 'Tantangan keamanan terdeteksi saat pindah halaman.';
                                    await clearActiveJob();
                                    return emitProgress(options.onProgress);
                                }
                                const curFp = getPageUrlFingerprint();
                                if (curFp && curFp !== prevFp) {
                                    pageChanged = true;
                                    break;
                                }
                            }

                            if (pageChanged && state.runId === myRunId && state.status !== 'stopped') {
                                state.currentPage = nextPageNum;
                                state.staleTicks = 0;
                                state.status = 'collecting';
                                state.notice = `Memindai Halaman ${state.currentPage}...`;
                                if (typeof window !== 'undefined' && typeof window.scrollTo === 'function' && options.disableScroll !== true) {
                                    try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (_) { }
                                }
                                harvestNow();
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

    // Auto-resume job auto-pagination apabila perpindahan halaman menyebabkan full page reload di browser
    if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof location !== 'undefined' && typeof chrome !== 'undefined' && chrome.storage?.local) {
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
                const pageKw = extractNaturalKeyword(document, location.href, info.keyword || '').toLowerCase();
                if (job.marketplace === info.marketplace && (!job.keyword || !pageKw || pageKw === String(job.keyword).toLowerCase())) {
                    collectProgressive({
                        reset: false,
                        seedItems: job.items || [],
                        targetCount: job.targetCount || 200,
                        maxSessionItems: job.maxSessionItems || MAX_SESSION_ITEMS,
                        autoPaginate: true,
                        currentPage: job.currentPage || detectPageNumber(location.href, info.marketplace),
                        url: location.href,
                        keyword: job.keyword || pageKw,
                        marketplace: info.marketplace
                    });
                }
            } catch (_) { }
        }, 900);
    }

    const api = {
        DEFAULT_BATCH_SIZE,
        MAX_SESSION_ITEMS,
        ACTIVE_JOB_STORAGE_KEY,
        MIN_SCROLL_DELAY_MS,
        MAX_SCROLL_DELAY_MS,
        SCROLL_DELAY_MS,
        computePoliteDelay,
        extractNaturalKeyword,
        canonicalizeUrl,
        parsePriceRupiah,
        parseSrpPriceRange,
        findNextPageButton,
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
