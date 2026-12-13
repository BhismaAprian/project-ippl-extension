/**
 * extension/content/shop-research-bar.js
 *
 * In-Page Shop Research Bar (#si-shop-research-bar) di dalam Shadow DOM (mode: 'open', NFR-09 & ADR-25).
 * Mendeteksi halaman toko Shopee (shopee.co.id/<username>) & Tokopedia (tokopedia.com/<shop_slug>),
 * bergaya DESIGN.md dengan tombol "Analisa Toko Ini & Kirim ke Dashboard".
 * Mengumpulkan produk unggulan toko secara sopan (800-1200ms, berhenti saat CAPTCHA ADR-08)
 * dan menyinkronkan ke si_shop_research_v1 serta Web Dashboard /riset-toko.
 *
 * Kepatuhan: UMD-Lite IIFE (ADR-02), 0 inline event handler (MV3 CSP), tombol Sembunyikan satu klik.
 */

(function (root) {
    'use strict';

    if (typeof window !== 'undefined' && typeof module === 'undefined' && window.__SI_SHOP_RESEARCH_BAR_LOADED__) {
        return;
    }
    if (typeof window !== 'undefined' && typeof module === 'undefined') {
        window.__SI_SHOP_RESEARCH_BAR_LOADED__ = true;
    }

    const HOST_ID = 'si-shop-research-bar';

    const SHOP_BAR_STYLES = `
        :host {
            all: initial;
            display: block;
            width: 100%;
            margin: 12px 0 14px;
            font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            font-size: 13.5px;
            line-height: 1.45;
            color: #1A1918;
            box-sizing: border-box;
        }
        *, *::before, *::after { box-sizing: border-box; }
        button { font-family: inherit; cursor: pointer; }
        button:disabled { cursor: not-allowed; opacity: 0.55; }
        :focus-visible { outline: 2px solid #D44318; outline-offset: 2px; }

        .shop-card {
            background: #FFFFFF;
            border: 1px solid #E6E6E0;
            border-left: 3px solid #D44318;
            border-radius: 18px;
            padding: 13px 16px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            flex-wrap: wrap;
        }
        .shop-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .mkt-chip {
            padding: 3px 9px;
            border-radius: 8px;
            font-size: 11.5px;
            font-weight: 600;
            color: #FFFFFF;
        }
        .mkt-chip.shopee { background: #EE4D2D; }
        .mkt-chip.tokopedia { background: #00AA5B; }
        .mkt-chip.lazada { background: #0F146D; }
        .mkt-chip.blibli { background: #0086CA; }
        .mkt-chip.tiktok_shop { background: #111111; border: 1px solid #FE2C55; }
        .shop-title { font-size: 14.5px; font-weight: 600; color: #1A1918; }
        .shop-sub { font-size: 12px; color: #52524C; }
        .shop-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .btn {
            min-height: 38px;
            padding: 7px 14px;
            border-radius: 9999px;
            border: 1px solid #DCDCD4;
            background: #FFFFFF;
            color: #1A1918;
            font-size: 12.5px;
            font-weight: 600;
            transition: background-color 150ms ease;
        }
        .btn:hover:not(:disabled) { background: #F4F4F2; }
        .btn-primary {
            background: #1A1918;
            color: #FFFFFF;
            border-color: #1A1918;
        }
        .btn-primary:hover:not(:disabled) { background: #2E2D2B; }
        .btn-vermilion {
            background: #1A1918;
            color: #FFFFFF;
            border-color: #1A1918;
        }
        .btn-vermilion:hover:not(:disabled) { background: #2E2D2B; }
        .status-pill {
            background: #EBF7EE;
            color: #166534;
            border-radius: 8px;
            padding: 4px 10px;
            font-size: 12px;
            font-weight: 600;
            font-variant-numeric: tabular-nums;
        }
        .status-pill.warn { background: #FDECEC; color: #B91C1C; }
        .health-pill {
            background: #F9F9F7;
            border: 1px solid #E6E6E0;
            color: #1A1918;
            border-radius: 8px;
            padding: 4px 10px;
            font-size: 12px;
            font-weight: 600;
            font-variant-numeric: tabular-nums;
        }
        .health-pill.high-dep {
            background: #FFF5F2;
            border-color: #D44318;
            color: #C73B12;
        }
        .oos-toggle {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 12px;
            font-weight: 500;
            color: #52524C;
            padding: 6px 10px;
            border-radius: 9999px;
            background: #F9F9F7;
            border: 1px solid #E6E6E0;
            cursor: pointer;
            user-select: none;
        }
        .oos-toggle input { accent-color: #D44318; cursor: pointer; }
    `;

    const SHOP_JOB_STORAGE_KEY = 'si_active_shop_job_v1';
    const MAX_SHOP_CATALOG_ITEMS = 250;
    const MAX_SHOP_PAGES = 15;

    const shopState = {
        marketplace: 'shopee',
        shopSlug: '',
        shopName: '',
        shopUrl: '',
        location: null,
        badge: null,
        rating: null,
        hidden: false,
        analyzing: false,
        stopRequested: false,
        statusText: '',
        statusError: false,
        lastShopId: '',
        reportedTotalProducts: null,
        reportedTotalReviews: null,
        followerCount: null,
        reportedTotalSold: null,
        numericShopId: null,
        reviewTabUrl: null,
        includeDeepReviews: true,
        harvestingReviews: false,
        capturedReviewsCount: 0,
        collectedCount: 0,
        outOfStockCount: 0,
        includeOutOfStock: false,
        catalogComplete: true,
        lastHarvestedPage: 1,
        healthScore: null,
        paretoTop3Pct: null,
        healthStatus: null,
        collectedProducts: []
    };

    let shadowRef = null;

    function getClassifier() {
        return (typeof window !== 'undefined' && window.PdpUrlClassifier) || root.PdpUrlClassifier || null;
    }

    function getShopStore() {
        return (typeof window !== 'undefined' && window.ShopResearchStore) || root.ShopResearchStore || null;
    }

    function escapeHtml(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function parseShopStatNumber(raw) {
        if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.round(raw));
        const s = String(raw || '').toLowerCase().replace(/\s+/g, ' ').trim();
        if (!s) return null;
        const m = s.match(/([\d.,]+)\s*(rb|k|jt|m)?/i);
        if (!m || !m[1]) return null;
        const unit = (m[2] || '').toLowerCase();
        let cleaned = String(m[1]).trim();
        if (unit) {
            if (cleaned.includes(',') && cleaned.includes('.')) cleaned = cleaned.replace(/,/g, '');
            else if (cleaned.includes(',')) cleaned = cleaned.replace(',', '.');
            else if (/^\d+\.\d{3}$/.test(cleaned)) cleaned = cleaned.replace(/\./g, '');
            const num = parseFloat(cleaned);
            if (!Number.isFinite(num) || num < 0) return null;
            const mult = (unit === 'rb' || unit === 'k') ? 1000 : 1000000;
            return Math.round(num * mult);
        }
        const digits = cleaned.replace(/[^\d]/g, '');
        const parsed = digits ? parseInt(digits, 10) : NaN;
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    }

    function parseShopSoldText(rawText) {
        const s = String(rawText || '').replace(/\s+/g, ' ').trim();
        if (!s) return 0;
        const prefixMatch = s.match(/\b(?:terjual|dibeli|sold)\s*[:.]?\s*([\d.,]+)\s*(rb|k|jt|m)?\+?/i);
        if (prefixMatch && prefixMatch[1]) {
            return parseShopStatNumber(prefixMatch[1] + (prefixMatch[2] || '')) || 0;
        }
        const suffixMatch = s.match(/([\d.,]+)\s*(rb|k|jt|m)?\+?\s*(?:terjual|sold|dibeli)\b/i);
        if (suffixMatch && suffixMatch[1]) {
            return parseShopStatNumber(suffixMatch[1] + (suffixMatch[2] || '')) || 0;
        }
        return 0;
    }

    function saveShopJob(job) {
        try {
            if (typeof window !== 'undefined' && window.sessionStorage) {
                window.sessionStorage.setItem(SHOP_JOB_STORAGE_KEY, JSON.stringify(job));
            }
        } catch (_) { }
        try {
            if (typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
                chrome.storage.local.set({ [SHOP_JOB_STORAGE_KEY]: job });
            }
        } catch (_) { }
    }

    async function loadShopJob() {
        try {
            if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
                const res = await chrome.storage.local.get([SHOP_JOB_STORAGE_KEY]);
                if (res && res[SHOP_JOB_STORAGE_KEY]) return res[SHOP_JOB_STORAGE_KEY];
            }
        } catch (_) { }
        try {
            if (typeof window !== 'undefined' && window.sessionStorage) {
                const raw = window.sessionStorage.getItem(SHOP_JOB_STORAGE_KEY);
                if (raw) return JSON.parse(raw);
            }
        } catch (_) { }
        return null;
    }

    async function clearShopJob() {
        try {
            if (typeof window !== 'undefined' && window.sessionStorage) {
                window.sessionStorage.removeItem(SHOP_JOB_STORAGE_KEY);
            }
        } catch (_) { }
        try {
            if (typeof chrome !== 'undefined' && chrome.storage?.local?.remove) {
                await chrome.storage.local.remove([SHOP_JOB_STORAGE_KEY]);
            }
        } catch (_) { }
    }

    function findShopAnchor(doc, marketplace) {
        if (!doc || typeof doc.querySelector !== 'function') return null;
        const mkt = String(marketplace || 'shopee').toLowerCase();
        if (mkt === 'tokopedia') {
            try {
                const prodTab = doc.querySelector('[data-testid="Produk"]');
                const tabWrapper = prodTab && typeof prodTab.closest === 'function'
                    ? (prodTab.closest('[class*="tab-wrapper"]') || prodTab.parentElement?.parentElement)
                    : null;
                if (tabWrapper && tabWrapper.parentElement) {
                    return { mode: 'after', el: tabWrapper };
                }
            } catch (_) { }
            const tkpSelectors = [
                '[data-testid="cardHeader"]',
                '[data-testid="shopInfoHeader"]',
                '[data-testid="pdpFlexWrapperShop"]',
                '[data-testid="divShopProductList"]',
                '[data-testid="showCaseTitle"]',
                'main'
            ];
            for (const sel of tkpSelectors) {
                try {
                    const el = doc.querySelector(sel);
                    if (el && el.parentElement) {
                        const useBefore = sel === '[data-testid="divShopProductList"]' || sel === '[data-testid="showCaseTitle"]' || sel === 'main';
                        return { mode: useBefore ? 'before' : 'after', el };
                    }
                } catch (_) { }
            }
        }

        let selectors = [
            '.shop-page-menu',
            '.navbar-with-more-menu',
            '.section-seller-overview-horizontal',
            '.shop-page__info',
            '.shop-page__all-products-section',
            '.shop-search-result-view',
            'main'
        ];
        if (mkt === 'lazada') {
            selectors = [
                '.shop-header',
                '[data-qa-locator="shop-header"]',
                '[class*="shop-header"]',
                '[data-qa-locator="general-products"]',
                'main'
            ];
        } else if (mkt === 'blibli') {
            selectors = [
                '.merchant-header',
                '.brand-header',
                '.shop-header',
                '.search-page__right-section.header-wrapper',
                '#productContentDiv',
                'main'
            ];
        } else if (mkt === 'tiktok_shop') {
            selectors = [
                '[data-e2e="shop-header"]',
                '[class*="shop-header"]',
                '[data-testid="cardHeader"]',
                'main'
            ];
        }

        for (const sel of selectors) {
            try {
                const el = doc.querySelector(sel);
                if (el && el.parentElement) {
                    const useBefore = sel.includes('all-products') || sel.includes('result-view') || sel === 'main' || sel === '[data-qa-locator="general-products"]' || sel === '#productContentDiv';
                    return { mode: useBefore ? 'before' : 'after', el };
                }
            } catch (_) { }
        }
        return doc.body ? { mode: 'prepend', el: doc.body } : null;
    }

    function detectShopMeta(doc, pageUrl, info) {
        const mkt = info?.marketplace || 'shopee';
        const slug = info?.shopSlug || 'toko';
        let nameSelectors = ['.section-seller-overview-horizontal__portrait-name', '.shop-page__info h1', 'h1'];
        if (mkt === 'tokopedia') {
            nameSelectors = ['[data-testid="shopNameHeader"]', 'h1[data-testid*="shop"]', 'h1'];
        } else if (mkt === 'lazada') {
            nameSelectors = ['[data-qa-locator="shop-name"]', '.shop-header h1', '.shop-name', 'h1'];
        } else if (mkt === 'blibli') {
            nameSelectors = ['.merchant-header__name', '.merchant-name', '.brand-header h1', 'h1'];
        } else if (mkt === 'tiktok_shop') {
            nameSelectors = ['[data-e2e="shop-name"]', '[data-testid="shopNameHeader"]', 'h1'];
        }

        let shopName = slug;
        for (const sel of nameSelectors) {
            const el = doc.querySelector?.(sel);
            const txt = (el?.textContent || '').replace(/\s+/g, ' ').trim();
            if (txt && txt.length >= 2 && txt.length <= 80) {
                shopName = txt;
                break;
            }
        }

        let reportedTotalProducts = null;
        let reportedTotalReviews = null;
        let followerCount = null;
        let reportedTotalSold = null;
        let numericShopId = null;
        let reviewTabUrl = null;
        let totalPages = null;
        let location = null;
        let shopRating = null;
        let badge = null;

        if (mkt === 'shopee' && typeof doc.querySelectorAll === 'function') {
            const infoItems = Array.from(doc.querySelectorAll('.section-seller-overview__item'));
            for (const item of infoItems) {
                const txt = (item.textContent || '').replace(/\s+/g, ' ').trim();
                const prodMatch = txt.match(/produk\s*:\s*([\d.,]+(?:\s*(?:rb|k))?)/i);
                if (prodMatch && prodMatch[1]) {
                    reportedTotalProducts = parseShopStatNumber(prodMatch[1]);
                }
                const follMatch = txt.match(/pengikut\s*:\s*([\d.,]+(?:\s*(?:rb|k|jt|m))?)/i);
                if (follMatch && follMatch[1]) {
                    followerCount = parseShopStatNumber(follMatch[1]);
                }
                const rateMatch = txt.match(/penilaian\s*:\s*([1-5][.,]\d)/i);
                if (rateMatch && rateMatch[1]) {
                    shopRating = parseFloat(rateMatch[1].replace(',', '.'));
                }
                const revCountMatch = txt.match(/penilaian\s*:[^(]*\(\s*([\d.,]+\s*(?:rb|k|jt|m)?)\s*penilaian/i);
                if (revCountMatch && revCountMatch[1]) {
                    reportedTotalReviews = parseShopStatNumber(revCountMatch[1]);
                }
            }
            const prodLinks = Array.from(doc.querySelectorAll('a[href*="-i."], a[href*="/product/"]'));
            for (const a of prodLinks) {
                const href = a.getAttribute?.('href') || '';
                const m = href.match(/-i\.(\d+)\.(\d+)/i) || href.match(/\/product\/(\d+)\/(\d+)/i);
                if (m && m[1]) {
                    numericShopId = m[1];
                    break;
                }
            }
            const totalPageEl = doc.querySelector?.('.shopee-mini-page-controller__total');
            if (totalPageEl) {
                const tp = parseInt((totalPageEl.textContent || '').replace(/\D/g, ''), 10);
                if (Number.isFinite(tp) && tp > 0) totalPages = tp;
            }
            const prefEl = doc.querySelector?.('.section-seller-overview-horizontal__preferred-badge-wrapper');
            if (prefEl && (prefEl.textContent || '').trim()) {
                badge = (prefEl.textContent || '').replace(/\s+/g, ' ').trim();
            }
        } else if (mkt === 'tokopedia') {
            const locEl = doc.querySelector?.('[data-testid="shopLocationHeader"]');
            if (locEl && (locEl.textContent || '').trim()) {
                location = (locEl.textContent || '').replace(/\s+/g, ' ').trim();
            }
            const rateEl = doc.querySelector?.('[data-testid="shopRatingDetailHeader"]');
            const rateText = (rateEl?.textContent || '').replace(/\s+/g, ' ').trim();
            const rateMatch = rateText.match(/([1-5][.,]\d)/);
            if (rateMatch && rateMatch[1]) {
                shopRating = parseFloat(rateMatch[1].replace(',', '.'));
            }
            const revParenMatch = rateText.match(/\(\s*([\d.,]+\s*(?:rb|k|jt|m)?)\s*\)/i);
            if (revParenMatch && revParenMatch[1]) {
                reportedTotalReviews = parseShopStatNumber(revParenMatch[1]);
            }
            const soldHeaderMatch = rateText.match(/([\d.,]+\s*(?:rb|k|jt|m)?)\s*terjual/i);
            if (soldHeaderMatch && soldHeaderMatch[1]) {
                reportedTotalSold = parseShopStatNumber(soldHeaderMatch[1]);
            }
            const ulasanAnchor = doc.querySelector?.('[data-testid="Ulasan"] a[href], a[href$="/review"]');
            const rawReviewHref = ulasanAnchor?.getAttribute?.('href') || '';
            if (rawReviewHref) {
                try {
                    reviewTabUrl = new URL(rawReviewHref, pageUrl || 'https://www.tokopedia.com').href;
                } catch (_) {
                    reviewTabUrl = rawReviewHref;
                }
            } else if (slug) {
                reviewTabUrl = `https://www.tokopedia.com/${slug}/review`;
            }
            const headerEls = Array.from(doc.querySelectorAll?.('[data-testid="cardHeader"], aside a, aside button, [data-testid*="showcase" i]') || []);
            for (const hEl of headerEls) {
                const txt = (hEl.textContent || '').replace(/\s+/g, ' ').trim();
                const m = txt.match(/(?:semua produk\s*\(\s*([\d.,]+)\s*\)|([\d.,]+)\s*produk\b)/i);
                if (m && (m[1] || m[2])) {
                    const n = parseShopStatNumber(m[1] || m[2]);
                    if (n && n > 0) {
                        reportedTotalProducts = n;
                        break;
                    }
                }
            }
        }

        const bodyText = String(doc.body?.innerText || '').slice(0, 2000);
        if (!badge) {
            if (/lazmall/i.test(bodyText)) badge = 'LazMall';
            else if (/shopee mall|official store|blibli mall|fullfilled by blibli/i.test(bodyText)) {
                badge = mkt === 'shopee' ? 'Shopee Mall' : 'Official Store';
            }
            else if (/star\+/i.test(bodyText)) badge = 'Star+';
            else if (/power merchant pro/i.test(bodyText)) badge = 'Power Merchant Pro';
            else if (/power merchant/i.test(bodyText)) badge = 'Power Merchant';
        }

        return {
            marketplace: mkt,
            shopSlug: slug,
            shopName,
            shopUrl: pageUrl,
            location,
            rating: shopRating,
            reportedTotalProducts,
            reportedTotalReviews,
            followerCount,
            reportedTotalSold,
            numericShopId,
            reviewTabUrl,
            totalPages,
            badge
        };
    }

    function detectOutOfStockCard(cardEl, rawText) {
        if (!cardEl) return false;
        if (typeof cardEl.closest === 'function' && cardEl.closest('.shop-sold-out-items-view')) {
            return true;
        }
        if (typeof cardEl.querySelector === 'function') {
            if (cardEl.querySelector('[class*="sold-out"], [class*="soldOut"], [class*="out-of-stock"], [data-testid*="soldOut" i]')) {
                return true;
            }
            if (typeof cardEl.querySelectorAll === 'function') {
                const els = Array.from(cardEl.querySelectorAll('span, div, p, badge'));
                for (const el of els) {
                    if (el.children && el.children.length > 1) continue;
                    const t = String(el.textContent || '').replace(/\s+/g, ' ').trim();
                    if (/^(?:habis|stok\s*habis|stock\s*habis|terjual\s*habis|barang\s*habis|produk\s*habis|sold\s*out|out\s*of\s*stock|tidak\s*tersedia)$/i.test(t)) {
                        return true;
                    }
                }
            }
        }
        return /\b(?:terjual\s*habis|stok\s*habis|stock\s*habis|sold\s*out)\b/i.test(String(rawText || ''));
    }

    function extractShopImageUrl(cardEl) {
        if (!cardEl || typeof cardEl.querySelectorAll !== 'function') return '';
        const rejectAlt = new Set(['rating', 'shop badge', 'rating-star', 'location-icon', 'flag-label']);
        const imgs = Array.from(cardEl.querySelectorAll('img'));
        for (const img of imgs) {
            const alt = String(img.getAttribute?.('alt') || '').trim().toLowerCase();
            if (alt && rejectAlt.has(alt)) continue;
            if (/^rp\s*\d/i.test(alt)) continue;
            for (const attr of ['src', 'data-src', 'data-lazy-src', 'srcset']) {
                let val = String(img.getAttribute?.(attr) || '').trim();
                if (!val) continue;
                if (/^data:image\//i.test(val) || val.toLowerCase().startsWith('data:image')) continue;
                if (attr === 'srcset' || val.includes(',')) {
                    val = val.split(',')[0].trim().split(/\s+/)[0].trim();
                }
                if (/^data:image\//i.test(val) || val.toLowerCase().startsWith('data:image')) continue;
                if (val.startsWith('//')) val = 'https:' + val;
                if (/^https?:\/\//i.test(val) || /^\.?\.?\//.test(val)) return val;
            }
        }
        return '';
    }

    function extractShopCardPrices(cardEl, rawText) {
        let cleanText = String(rawText || '');
        const delTexts = [];
        if (cardEl && typeof cardEl.querySelectorAll === 'function') {
            const dels = cardEl.querySelectorAll('del, .line-through, [class*="line-through"], [class*="origin-price"], .els-product__discount-price');
            for (const d of dels) {
                const dt = (d.textContent || '').trim();
                if (dt) {
                    delTexts.push(dt);
                    cleanText = cleanText.replace(dt, ' ');
                }
            }
        }
        const merged = cleanText
            .replace(/Rp\.?\s*\n+\s*([\d.]+)/gi, 'Rp$1')
            .split(/\n+/)
            .filter((line) => !/\b(hemat|cashback|bonus|voucher|cicilan|ongkir)\b/i.test(line))
            .join(' ');
        const matches = Array.from(merged.matchAll(/Rp\.?\s*([0-9]{1,3}(?:\.[0-9]{3})+|[0-9]{4,9})/gi));
        const parsedPrices = matches
            .map((m) => parseInt(String(m[1]).replace(/\D/g, ''), 10))
            .filter((n) => Number.isFinite(n) && n >= 100);
        if (parsedPrices.length === 0) return { price: 0, originalPrice: null };
        const price = parsedPrices[0];
        let originalPrice = null;
        if (parsedPrices.length > 1 && parsedPrices[1] > price * 1.05) {
            originalPrice = parsedPrices[1];
        } else {
            for (const dt of delTexts) {
                const mDel = dt.match(/([\d.]+)/);
                if (mDel) {
                    const dv = parseInt(mDel[1].replace(/\D/g, ''), 10);
                    if (Number.isFinite(dv) && dv > price) {
                        originalPrice = dv;
                        break;
                    }
                }
            }
        }
        return { price, originalPrice };
    }

    function extractShopProducts(doc, marketplace, pageUrl) {
        if (!doc || typeof doc.querySelectorAll !== 'function') return [];
        const mkt = String(marketplace || 'shopee').toLowerCase();
        const out = [];
        const seen = new Set();
        const classifier = getClassifier();

        // Untuk Lazada/Blibli delegasikan dulu ke SrpCollector bila tersedia
        if (mkt === 'lazada' || mkt === 'blibli') {
            const collector = (typeof window !== 'undefined' && window.SrpCollector) || root.SrpCollector || null;
            if (collector && typeof collector.extractSrpCards === 'function') {
                const collected = collector.extractSrpCards(doc, null, pageUrl, mkt);
                if (Array.isArray(collected) && collected.length > 0) {
                    return collected.map((it) => ({ ...it, isOutOfStock: Boolean(it.isOutOfStock) }));
                }
            }
        }

        let cardEntries = [];
        if (mkt === 'shopee') {
            // Prioritaskan katalog aktif (.shop-search-result-view__item) & isolasi ketat item habis (.shop-sold-out-items-view .shop-collection-view__item)
            const activeCards = Array.from(doc.querySelectorAll('.shop-search-result-view .shop-search-result-view__item'));
            const soldOutCards = Array.from(doc.querySelectorAll('.shop-sold-out-items-view .shop-collection-view__item'));
            if (activeCards.length > 0 || soldOutCards.length > 0) {
                cardEntries = [
                    ...activeCards.map((el) => ({ el, forcedOos: false })),
                    ...soldOutCards.map((el) => ({ el, forcedOos: true }))
                ];
            } else {
                // Fallback hanya untuk halaman mock / struktur tanpa .shop-search-result-view (tetap tolak highlight .shop-collection-view non-OOS)
                const fallbackCards = Array.from(doc.querySelectorAll('[data-sqe="item"], a[href*="-i."]')).filter((el) => {
                    if (typeof el.closest === 'function') {
                        const coll = el.closest('.shop-collection-view');
                        if (coll && !el.closest('.shop-sold-out-items-view')) return false;
                    }
                    return true;
                });
                cardEntries = fallbackCards.map((el) => ({ el, forcedOos: false }));
            }
        } else if (mkt === 'tokopedia' || mkt === 'tiktok_shop') {
            const tkpCards = Array.from(doc.querySelectorAll('a[data-theme="default"][href], [data-testid="master-product-card"], [data-testid="divProductWrapper"], [data-e2e="shop-product-card"], a[href*="/pdp/"]'));
            cardEntries = tkpCards.map((el) => ({ el, forcedOos: false }));
        } else {
            const genericCards = Array.from(doc.querySelectorAll('[data-qa-locator="product-item"], #productContentDiv a.elf-product-card[href*="/p/"], a[href]'));
            cardEntries = genericCards.map((el) => ({ el, forcedOos: false }));
        }

        for (const entry of cardEntries) {
            const cardEl = entry.el;
            if (!cardEl) continue;
            const anchor = (typeof cardEl.matches === 'function' && cardEl.matches('a[href]'))
                ? cardEl
                : cardEl.querySelector?.('a[href]');
            const rawHref = anchor ? (anchor.getAttribute?.('href') || anchor.href || '') : '';
            if (!rawHref || rawHref.includes('ta.tokopedia.com')) continue;
            let fullUrl = rawHref;
            try {
                fullUrl = new URL(rawHref, pageUrl).origin + new URL(rawHref, pageUrl).pathname;
            } catch (_) {
                continue;
            }
            if (seen.has(fullUrl)) continue;
            if (classifier && typeof classifier.classifyUrl === 'function' && !classifier.classifyUrl(fullUrl).isPdp) continue;

            const rawText = String(cardEl.innerText || cardEl.textContent || '');
            const compactText = rawText.replace(/\s+/g, ' ').trim();
            const { price, originalPrice } = extractShopCardPrices(cardEl, rawText);
            if (!price || price < 100) continue;

            let title = '';
            const ariaNode = (cardEl.getAttribute?.('aria-label') || '').startsWith('Product card:')
                ? cardEl
                : cardEl.querySelector?.('[aria-label^="Product card:"]');
            if (ariaNode) {
                title = String(ariaNode.getAttribute('aria-label') || '').replace(/^Product card:\s*/i, '').trim();
            }
            if (!title) {
                const imgAlt = cardEl.querySelector?.('img[alt]:not([alt="product-image"]):not([alt="rating"]):not([alt="shop badge"])')?.getAttribute?.('alt');
                if (imgAlt && imgAlt.trim().length >= 4 && !/^rp\s*\d/i.test(imgAlt.trim())) {
                    title = imgAlt.trim();
                }
            }
            if (!title) {
                const titleEl = cardEl.querySelector?.('[class*="line-clamp"], [data-testid="spnSRPProdName"], [class*="title"]');
                if (titleEl) title = (titleEl.textContent || '').replace(/\s+/g, ' ').trim();
            }
            if (!title) {
                title = compactText.replace(/^>\s*\d+%\s*/, '').split(/Rp\s*\d/i)[0].trim().slice(0, 140);
            }
            if (!title || title.length < 3) continue;

            const soldCount = parseShopSoldText(compactText);
            const ratingMatch = compactText.match(/\b([45][.,]\d|[1-3][.,]\d)\b/);
            const isOutOfStock = Boolean(entry.forcedOos || detectOutOfStockCard(cardEl, compactText));

            seen.add(fullUrl);
            out.push({
                url: fullUrl,
                title,
                price,
                originalPrice,
                marketplace: mkt,
                sold: soldCount,
                soldCount,
                rating: ratingMatch ? parseFloat(ratingMatch[1].replace(',', '.')) : null,
                isOutOfStock,
                imageUrl: extractShopImageUrl(cardEl)
            });
            if (out.length >= MAX_SHOP_CATALOG_ITEMS) break;
        }
        return out;
    }

    function findShopNextPageButton(doc, marketplace) {
        if (!doc || typeof doc.querySelector !== 'function') return null;
        const mkt = String(marketplace || 'shopee').toLowerCase();
        let selectors = [];
        if (mkt === 'shopee') {
            selectors = [
                'button.shopee-mini-page-controller__next-btn:not([disabled]):not(.shopee-button-outline--disabled)',
                '.shopee-page-controller button.shopee-icon-button--right:not([disabled]):not(.shopee-button-solid--disabled)',
                'a.shopee-mini-page-controller__next-btn:not([aria-disabled="true"])',
                'a.shopee-icon-button--right:not([aria-disabled="true"])'
            ];
        } else if (mkt === 'tokopedia') {
            selectors = [
                'a[data-testid="btnShopProductPageNext"]:not([disabled]):not([aria-disabled="true"])',
                'button[aria-label*="Laman berikutnya" i]:not([disabled])',
                'a[aria-label*="Laman berikutnya" i]:not([aria-disabled="true"])'
            ];
        } else if (mkt === 'lazada') {
            selectors = [
                'ul.ant-pagination li.ant-pagination-next:not(.ant-pagination-disabled) button',
                'li.ant-pagination-next:not(.ant-pagination-disabled) a'
            ];
        } else if (mkt === 'blibli') {
            selectors = [
                '.blu-pagination > button.blu-pagination__button:last-child:not([disabled])'
            ];
        }
        for (const sel of selectors) {
            try {
                const el = doc.querySelector(sel);
                if (el && !el.disabled && el.getAttribute?.('aria-disabled') !== 'true') {
                    return el;
                }
            } catch (_) { }
        }
        return null;
    }

    function isShopBlocked(doc) {
        if (!doc || typeof doc.querySelector !== 'function') return false;
        const selectors = [
            '.shopee-captcha',
            '.geetest_holder',
            '[class*="verify-wrap"]',
            '[data-testid="challenge-container"]',
            '[id*="captcha-verify"]',
            '[class*="secsdk-captcha"]',
            '#nc_1_wrapper',
            '.punish-component',
            '[class*="baxia-dialog"]',
            '.blibli-captcha',
            '[class*="sec-container"]'
        ];
        return selectors.some((s) => Boolean(doc.querySelector(s)));
    }

    async function waitForDomChange(doc, checkReadyFn, timeoutMs = 8000) {
        if (checkReadyFn()) return true;
        if (!doc || !doc.body || typeof MutationObserver !== 'function') {
            const deadline = Date.now() + Math.min(timeoutMs, 1500);
            while (Date.now() < deadline) {
                await new Promise((r) => setTimeout(r, 150));
                if (checkReadyFn()) return true;
            }
            return checkReadyFn();
        }

        return await new Promise((resolve) => {
            let done = false;
            let obs = null;
            let pollId = null;
            let timerId = null;
            const finish = (ok) => {
                if (done) return;
                done = true;
                if (obs) try { obs.disconnect(); } catch (_) { }
                if (pollId) clearInterval(pollId);
                if (timerId) clearTimeout(timerId);
                resolve(ok);
            };
            try {
                obs = new MutationObserver(() => {
                    if (checkReadyFn()) finish(true);
                });
                obs.observe(doc.body, { childList: true, subtree: true });
            } catch (_) { }
            pollId = setInterval(() => {
                if (checkReadyFn()) finish(true);
            }, 200);
            timerId = setTimeout(() => finish(checkReadyFn()), timeoutMs);
        });
    }

    async function ensureAllProductsTabActive(doc, marketplace) {
        if (!doc || typeof doc.querySelector !== 'function') return;
        if (marketplace === 'tokopedia') {
            const prodTabBtn = doc.querySelector('button[data-testid="Produk"][role="tab"]');
            if (prodTabBtn && prodTabBtn.getAttribute('aria-selected') !== 'true' && typeof prodTabBtn.click === 'function') {
                prodTabBtn.click();
                await waitForDomChange(doc, () => doc.querySelectorAll('a[data-theme="default"][href]').length > 0, 5000);
            }
        } else if (marketplace === 'shopee') {
            const hasShopView = Boolean(doc.querySelector('.shop-search-result-view .shop-search-result-view__item'));
            if (!hasShopView) {
                const prodTabLink = doc.querySelector('a.navbar-with-more-menu__item[href*="#product_list"]');
                if (prodTabLink && typeof prodTabLink.click === 'function') {
                    prodTabLink.click();
                    await waitForDomChange(doc, () => doc.querySelectorAll('.shop-search-result-view .shop-search-result-view__item').length > 0, 4500);
                } else {
                    const sec = doc.querySelector('.shop-page__all-products-section');
                    if (sec && typeof sec.scrollIntoView === 'function') sec.scrollIntoView({ behavior: 'smooth' });
                }
            }
        }
    }

    async function stopShopAnalysis() {
        shopState.stopRequested = true;
        shopState.analyzing = false;
        await clearShopJob();
        shopState.statusText = shopState.collectedCount > 0
            ? `Dihentikan di ${shopState.collectedCount} produk.`
            : 'Panen toko dihentikan.';
        render();
    }

    function extractTokopediaShopReviewsFromDom(docRef) {
        if (!docRef || typeof docRef.querySelectorAll !== 'function' || isShopBlocked(docRef)) {
            return [];
        }
        const results = [];
        const seen = new Set();
        const cards = docRef.querySelectorAll(
            'article[data-testid="reviewCard"], [data-testid="reviewCard"], section[data-testid="review-list"] article, [data-testid*="shopReview"] article, [class*="review-card"]'
        );
        for (const node of Array.from(cards || [])) {
            if (results.length >= 60) break;
            const textEl = node.querySelector?.('[data-testid="lblItemUlasan"], [data-testid*="reviewContent"], p, span[data-testid*="ulasan" i]');
            const comment = String(textEl?.textContent || '')
                .replace(/\b(Lihat Balasan|Membantu|Selengkapnya|Laporkan)\b/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim();
            if (comment.length < 6) continue;
            const key = comment.toLowerCase().slice(0, 80);
            if (seen.has(key)) continue;
            seen.add(key);

            const starEl = node.querySelector?.('[data-testid="icnStarRating"], [aria-label*="bintang"], [aria-label*="star" i]');
            const aria = starEl?.getAttribute?.('aria-label') || '';
            const sm = aria.match(/([1-5])/);
            let rating = sm ? parseInt(sm[1], 10) : 0;
            if (!rating) {
                const filled = node.querySelectorAll?.('svg[fill="#FFC400"], svg[fill="#FFB400"], .star-active, [class*="star-fill"]')?.length || 0;
                rating = filled >= 1 && filled <= 5 ? filled : 5;
            }

            const prodLink = node.querySelector?.('[data-testid="lblProductName"], a[data-testid*="product" i], a[href*="tokopedia.com/"]');
            let productTitle = null;
            let sourceUrl = null;
            if (prodLink) {
                const href = prodLink.getAttribute?.('href') || '';
                if (!/\/(review|info|feed|etalase|product)$/i.test(href)) {
                    const pt = String(prodLink.textContent || '').replace(/\s+/g, ' ').trim();
                    if (pt && pt.length >= 4 && !/^(lihat|balas|ulasan|membantu)$/i.test(pt)) {
                        productTitle = pt.slice(0, 140);
                    }
                    if (href && /^https?:\/\//i.test(href)) {
                        sourceUrl = href.split('?')[0];
                    }
                }
            }
            const varText = node.querySelector?.('[data-testid="lblVarian"], [class*="variant"]')?.textContent?.trim() || '';
            const variant = varText ? varText.replace(/^(?:varian|variasi)\s*:\s*/i, '').trim().slice(0, 64) : null;
            const author = node.querySelector?.('[data-testid="lblReviewerName"], .name, [class*="reviewer"]')?.textContent?.trim() || 'Pembeli';

            results.push({
                author,
                rating,
                starRating: rating,
                text: comment.slice(0, 320),
                comment: comment.slice(0, 320),
                variant,
                productTitle,
                sourceUrl,
                source: 'tokopedia-shop-review',
                createdAt: new Date().toISOString()
            });
        }
        return results;
    }

    async function collectShopReviewsAllStars(docRef, products, meta) {
        const allReviews = [];
        const seen = new Set();
        const pushReview = (entry) => {
            const comment = String(entry?.comment || entry?.text || '').replace(/\s+/g, ' ').trim();
            if (comment.length < 6) return;
            const key = comment.toLowerCase().slice(0, 80);
            if (seen.has(key)) return;
            seen.add(key);
            const ratingNum = Number(entry?.rating ?? entry?.starRating ?? 5);
            const rating = Number.isFinite(ratingNum) ? Math.max(1, Math.min(5, Math.round(ratingNum))) : 5;
            allReviews.push({
                author: entry?.author ? String(entry.author).slice(0, 60) : 'Pembeli',
                rating,
                starRating: rating,
                text: comment.slice(0, 320),
                comment: comment.slice(0, 320),
                variant: entry?.variant ? String(entry.variant).trim() : null,
                productTitle: entry?.productTitle ? String(entry.productTitle).trim().slice(0, 140) : null,
                sourceUrl: entry?.sourceUrl || null,
                source: entry?.source || 'shop-dom',
                createdAt: entry?.createdAt || new Date().toISOString()
            });
        };

        // 1a. Ekstraktor khusus halaman Ulasan Toko Tokopedia (/<slug>/review)
        if (String(meta?.marketplace || '').toLowerCase() === 'tokopedia' && docRef) {
            const tpShopReviews = extractTokopediaShopReviewsFromDom(docRef);
            for (const rv of tpShopReviews) pushReview(rv);
        }

        // 1b. Ekstrak ulasan bintang 1-5 dari DOM toko Shopee, Tokopedia, TikTok Shop, Lazada, Blibli
        if (docRef && typeof docRef.querySelectorAll === 'function' && !isShopBlocked(docRef)) {
            const reviewNodes = docRef.querySelectorAll(
                '.shopee-product-rating, [data-testid="review-item"], [data-e2e="review-item"], article[data-testid="reviewCard"], .mod-reviews .item, [class*="ReviewItem"]'
            );
            for (const node of reviewNodes) {
                if (allReviews.length >= 60) break;
                const filledStars = node.querySelectorAll('.icon-rating-solid--active, svg[fill="#FFC400"], svg[fill="#FFB400"], .star-active').length;
                const ariaRate = node.querySelector?.('[aria-label*="bintang"], [aria-label*="star" i]')?.getAttribute?.('aria-label') || '';
                const ariaMatch = ariaRate.match(/([1-5])/);
                const detectedStar = filledStars >= 1 && filledStars <= 5 ? filledStars : (ariaMatch ? parseInt(ariaMatch[1], 10) : 5);
                const txtEl = node.querySelector('.shopee-product-rating__content, [data-testid="lblItemUlasan"], [data-e2e="review-content"], .content, p');
                const txt = txtEl ? (txtEl.textContent || '').trim() : '';
                if (txt.length >= 6) {
                    const prodEl = node.querySelector('a[href*="-i."], a[href*="/product/"], a[href*="/pdp/"], [data-testid="lblProductName"]');
                    const varEl = node.querySelector('[data-testid="lblVarian"], [class*="variation"], [class*="variant"]');
                    pushReview({
                        author: node.querySelector('.shopee-product-rating__author-name, [data-testid="lblReviewerName"], [data-e2e="reviewer-name"]')?.textContent?.trim() || null,
                        text: txt,
                        rating: detectedStar,
                        variant: varEl ? varEl.textContent?.trim() : null,
                        productTitle: prodEl ? (prodEl.textContent || '').trim() : null
                    });
                }
            }
        }

        // 2. Gabungkan ulasan produk milik toko ini yang tersimpan di review_intelligence, proyek, & audit PDP lokal
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
            try {
                const stored = await chrome.storage.local.get([
                    'si_seller_projects_v1',
                    'si_latest_pdp_audit_v1',
                    'si_review_intelligence_v1'
                ]);
                const cleanUrlFn = (u) => String(u || '').trim().split('?')[0].split('#')[0].replace(/\/+$/, '').toLowerCase();
                const productUrlSet = new Set((products || []).map((p) => cleanUrlFn(p.url)).filter(Boolean));
                const shopNameLow = String(meta?.shopName || '').toLowerCase();
                const shopSlugLow = String(meta?.shopSlug || '').toLowerCase();
                const numericShopId = String(meta?.numericShopId || '');

                // 2a. Dari si_review_intelligence_v1 (ulasan produk/toko tersimpan sebelumnya)
                const revMap = stored?.si_review_intelligence_v1;
                if (revMap && typeof revMap === 'object') {
                    for (const rec of Object.values(revMap)) {
                        if (!rec || !Array.isArray(rec.reviews)) continue;
                        const recUrl = cleanUrlFn(rec.sourceUrl);
                        const matchesShopKey = rec.entityType === 'shop'
                            && (String(rec.entityKey || '').toLowerCase().includes(shopSlugLow)
                                || (shopNameLow && String(rec.entityTitle || '').toLowerCase() === shopNameLow));
                        const matchesProduct = Boolean(
                            (recUrl && productUrlSet.has(recUrl))
                            || (numericShopId && recUrl.includes(`-i.${numericShopId}.`))
                            || (numericShopId && recUrl.includes(`/product/${numericShopId}/`))
                            || (shopSlugLow && recUrl.includes(`tokopedia.com/${shopSlugLow}/`))
                        );
                        if (!matchesShopKey && !matchesProduct) continue;
                        for (const rev of rec.reviews) {
                            pushReview({
                                author: rev.author || null,
                                text: rev.comment || rev.text,
                                rating: rev.rating || rev.starRating || 5,
                                variant: rev.variant || null,
                                productTitle: rev.productTitle || (rec.entityType === 'product' ? rec.entityTitle : null),
                                sourceUrl: rev.sourceUrl || rec.sourceUrl || null,
                                source: rev.source || 'review-intelligence-cache',
                                createdAt: rev.createdAt || null
                            });
                        }
                    }
                }

                // 2b. Dari si_seller_projects_v1
                const projState = stored?.si_seller_projects_v1;
                const projList = Array.isArray(projState?.projects) ? projState.projects : [];
                for (const proj of projList) {
                    for (const prod of proj.products || []) {
                        const cleanUrl = cleanUrlFn(prod.url);
                        const sameShop = (shopNameLow && String(prod.shopName || '').toLowerCase() === shopNameLow)
                            || (cleanUrl && productUrlSet.has(cleanUrl))
                            || (numericShopId && cleanUrl.includes(`-i.${numericShopId}.`));
                        if (!sameShop) continue;
                        for (const rev of [...(prod.reviews || []), ...(prod.lowStarReviews || []), ...(prod.positiveReviews || [])]) {
                            pushReview({
                                author: rev.author || null,
                                text: rev.comment || rev.text,
                                rating: rev.rating || rev.starRating || 2,
                                variant: rev.variant || null,
                                productTitle: prod.title || null,
                                sourceUrl: prod.url || null
                            });
                        }
                    }
                }

                // 2c. Dari si_latest_pdp_audit_v1 (ambil seluruh product.reviews + cons)
                const latestAudit = stored?.si_latest_pdp_audit_v1;
                if (latestAudit?.product) {
                    const cleanAuditUrl = cleanUrlFn(latestAudit.product.url);
                    const sellerLow = String(latestAudit.product.seller || '').toLowerCase();
                    if (
                        (shopNameLow && sellerLow === shopNameLow)
                        || (cleanAuditUrl && productUrlSet.has(cleanAuditUrl))
                        || (numericShopId && cleanAuditUrl.includes(`-i.${numericShopId}.`))
                    ) {
                        const auditReviews = Array.isArray(latestAudit.product.reviews) ? latestAudit.product.reviews : [];
                        for (const ar of auditReviews) {
                            pushReview({
                                author: ar.author || null,
                                text: ar.comment || ar.text || '',
                                rating: ar.rating || ar.starRating || 5,
                                variant: ar.variant || null,
                                productTitle: latestAudit.product.title || null,
                                sourceUrl: latestAudit.product.url || null
                            });
                        }
                        if (auditReviews.length === 0) {
                            const cons = latestAudit.reviewSummary?.cons || [];
                            for (const c of cons) {
                                pushReview({
                                    text: typeof c === 'string' ? c : (c?.text || ''),
                                    rating: 2,
                                    productTitle: latestAudit.product.title || null,
                                    sourceUrl: latestAudit.product.url || null
                                });
                            }
                        }
                    }
                }
            } catch {
                // Abaikan bila storage tidak tersedia pada unit test
            }
        }

        return allReviews.slice(0, 80);
    }

    async function collectRealShopComplaints(docRef, products, meta) {
        const all = await collectShopReviewsAllStars(docRef, products, meta);
        return all.filter((r) => (Number(r.rating) || 5) <= 2).slice(0, 20);
    }

    async function persistAndSyncSnapshot(products, meta, catalogComplete, currentPage, openDash = false) {
        const store = getShopStore();
        const allShopReviews = await collectShopReviewsAllStars(
            typeof document !== 'undefined' ? document : null,
            products,
            meta
        );
        const realComplaints = allShopReviews.filter((r) => (Number(r.rating) || 5) <= 2).slice(0, 20);
        const rawMeta = {
            ...meta,
            reportedTotalProducts: shopState.reportedTotalProducts,
            reportedTotalReviews: meta.reportedTotalReviews ?? shopState.reportedTotalReviews,
            followerCount: meta.followerCount ?? shopState.followerCount,
            reportedTotalSold: meta.reportedTotalSold ?? shopState.reportedTotalSold,
            numericShopId: meta.numericShopId ?? shopState.numericShopId,
            reviewTabUrl: meta.reviewTabUrl ?? shopState.reviewTabUrl,
            catalogComplete,
            lastHarvestedPage: currentPage,
            includeOutOfStock: shopState.includeOutOfStock
        };
        const snapshot = store
            ? store.computeShopAnalytics(rawMeta, products, realComplaints)
            : {
                id: `${meta.marketplace}::${meta.shopSlug}`,
                ...rawMeta,
                totalActiveProducts: products.length,
                outOfStockCount: products.filter((p) => p.isOutOfStock).length,
                estMonthlySold: 0,
                estMonthlyRevenueIdr: 0,
                priceDistribution: [],
                categoryDistribution: [],
                topProducts: products,
                lowStarComplaints: realComplaints,
                updatedAt: new Date().toISOString()
            };

        shopState.lastShopId = snapshot.id;
        shopState.collectedCount = products.length;
        shopState.outOfStockCount = snapshot.outOfStockCount || 0;
        shopState.catalogComplete = Boolean(catalogComplete);
        shopState.lastHarvestedPage = currentPage;
        shopState.healthScore = snapshot.healthScore ?? null;
        shopState.paretoTop3Pct = snapshot.paretoTop3Pct ?? null;
        shopState.healthStatus = snapshot.healthStatus ?? null;

        if (store && typeof store.upsertShopSnapshot === 'function') {
            await store.upsertShopSnapshot(snapshot).catch(() => null);
        }
        if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
            await new Promise((resolve) => {
                chrome.runtime.sendMessage({ action: 'SAVE_SHOP_RESEARCH', snapshot }, () => resolve());
            });
            try {
                const topImg = products.find((p) => p && p.imageUrl)?.imageUrl || null;
                const dist = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
                for (const rv of allShopReviews) {
                    const k = String(Math.min(5, Math.max(1, Math.round(Number(rv.rating || 5)))));
                    dist[k] = (dist[k] || 0) + 1;
                }
                if (allShopReviews.length > 0) {
                    shopState.capturedReviewsCount = allShopReviews.length;
                    await new Promise((resolve) => {
                        chrome.runtime.sendMessage({
                            action: 'UPSERT_REVIEW_INTELLIGENCE',
                            record: {
                                entityType: 'shop',
                                entityKey: `shop:${String(snapshot.marketplace || 'shopee').toLowerCase()}:${String(snapshot.id || snapshot.shopSlug || '').toLowerCase()}`,
                                entityTitle: snapshot.shopName || snapshot.shopSlug || 'Toko Kompetitor',
                                marketplace: String(snapshot.marketplace || 'shopee').toLowerCase(),
                                sourceUrl: snapshot.shopUrl || meta.shopUrl || null,
                                storedImageUrl: topImg,
                                reviews: allShopReviews,
                                ratingDistribution: dist,
                                totalReviewsCaptured: allShopReviews.length,
                                updatedAt: new Date().toISOString()
                            }
                        }, () => resolve());
                    });
                }
            } catch (_) { }
            if (openDash) {
                chrome.runtime.sendMessage({
                    action: 'OPEN_DASHBOARD_WITH_SESSION',
                    target: 'riset-toko',
                    shopId: snapshot.id
                });
            }
        }
        return snapshot;
    }

    async function runShopReviewHarvest(options = {}) {
        if (shopState.harvestingReviews) return null;
        const docRef = options.doc || (typeof document !== 'undefined' ? document : null);
        const pageUrl = options.url || shopState.shopUrl || (typeof location !== 'undefined' ? location.href : '');
        const mkt = String(shopState.marketplace || 'shopee').toLowerCase();
        if (isShopBlocked(docRef)) {
            shopState.statusText = 'Tantangan keamanan terdeteksi. Panen ulasan dihentikan sesuai ADR-08.';
            shopState.statusError = true;
            render();
            return { ok: false, blocked: true };
        }

        shopState.harvestingReviews = true;
        shopState.statusError = false;
        shopState.statusText = mkt === 'tokopedia'
            ? 'Memanen ulasan toko dari tab /review Tokopedia...'
            : 'Memanen ulasan multi-bintang dari produk terlaris toko...';
        render();

        try {
            const meta = detectShopMeta(docRef || {}, pageUrl, {
                marketplace: mkt,
                shopSlug: shopState.shopSlug
            });
            const products = Array.isArray(options.products) && options.products.length > 0
                ? options.products
                : (Array.isArray(shopState.collectedProducts) && shopState.collectedProducts.length > 0
                    ? shopState.collectedProducts
                    : (docRef ? extractShopProducts(docRef, mkt, pageUrl) : []));
            const shopId = shopState.lastShopId || `${mkt}::${String(meta.shopSlug || 'toko').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'toko'}`;
            const localReviews = await collectShopReviewsAllStars(docRef, products, meta);

            let res = null;
            if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                res = await new Promise((resolve) => {
                    chrome.runtime.sendMessage({
                        action: 'HARVEST_SHOP_REVIEWS',
                        marketplace: mkt,
                        shopId,
                        shopSlug: meta.shopSlug,
                        shopName: meta.shopName || shopState.shopName,
                        shopUrl: pageUrl,
                        reviewTabUrl: meta.reviewTabUrl || shopState.reviewTabUrl,
                        numericShopId: meta.numericShopId || shopState.numericShopId,
                        reportedTotalReviews: meta.reportedTotalReviews || shopState.reportedTotalReviews,
                        topProducts: products.slice(0, 12),
                        existingReviews: localReviews
                    }, (reply) => resolve(reply || { ok: false }));
                });
            }

            if (res && res.ok) {
                shopState.capturedReviewsCount = Number(res.totalCaptured) || localReviews.length;
                const syncText = res.cloudSynced ? 'tersimpan ke Cloud' : 'tersimpan lokal';
                shopState.statusText = res.blocked
                    ? `Dihentikan (ADR-08): ${shopState.capturedReviewsCount} ulasan toko ${syncText}.`
                    : `${shopState.capturedReviewsCount} ulasan toko (${res.lowStarCount || 0} keluhan ★1-2) ${syncText}.`;
                if (options.openDashboard && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                    chrome.runtime.sendMessage({
                        action: 'OPEN_DASHBOARD_WITH_SESSION',
                        target: 'riset-toko',
                        shopId
                    });
                }
                return res;
            }
            shopState.statusText = localReviews.length > 0
                ? `${localReviews.length} ulasan toko tersimpan dari halaman aktif.`
                : 'Belum ada ulasan toko ditemukan pada halaman ini.';
            return res || { ok: localReviews.length > 0, totalCaptured: localReviews.length };
        } catch (err) {
            shopState.statusError = true;
            shopState.statusText = `Gagal memanen ulasan toko: ${err?.message || 'Kesalahan jaringan'}`;
            return { ok: false, error: err?.message };
        } finally {
            shopState.harvestingReviews = false;
            render();
        }
    }

    async function runShopAnalysis(options = {}) {
        if (shopState.analyzing) return;
        const docRef = options.doc || document;
        const pageUrl = options.url || shopState.shopUrl || (typeof location !== 'undefined' ? location.href : '');
        const politeWait = () => new Promise((r) => setTimeout(r, typeof options.stepDelayMs === 'number' ? options.stepDelayMs : (800 + Math.floor(Math.random() * 401))));

        if (isShopBlocked(docRef)) {
            shopState.statusText = 'Tantangan keamanan terdeteksi. Analisa dihentikan sesuai ADR-08.';
            shopState.statusError = true;
            await clearShopJob();
            render();
            return;
        }

        shopState.analyzing = true;
        shopState.stopRequested = false;
        shopState.statusError = false;
        shopState.statusText = 'Mengaktifkan tab Semua Produk & memanen katalog...';
        render();

        const itemsMap = new Map();
        if (options.loadMore && Array.isArray(shopState.collectedProducts)) {
            for (const it of shopState.collectedProducts) {
                if (it && it.url) itemsMap.set(it.url, it);
            }
        }
        if (Array.isArray(options.seedItems)) {
            for (const it of options.seedItems) {
                if (it && it.url && !itemsMap.has(it.url)) itemsMap.set(it.url, it);
            }
        }

        const meta = detectShopMeta(docRef, pageUrl, {
            marketplace: shopState.marketplace,
            shopSlug: shopState.shopSlug
        });
        if (meta.reportedTotalProducts) {
            shopState.reportedTotalProducts = meta.reportedTotalProducts;
        }

        let currentPage = Math.max(1, Number(options.currentPage) || (options.loadMore ? shopState.lastHarvestedPage : 1));
        let catalogComplete = false;
        const maxPages = Number(options.maxPages) || MAX_SHOP_PAGES;

        try {
            if (!options.loadMore && !options.skipTabSwitch) {
                await ensureAllProductsTabActive(docRef, shopState.marketplace);
            }

            const harvestCurrentDom = () => {
                const batch = extractShopProducts(docRef, shopState.marketplace, pageUrl);
                let added = 0;
                for (const it of batch) {
                    if (it && it.url && !itemsMap.has(it.url) && itemsMap.size < MAX_SHOP_CATALOG_ITEMS) {
                        itemsMap.set(it.url, it);
                        added += 1;
                    }
                }
                shopState.collectedCount = itemsMap.size;
                shopState.outOfStockCount = Array.from(itemsMap.values()).filter((x) => x.isOutOfStock).length;
                return { added, batchFp: batch.slice(0, 5).map((x) => x.url).join('|') };
            };

            for (let pageLoop = 0; pageLoop < maxPages && itemsMap.size < MAX_SHOP_CATALOG_ITEMS; pageLoop++) {
                if (shopState.stopRequested) break;
                if (isShopBlocked(docRef)) {
                    shopState.statusText = 'Verifikasi keamanan terdeteksi. Proses dihentikan.';
                    shopState.statusError = true;
                    break;
                }

                // Sweep viewport pada halaman aktif agar kartu lazy-load ter-render penuh
                for (let step = 0; step < 8; step++) {
                    if (shopState.stopRequested) break;
                    const res = harvestCurrentDom();
                    const reachedBottom = options.disableScroll === true || typeof window === 'undefined' ||
                        ((window.scrollY + (window.innerHeight || 800)) >= (Math.max(docRef.documentElement?.scrollHeight || 0, docRef.body?.scrollHeight || 0) - 220));
                    if (reachedBottom && res.added === 0 && step >= 1) break;

                    if (options.disableScroll !== true && typeof window !== 'undefined' && typeof window.scrollBy === 'function') {
                        window.scrollBy({ top: Math.max(520, Math.round((window.innerHeight || 800) * 0.78)), behavior: 'smooth' });
                    }
                    await politeWait();
                    if (shopState.stopRequested) break;
                    const afterScroll = harvestCurrentDom();
                    if (afterScroll.added === 0 && reachedBottom) break;
                }

                if (shopState.stopRequested || itemsMap.size >= MAX_SHOP_CATALOG_ITEMS) break;

                const nextBtn = findShopNextPageButton(docRef, shopState.marketplace);
                if (!nextBtn) {
                    catalogComplete = true;
                    break;
                }

                const prevFp = harvestCurrentDom().batchFp;
                const nextPage = currentPage + 1;
                shopState.statusText = `Berpindah ke halaman toko ${nextPage}...`;
                render();

                saveShopJob({
                    active: true,
                    marketplace: shopState.marketplace,
                    shopSlug: shopState.shopSlug,
                    currentPage: nextPage,
                    items: Array.from(itemsMap.values()),
                    updatedAt: Date.now()
                });

                await politeWait();
                if (shopState.stopRequested) break;

                if (typeof options.onNextPage === 'function') {
                    await options.onNextPage(nextPage);
                } else if (typeof nextBtn.click === 'function') {
                    nextBtn.click();
                }

                const changed = await waitForDomChange(docRef, () => {
                    if (isShopBlocked(docRef)) return true;
                    const cur = harvestCurrentDom().batchFp;
                    return Boolean(cur && cur !== prevFp);
                }, Number(options.pageWaitMs) || 8000);

                if (isShopBlocked(docRef)) {
                    shopState.statusText = 'Verifikasi keamanan terdeteksi saat paginasi. Proses dihentikan.';
                    shopState.statusError = true;
                    break;
                }
                if (!changed) {
                    catalogComplete = !findShopNextPageButton(docRef, shopState.marketplace);
                    break;
                }
                currentPage = nextPage;
                harvestCurrentDom();
                render();
            }

            if (itemsMap.size >= MAX_SHOP_CATALOG_ITEMS) {
                catalogComplete = true;
            }
            const products = Array.from(itemsMap.values());
            shopState.collectedProducts = products;
            if (!shopState.stopRequested && !shopState.statusError) {
                await clearShopJob();
            }
            const shouldHarvestDeepReviews = Boolean(
                shopState.includeDeepReviews
                && !options.skipDeepReviews
                && !shopState.stopRequested
                && !shopState.statusError
                && ['shopee', 'tokopedia'].includes(shopState.marketplace)
                && typeof chrome !== 'undefined'
                && chrome.runtime?.sendMessage
            );
            const openDashAtEnd = options.openDashboard !== false && !shopState.stopRequested;

            await persistAndSyncSnapshot(
                products,
                meta,
                catalogComplete && !shopState.stopRequested,
                currentPage,
                openDashAtEnd && !shouldHarvestDeepReviews
            );

            if (shouldHarvestDeepReviews) {
                await runShopReviewHarvest({
                    doc: docRef,
                    url: pageUrl,
                    products,
                    openDashboard: openDashAtEnd
                });
            } else if (!shopState.statusError && !shopState.stopRequested) {
                shopState.statusText = shopState.reportedTotalProducts
                    ? `${products.length} dari ${shopState.reportedTotalProducts} Produk dianalisis.`
                    : `${products.length} Produk dianalisis.`;
            }
        } finally {
            shopState.analyzing = false;
            render();
        }
    }

    function render() {
        if (!shadowRef) return;
        const host = shadowRef.host;
        if (shopState.hidden) {
            if (host) host.style.display = 'none';
            return;
        }
        if (host) host.style.display = 'block';

        const mktLabelMap = { shopee: 'Shopee', tokopedia: 'Tokopedia', lazada: 'Lazada', blibli: 'Blibli', tiktok_shop: 'TikTok Shop' };
        const mktLabel = mktLabelMap[shopState.marketplace] || 'Shopee';
        const progressLabel = shopState.collectedCount > 0
            ? (shopState.reportedTotalProducts
                ? `${shopState.collectedCount} dari ${shopState.reportedTotalProducts} Produk dianalisis`
                : `${shopState.collectedCount} Produk dianalisis`)
            : (shopState.reportedTotalProducts
                ? `Terdeteksi ${shopState.reportedTotalProducts} produk pada profil toko ini.`
                : 'Analisa katalog produk terlaris, stok habis, dan kesehatan toko.');
        const showParetoBadge = typeof shopState.healthScore === 'number' && typeof shopState.paretoTop3Pct === 'number';
        const showLoadMore = !shopState.analyzing && shopState.collectedCount > 0 && !shopState.catalogComplete;
        const showOosToggle = shopState.outOfStockCount > 0;
        const supportsDeepReviews = shopState.marketplace === 'shopee' || shopState.marketplace === 'tokopedia';
        const isTokopediaReviewTab = shopState.marketplace === 'tokopedia' && /\/review(?:[/?#]|$)/i.test(shopState.shopUrl || '');
        const reviewMetaHint = shopState.reportedTotalReviews
            ? ` · ${shopState.rating ? `★${shopState.rating} ` : ''}(${shopState.reportedTotalReviews.toLocaleString('id-ID')} penilaian)`
            : '';

        shadowRef.innerHTML = `
            <style>${SHOP_BAR_STYLES}</style>
            <section class="shop-card" aria-label="Shopping Intelligence Riset Toko">
                <div class="shop-left">
                    <span class="mkt-chip ${escapeHtml(shopState.marketplace)}">${escapeHtml(mktLabel)}</span>
                    <div>
                        <div class="shop-title">Riset Toko: ${escapeHtml(shopState.shopName || shopState.shopSlug || 'Toko Kompetitor')}</div>
                        <div class="shop-sub">${escapeHtml(progressLabel + reviewMetaHint)}</div>
                    </div>
                    ${showParetoBadge ? `<span class="health-pill ${shopState.paretoTop3Pct > 75 ? 'high-dep' : ''}" id="siShopHealthBadge">Health Score: ${shopState.healthScore}/100 · Top-3: ${shopState.paretoTop3Pct}%</span>` : ''}
                    ${shopState.capturedReviewsCount > 0 ? `<span class="health-pill" id="siShopReviewsBadge">Ulasan Tersimpan: ${shopState.capturedReviewsCount}</span>` : ''}
                    ${shopState.statusText ? `<span class="status-pill ${shopState.statusError ? 'warn' : ''}">${escapeHtml(shopState.statusText)}</span>` : ''}
                </div>
                <div class="shop-actions">
                    ${showOosToggle ? `
                        <label class="oos-toggle">
                            <input type="checkbox" data-role="toggle-include-oos" ${shopState.includeOutOfStock ? 'checked' : ''} />
                            <span>Sertakan produk habis (${shopState.outOfStockCount})</span>
                        </label>
                    ` : ''}
                    ${supportsDeepReviews ? `
                        <label class="oos-toggle">
                            <input type="checkbox" data-role="toggle-include-reviews" ${shopState.includeDeepReviews ? 'checked' : ''} />
                            <span>Sertakan ulasan toko</span>
                        </label>
                    ` : ''}
                    ${shopState.analyzing ? `
                        <button type="button" class="btn btn-primary" data-action="stop-shop-harvest">
                            Mengumpulkan... klik untuk berhenti
                        </button>
                    ` : `
                        <button type="button" class="btn btn-vermilion" data-action="analyze-shop">
                            Analisa Toko Ini &amp; Kirim ke Dashboard
                        </button>
                    `}
                    ${supportsDeepReviews && !shopState.analyzing ? `
                        <button type="button" class="btn" data-action="harvest-shop-reviews" ${shopState.harvestingReviews ? 'disabled' : ''}>
                            ${shopState.harvestingReviews ? 'Memanen Ulasan...' : (isTokopediaReviewTab ? 'Panen Ulasan Halaman Ini' : 'Panen Ulasan Toko')}
                        </button>
                    ` : ''}
                    ${showLoadMore ? `
                        <button type="button" class="btn" data-action="load-more-shop">
                            + Muat lebih banyak
                        </button>
                    ` : ''}
                    <button type="button" class="btn" data-action="hide-shop-bar">Sembunyikan</button>
                </div>
            </section>
        `;
    }

    function bindEvents(shadow) {
        shadow.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-action');
            if (action === 'hide-shop-bar') {
                shopState.hidden = true;
                render();
                return;
            }
            if (action === 'analyze-shop') {
                void runShopAnalysis();
                return;
            }
            if (action === 'stop-shop-harvest') {
                void stopShopAnalysis();
                return;
            }
            if (action === 'load-more-shop') {
                void runShopAnalysis({ loadMore: true });
                return;
            }
            if (action === 'harvest-shop-reviews') {
                void runShopReviewHarvest({ openDashboard: false });
            }
        });

        shadow.addEventListener('change', async (e) => {
            const target = e.target;
            const role = target?.getAttribute?.('data-role');
            if (role === 'toggle-include-reviews') {
                shopState.includeDeepReviews = Boolean(target.checked);
                return;
            }
            if (!target || role !== 'toggle-include-oos') return;
            shopState.includeOutOfStock = Boolean(target.checked);
            if (Array.isArray(shopState.collectedProducts) && shopState.collectedProducts.length > 0) {
                const meta = {
                    marketplace: shopState.marketplace,
                    shopSlug: shopState.shopSlug,
                    shopName: shopState.shopName,
                    shopUrl: shopState.shopUrl,
                    location: shopState.location,
                    badge: shopState.badge,
                    rating: shopState.rating
                };
                await persistAndSyncSnapshot(
                    shopState.collectedProducts,
                    meta,
                    shopState.catalogComplete,
                    shopState.lastHarvestedPage,
                    false
                );
            }
            render();
        });
    }

    function mountShopResearchBar(options = {}) {
        const doc = options.doc || (typeof document !== 'undefined' ? document : null);
        const pageUrl = options.url || (typeof location !== 'undefined' ? location.href : '');
        const classifier = getClassifier();
        const info = options.pageInfo || (classifier?.classifyPageType ? classifier.classifyPageType(pageUrl) : null);
        if (!doc || !doc.body || !info || info.pageType !== 'SHOP') return false;
        if (!['shopee', 'tokopedia', 'lazada', 'blibli'].includes(info.marketplace)) return false;

        const meta = detectShopMeta(doc, pageUrl, info);
        const shopChanged =
            Boolean(shopState.marketplace && shopState.marketplace !== meta.marketplace) ||
            Boolean(shopState.shopSlug && shopState.shopSlug.toLowerCase() !== String(meta.shopSlug || '').toLowerCase());
        if (shopChanged) {
            shopState.collectedProducts = [];
            shopState.collectedCount = 0;
            shopState.outOfStockCount = 0;
            shopState.lastHarvestedPage = 0;
            shopState.catalogComplete = false;
            shopState.healthScore = null;
            shopState.paretoTop3Pct = null;
            shopState.paretoFlag = null;
            shopState.statusText = '';
            shopState.error = null;
        }
        shopState.marketplace = meta.marketplace;
        shopState.shopSlug = meta.shopSlug;
        shopState.shopName = meta.shopName;
        shopState.shopUrl = pageUrl;
        shopState.location = meta.location || null;
        shopState.badge = meta.badge || null;
        shopState.rating = meta.rating || null;
        shopState.reportedTotalProducts = meta.reportedTotalProducts || null;
        shopState.reportedTotalReviews = meta.reportedTotalReviews || null;
        shopState.followerCount = meta.followerCount || null;
        shopState.reportedTotalSold = meta.reportedTotalSold || null;
        shopState.numericShopId = meta.numericShopId || null;
        shopState.reviewTabUrl = meta.reviewTabUrl || null;
        shopState.hidden = false;

        let host = doc.getElementById(HOST_ID);
        if (!host) {
            host = doc.createElement('div');
            host.id = HOST_ID;
            const anchor = findShopAnchor(doc, shopState.marketplace);
            if (anchor && anchor.mode === 'after' && anchor.el.parentElement) {
                anchor.el.insertAdjacentElement('afterend', host);
            } else if (anchor && anchor.mode === 'before' && anchor.el.parentElement) {
                anchor.el.insertAdjacentElement('beforebegin', host);
            } else {
                doc.body.prepend(host);
            }
            shadowRef = host.attachShadow({ mode: 'open' });
            bindEvents(shadowRef);
        } else if (!shadowRef && host.shadowRoot) {
            shadowRef = host.shadowRoot;
        }
        render();
        return true;
    }

    if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof module === 'undefined') {
        const tryMount = async () => {
            const cls = getClassifier();
            const info = cls?.classifyPageType ? cls.classifyPageType(location.href) : null;
            if (info && info.pageType === 'SHOP') {
                mountShopResearchBar({ url: location.href, pageInfo: info });
                try {
                    const job = await loadShopJob();
                    if (
                        job &&
                        job.active &&
                        Date.now() - (job.updatedAt || 0) < 180000 &&
                        job.marketplace === info.marketplace &&
                        String(job.shopSlug || '').toLowerCase() === String(info.shopSlug || '').toLowerCase()
                    ) {
                        void runShopAnalysis({
                            loadMore: true,
                            seedItems: job.items || [],
                            currentPage: job.currentPage || 2,
                            skipTabSwitch: true
                        });
                    }
                } catch (_) { }
            }
        };
        setTimeout(tryMount, 850);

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
                    if (info && info.pageType === 'SHOP') {
                        const sameShop = String(info.shopSlug || '').toLowerCase() === String(shopState.shopSlug || '').toLowerCase()
                            && info.marketplace === shopState.marketplace;
                        if ((!sameShop || !document.getElementById(HOST_ID)) && !shopState.analyzing) {
                            mountShopResearchBar({ url: location.href, pageInfo: info });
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
        SHOP_JOB_STORAGE_KEY,
        findShopAnchor,
        detectShopMeta,
        detectOutOfStockCard,
        findShopNextPageButton,
        extractShopProducts,
        extractTokopediaShopReviewsFromDom,
        collectShopReviewsAllStars,
        runShopReviewHarvest,
        mountShopResearchBar,
        runShopAnalysis,
        stopShopAnalysis,
        saveShopJob,
        loadShopJob,
        clearShopJob,
        getState: () => ({ ...shopState })
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    root.ShopResearchBar = api;
    if (typeof window !== 'undefined') {
        window.ShopResearchBar = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
