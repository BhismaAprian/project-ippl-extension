/**
 * extension/content/srp-collector.js
 *
 * Progressive SRP (Search Result Page) Candidate Collector.
 * Menjalankan ekstraksi bertahap kartu produk langsung di halaman hasil pencarian
 * marketplace tanpa membuka tab visual baru dan tanpa memutasi DOM halaman host (NFR-09).
 */

(function (root) {
    'use strict';

    const DEFAULT_BATCH_SIZE = 30;
    const MIN_SCROLL_DELAY_MS = 800;
    const MAX_SCROLL_DELAY_MS = 1200;
    const SCROLL_DELAY_MS = 950; // Nilai tengah jeda sopan 800-1200ms antar scroll
    const MAX_STALE_SCROLLS = 3;

    function computePoliteDelay(minMs = MIN_SCROLL_DELAY_MS, maxMs = MAX_SCROLL_DELAY_MS, rng = Math.random) {
        const low = Math.max(0, Number(minMs) || MIN_SCROLL_DELAY_MS);
        const high = Math.max(low, Number(maxMs) || MAX_SCROLL_DELAY_MS);
        const r = typeof rng === 'function' ? rng() : Math.random();
        return Math.round(low + Math.min(1, Math.max(0, r)) * (high - low));
    }

    const state = {
        runId: 0,
        status: 'idle', // idle | collecting | paused | waiting | completed | blocked | stopped
        marketplace: 'unknown',
        keyword: '',
        pageUrl: '',
        targetCount: DEFAULT_BATCH_SIZE,
        estimatedTotal: 60,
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
            return raw >= 1000 ? Math.round(raw) : null;
        }
        if (!raw) return null;
        const clean = String(raw).replace(/\./g, '').replace(/[^\d]/g, '');
        const num = parseInt(clean, 10);
        return Number.isFinite(num) && num >= 1000 ? num : null;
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
            shopee: ['[data-sqe="item"]', 'li.shopee-search-item-result__item'],
            tokopedia: ['div[data-testid="divProductWrapper"]', 'a[data-testid="lnkProductContainer"]', 'div[data-testid="master-product-card"]'],
            lazada: ['div[data-qa-locator="product-item"]', '.Bm3ON'],
            blibli: ['.blu-product', '[data-testid="product-card"]', '.product__card']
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

            let price = null;
            if (manifest?.fields?.price?.selector) {
                const pEl = cardEl.querySelector(manifest.fields.price.selector);
                if (pEl) price = parsePriceRupiah(pEl.textContent);
            }
            if (!price) {
                const rpMatch = rawText.match(/Rp\s*([\d.]+)/i);
                if (rpMatch) price = parsePriceRupiah(rpMatch[1]);
            }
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

            const imgEl = cardEl.querySelector('img');
            const imageUrl = imgEl ? (imgEl.getAttribute('src') || imgEl.getAttribute('data-src') || '') : '';

            cards.push({
                title,
                price,
                url,
                marketplace,
                imageUrl: imageUrl && !imageUrl.startsWith('data:image') ? imageUrl : '',
                rating,
                sold,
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
                        out.push({
                            title: extracted.title,
                            price: parsePriceRupiah(extracted.price),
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

    function buildProgressPayload() {
        const items = Array.from(state.itemsMap.values());
        return {
            action: 'SRP_COLLECT_PROGRESS',
            runId: state.runId,
            status: state.status,
            marketplace: state.marketplace,
            keyword: state.keyword,
            pageUrl: state.pageUrl,
            count: items.length,
            targetCount: state.targetCount,
            estimatedTotal: Math.max(state.estimatedTotal, items.length),
            notice: state.notice || '',
            items
        };
    }

    function emitProgress(onProgress) {
        const payload = buildProgressPayload();
        if (typeof onProgress === 'function') {
            try { onProgress(payload); } catch (e) { /* abaikan callback error */ }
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
        const keyword = options.keyword || pageInfo.keyword || '';
        const manifest = options.manifest || getManifestForMarketplace(marketplace);
        const hasExplicitDelay = typeof options.scrollDelayMs === 'number';
        const getStepDelay = () => (hasExplicitDelay ? options.scrollDelayMs : computePoliteDelay(MIN_SCROLL_DELAY_MS, MAX_SCROLL_DELAY_MS));
        const reset = options.reset !== false;

        if (reset) {
            state.runId += 1;
            state.itemsMap.clear();
            state.targetCount = options.targetCount || DEFAULT_BATCH_SIZE;
            state.staleTicks = 0;
        } else if (options.additionalCount) {
            state.targetCount = Math.max(state.targetCount, state.itemsMap.size) + options.additionalCount;
            state.staleTicks = 0;
            state.runId += 1;
        } else {
            state.runId += 1;
        }

        const myRunId = state.runId;
        state.marketplace = marketplace;
        state.keyword = keyword;
        state.pageUrl = pageUrl;
        state.status = 'collecting';
        state.notice = '';

        flushPauseResolvers();

        if (checkSrpBlocked(docRef, manifest)) {
            state.status = 'blocked';
            state.notice = 'Verifikasi halaman terdeteksi. Koleksi dihentikan sesuai kebijakan keamanan.';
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

        harvestNow();
        emitProgress(options.onProgress);

        while (state.runId === myRunId && state.itemsMap.size < state.targetCount) {
            if (state.status === 'stopped' || state.status === 'blocked') break;
            if (state.status === 'paused') {
                await waitWhilePaused(myRunId);
                if (state.runId !== myRunId || state.status === 'stopped') break;
            }

            if (checkSrpBlocked(docRef, manifest)) {
                state.status = 'blocked';
                state.notice = 'Tantangan keamanan terdeteksi. Koleksi dihentikan.';
                return emitProgress(options.onProgress);
            }

            if (checkRateLimitSignal(docRef)) {
                state.status = 'rate_limited_paused';
                state.notice = 'Indikasi batas permintaan (rate-limit) terdeteksi. Koleksi dijeda otomatis sesuai kebijakan keamanan; klik Lanjutkan nanti atau Berhenti.';
                emitProgress(options.onProgress);
                if (options.returnOnRateLimit === true) {
                    return buildProgressPayload();
                }
                await waitWhilePaused(myRunId);
                if (state.runId !== myRunId || state.status === 'stopped') break;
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
                if (state.staleTicks >= MAX_STALE_SCROLLS) {
                    state.status = 'completed';
                    state.notice = state.itemsMap.size > 0
                        ? `Berhenti di ${state.itemsMap.size} kandidat (akhir daftar terlihat atau halaman belum memuat item baru).`
                        : 'Tidak ada kandidat baru yang termuat di halaman ini.';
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
            return emitProgress(options.onProgress);
        }

        return buildProgressPayload();
    }

    function pauseCollection() {
        if (state.status === 'collecting' || state.status === 'waiting') {
            state.status = 'paused';
            state.notice = 'Koleksi dijeda oleh pengguna.';
            return emitProgress();
        }
        return buildProgressPayload();
    }

    function resumeCollection() {
        if (state.status === 'paused' || state.status === 'rate_limited_paused') {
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
        flushPauseResolvers();
        return emitProgress();
    }

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
        chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
            if (!request || typeof request.action !== 'string') return false;

            if (request.action === 'SRP_COLLECT_START') {
                collectProgressive({
                    reset: true,
                    targetCount: request.targetCount || DEFAULT_BATCH_SIZE,
                    url: request.url,
                    keyword: request.keyword,
                    marketplace: request.marketplace
                }).then((res) => sendResponse({ ok: true, state: res }))
                    .catch((err) => sendResponse({ ok: false, error: err.message }));
                return true;
            }

            if (request.action === 'SRP_COLLECT_MORE') {
                collectProgressive({
                    reset: false,
                    additionalCount: request.additionalCount || DEFAULT_BATCH_SIZE,
                    url: request.url,
                    keyword: request.keyword,
                    marketplace: request.marketplace
                }).then((res) => sendResponse({ ok: true, state: res }))
                    .catch((err) => sendResponse({ ok: false, error: err.message }));
                return true;
            }

            if (request.action === 'SRP_COLLECT_RESTART') {
                collectProgressive({
                    reset: true,
                    targetCount: DEFAULT_BATCH_SIZE,
                    url: request.url,
                    keyword: request.keyword,
                    marketplace: request.marketplace
                }).then((res) => sendResponse({ ok: true, state: res }))
                    .catch((err) => sendResponse({ ok: false, error: err.message }));
                return true;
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

            if (request.action === 'SRP_COLLECT_GET_STATE') {
                sendResponse({ ok: true, state: buildProgressPayload() });
                return false;
            }

            return false;
        });
    }

    const api = {
        DEFAULT_BATCH_SIZE,
        MIN_SCROLL_DELAY_MS,
        MAX_SCROLL_DELAY_MS,
        SCROLL_DELAY_MS,
        computePoliteDelay,
        canonicalizeUrl,
        parsePriceRupiah,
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
