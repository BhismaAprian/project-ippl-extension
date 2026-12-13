(() => {
    if (window.__SI_MARKETPLACE_DETECTOR_LOADED__) {
        console.log('[Shopping Intelligence] marketplace-detector sudah aktif di halaman ini.');
        return;
    }
    window.__SI_MARKETPLACE_DETECTOR_LOADED__ = true;

    // Inisialisasi adapter marketplace terdaftar
    const ADAPTERS = [
        window.ShopeeAdapter ? new window.ShopeeAdapter() : null,
        window.TokopediaAdapter ? new window.TokopediaAdapter() : null,
        window.LazadaAdapter ? new window.LazadaAdapter() : null,
        window.BlibliAdapter ? new window.BlibliAdapter() : null
    ].filter(Boolean);

function detectSrpFallback(currentUrl) {
    if (window.PdpUrlClassifier && typeof window.PdpUrlClassifier.classifyPageType === 'function') {
        return window.PdpUrlClassifier.classifyPageType(currentUrl);
    }
    try {
        const u = new URL(currentUrl);
        const h = u.hostname.toLowerCase();
        const p = u.pathname.toLowerCase();
        if (h.includes('shopee.co.id') && p.startsWith('/search')) {
            return { pageType: 'SRP', marketplace: 'shopee', keyword: (u.searchParams.get('keyword') || u.searchParams.get('q') || '').trim() };
        }
        if (h.includes('tokopedia.com') && (p.startsWith('/search') || p.startsWith('/find/'))) {
            return { pageType: 'SRP', marketplace: 'tokopedia', keyword: (u.searchParams.get('q') || '').trim() };
        }
        if (h.includes('lazada.co.id') && p.startsWith('/catalog')) {
            return { pageType: 'SRP', marketplace: 'lazada', keyword: (u.searchParams.get('q') || '').trim() };
        }
        if (h.includes('blibli.com') && p.startsWith('/cari/')) {
            return { pageType: 'SRP', marketplace: 'blibli', keyword: decodeURIComponent(p.replace('/cari/', '').split('/')[0] || '').replace(/[-_+]+/g, ' ').trim() };
        }
    } catch (_) { }
    return { pageType: 'OTHER', marketplace: null, keyword: '' };
}

function detectCurrentPage() {
    const currentUrl = window.location.href;
    const srpCheck = detectSrpFallback(currentUrl);
    const adapter = ADAPTERS.find(a => a.matchesUrl(currentUrl));

    if (!adapter) {
        if (srpCheck.pageType === 'SRP') {
            return {
                isProduct: false,
                isSrp: true,
                pageType: 'SRP',
                marketplace: srpCheck.marketplace,
                keyword: srpCheck.keyword || '',
                url: currentUrl,
                reason: `Halaman pencarian ${srpCheck.marketplace} terdeteksi.`
            };
        }
        return {
            isProduct: false,
            isSrp: false,
            pageType: 'OTHER',
            marketplace: null,
            reason: 'Marketplace ini belum didukung.'
        };
    }

    const hasMarkers = adapter.hasProductMarkers();

    if (!hasMarkers) {
        if (srpCheck.pageType === 'SRP') {
            return {
                isProduct: false,
                isSrp: true,
                pageType: 'SRP',
                marketplace: adapter.marketplaceName,
                keyword: srpCheck.keyword || '',
                url: currentUrl,
                reason: `Halaman pencarian ${adapter.marketplaceName} terdeteksi.`
            };
        }
        return {
            isProduct: false,
            isSrp: false,
            pageType: 'OTHER',
            marketplace: adapter.marketplaceName,
            reason: `Halaman ${adapter.marketplaceName} terdeteksi, tapi bukan halaman produk.`
        };
    }

    return {
        isProduct: true,
        isSrp: false,
        pageType: 'PDP',
        marketplace: adapter.marketplaceName,
        reason: `Halaman produk ${adapter.marketplaceName} terdeteksi.`,
        url: currentUrl
    };
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'DETECT_PAGE') {
        const result = detectCurrentPage();
        sendResponse(result);
        return true;
    }

    if (request.action === 'EXTRACT_PRODUCT') {
        const currentUrl = window.location.href;
        const adapter = ADAPTERS.find(a => a.matchesUrl(currentUrl));

        if (!adapter) {
            sendResponse({ success: false, product: null, error: 'Adapter tidak ditemukan' });
            return true;
        }

        if (typeof adapter.extractProduct !== 'function') {
            sendResponse({
                success: false,
                product: null,
                error: `Ekstraksi produk belum didukung untuk ${adapter.marketplaceName}`
            });
            return true;
        }

        try {
            const product = adapter.extractProduct();
            if (!product) {
                sendResponse({
                    success: false,
                    product: null,
                    error: `Gagal membaca informasi produk dari ${adapter.marketplaceName}.`
                });
                return true;
            }
            sendResponse({ success: true, product, error: null });
        } catch (e) {
            sendResponse({ success: false, product: null, error: e.message });
        }
        return true;
    }

    if (request.action === 'EXTRACT_REVIEWS') {
        const currentUrl = window.location.href;
        const cleanCurrentUrl = currentUrl.split('?')[0].split('#')[0].replace(/\/+$/, '');
        const adapter = ADAPTERS.find(a => a.matchesUrl(currentUrl));

        if (!adapter || (typeof adapter.extractReviews !== 'function' && typeof adapter.harvestMultiStarReviews !== 'function')) {
            sendResponse({ success: true, reviews: [] });
            return true;
        }

        const runExtract = async () => {
            // 1. Jika PDP Action Bar baru saja memanen ulasan halaman ini (< 15 detik), gunakan ulang hasilnya
            const cached = window.__SI_PDP_REVIEW_HARVEST_CACHE__;
            if (
                !request.forceFresh &&
                cached &&
                Array.isArray(cached.reviews) &&
                cached.reviews.length > 0 &&
                (Date.now() - Number(cached.capturedAt || 0)) < 15000 &&
                String(cached.url || '').split('?')[0].split('#')[0].replace(/\/+$/, '') === cleanCurrentUrl
            ) {
                return { reviews: cached.reviews, meta: { reusedFromPdpBar: true } };
            }

            // 2. Single-flight lock: bila panen ulasan dari PDP Bar sedang berjalan, tunggu hasilnya agar tidak berebut klik filter bintang
            if (window.__SI_PDP_REVIEW_HARVEST_PROMISE__) {
                try {
                    const inflight = await window.__SI_PDP_REVIEW_HARVEST_PROMISE__;
                    if (inflight && Array.isArray(inflight.reviews) && inflight.reviews.length > 0) {
                        return { reviews: inflight.reviews, meta: { awaitedInflight: true } };
                    }
                } catch (_) { }
            }

            // 3. Progressive Deep Scroll ringan agar kontainer komentar lazy-load Shopee/Tokopedia terhidrasi
            const reviewAnchors = [
                '.product-rating-overview__filters',
                '.shopee-product-comment-list',
                '[data-testid="pdpFlexWrapperReview"]',
                '[data-testid="reviewCard"]',
                '.mod-reviews'
            ];
            let anchorFound = null;
            for (const sel of reviewAnchors) {
                try {
                    const el = document.querySelector(sel);
                    if (el) { anchorFound = el; break; }
                } catch (_) { }
            }
            if (anchorFound && typeof anchorFound.scrollIntoView === 'function') {
                try { anchorFound.scrollIntoView({ behavior: 'instant', block: 'center' }); } catch (_) { }
            } else if (typeof window.scrollBy === 'function') {
                try {
                    window.scrollBy({ top: 600, behavior: 'instant' });
                    window.dispatchEvent(new Event('scroll'));
                } catch (_) { }
            }

            const useMultiStar = request.multiStar !== false && typeof adapter.harvestMultiStarReviews === 'function';
            return useMultiStar
                ? adapter.harvestMultiStarReviews({ multiStar: true, totalBudgetMs: 4500, waitTimeoutMs: 900 })
                : Promise.resolve(adapter.extractReviews()).then((reviews) => ({ reviews: reviews || [], meta: null }));
        };

        const safetyTimer = new Promise((resolve) => {
            setTimeout(() => resolve({ reviews: [], meta: { timedOut: true } }), 5500);
        });

        Promise.race([runExtract(), safetyTimer])
            .then(result => {
                const reviews = Array.isArray(result) ? result : (result?.reviews || []);
                const meta = Array.isArray(result) ? null : (result?.meta || null);
                sendResponse({ success: true, reviews, meta });
            })
            .catch(e => {
                console.error('[Shopping Intelligence] EXTRACT_REVIEWS error:', e);
                sendResponse({ success: false, reviews: [], error: e.message });
            });
        return true;
    }

    if (request.action === 'UNDERSTAND_PRODUCT') {
        const ai = new window.AIClient();
        ai.understandProduct(request.product)
            .then((aiData) => {
                sendResponse({ success: true, aiData: aiData });
            })
            .catch((e) => {
                sendResponse({ success: false, aiData: null, error: e.message });
            });
        return true;
    }

    if (request.action === 'EVALUATE_DEALS') {
        const ai = new window.AIClient();
        ai.evaluateDeals(request.product, request.candidates)
            .then((evaluation) => {
                sendResponse({ success: true, evaluation: evaluation });
            })
            .catch((e) => {
                sendResponse({ success: false, evaluation: null, error: e.message });
            });
        return true;
    }

    if (request.action === 'EXTRACT_SIMILAR_RECS') {
        const currentUrl = window.location.href;
        const adapter = ADAPTERS.find(a => a.matchesUrl(currentUrl));
        if (adapter) {
            const reqTitle = request.product?.title || null;
            const reqPrice = request.product?.price || null;
            const getRecsPromise = typeof adapter.extractSimilarRecommendationsAsync === 'function'
                ? adapter.extractSimilarRecommendationsAsync(reqTitle, reqPrice)
                : Promise.resolve(typeof adapter.extractSimilarRecommendations === 'function' ? adapter.extractSimilarRecommendations(reqTitle, reqPrice) : []);

            getRecsPromise
                .then(recs => {
                    sendResponse({ success: true, recommendations: recs || [] });
                })
                .catch(e => {
                    console.error('[Shopping Intelligence] EXTRACT_SIMILAR_RECS error:', e);
                    sendResponse({ success: false, recommendations: [], error: e.message });
                });
        } else {
            sendResponse({ success: true, recommendations: [] });
        }
        return true;
    }

    if (request.action === 'SCROLL_TO_REVIEW') {
        (async () => {
            injectHighlightStyle();

            const findTargetReview = () => {
                let el = null;
                if (request.cmtId) {
                    el = document.querySelector(`[data-cmtid="${request.cmtId}"]`);
                }
                if (!el && request.reviewIndex !== undefined && request.reviewIndex !== null && (!request.starRating || Number(request.starRating) > 2)) {
                    el = document.querySelector(`[data-si-review-idx="${request.reviewIndex}"]`);
                }
                if (!el && request.textSnippet) {
                    const snippet = String(request.textSnippet).trim().slice(0, 40);
                    if (snippet.length >= 6) {
                        const candidates = document.querySelectorAll('.shopee-product-comment-list > div, div[data-cmtid], div.shopee-product-rating');
                        for (const c of candidates) {
                            if (c.textContent && c.textContent.includes(snippet)) {
                                el = c;
                                break;
                            }
                        }
                    }
                }
                return el;
            };

            let target = findTargetReview();
            let switchedFilter = null;

            // Lintas tab filter bintang (v1.1.0): jika ulasan berasal dari 1/2 bintang & belum tampil di tab Semua
            const requestedStar = Number(request.starRating) || (request.starBucket === '1_star' ? 1 : (request.starBucket === '2_star' ? 2 : null));
            if (!target && (requestedStar === 1 || requestedStar === 2)) {
                const filterRe = requestedStar === 1 ? /\b1\s*(?:bintang|star)\b/i : /\b2\s*(?:bintang|star)\b/i;
                const filterBtns = Array.from(document.querySelectorAll(
                    '.product-rating-overview__filters .product-rating-overview__filter, .product-rating-overview__filter'
                ));
                const starBtn = filterBtns.find((b) => filterRe.test((b.textContent || '').replace(/\s+/g, ' ').trim()));
                if (starBtn && typeof starBtn.click === 'function') {
                    starBtn.click();
                    switchedFilter = `${requestedStar}_star`;
                    const startWait = Date.now();
                    while (Date.now() - startWait < 2200) {
                        await new Promise((r) => setTimeout(r, 150));
                        target = findTargetReview();
                        if (target) break;
                    }
                }
            }

            if (target) {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                target.classList.remove('si-review-highlight');
                void target.offsetWidth;
                target.classList.add('si-review-highlight');
                setTimeout(() => {
                    target.classList.remove('si-review-highlight');
                }, 3500);
                sendResponse({ success: true, switchedFilter });
            } else {
                const ratingArea = document.querySelector('.product-ratings, #product-rating-overview, [class*="product-rating"]');
                if (ratingArea) {
                    ratingArea.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
                sendResponse({ success: false, switchedFilter, reason: 'Target ulasan tidak ditemukan di DOM saat ini' });
            }
        })();
        return true;
    }

    return true;
});

function injectHighlightStyle() {
    if (document.getElementById('si-highlight-style')) return;
    const style = document.createElement('style');
    style.id = 'si-highlight-style';
    style.textContent = `
        .si-review-highlight {
            outline: 4px solid #FBBF24 !important;
            box-shadow: 0 0 24px rgba(251, 191, 36, 0.85) !important;
            border-radius: 8px !important;
            background-color: rgba(254, 240, 138, 0.25) !important;
            transition: all 0.3s ease !important;
        }
    `;
    document.head?.appendChild(style);
}
})();
