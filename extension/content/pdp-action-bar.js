/**
 * extension/content/pdp-action-bar.js
 *
 * In-Page PDP Action Bar (#si-pdp-seller-bar) di dalam Shadow DOM (mode: 'open', NFR-09 & ADR-25).
 * Menyisipkan bilah aksi ringkas bergaya DESIGN.md di dekat judul/harga produk PDP Shopee & Tokopedia:
 * 1. "+ Tambahkan ke Riset Produk" (pilih folder project seperti Jaket Kerja / Hijab Voal atau buat baru)
 * 2. "Audit Deal & Ulasan" (buka Side Panel atau Web Dashboard /assistant)
 * 3. "Bandingkan 4 Marketplace" (picu DeepSearch 4 marketplace via Service Worker)
 *
 * Kepatuhan: UMD-Lite IIFE (ADR-02), 0 inline event handler (MV3 CSP), tombol Sembunyikan satu klik.
 */

(function (root) {
    'use strict';

    if (typeof window !== 'undefined' && typeof module === 'undefined' && window.__SI_PDP_ACTION_BAR_LOADED__) {
        return;
    }
    if (typeof window !== 'undefined' && typeof module === 'undefined') {
        window.__SI_PDP_ACTION_BAR_LOADED__ = true;
    }

    const HOST_ID = 'si-pdp-seller-bar';

    const PDP_BAR_STYLES = `
        :host {
            all: initial;
            display: block;
            margin: 10px 0 12px;
            font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            font-size: 13.5px;
            line-height: 1.45;
            color: #1A1918;
            box-sizing: border-box;
        }
        *, *::before, *::after { box-sizing: border-box; }
        .hidden { display: none !important; }
        button, select, input { font-family: inherit; }
        button, select { cursor: pointer; }
        :focus-visible { outline: 2px solid #D44318; outline-offset: 2px; }

        .bar-card {
            background: #FFFFFF;
            border: 1px solid #E6E6E0;
            border-left: 3px solid #D44318;
            border-radius: 16px;
            padding: 12px 14px;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .bar-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
        }
        .bar-brand {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            font-size: 13px;
            font-weight: 600;
            color: #1A1918;
        }
        .mkt-chip {
            padding: 2px 8px;
            border-radius: 8px;
            font-size: 11px;
            font-weight: 600;
            color: #FFFFFF;
        }
        .mkt-chip.shopee { background: #EE4D2D; }
        .mkt-chip.tokopedia { background: #00AA5B; }
        .mkt-chip.lazada { background: #0F146D; }
        .mkt-chip.blibli { background: #0086CA; }
        .mkt-chip.tiktok_shop { background: #111111; border: 1px solid #FE2C55; }

        .bar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .btn {
            min-height: 36px;
            padding: 6px 13px;
            border-radius: 9999px;
            border: 1px solid #DCDCD4;
            background: #FFFFFF;
            color: #1A1918;
            font-size: 12.5px;
            font-weight: 600;
            transition: background-color 150ms ease;
        }
        .btn:hover { background: #F4F4F2; }
        .btn-primary {
            background: #1A1918;
            color: #FFFFFF;
            border-color: #1A1918;
        }
        .btn-primary:hover { background: #2E2D2B; }
        .btn-vermilion {
            background: #1A1918;
            color: #FFFFFF;
            border-color: #1A1918;
        }
        .btn-vermilion:hover { background: #2E2D2B; }
        .btn-save-review {
            background: #FFF7F5;
            color: #B8320D;
            border-color: #F2C7BA;
        }
        .btn-save-review:hover {
            background: #FDECE7;
            border-color: #D44318;
        }
        .btn-save-review.is-saved {
            background: #EBF7EE;
            color: #166534;
            border-color: #BBE5C8;
        }
        .btn-close {
            min-height: 30px;
            padding: 4px 10px;
            font-size: 11.5px;
            color: #52524C;
        }

        .picker-box {
            background: #F9F9F7;
            border: 1px solid #E6E6E0;
            border-radius: 12px;
            padding: 10px 12px;
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .select, .input {
            min-height: 34px;
            padding: 5px 10px;
            border: 1px solid #DCDCD4;
            border-radius: 10px;
            background: #FFFFFF;
            color: #1A1918;
            font-size: 12.5px;
        }
        .status-msg {
            border-radius: 10px;
            padding: 7px 11px;
            font-size: 12px;
            font-weight: 500;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            background: #EBF7EE;
            color: #166534;
            border: 1px solid #BBE5C8;
        }
        .status-msg.warn {
            background: #FEF3C7;
            color: #92400E;
            border-color: #FDE68A;
        }
        .status-msg.info {
            background: #F9F9F7;
            color: #1A1918;
            border-color: #E6E6E0;
        }
        .status-actions {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
            shrink: 0;
        }
    `;

    const PENDING_HARVEST_KEY = 'si_pending_pdp_harvest_v1';

    const barState = {
        marketplace: 'shopee',
        pageUrl: '',
        hidden: false,
        pickerOpen: false,
        projects: [],
        notice: '',
        noticeType: 'ok',
        lastProjectId: '',
        harvestMode: 'idle',
        harvestCount: 0,
        harvestMessage: '',
        harvestIntent: null,
        autoTriggeredForKey: ''
    };

    let shadowRef = null;

    function getClassifier() {
        return (typeof window !== 'undefined' && window.PdpUrlClassifier) || root.PdpUrlClassifier || null;
    }

    function getProjectStore() {
        return (typeof window !== 'undefined' && window.SellerProjectStore) || root.SellerProjectStore || null;
    }

    function parseHarvestHashParams(rawHash) {
        const h = String(rawHash || '').replace(/^#/, '').trim();
        if (!h || !h.includes('si_harvest_review=1')) return null;
        try {
            const params = new URLSearchParams(h);
            if (params.get('si_harvest_review') !== '1') return null;
            return {
                projectId: params.get('projectId') || '',
                productId: params.get('productId') || '',
                dashboardOrigin: params.get('dashboardOrigin') || '',
                fromHash: true
            };
        } catch (_) {
            return null;
        }
    }

    function resolveCanonicalKey(pageUrl, marketplace) {
        const pStore = getProjectStore();
        if (pStore && typeof pStore.extractCanonicalProductKey === 'function') {
            return pStore.extractCanonicalProductKey(pageUrl, marketplace);
        }
        const clean = String(pageUrl || '').trim().split('?')[0].split('#')[0].replace(/\/+$/, '');
        if (/shopee\.co\.id/i.test(clean)) {
            const dm = clean.match(/-i\.(\d+)\.(\d+)(?:$|[/?#])/i);
            if (dm) return `shopee:${dm[1]}.${dm[2]}`;
            const pm = clean.match(/\/product\/(\d+)\/(\d+)(?:$|[/?#])/i);
            if (pm) return `shopee:${pm[1]}.${pm[2]}`;
        }
        return `${String(marketplace || 'shopee').toLowerCase()}:${clean.toLowerCase()}`;
    }

    function resolveAdapterInstance(marketplace) {
        if (typeof window === 'undefined') return null;
        const mkt = String(marketplace || 'shopee').toLowerCase();
        let AdapterClass = null;
        if (mkt === 'tokopedia' || mkt === 'tiktok_shop') AdapterClass = window.TokopediaAdapter;
        else if (mkt === 'lazada') AdapterClass = window.LazadaAdapter;
        else if (mkt === 'blibli') AdapterClass = window.BlibliAdapter;
        else AdapterClass = window.ShopeeAdapter;
        return typeof AdapterClass === 'function' ? new AdapterClass() : null;
    }

    function detectLoginOrCaptchaInPage(doc, adapter) {
        const href = typeof location !== 'undefined' ? String(location.href || '') : '';
        if (/\/buyer\/login|\/account\/login|\/login(?:[/?#]|$)/i.test(href)) {
            return { blocked: true, reasonCode: 'LOGIN_REQUIRED' };
        }
        try {
            if (adapter && typeof adapter.checkBlocked === 'function' && adapter.checkBlocked()) {
                return { blocked: true, reasonCode: 'BLOCKED' };
            }
        } catch (_) { }
        const blockedSelectors = [
            '.shopee-captcha',
            '.geetest_holder',
            '[class*="verify-wrap"]',
            'form[action*="login"]',
            '[data-testid="challenge-container"]',
            '[id*="captcha-verify"]',
            '[class*="secsdk-captcha"]',
            'iframe[src*="captcha"]',
            'iframe[src*="turnstile"]'
        ];
        for (const sel of blockedSelectors) {
            try {
                if (doc && doc.querySelector(sel)) {
                    return { blocked: true, reasonCode: 'BLOCKED' };
                }
            } catch (_) { }
        }
        return { blocked: false, reasonCode: null };
    }

    async function progressiveDeepScrollToReviews(doc, adapter, maxMs = 4500) {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const reviewContainerSelectors = [
            '.product-rating-overview__filters',
            '.shopee-product-comment-list',
            '[data-testid="pdpFlexWrapperReview"]',
            '[data-testid="reviewCard"]',
            '.mod-reviews',
            '.review-item',
            '.product-ratings__list'
        ];
        const reviewItemSelectors = [
            '[data-cmtid]',
            '.shopee-product-rating',
            '.product-rating-overview__filter',
            '[data-testid="lblItemUlasan"]',
            '[data-testid="reviewCard"]',
            '.mod-reviews .item',
            '.review-item'
        ];

        const hasHydrated = () => {
            for (const sel of reviewItemSelectors) {
                try {
                    if (doc && doc.querySelector(sel)) return true;
                } catch (_) { }
            }
            return false;
        };

        const findContainer = () => {
            for (const sel of reviewContainerSelectors) {
                try {
                    const el = doc && doc.querySelector(sel);
                    if (el) return el;
                } catch (_) { }
            }
            return null;
        };

        const start = Date.now();
        while (Date.now() - start < maxMs) {
            const blk = detectLoginOrCaptchaInPage(doc, adapter);
            if (blk.blocked) return blk;

            const container = findContainer();
            if (container && typeof container.scrollIntoView === 'function') {
                try { container.scrollIntoView({ behavior: 'instant', block: 'center' }); } catch (_) { }
            } else if (typeof window !== 'undefined' && typeof window.scrollBy === 'function') {
                try { window.scrollBy({ top: 450, behavior: 'instant' }); } catch (_) { }
            }
            if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
                try {
                    window.dispatchEvent(new Event('scroll'));
                    window.dispatchEvent(new Event('resize'));
                } catch (_) { }
            }

            if (hasHydrated()) {
                await wait(250);
                break;
            }
            await wait(350);
        }

        return detectLoginOrCaptchaInPage(doc, adapter);
    }

    async function detectPendingHarvestIntent(pageUrl, marketplace) {
        const hashIntent = parseHarvestHashParams(typeof location !== 'undefined' ? location.hash : '');
        const currentKey = resolveCanonicalKey(pageUrl, marketplace);
        let storedIntent = null;

        if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
            try {
                const res = await chrome.storage.local.get([PENDING_HARVEST_KEY]);
                const cand = res?.[PENDING_HARVEST_KEY];
                if (cand && typeof cand === 'object') {
                    const expMs = Date.parse(cand.expiresAt || '');
                    const notExpired = !Number.isFinite(expMs) || Date.now() <= expMs;
                    const keyMatches = Boolean(cand.canonicalKey && currentKey && cand.canonicalKey === currentKey);
                    if (notExpired && (keyMatches || hashIntent)) {
                        storedIntent = cand;
                    }
                }
            } catch (_) { }
        }

        if (hashIntent) {
            return {
                projectId: hashIntent.projectId || storedIntent?.projectId || '',
                productId: hashIntent.productId || storedIntent?.productId || '',
                dashboardOrigin: hashIntent.dashboardOrigin || storedIntent?.dashboardOrigin || '',
                canonicalKey: currentKey,
                fromHash: true
            };
        }

        if (storedIntent && storedIntent.status !== 'done') {
            return {
                projectId: storedIntent.projectId || '',
                productId: storedIntent.productId || '',
                dashboardOrigin: storedIntent.dashboardOrigin || '',
                canonicalKey: storedIntent.canonicalKey || currentKey,
                fromHash: false
            };
        }

        return null;
    }

    async function runDirectPdpReviewHarvest(explicitIntent = null) {
        const pageUrl = barState.pageUrl || (typeof location !== 'undefined' ? location.href : '');
        const mkt = String(barState.marketplace || 'shopee').toLowerCase();
        const canonicalKey = resolveCanonicalKey(pageUrl, mkt);

        // Single-flight lock lintas skrip (PDP Action Bar + marketplace-detector EXTRACT_REVIEWS)
        // mencegah tabrakan klik filter bintang Shopee ketika Audit Deal & Simpan Ulasan berjalan paralel
        if (typeof window !== 'undefined' && window.__SI_PDP_REVIEW_HARVEST_PROMISE__) {
            try {
                const inflight = await window.__SI_PDP_REVIEW_HARVEST_PROMISE__;
                if (inflight && inflight.canonicalKey === canonicalKey && inflight.count > 0) {
                    return inflight;
                }
            } catch (_) { }
        }

        const intent = {
            projectId: explicitIntent?.projectId || barState.harvestIntent?.projectId || barState.lastProjectId || '',
            productId: explicitIntent?.productId || barState.harvestIntent?.productId || pageUrl.split('?')[0].split('#')[0],
            dashboardOrigin: explicitIntent?.dashboardOrigin || barState.harvestIntent?.dashboardOrigin || '',
            canonicalKey,
            triggerSource: explicitIntent?.triggerSource || 'save-button'
        };
        barState.harvestIntent = intent;
        barState.harvestMode = 'harvesting';
        barState.harvestMessage = intent.triggerSource === 'audit-deal'
            ? 'Audit Deal dibuka · Mengambil & menyimpan ulasan produk ke Dashboard...'
            : 'Menggulir ke bagian ulasan & menyimpan ke Dashboard...';
        render();

        const executeHarvest = async () => {
            if (typeof chrome !== 'undefined' && chrome.storage?.local?.get && chrome.storage?.local?.set) {
                try {
                    const cur = await chrome.storage.local.get([PENDING_HARVEST_KEY]);
                    if (cur?.[PENDING_HARVEST_KEY]) {
                        await chrome.storage.local.set({
                            [PENDING_HARVEST_KEY]: { ...cur[PENDING_HARVEST_KEY], status: 'harvesting' }
                        });
                    }
                } catch (_) { }
            }

            const adapter = resolveAdapterInstance(mkt);
            const scrollCheck = await progressiveDeepScrollToReviews(document, adapter, 4500);
            if (scrollCheck.blocked) {
                barState.harvestMode = scrollCheck.reasonCode === 'LOGIN_REQUIRED' ? 'needs_login' : 'blocked';
                barState.harvestMessage =
                    'Silakan login / selesaikan verifikasi di halaman ini, lalu klik tombol Panen Ulasan Sekarang.';
                if (typeof chrome !== 'undefined' && chrome.storage?.local?.get && chrome.storage?.local?.set) {
                    try {
                        const cur = await chrome.storage.local.get([PENDING_HARVEST_KEY]);
                        if (cur?.[PENDING_HARVEST_KEY]) {
                            await chrome.storage.local.set({
                                [PENDING_HARVEST_KEY]: { ...cur[PENDING_HARVEST_KEY], status: barState.harvestMode }
                            });
                        }
                    } catch (_) { }
                }
                render();
                return { ok: false, blocked: true, count: 0, reviews: [], canonicalKey };
            }

            let rawReviews = [];
            try {
                if (adapter) {
                    if (mkt === 'shopee' && typeof adapter.harvestMultiStarReviews === 'function') {
                        const res = await adapter.harvestMultiStarReviews({
                            multiStar: true,
                            totalBudgetMs: 4500,
                            waitTimeoutMs: 900,
                            maxReviews: 30
                        });
                        if (res?.meta?.blocked) {
                            barState.harvestMode = 'blocked';
                            barState.harvestMessage =
                                'Silakan login / selesaikan verifikasi di halaman ini, lalu klik tombol Panen Ulasan Sekarang.';
                            render();
                            return { ok: false, blocked: true, count: 0, reviews: [], canonicalKey };
                        }
                        rawReviews = Array.isArray(res?.reviews) ? res.reviews : [];
                    } else if (typeof adapter.extractReviews === 'function') {
                        const revs = await Promise.resolve(adapter.extractReviews({ multiStar: true }));
                        rawReviews = Array.isArray(revs) ? revs : [];
                    }
                }
            } catch (_) {
                rawReviews = [];
            }

            const classified = normalizeExtractedReviews(rawReviews);
            const allRevs = classified.reviews;

            // Bersihkan hash fragment agar reload manual tidak memicu ulang panen otomatis
            if (typeof window !== 'undefined' && window.location?.hash?.includes('si_harvest_review=1') && window.history?.replaceState) {
                try {
                    window.history.replaceState(null, '', window.location.pathname + window.location.search);
                } catch (_) { }
            }

            if (allRevs.length === 0) {
                barState.harvestMode = 'empty';
                barState.harvestCount = 0;
                barState.harvestMessage =
                    'Belum terbaca komentar ulasan di halaman ini. Pastikan halaman sudah login/termuat lalu gulir ke bagian ulasan dan klik Simpan Ulasan.';
                render();
                return { ok: false, blocked: false, count: 0, reviews: [], canonicalKey };
            }

            const dist = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
            for (const rv of allRevs) {
                const k = String(Math.min(5, Math.max(1, Math.round(Number(rv.rating || 5)))));
                dist[k] = (dist[k] || 0) + 1;
            }

            const titleEl = document.querySelector('[data-e2e="pdp-product-title"], [data-testid="lblPDPDetailProductName"], .pdp-mod-product-badge-title-v2, #module_product_title_1 h1, .product-info__product-name, div.page-product h1, h1');
            const productTitle = String(titleEl?.textContent || document.title || 'Produk Marketplace').trim().slice(0, 200);
            const ogImg = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || null;
            const cleanPageUrl = pageUrl.split('#')[0];

            const pStore = getProjectStore();
            if (pStore && typeof pStore.attachHarvestedReviewsToProject === 'function') {
                try {
                    await pStore.attachHarvestedReviewsToProject({
                        projectId: intent.projectId || '',
                        productId: intent.productId || '',
                        url: cleanPageUrl,
                        title: productTitle,
                        marketplace: mkt,
                        lowStarReviews: classified.lowStarReviews,
                        positiveReviews: classified.positiveReviews,
                        ratingDistribution: dist
                    });
                } catch (_) { }
            }

            let syncRes = null;
            if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                try {
                    syncRes = await new Promise((resolve) => {
                        chrome.runtime.sendMessage(
                            {
                                action: 'SYNC_HARVESTED_PDP_REVIEWS',
                                projectId: intent.projectId || '',
                                productId: intent.productId || '',
                                canonicalKey,
                                url: cleanPageUrl,
                                title: productTitle,
                                marketplace: mkt,
                                imageUrl: ogImg,
                                reviews: allRevs,
                                lowStarReviews: classified.lowStarReviews,
                                positiveReviews: classified.positiveReviews,
                                ratingDistribution: dist
                            },
                            (r) => resolve(r || null)
                        );
                    });
                } catch (_) { }
            }

            if (typeof window !== 'undefined') {
                window.__SI_PDP_REVIEW_HARVEST_CACHE__ = {
                    canonicalKey,
                    url: cleanPageUrl,
                    reviews: allRevs,
                    capturedAt: Date.now()
                };
            }

            const cloudTag = syncRes?.reviewCloudSynced ? 'Dashboard & Cloud' : 'Dashboard (Lokal)';
            const matchedInfo = Number(syncRes?.matchedProjects) > 0
                ? ` · ${syncRes.matchedProjects} folder Riset Produk terbarui`
                : '';

            barState.harvestMode = 'done';
            barState.harvestCount = allRevs.length;
            barState.harvestMessage = `✓ ${allRevs.length} ulasan tersimpan ke ${cloudTag}${matchedInfo}`;
            render();
            return {
                ok: true,
                blocked: false,
                count: allRevs.length,
                reviews: allRevs,
                canonicalKey,
                cloudSynced: Boolean(syncRes?.reviewCloudSynced)
            };
        };

        const runPromise = executeHarvest();
        if (typeof window !== 'undefined') {
            window.__SI_PDP_REVIEW_HARVEST_PROMISE__ = runPromise;
        }
        try {
            return await runPromise;
        } finally {
            if (typeof window !== 'undefined' && window.__SI_PDP_REVIEW_HARVEST_PROMISE__ === runPromise) {
                window.__SI_PDP_REVIEW_HARVEST_PROMISE__ = null;
            }
        }
    }

    function escapeHtml(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function findPdpAnchor(doc, marketplace) {
        if (!doc || typeof doc.querySelector !== 'function') return null;
        const mkt = String(marketplace || 'shopee').toLowerCase();
        let selectors = [
            'div.page-product h1',
            'section.product-briefing h1',
            '[data-testid="product-title"]',
            'main h1',
            'h1'
        ];
        if (mkt === 'tokopedia') {
            selectors = [
                '[data-testid="lblPDPDetailProductPrice"]',
                '[data-testid="lblPDPDetailProductName"]',
                'h1'
            ];
        } else if (mkt === 'lazada') {
            selectors = [
                '#module_product_price_v2',
                '#module_product_title_1',
                '.pdp-mod-product-badge-title-v2',
                '.pdp-product-title',
                'h1'
            ];
        } else if (mkt === 'blibli') {
            selectors = [
                '.product-info__product-name',
                '[data-testid="productInfo"]',
                '.pdp__info',
                '.product-info',
                'h1'
            ];
        } else if (mkt === 'tiktok_shop') {
            selectors = [
                '[data-e2e="pdp-product-title"]',
                '[data-testid="lblPDPDetailProductName"]',
                'h1'
            ];
        }

        for (const sel of selectors) {
            try {
                const el = doc.querySelector(sel);
                if (el && el.parentElement) {
                    return { mode: 'after', el: el.parentElement };
                }
            } catch (_) { }
        }
        return doc.body ? { mode: 'prepend', el: doc.body } : null;
    }

    function normalizeExtractedReviews(rawReviews) {
        const list = Array.isArray(rawReviews) ? rawReviews : [];
        const normalizedAll = [];
        const lowStarReviews = [];
        const positiveReviews = [];
        for (let i = 0; i < list.length; i++) {
            const r = list[i];
            if (!r) continue;
            const ratingNum = Number(r.rating ?? r.starRating ?? 0);
            const cleanText = String(r.comment || r.text || '').replace(/\s+/g, ' ').trim();
            if (!cleanText) continue;
            const item = {
                id: r.id || r.cmtId || `pdp_rev_${i + 1}`,
                rating: Number.isFinite(ratingNum) && ratingNum > 0 ? Math.min(5, Math.max(1, Math.round(ratingNum))) : 5,
                starRating: Number.isFinite(ratingNum) && ratingNum > 0 ? Math.min(5, Math.max(1, Math.round(ratingNum))) : 5,
                text: cleanText,
                comment: cleanText,
                variant: r.variant || r.variantName || null,
                author: r.author || r.username || 'Pembeli',
                createdAt: r.createdAt || r.date || null,
                date: r.date || r.createdAt || null
            };
            normalizedAll.push(item);
            if (item.rating > 0 && item.rating <= 2) {
                lowStarReviews.push(item);
            } else if (item.rating >= 4) {
                positiveReviews.push(item);
            }
        }
        return { reviews: normalizedAll, lowStarReviews, positiveReviews };
    }

    async function extractProductForAction(doc, pageUrl, marketplace) {
        const mkt = String(marketplace || 'shopee').toLowerCase();
        try {
            let AdapterClass = null;
            if (typeof window !== 'undefined') {
                if (mkt === 'tokopedia' || mkt === 'tiktok_shop') AdapterClass = window.TokopediaAdapter;
                else if (mkt === 'lazada') AdapterClass = window.LazadaAdapter;
                else if (mkt === 'blibli') AdapterClass = window.BlibliAdapter;
                else AdapterClass = window.ShopeeAdapter;
            }
            if (typeof AdapterClass === 'function') {
                const adapter = new AdapterClass();
                const prod = await Promise.resolve(adapter.extractProduct());
                if (prod && prod.title && prod.price) {
                    const rawReviews = typeof adapter.extractReviews === 'function'
                        ? await Promise.resolve(adapter.extractReviews({ multiStar: true })).catch(() => [])
                        : [];
                    const classified = normalizeExtractedReviews(rawReviews);
                    return {
                        ...prod,
                        marketplace: mkt,
                        reviews: classified.reviews,
                        lowStarReviews: classified.lowStarReviews,
                        positiveReviews: classified.positiveReviews
                    };
                }
            }
        } catch (_) { }

        const titleEl = doc.querySelector('[data-e2e="pdp-product-title"], [data-testid="lblPDPDetailProductName"], .pdp-mod-product-badge-title-v2, #module_product_title_1 h1, .product-info__product-name, div.page-product h1, h1');
        const title = (titleEl?.textContent || doc.title || 'Produk').trim();
        const priceEl = doc.querySelector('[data-e2e="pdp-product-price"], [data-testid="lblPDPDetailProductPrice"], #module_product_price_v2, .pdp-product-price, .product-info__price');
        const rawPriceText = (priceEl?.textContent || doc.body?.innerText || '').slice(0, 600);
        const rpMatch = rawPriceText.match(/Rp\.?\s*([0-9]{1,3}(?:\.[0-9]{3})+|[0-9]{4,9})/i);
        const price = rpMatch?.[1] ? parseInt(rpMatch[1].replace(/\./g, ''), 10) : 100000;
        const ogImg = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || null;
        return {
            source: mkt,
            marketplace: mkt,
            url: pageUrl,
            title,
            price: Number.isFinite(price) && price >= 100 ? price : 100000,
            imageUrl: ogImg,
            reviews: [],
            lowStarReviews: [],
            positiveReviews: []
        };
    }

    async function loadProjects() {
        const pStore = getProjectStore();
        if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
            try {
                const cloudRes = await new Promise((resolve) => {
                    chrome.runtime.sendMessage({ action: 'CLOUD_PULL_SELLER_PROJECTS' }, (r) => resolve(r));
                });
                if (cloudRes && Array.isArray(cloudRes.projects) && cloudRes.projects.length > 0) {
                    barState.projects = cloudRes.projects;
                    return;
                }
            } catch (_) { }
        }
        if (pStore && typeof pStore.listProjects === 'function') {
            try {
                const res = await pStore.listProjects();
                barState.projects = Array.isArray(res?.projects) ? res.projects : [];
                return;
            } catch (_) { }
        }
        if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
            try {
                const res = await new Promise((resolve) => {
                    chrome.runtime.sendMessage({ action: 'GET_SELLER_PROJECTS' }, (r) => resolve(r));
                });
                if (res && Array.isArray(res.projects)) {
                    barState.projects = res.projects;
                }
            } catch (_) { }
        }
    }

    async function saveCurrentProduct(projectId, projectName) {
        const prod = await extractProductForAction(document, barState.pageUrl || location.href, barState.marketplace);
        const emitReviewIntel = async () => {
            if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                try {
                    const cleanUrl = String(prod.url || barState.pageUrl || '')
                        .trim()
                        .split('?')[0]
                        .split('#')[0]
                        .replace(/\/+$/, '')
                        .toLowerCase();
                    const mktLow = String(prod.marketplace || barState.marketplace || 'shopee').toLowerCase();
                    let allRevs = Array.isArray(prod.reviews) ? prod.reviews : [];
                    let cachedSummary = null;
                    if (allRevs.length === 0 && chrome.storage?.local?.get) {
                        try {
                            const cached = await chrome.storage.local.get(['si_latest_pdp_audit_v1']);
                            const audit = cached?.si_latest_pdp_audit_v1;
                            const auditCleanUrl = String(audit?.product?.url || '')
                                .trim()
                                .split('?')[0]
                                .split('#')[0]
                                .replace(/\/+$/, '')
                                .toLowerCase();
                            if (audit && auditCleanUrl && auditCleanUrl === cleanUrl) {
                                const cachedRevs = audit.product?.reviews || audit.reviewSummary?.rawReviews || [];
                                allRevs = normalizeExtractedReviews(cachedRevs).reviews;
                                cachedSummary = audit.reviewSummary || null;
                            }
                        } catch (_) { }
                    }
                    if (allRevs.length === 0 && !cachedSummary) return;
                    const dist = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
                    for (const rv of allRevs) {
                        const k = String(Math.min(5, Math.max(1, Math.round(Number(rv.rating || 5)))));
                        dist[k] = (dist[k] || 0) + 1;
                    }
                    chrome.runtime.sendMessage({
                        action: 'UPSERT_REVIEW_INTELLIGENCE',
                        record: {
                            entityType: 'product',
                            entityKey: `product:${mktLow}:${cleanUrl || String(prod.title || '').toLowerCase()}`,
                            entityTitle: prod.title || 'Produk',
                            marketplace: mktLow,
                            sourceUrl: prod.url || barState.pageUrl || null,
                            imageUrl: prod.imageUrl || null,
                            storedImageUrl: prod.storedImageUrl || null,
                            reviews: allRevs,
                            ratingDistribution: dist,
                            totalReviewsCaptured: allRevs.length,
                            aiSummary: cachedSummary ? {
                                executiveSummary: cachedSummary.summary || '',
                                topComplaints: Array.isArray(cachedSummary.cons)
                                    ? cachedSummary.cons.map((c) => (typeof c === 'string' ? c : (c?.text || ''))).filter(Boolean)
                                    : [],
                                topPraises: Array.isArray(cachedSummary.pros)
                                    ? cachedSummary.pros.map((p) => (typeof p === 'string' ? p : (p?.text || ''))).filter(Boolean)
                                    : [],
                                fiveUsp: []
                            } : undefined,
                            updatedAt: new Date().toISOString()
                        }
                    }, () => {});
                } catch (_) { }
            }
        };
        const pStore = getProjectStore();
        if (pStore && typeof pStore.addProductToProject === 'function') {
            try {
                const res = await pStore.addProductToProject(projectId, prod, { projectName });
                if (res?.project) {
                    barState.projects = res.projects || barState.projects;
                    barState.lastProjectId = res.project.id;
                    barState.notice = `Produk ditambahkan ke folder "${res.project.name}".`;
                    barState.noticeType = 'ok';
                    emitReviewIntel();
                    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                        try {
                            chrome.runtime.sendMessage({ action: 'CLOUD_UPSERT_SELLER_PROJECT', project: res.project });
                        } catch (_) { }
                    }
                    return true;
                }
            } catch (_) { }
        }
        if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
            emitReviewIntel();
            try {
                const res = await new Promise((resolve) => {
                    chrome.runtime.sendMessage({
                        action: 'SAVE_PRODUCT_TO_PROJECT',
                        projectId,
                        projectName,
                        product: prod
                    }, (r) => resolve(r));
                });
                if (res?.success) {
                    barState.projects = Array.isArray(res.projects) ? res.projects : barState.projects;
                    barState.lastProjectId = res.project?.id || '';
                    barState.notice = `Produk ditambahkan ke folder "${res.project?.name || 'Riset Utama'}".`;
                    barState.noticeType = 'ok';
                    return true;
                }
            } catch (_) { }
        }
        barState.notice = 'Gagal menyimpan produk ke Riset Produk.';
        barState.noticeType = 'warn';
        return false;
    }

    function render() {
        if (!shadowRef) return;
        const host = shadowRef.host;
        if (barState.hidden) {
            if (host) host.style.display = 'none';
            return;
        }
        if (host) host.style.display = 'block';

        const mktLabelMap = { shopee: 'Shopee', tokopedia: 'Tokopedia', lazada: 'Lazada', blibli: 'Blibli', tiktok_shop: 'TikTok Shop' };
        const mktName = mktLabelMap[barState.marketplace] || 'Shopee';
        const pickerHtml = barState.pickerOpen
            ? `<div class="picker-box" role="region" aria-label="Pilih Folder Riset Produk">
                <select class="select" id="siPdpProjectSelect" aria-label="Pilih folder project">
                    ${(barState.projects || []).map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${(p.products || []).length})</option>`).join('')}
                    <option value="__new__">+ Buat Project Baru</option>
                </select>
                <input type="text" class="input" id="siPdpNewProject" placeholder="Nama folder (misal: Jaket Kerja)" />
                <button type="button" class="btn btn-vermilion" data-action="confirm-add-project">Simpan</button>
                <button type="button" class="btn" data-action="cancel-add-project">Batal</button>
               </div>`
            : '';

        const noticeHtml = barState.notice
            ? `<div class="status-msg ${barState.noticeType === 'warn' ? 'warn' : ''}" role="status">
                <span>${escapeHtml(barState.notice)}</span>
                <button type="button" class="btn btn-close" data-action="open-riset-produk">Buka Riset Produk</button>
               </div>`
            : '';

        const harvestBannerHtml = barState.harvestMode !== 'idle' && barState.harvestMessage
            ? `<div class="status-msg ${
                barState.harvestMode === 'done'
                    ? ''
                    : (barState.harvestMode === 'harvesting' ? 'info' : 'warn')
            }" role="status" aria-live="polite">
                <span>${escapeHtml(barState.harvestMessage)}</span>
                <span class="status-actions">
                    ${barState.harvestMode === 'done'
                        ? `<button type="button" class="btn btn-primary" data-action="return-riset-produk">← Kembali ke Riset Produk</button>
                           <button type="button" class="btn btn-close" data-action="save-reviews-to-dashboard">Simpan Ulang</button>`
                        : (barState.harvestMode !== 'harvesting'
                            ? `<button type="button" class="btn btn-primary" data-action="save-reviews-to-dashboard">Simpan Ulasan</button>`
                            : '')}
                </span>
               </div>`
            : '';

        const saveReviewBtnLabel = barState.harvestMode === 'harvesting'
            ? 'Menyimpan Ulasan...'
            : (barState.harvestMode === 'done' && barState.harvestCount > 0
                ? `✓ Ulasan Tersimpan (${barState.harvestCount})`
                : 'Simpan Ulasan');
        const saveReviewBtnClass = barState.harvestMode === 'done' && barState.harvestCount > 0
            ? 'btn btn-save-review is-saved'
            : 'btn btn-save-review';

        shadowRef.innerHTML = `
            <style>${PDP_BAR_STYLES}</style>
            <section class="bar-card" aria-label="Shopping Intelligence Halaman Produk">
                <div class="bar-top">
                    <div class="bar-brand">
                        <span class="mkt-chip ${escapeHtml(barState.marketplace)}">${escapeHtml(mktName)}</span>
                        <span>Shopping Intelligence</span>
                    </div>
                    <div class="bar-actions">
                        <button type="button" class="btn btn-primary" data-action="open-add-project">+ Tambahkan ke Riset Produk</button>
                        <button type="button" class="btn" data-action="audit-deal">Audit Deal &amp; Ulasan</button>
                        <button type="button" class="${saveReviewBtnClass}" data-action="save-reviews-to-dashboard" ${barState.harvestMode === 'harvesting' ? 'disabled' : ''}>${escapeHtml(saveReviewBtnLabel)}</button>
                        <button type="button" class="btn" data-action="compare-4mp">Bandingkan 4 Marketplace</button>
                        <button type="button" class="btn btn-close" data-action="hide-bar" aria-label="Sembunyikan bilah produk">Sembunyikan</button>
                    </div>
                </div>
                ${pickerHtml}
                ${harvestBannerHtml}
                ${noticeHtml}
            </section>
        `;
    }

    function bindEvents(shadow) {
        shadow.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-action');

            if (action === 'hide-bar') {
                barState.hidden = true;
                render();
                return;
            }
            if (action === 'open-add-project') {
                await loadProjects();
                barState.pickerOpen = !barState.pickerOpen;
                render();
                return;
            }
            if (action === 'cancel-add-project') {
                barState.pickerOpen = false;
                render();
                return;
            }
            if (action === 'confirm-add-project') {
                const sel = shadow.getElementById('siPdpProjectSelect');
                const inp = shadow.getElementById('siPdpNewProject');
                const typed = inp ? inp.value.trim() : '';
                const selVal = sel ? sel.value : '';
                const projectId = typed ? '__new__' : selVal;
                const projectName = typed || (selVal === '__new__' ? 'Riset Utama' : '');
                await saveCurrentProduct(projectId, projectName);
                barState.pickerOpen = false;
                render();
                return;
            }
            if (action === 'save-reviews-to-dashboard' || action === 'harvest-reviews-now') {
                await runDirectPdpReviewHarvest({ ...(barState.harvestIntent || {}), triggerSource: 'save-button' });
                return;
            }
            if (action === 'return-riset-produk') {
                chrome.runtime?.sendMessage?.({
                    action: 'FOCUS_OR_OPEN_DASHBOARD_RISET_PRODUK',
                    projectId: barState.harvestIntent?.projectId || barState.lastProjectId || '',
                    dashboardOrigin: barState.harvestIntent?.dashboardOrigin || ''
                });
                return;
            }
            if (action === 'open-riset-produk') {
                chrome.runtime?.sendMessage?.({
                    action: 'OPEN_DASHBOARD_WITH_SESSION',
                    target: 'riset-produk',
                    projectId: barState.lastProjectId || ''
                });
                return;
            }
            if (action === 'audit-deal') {
                chrome.runtime?.sendMessage?.({ action: 'OPEN_SIDE_PANEL' }, (res) => {
                    if (!res?.ok) {
                        chrome.runtime?.sendMessage?.({ action: 'OPEN_DASHBOARD_WITH_SESSION', target: 'assistant' });
                    }
                });
                // Auto-save ulasan halaman PDP secara paralel agar langsung tersimpan ke Dashboard
                // meskipun Side Panel ditutup lebih cepat sebelum DeepSearch 30 detik selesai
                void runDirectPdpReviewHarvest({ ...(barState.harvestIntent || {}), triggerSource: 'audit-deal' });
                return;
            }
            if (action === 'compare-4mp') {
                const prod = await extractProductForAction(document, barState.pageUrl || location.href, barState.marketplace);
                chrome.runtime?.sendMessage?.({
                    action: 'TRIGGER_PDP_DEEP_COMPARE',
                    mode: 'deep-compare',
                    product: prod
                });
                barState.notice = 'Memicu pencarian pembanding 4 marketplace...';
                barState.noticeType = 'ok';
                render();
            }
        });
    }

    function mountPdpActionBar(options = {}) {
        const doc = options.doc || (typeof document !== 'undefined' ? document : null);
        const pageUrl = options.url || (typeof location !== 'undefined' ? location.href : '');
        const classifier = getClassifier();
        const info = options.pageInfo || (classifier?.classifyPageType ? classifier.classifyPageType(pageUrl) : null);
        if (!doc || !doc.body || !info || info.pageType !== 'PDP') return false;
        if (!['shopee', 'tokopedia', 'lazada', 'blibli', 'tiktok_shop'].includes(info.marketplace)) return false;

        barState.marketplace = info.marketplace;
        barState.pageUrl = pageUrl;
        barState.hidden = false;

        let host = doc.getElementById(HOST_ID);
        if (!host) {
            host = doc.createElement('div');
            host.id = HOST_ID;
            const anchor = findPdpAnchor(doc, barState.marketplace);
            if (anchor && anchor.mode === 'after' && anchor.el.parentElement) {
                anchor.el.insertAdjacentElement('afterend', host);
            } else {
                doc.body.prepend(host);
            }
            shadowRef = host.attachShadow({ mode: 'open' });
            bindEvents(shadowRef);
        } else if (!shadowRef && host.shadowRoot) {
            shadowRef = host.shadowRoot;
        }
        render();
        const triggerKey = resolveCanonicalKey(pageUrl, barState.marketplace);
        if (barState.autoTriggeredForKey !== triggerKey) {
            void detectPendingHarvestIntent(pageUrl, barState.marketplace).then((intent) => {
                if (intent && barState.autoTriggeredForKey !== triggerKey) {
                    barState.autoTriggeredForKey = triggerKey;
                    void runDirectPdpReviewHarvest(intent);
                }
            });
        }
        return true;
    }

    if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof module === 'undefined') {
        const tryMount = () => {
            const cls = getClassifier();
            const info = cls?.classifyPageType ? cls.classifyPageType(location.href) : null;
            if (info && info.pageType === 'PDP') {
                mountPdpActionBar({ url: location.href, pageInfo: info });
            }
        };
        setTimeout(tryMount, 800);

        if (typeof MutationObserver === 'function' && document.body) {
            let lastHref = location.href;
            let timer = null;
            const obs = new MutationObserver(() => {
                if (timer) clearTimeout(timer);
                timer = setTimeout(() => {
                    const changed = location.href !== lastHref;
                    lastHref = location.href;
                    const cls = getClassifier();
                    const info = cls?.classifyPageType ? cls.classifyPageType(location.href) : null;
                    if (info && info.pageType === 'PDP') {
                        if (changed || !document.getElementById(HOST_ID)) {
                            mountPdpActionBar({ url: location.href, pageInfo: info });
                        }
                    } else if (changed) {
                        document.getElementById(HOST_ID)?.remove();
                        shadowRef = null;
                    }
                }, 350);
            });
            obs.observe(document.body, { childList: true, subtree: true });
        }
    }

    const api = {
        HOST_ID,
        findPdpAnchor,
        extractProductForAction,
        parseHarvestHashParams,
        detectPendingHarvestIntent,
        runDirectPdpReviewHarvest,
        mountPdpActionBar
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    root.PdpActionBar = api;
    if (typeof window !== 'undefined') {
        window.PdpActionBar = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
