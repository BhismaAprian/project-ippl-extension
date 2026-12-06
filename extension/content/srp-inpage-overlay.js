/**
 * extension/content/srp-inpage-overlay.js
 *
 * In-Page Shopee/Marketplace SRP Market Research UI terisolasi di dalam Shadow DOM (NFR-09 Amandemen & ADR-23):
 * 1. #si-srp-market-host: Kartu Riset Market tepat di bawah bar Urutkan Shopee (Skor Peluang 0-100, 4 sub-indikator,
 *    accordion penjelasan, 6 kotak angka ringkasan, 2 diagram 8-10 batang interaktif + klik-batang filter,
 *    kontrol Urutkan/Filter/Validasi Exa+Gemini + 4 tombol ikon [Urutkan Ulang, Buka Side Panel, CSV 16 kolom, Prompt AI],
 *    dan grid Peringkat Seluruh Produk lintas halaman dengan 3 tombol hover termasuk Kecualikan Produk).
 * 2. #si-srp-floating-pill: Mini-panel melayang collapsible di pojok kanan bawah dengan progres, Restart,
 *    Buka Side Panel, + Muat Lebih Banyak (+200), dan Keyword terakhir (N) dengan konfirmasi hapus 2 langkah.
 *
 * Kepatuhan: UMD-Lite IIFE (ADR-02), 0 inline event handler (MV3 CSP), CORS-safe via Service Worker relay.
 */

(function (root) {
    'use strict';

    if (typeof window !== 'undefined' && typeof module === 'undefined' && window.__SI_SRP_INPAGE_OVERLAY_LOADED__) {
        return;
    }
    if (typeof window !== 'undefined' && typeof module === 'undefined') {
        window.__SI_SRP_INPAGE_OVERLAY_LOADED__ = true;
    }

    const MARKET_HOST_ID = 'si-srp-market-host';
    const FLOATING_HOST_ID = 'si-srp-floating-pill';

    function getStore() {
        return (typeof window !== 'undefined' && window.KeywordResearchStore) || root.KeywordResearchStore || null;
    }

    function getCollector() {
        return (typeof window !== 'undefined' && window.SrpCollector) || root.SrpCollector || null;
    }

    function getClassifier() {
        return (typeof window !== 'undefined' && window.PdpUrlClassifier) || root.PdpUrlClassifier || null;
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatRp(val) {
        const n = Number(val);
        if (!Number.isFinite(n) || n <= 0) return '-';
        return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
    }

    function formatShortRp(val) {
        const n = Number(val);
        if (!Number.isFinite(n) || n <= 0) return '-';
        if (n >= 1000000000) return `Rp ${(n / 1000000000).toFixed(2).replace(/\.0+$/, '').replace('.', ',')} M`;
        if (n >= 1000000) return `Rp ${(n / 1000000).toFixed(n >= 10000000 ? 1 : 2).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1').replace('.', ',')} jt`;
        if (n >= 1000) return `Rp ${Math.round(n / 1000).toLocaleString('id-ID')} rb`;
        return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
    }

    function buildSimilarSearchUrl(title, marketplace) {
        const cleanQuery = String(title || '')
            .replace(/[^\w\s]/g, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 2)
            .slice(0, 4)
            .join(' ');
        const q = encodeURIComponent(cleanQuery || 'produk');
        const m = String(marketplace || 'shopee').toLowerCase();
        if (m === 'tokopedia') return `https://www.tokopedia.com/search?st=product&q=${q}`;
        if (m === 'lazada') return `https://www.lazada.co.id/catalog/?q=${q}`;
        if (m === 'blibli') return `https://www.blibli.com/cari/${q}`;
        return `https://shopee.co.id/search?keyword=${q}`;
    }

    /**
     * Mencari titik jangkar injeksi kartu Riset Market tepat di bawah bar Urutkan Shopee
     * (atau di atas kontainer utama daftar produk pada marketplace lain).
     */
    function findSortBarAnchor(doc) {
        if (!doc || typeof doc.querySelector !== 'function') return null;
        const directSelectors = [
            '.shopee-sort-bar',
            '[class*="shopee-sort-bar"]',
            '[data-testid="srp-sort-bar"]',
            '[data-testid="dweb-sort-bar"]'
        ];
        for (const sel of directSelectors) {
            try {
                const el = doc.querySelector(sel);
                if (el && el.parentElement) {
                    return { mode: 'after', el };
                }
            } catch (_) { }
        }

        // Heuristik teks bar Urutkan Shopee ("Urutkan" + "Terkait" / "Terlaris")
        try {
            const candidates = Array.from(doc.querySelectorAll('div, section'));
            const sortContainer = candidates.find((el) => {
                const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
                return txt.length >= 20 && txt.length <= 180
                    && /\bUrutkan\b/i.test(txt)
                    && (/\bTerkait\b/i.test(txt) || /\bTerlaris\b/i.test(txt));
            });
            if (sortContainer && sortContainer.parentElement) {
                return { mode: 'after', el: sortContainer };
            }
        } catch (_) { }

        // Fallback: di atas grid hasil pencarian
        const gridSelectors = [
            '.shopee-search-item-result__items',
            '[data-testid="divSRPContentProducts"]',
            '[data-qa-locator="general-products"]',
            '#grid',
            'main'
        ];
        for (const sel of gridSelectors) {
            try {
                const el = doc.querySelector(sel);
                if (el && el.parentElement) {
                    return { mode: 'before', el };
                }
            } catch (_) { }
        }

        return doc.body ? { mode: 'prepend', el: doc.body } : null;
    }

    const MARKET_STYLES = `
        :host { all: initial; display: block; width: 100%; margin: 14px 0 18px; font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1A1918; font-size: 14px; line-height: 1.45; box-sizing: border-box; }
        *, *::before, *::after { box-sizing: border-box; }
        .hidden { display: none !important; }
        .si-card { background: #FFFFFF; border: 2px solid #1A1918; border-radius: 16px; box-shadow: 4px 4px 0 #1A1918; padding: 16px 18px; display: flex; flex-direction: column; gap: 14px; }
        .si-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; border-bottom: 1.5px solid #E6E6E0; padding-bottom: 10px; }
        .si-head-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .si-title { font-size: 17px; font-weight: 800; color: #1A1918; margin: 0; }
        .si-kw-badge { background: #EBF7EE; color: #166534; border: 1.5px solid #166534; border-radius: 999px; padding: 3px 10px; font-size: 12.5px; font-weight: 700; }
        .si-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .si-btn { font-family: inherit; font-size: 13px; font-weight: 700; padding: 7px 13px; border-radius: 999px; border: 1.5px solid #1A1918; background: #FFFFFF; color: #1A1918; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; transition: background 140ms ease, transform 100ms ease; }
        .si-btn:hover { background: #F4F4F2; }
        .si-btn:disabled { opacity: 0.55; cursor: not-allowed; }
        .si-btn-primary { background: #00AA5B; color: #FFFFFF; border-color: #1A1918; }
        .si-btn-primary:hover { background: #047857; }
        .si-btn-dark { background: #1A1918; color: #FFFFFF; }
        .si-btn-dark:hover { background: #2E2D2B; }
        .si-btn-success { background: #166534 !important; color: #FFFFFF !important; border-color: #166534 !important; }
        .si-btn-icon { padding: 7px 11px; border-radius: 10px; font-size: 12.5px; }
        .si-btn-round { width: 30px; height: 30px; padding: 0; border-radius: 50%; justify-content: center; background: #FDECEC; color: #B91C1C; border-color: #B91C1C; font-size: 13px; font-weight: 800; }
        .si-opp-wrap { background: #F9F9F7; border: 1.5px solid #DCDCD4; border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
        .si-opp-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
        .si-opp-score-row { display: flex; align-items: center; gap: 12px; }
        .si-opp-score { font-size: 26px; font-weight: 800; background: #00AA5B; color: #FFFFFF; border: 2px solid #1A1918; border-radius: 12px; padding: 4px 12px; line-height: 1.1; font-variant-numeric: tabular-nums; }
        .si-opp-label { font-size: 16px; font-weight: 700; color: #1A1918; }
        .si-opp-cat { font-size: 13px; font-weight: 700; color: #047857; }
        .si-acc-btn { background: transparent; border: none; color: #52524C; font-size: 12.5px; font-weight: 700; cursor: pointer; text-decoration: underline; padding: 4px 0; }
        .si-acc-body { font-size: 13px; color: #52524C; background: #FFFFFF; border: 1px solid #E6E6E0; border-radius: 8px; padding: 10px 12px; }
        .si-subgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
        .si-subcard { background: #FFFFFF; border: 1px solid #DCDCD4; border-left: 4px solid #00AA5B; border-radius: 8px; padding: 8px 10px; }
        .si-subcard.yellow { border-left-color: #F59E0B; }
        .si-subcard.red { border-left-color: #EF4444; }
        .si-k-label { font-size: 12px; color: #52524C; font-weight: 600; }
        .si-k-val { font-size: 14.5px; font-weight: 800; color: #1A1918; margin-top: 2px; font-variant-numeric: tabular-nums; }
        .si-sum6 { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
        .si-sum6-box { background: #F9F9F7; border: 1.5px solid #E6E6E0; border-radius: 10px; padding: 9px 10px; }
        .si-charts-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
        .si-charts-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; position: relative; }
        .si-chart-card { background: #F9F9F7; border: 1.5px solid #DCDCD4; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 8px; position: relative; }
        .si-chart-title { font-size: 14px; font-weight: 700; color: #1A1918; display: flex; justify-content: space-between; align-items: center; }
        .si-chart-hint { font-size: 12px; color: #52524C; font-weight: 500; }
        .si-bars { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 6px; height: 142px; align-items: stretch; padding: 8px 4px 4px; background: #FFFFFF; border: 1px solid #E6E6E0; border-radius: 8px; }
        .si-bar-col { display: flex; flex-direction: column; align-items: center; height: 100%; gap: 4px; cursor: pointer; min-width: 0; border: none; background: transparent; padding: 0; font-family: inherit; }
        .si-bar-track { flex: 1; width: 100%; display: flex; align-items: flex-end; justify-content: center; min-height: 0; }
        .si-bar-fill { width: 100%; max-width: 28px; background: #00AA5B; border: 1.5px solid #1A1918; border-radius: 4px 4px 0 0; min-height: 6px; transition: background 140ms ease, height 200ms ease; }
        .si-bar-col:hover .si-bar-fill, .si-bar-col:focus-visible .si-bar-fill { background: #D44318; }
        .si-bar-col.active .si-bar-fill { background: #D44318; box-shadow: 0 0 0 2px #FFE600; }
        .si-bar-lbl { font-size: 12px; color: #52524C; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
        .si-tooltip { position: absolute; left: 12px; right: 12px; bottom: 10px; background: #1A1918; color: #FFFFFF; font-size: 12.5px; font-weight: 600; padding: 7px 11px; border-radius: 8px; z-index: 20; pointer-events: none; box-shadow: 0 4px 12px rgba(0,0,0,0.22); }
        .si-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 10px 12px; background: #F4F4F2; border: 1.5px solid #DCDCD4; border-radius: 12px; }
        .si-toolbar-group { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .si-select { font-family: inherit; font-size: 13px; font-weight: 600; padding: 6px 10px; border: 1.5px solid #1A1918; border-radius: 8px; background: #FFFFFF; color: #1A1918; }
        .si-range-pill { display: inline-flex; align-items: center; gap: 6px; background: #FEF3C7; color: #92400E; border: 1.5px solid #92400E; border-radius: 999px; padding: 4px 10px; font-size: 12px; font-weight: 700; }
        .si-diag-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        .si-diag-box { background: #F9F9F7; border: 1.5px solid #DCDCD4; border-radius: 10px; padding: 10px 12px; font-size: 13px; color: #1A1918; }
        .si-diag-box ul { margin: 6px 0 0; padding-left: 16px; }
        .si-diag-box a { color: #0C4A6E; text-decoration: underline; }
        .si-rank-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
        .si-rank-title { font-size: 16px; font-weight: 800; color: #1A1918; margin: 0; }
        .si-prod-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
        .si-prod-card { background: #FFFFFF; border: 1.5px solid #DCDCD4; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; transition: opacity 150ms ease, border-color 150ms ease; position: relative; }
        .si-prod-card:hover { border-color: #1A1918; }
        .si-prod-card.excluded { opacity: 0.48; filter: grayscale(0.65); border-style: dashed; }
        .si-prod-img-wrap { position: relative; width: 100%; aspect-ratio: 1 / 1; background: #F4F4F2; overflow: hidden; }
        .si-prod-img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .si-prod-rank { position: absolute; top: 6px; left: 6px; background: #1A1918; color: #FFFFFF; font-size: 12px; font-weight: 800; padding: 2px 7px; border-radius: 6px; }
        .si-hover-actions { position: absolute; inset: 0; background: rgba(26, 25, 24, 0.72); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 10px; opacity: 0; transition: opacity 150ms ease; }
        .si-prod-img-wrap:hover .si-hover-actions, .si-prod-img-wrap:focus-within .si-hover-actions, .si-prod-card.excluded .si-hover-actions { opacity: 1; }
        .si-hover-btn { width: 100%; max-width: 150px; justify-content: center; font-family: inherit; font-size: 12px; font-weight: 700; padding: 6px 10px; border-radius: 8px; border: 1.5px solid #1A1918; background: #FFFFFF; color: #1A1918; text-decoration: none; cursor: pointer; display: inline-flex; align-items: center; }
        .si-hover-btn:hover { background: #FFE600; }
        .si-hover-btn.exclude { background: #FDECEC; color: #B91C1C; border-color: #B91C1C; }
        .si-hover-btn.include { background: #EBF7EE; color: #166534; border-color: #166534; }
        .si-prod-body { padding: 10px; display: flex; flex-direction: column; gap: 5px; flex: 1; }
        .si-prod-title { font-size: 13.5px; font-weight: 600; color: #1A1918; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 36px; }
        .si-prod-price { font-size: 15px; font-weight: 800; color: #D44318; font-variant-numeric: tabular-nums; }
        .si-prod-meta { font-size: 12px; color: #52524C; display: flex; flex-wrap: wrap; gap: 6px; }
        .si-prod-m4 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; margin-top: auto; padding-top: 6px; }
        .si-m4-box { background: #F9F9F7; border: 1px solid #E6E6E0; border-radius: 6px; padding: 5px 6px; }
        .si-m4-lbl { font-size: 12px; color: #52524C; }
        .si-m4-val { font-size: 12.5px; font-weight: 800; color: #1A1918; font-variant-numeric: tabular-nums; }
        @media (max-width: 1120px) { .si-sum6 { grid-template-columns: repeat(3, minmax(0, 1fr)); } .si-prod-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } .si-subgrid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 780px) { .si-charts-grid, .si-diag-row { grid-template-columns: 1fr; } .si-prod-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    `;

    const PILL_STYLES = `
        :host { all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 13.5px; color: #1A1918; }
        *, *::before, *::after { box-sizing: border-box; }
        .hidden { display: none !important; }
        .pill-card { width: 320px; max-width: calc(100vw - 24px); background: #FFFFFF; border: 2px solid #1A1918; border-radius: 14px; box-shadow: 4px 4px 0 #1A1918; overflow: hidden; }
        .pill-card.collapsed { width: auto; }
        .pill-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; background: #1A1918; color: #FFFFFF; cursor: pointer; }
        .pill-brand { display: flex; align-items: center; gap: 7px; font-size: 13.5px; font-weight: 700; }
        .pill-dot { width: 9px; height: 9px; border-radius: 50%; background: #00AA5B; display: inline-block; }
        .pill-dot.busy { background: #FFE600; }
        .pill-toggle { border: 1px solid rgba(255,255,255,0.4); background: transparent; color: #FFFFFF; border-radius: 6px; width: 26px; height: 24px; font-size: 13px; font-weight: 700; cursor: pointer; }
        .pill-body { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
        .pill-prog-top { display: flex; justify-content: space-between; align-items: center; font-size: 13px; font-weight: 700; }
        .pill-track { width: 100%; height: 8px; background: #EFEFEA; border-radius: 999px; overflow: hidden; border: 1px solid #DCDCD4; }
        .pill-fill { height: 100%; background: #00AA5B; transition: width 220ms ease; }
        .pill-kw-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
        .pill-kw-tag { background: #EBF7EE; color: #166534; border: 1px solid #166534; border-radius: 999px; padding: 3px 9px; font-size: 12px; font-weight: 700; max-width: 195px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .pill-btn { font-family: inherit; font-size: 12.5px; font-weight: 700; padding: 7px 10px; border-radius: 9px; border: 1.5px solid #1A1918; background: #FFFFFF; color: #1A1918; cursor: pointer; text-align: center; }
        .pill-btn:hover { background: #F4F4F2; }
        .pill-btn:disabled { opacity: 0.55; cursor: not-allowed; }
        .pill-btn-primary { background: #00AA5B; color: #FFFFFF; width: 100%; }
        .pill-btn-primary:hover { background: #047857; }
        .pill-btn-dark { background: #1A1918; color: #FFFFFF; width: 100%; }
        .pill-btn-xs { padding: 4px 8px; font-size: 12px; }
        .pill-hist-title { font-size: 12px; font-weight: 700; color: #52524C; margin-bottom: 5px; }
        .pill-chips { display: flex; flex-wrap: wrap; gap: 5px; max-height: 92px; overflow-y: auto; }
        .pill-chip { display: inline-flex; align-items: center; gap: 3px; border: 1.5px solid #1A1918; border-radius: 999px; padding: 2px 7px; font-size: 12px; font-weight: 600; background: #FFFFFF; color: #1A1918; }
        .pill-chip.active { background: #00AA5B; color: #FFFFFF; }
        .pill-chip-btn { border: none; background: transparent; color: inherit; font: inherit; cursor: pointer; padding: 1px 3px; }
        .pill-chip-del { border: none; background: transparent; color: inherit; font-size: 13px; font-weight: 800; cursor: pointer; padding: 0 3px; }
        .pill-confirm-btn { border: 1px solid #1A1918; border-radius: 5px; background: #FFFFFF; color: #1A1918; font-size: 12px; font-weight: 700; padding: 1px 5px; cursor: pointer; }
        .pill-confirm-btn.yes { background: #DC2626; color: #FFFFFF; }
    `;

    const uiState = {
        marketplace: 'shopee',
        keyword: '',
        pageUrl: '',
        sessionId: '',
        status: 'idle',
        currentPage: 1,
        targetCount: 40,
        estimatedTotal: 200,
        notice: '',
        items: [],
        excludedIds: [],
        metricKey: 'revenue_30d',
        sortBy: 'avg_monthly_revenue',
        filterBy: 'all',
        activeRangeFilter: null,
        showScoreGuide: false,
        showAllProducts: false,
        cardHidden: false,
        pillCollapsed: false,
        copySuccess: false,
        pendingDeleteId: null,
        history: [],
        exaDiag: null,
        geminiInsight: null,
        validatingCloud: false
    };

    let marketShadow = null;
    let pillShadow = null;
    let observer = null;
    let observeTimer = null;

    function buildCurrentSessionObject() {
        return {
            id: uiState.sessionId,
            keyword: uiState.keyword,
            marketplace: uiState.marketplace,
            url: uiState.pageUrl,
            items: uiState.items,
            excludedIds: uiState.excludedIds
        };
    }

    function ensureHostsMounted(doc = document) {
        if (!doc || !doc.body) return;

        let marketHost = doc.getElementById(MARKET_HOST_ID);
        if (!marketHost) {
            marketHost = doc.createElement('div');
            marketHost.id = MARKET_HOST_ID;
            const anchor = findSortBarAnchor(doc);
            if (anchor && anchor.mode === 'after' && anchor.el.parentElement) {
                anchor.el.insertAdjacentElement('afterend', marketHost);
            } else if (anchor && anchor.mode === 'before' && anchor.el.parentElement) {
                anchor.el.insertAdjacentElement('beforebegin', marketHost);
            } else {
                doc.body.prepend(marketHost);
            }
            marketShadow = marketHost.attachShadow({ mode: 'open' });
            bindMarketShadowEvents(marketShadow);
        } else if (!marketShadow && marketHost.shadowRoot) {
            marketShadow = marketHost.shadowRoot;
        }

        let pillHost = doc.getElementById(FLOATING_HOST_ID);
        if (!pillHost) {
            pillHost = doc.createElement('div');
            pillHost.id = FLOATING_HOST_ID;
            doc.body.appendChild(pillHost);
            pillShadow = pillHost.attachShadow({ mode: 'open' });
            bindPillShadowEvents(pillShadow);
        } else if (!pillShadow && pillHost.shadowRoot) {
            pillShadow = pillHost.shadowRoot;
        }
    }

    function renderMarketCard() {
        if (!marketShadow) return;
        const store = getStore();
        const hostEl = marketShadow.host;
        if (uiState.cardHidden) {
            if (hostEl) hostEl.style.display = 'none';
            return;
        }
        if (hostEl) hostEl.style.display = 'block';

        const opp = store
            ? store.computeMarketOpportunity(uiState.items, uiState.excludedIds)
            : { score: 0, categoryLabel: 'Menunggu Data', activeCount: 0, excludedCount: 0, subCards: [], summary6: { totalProducts: 0, minPrice: 0, maxPrice: 0, medianPrice: 0, marketSizeEst30d: 0, avgRevenueEst30d: 0, monthlySoldEst: 0, ageRangeLabel: '-' } };

        const ageBuckets = store ? store.buildListingAgeBuckets(uiState.items, uiState.metricKey, uiState.excludedIds) : [];
        const priceBuckets = store ? store.buildPriceRangeBuckets(uiState.items, uiState.metricKey, uiState.excludedIds, 8) : [];
        const rankedItems = store
            ? store.sortAndFilterItems(uiState.items, {
                sortBy: uiState.sortBy,
                filterBy: uiState.filterBy,
                activeRangeFilter: uiState.activeRangeFilter
            })
            : uiState.items;

        const exSet = new Set(uiState.excludedIds);
        const s6 = opp.summary6;
        const isCollecting = uiState.status === 'collecting' || uiState.status === 'paginating' || uiState.status === 'waiting';
        const isRateLimited = uiState.status === 'paused_rate_limit' || uiState.status === 'rate_limited_paused';

        const renderChartBars = (buckets, axis) => {
            if (!buckets || buckets.length === 0) {
                return '<div style="grid-column:1/-1;display:flex;align-items:center;justify-content:center;font-size:12.5px;color:#52524C;">Menunggu data produk...</div>';
            }
            const maxVal = Math.max(1, ...buckets.map((b) => Number(b.value) || 0));
            return buckets.map((b, idx) => {
                const pct = Math.max(6, Math.round(((Number(b.value) || 0) / maxVal) * 100));
                const valTxt = uiState.metricKey === 'revenue_30d' ? formatRp(b.value) : `${Number(b.value || 0).toLocaleString('id-ID')}`;
                const isActive = uiState.activeRangeFilter
                    && uiState.activeRangeFilter.axis === axis
                    && uiState.activeRangeFilter.label === b.label;
                const tip = `${b.label} · ${valTxt} · ${b.count} produk`;
                return `
                    <button type="button" class="si-bar-col ${isActive ? 'active' : ''}" data-action="bar-filter" data-axis="${axis}" data-idx="${idx}" data-min="${b.min}" data-max="${b.max === null ? '' : b.max}" data-label="${escapeHtml(b.label)}" data-tip="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}">
                        <div class="si-bar-track"><div class="si-bar-fill" style="height:${pct}%;"></div></div>
                        <span class="si-bar-lbl">${escapeHtml(b.label)}</span>
                    </button>
                `;
            }).join('');
        };

        const displayLimit = uiState.showAllProducts ? rankedItems.length : Math.min(rankedItems.length, 60);
        const visibleGrid = rankedItems.slice(0, displayLimit);

        const productCardsHtml = visibleGrid.map((rawIt, idx) => {
            const it = store ? (store.normalizeItem(rawIt, uiState.marketplace) || rawIt) : rawIt;
            const isExcluded = exSet.has(it.url);
            const priceText = (it.hasPriceRange && it.priceMax > it.priceMin)
                ? `${formatShortRp(it.priceMin)} – ${formatShortRp(it.priceMax)}`
                : formatRp(it.price);
            const reviewerPct = it.soldCount > 0 ? Math.min(100, Math.round(((it.reviewCount || 0) / it.soldCount) * 100)) : 0;
            const similarUrl = buildSimilarSearchUrl(it.title, uiState.marketplace);
            const mSold = store ? store.computeMonthlySold(it) : (it.monthlySoldEst || 0);
            const mRev = (Number(it.price) || 0) * mSold;
            const totalSold = store ? store.parseSoldNumber(it.soldCount ?? it.sold) : (it.soldCount || 0);
            const ageM = store ? store.estimateListingAgeMonths(it) : (it.listingAgeMonths || 1);
            const avgRevMonth = ageM > 0 ? Math.round(((Number(it.price) || 0) * totalSold) / ageM) : mRev;

            return `
                <article class="si-prod-card ${isExcluded ? 'excluded' : ''}" data-prod-url="${escapeHtml(it.url)}">
                    <div class="si-prod-img-wrap">
                        ${it.imageUrl ? `<img class="si-prod-img" src="${escapeHtml(it.imageUrl)}" alt="${escapeHtml(it.title)}" loading="lazy" />` : ''}
                        <span class="si-prod-rank">#${idx + 1}</span>
                        <div class="si-hover-actions">
                            <a class="si-hover-btn" href="${escapeHtml(it.url)}" target="_blank" rel="noopener noreferrer">Lihat Produk</a>
                            <a class="si-hover-btn" href="${escapeHtml(similarUrl)}" target="_blank" rel="noopener noreferrer">Produk Serupa</a>
                            <button type="button" class="si-hover-btn ${isExcluded ? 'include' : 'exclude'}" data-action="toggle-exclude" data-url="${escapeHtml(it.url)}">
                                ${isExcluded ? 'Tampilkan Produk' : 'Kecualikan Produk'}
                            </button>
                        </div>
                    </div>
                    <div class="si-prod-body">
                        <div class="si-prod-title" title="${escapeHtml(it.title)}">${escapeHtml(it.title)}</div>
                        <div class="si-prod-price">${escapeHtml(priceText)}</div>
                        <div class="si-prod-meta">
                            <span>Umur: ${ageM} bln</span>
                            <span>★ ${it.rating || '-'} (${it.reviewCount || 0} · ${reviewerPct}%)</span>
                            ${it.likesCount ? `<span>♥ ${it.likesCount}</span>` : ''}
                            ${it.location ? `<span>${escapeHtml(it.location)}</span>` : ''}
                            ${it.shopName ? `<span>${escapeHtml(it.shopName)}</span>` : ''}
                        </div>
                        <div class="si-prod-m4">
                            <div class="si-m4-box"><div class="si-m4-lbl">Terjual/Bln</div><div class="si-m4-val">~${mSold.toLocaleString('id-ID')}</div></div>
                            <div class="si-m4-box"><div class="si-m4-lbl">Omzet/Bln</div><div class="si-m4-val">~${formatShortRp(mRev)}</div></div>
                            <div class="si-m4-box"><div class="si-m4-lbl">Total Terjual</div><div class="si-m4-val">${totalSold.toLocaleString('id-ID')}</div></div>
                            <div class="si-m4-box"><div class="si-m4-lbl">Rata-rata/Bln</div><div class="si-m4-val">~${formatShortRp(avgRevMonth)}</div></div>
                        </div>
                    </div>
                </article>
            `;
        }).join('');

        const exaBoxHtml = uiState.exaDiag
            ? `<div class="si-diag-box">
                <div><strong>Diagnostik Exa API:</strong> ${escapeHtml(uiState.exaDiag.statusText)} (${uiState.exaDiag.latencyMs || 0} ms) · ${(uiState.exaDiag.results || []).length} referensi lintas marketplace</div>
                ${(uiState.exaDiag.results || []).length > 0
                    ? `<ul>${uiState.exaDiag.results.slice(0, 4).map((r) => `<li><a href="${escapeHtml(r.url || '#')}" target="_blank" rel="noopener noreferrer">[${escapeHtml(r.marketplace || 'Web')}] ${escapeHtml((r.title || 'Produk').slice(0, 62))}${r.price ? ` · ${formatRp(r.price)}` : ''}</a></li>`).join('')}</ul>`
                    : ''}
               </div>`
            : '';

        const geminiBoxHtml = uiState.geminiInsight
            ? `<div class="si-diag-box"><strong>Strategi Masuk Pasar AI${uiState.geminiInsight.recommendedPrice ? ` (Target: ${formatRp(uiState.geminiInsight.recommendedPrice)})` : ''}:</strong> ${escapeHtml(uiState.geminiInsight.summary || '-')}</div>`
            : '';

        marketShadow.innerHTML = `
            <style>${MARKET_STYLES}</style>
            <section class="si-card" aria-label="Riset Market Shopping Intelligence">
                <div class="si-head">
                    <div class="si-head-left">
                        <h2 class="si-title">Riset Market · Shopping Intelligence</h2>
                        <span class="si-kw-badge">keyword: ${escapeHtml(uiState.keyword || 'pencarian')}</span>
                    </div>
                    <div class="si-head-actions">
                        <button type="button" class="si-btn si-btn-primary" data-action="load-more-200" ${isCollecting || isRateLimited ? 'disabled' : ''}>
                            ${isRateLimited ? 'Dijeda sebentar...' : (isCollecting ? `Memindai (${uiState.items.length} · Hal ${uiState.currentPage})...` : '+ Muat lebih banyak (+200)')}
                        </button>
                        <button type="button" class="si-btn" data-action="hide-card">Sembunyikan</button>
                    </div>
                </div>

                <div class="si-opp-wrap">
                    <div class="si-opp-top">
                        <div class="si-opp-score-row">
                            <span class="si-opp-score" id="siOppScore">${opp.score}</span>
                            <div>
                                <div class="si-opp-label">Skor Peluang Pasar (0–100)</div>
                                <div class="si-opp-cat">${escapeHtml(opp.categoryLabel)}${opp.excludedCount > 0 ? ` · ${opp.excludedCount} produk dikecualikan` : ''}</div>
                            </div>
                        </div>
                        <button type="button" class="si-acc-btn" data-action="toggle-guide" aria-expanded="${uiState.showScoreGuide ? 'true' : 'false'}">
                            ${uiState.showScoreGuide ? 'Tutup panduan skor ▲' : 'Cara membaca skor ini ▼'}
                        </button>
                    </div>
                    <div class="si-acc-body ${uiState.showScoreGuide ? '' : 'hidden'}">
                        Skor 0–100 adalah rata-rata 4 indikator deterministik: <strong>Besar Pasar</strong> (omzet est. 30 hari), <strong>Konsentrasi Top 3</strong> (makin rendah dominasi makin sehat), <strong>Peluang Listing Baru</strong> (porsi produk muda/ulasan rendah), dan <strong>Lebar Rentang Harga</strong>. Kategori: ≥75 Peluang Besar, 55–74 Layak, 35–54 Perlu Strategi, &lt;35 Berat.
                    </div>
                    <div class="si-subgrid">
                        ${opp.subCards.map((sc) => `
                            <div class="si-subcard ${sc.status}">
                                <div class="si-k-label">${escapeHtml(sc.label)}</div>
                                <div class="si-k-val">${escapeHtml(sc.valueText)}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <div class="si-sum6">
                    <div class="si-sum6-box"><div class="si-k-label">Produk dianalisis</div><div class="si-k-val" id="siAnalyzedCount">${s6.totalProducts}</div></div>
                    <div class="si-sum6-box"><div class="si-k-label">Rentang harga</div><div class="si-k-val">${s6.minPrice > 0 ? `${formatShortRp(s6.minPrice)}–${formatShortRp(s6.maxPrice)}` : '-'}</div></div>
                    <div class="si-sum6-box"><div class="si-k-label">Market size (est.)</div><div class="si-k-val">~${formatShortRp(s6.marketSizeEst30d)}</div></div>
                    <div class="si-sum6-box"><div class="si-k-label">Rata-rata omzet/bln</div><div class="si-k-val">~${formatShortRp(s6.avgRevenueEst30d)}</div></div>
                    <div class="si-sum6-box"><div class="si-k-label">Terjual/bln (pasar)</div><div class="si-k-val">~${(s6.monthlySoldEst || 0).toLocaleString('id-ID')}</div></div>
                    <div class="si-sum6-box"><div class="si-k-label">Umur listing</div><div class="si-k-val">${escapeHtml(s6.ageRangeLabel)}</div></div>
                </div>

                <div class="si-charts-head">
                    <strong style="font-size:15px;">Analisis Distribusi Pasar (Klik batang untuk menyaring rentang)</strong>
                    <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;">
                        Tampilkan data menurut:
                        <select class="si-select" id="siMetricSelect" data-role="metric-select">
                            <option value="revenue_30d" ${uiState.metricKey === 'revenue_30d' ? 'selected' : ''}>Omzet 30 Hari Terakhir (est.)</option>
                            <option value="competitor_count" ${uiState.metricKey === 'competitor_count' ? 'selected' : ''}>Jumlah Kompetitor</option>
                            <option value="total_sold" ${uiState.metricKey === 'total_sold' ? 'selected' : ''}>Penjualan Total</option>
                            <option value="monthly_sold" ${uiState.metricKey === 'monthly_sold' ? 'selected' : ''}>Penjualan 30 Hari (est.)</option>
                        </select>
                    </label>
                </div>

                <div class="si-charts-grid">
                    <div class="si-chart-card">
                        <div class="si-chart-title"><span>Distribusi berdasarkan Umur Listing</span><span class="si-chart-hint">8 rentang</span></div>
                        <div class="si-bars" id="siAgeBars">${renderChartBars(ageBuckets, 'age')}</div>
                    </div>
                    <div class="si-chart-card">
                        <div class="si-chart-title"><span>Distribusi berdasarkan Rentang Harga</span><span class="si-chart-hint">8 rentang</span></div>
                        <div class="si-bars" id="siPriceBars">${renderChartBars(priceBuckets, 'price')}</div>
                    </div>
                    <div class="si-tooltip hidden" id="siChartTooltip" role="tooltip"></div>
                </div>

                <div class="si-toolbar">
                    <div class="si-toolbar-group">
                        <select class="si-select" id="siSortSelect" data-role="sort-select" aria-label="Urutkan produk">
                            <option value="avg_monthly_revenue" ${uiState.sortBy === 'avg_monthly_revenue' ? 'selected' : ''}>Urutkan: Rata-rata Omzet Bulanan</option>
                            <option value="revenue_30d" ${uiState.sortBy === 'revenue_30d' ? 'selected' : ''}>Urutkan: Omzet 30 Hari Terakhir</option>
                            <option value="monthly_sold" ${uiState.sortBy === 'monthly_sold' ? 'selected' : ''}>Urutkan: Pcs Terjual per Bulan</option>
                            <option value="cheapest" ${uiState.sortBy === 'cheapest' ? 'selected' : ''}>Urutkan: Harga Termurah</option>
                            <option value="highest_rating" ${uiState.sortBy === 'highest_rating' ? 'selected' : ''}>Urutkan: Rating Tertinggi</option>
                        </select>
                        <select class="si-select" id="siFilterSelect" data-role="filter-select" aria-label="Filter produk">
                            <option value="all" ${uiState.filterBy === 'all' ? 'selected' : ''}>Filter: Tidak Difilter</option>
                            <option value="trending" ${uiState.filterBy === 'trending' ? 'selected' : ''}>Produk sedang trend</option>
                            <option value="has_monthly_sales" ${uiState.filterBy === 'has_monthly_sales' ? 'selected' : ''}>Ada penjualan/bln</option>
                            <option value="rev_gte_10m" ${uiState.filterBy === 'rev_gte_10m' ? 'selected' : ''}>Omzet/bln ≥ Rp10jt</option>
                            <option value="rating_gte_45" ${uiState.filterBy === 'rating_gte_45' ? 'selected' : ''}>Rating ≥ 4.5</option>
                            <option value="has_reviews" ${uiState.filterBy === 'has_reviews' ? 'selected' : ''}>Sudah ada ulasan</option>
                            <option value="new_listing" ${uiState.filterBy === 'new_listing' ? 'selected' : ''}>Listing baru (&lt; 6 bln)</option>
                        </select>
                        ${uiState.activeRangeFilter ? `
                            <span class="si-range-pill">Rentang: ${escapeHtml(uiState.activeRangeFilter.label)}</span>
                            <button type="button" class="si-btn si-btn-round" data-action="reset-range" title="Reset filter rentang" aria-label="Reset filter rentang">✕</button>
                        ` : ''}
                    </div>
                    <div class="si-toolbar-group">
                        <button type="button" class="si-btn si-btn-dark" data-action="validate-exa-gemini" ${uiState.validatingCloud ? 'disabled' : ''}>
                            ${uiState.validatingCloud ? 'Memvalidasi...' : 'Validasi Exa + Gemini'}
                        </button>
                        <button type="button" class="si-btn si-btn-icon" data-action="resort" title="Urutkan Ulang">↻ Urut</button>
                        <button type="button" class="si-btn si-btn-icon" data-action="open-sidepanel" title="Buka Side Panel / Dashboard">◫ Panel</button>
                        <button type="button" class="si-btn si-btn-icon" data-action="export-csv" title="Unduh CSV (16 kolom)">⬇ CSV</button>
                        <button type="button" class="si-btn si-btn-icon ${uiState.copySuccess ? 'si-btn-success' : ''}" data-action="copy-prompt" title="Salin Prompt Analisis AI">
                            ${uiState.copySuccess ? '✓ Tersalin' : '✦ Prompt AI'}
                        </button>
                    </div>
                </div>

                ${(exaBoxHtml || geminiBoxHtml) ? `<div class="si-diag-row">${exaBoxHtml}${geminiBoxHtml}</div>` : ''}

                <div class="si-rank-head">
                    <h3 class="si-rank-title" id="siRankHeading">Peringkat seluruh produk (${rankedItems.length})</h3>
                    ${rankedItems.length > 60 && !uiState.showAllProducts ? `<button type="button" class="si-btn" data-action="show-all-products">Tampilkan semua (${rankedItems.length})</button>` : ''}
                </div>
                <div class="si-prod-grid" id="siProdGrid">
                    ${productCardsHtml || '<div style="grid-column:1/-1;padding:18px;text-align:center;color:#52524C;">Belum ada produk cocok dengan filter aktif.</div>'}
                </div>
            </section>
        `;
    }

    function renderFloatingPill() {
        if (!pillShadow) return;
        const count = uiState.items.length;
        const denom = Math.max(uiState.targetCount || 200, uiState.estimatedTotal || 200, count, 1);
        const pct = count === 0 ? 0 : Math.min(100, Math.round((count / denom) * 100));
        const isCollecting = uiState.status === 'collecting' || uiState.status === 'paginating' || uiState.status === 'waiting';
        const isRateLimited = uiState.status === 'paused_rate_limit' || uiState.status === 'rate_limited_paused';

        const progLabel = uiState.status === 'completed'
            ? `${count} produk terkumpul`
            : `${count} / ±${uiState.targetCount >= 200 ? 200 : uiState.estimatedTotal} · Hal ${uiState.currentPage || 1}`;

        const orderedHistory = [...(uiState.history || [])].sort((a, b) => {
            if (a.id === uiState.sessionId && b.id !== uiState.sessionId) return -1;
            if (b.id === uiState.sessionId && a.id !== uiState.sessionId) return 1;
            return 0;
        });

        const chipsHtml = orderedHistory.map((h) => {
            const isActive = h.id === uiState.sessionId;
            if (uiState.pendingDeleteId === h.id) {
                return `
                    <span class="pill-chip ${isActive ? 'active' : ''}">
                        Hapus?
                        <button type="button" class="pill-confirm-btn yes" data-action="confirm-del" data-id="${escapeHtml(h.id)}">✓</button>
                        <button type="button" class="pill-confirm-btn" data-action="cancel-del" data-id="${escapeHtml(h.id)}">✕</button>
                    </span>
                `;
            }
            return `
                <span class="pill-chip ${isActive ? 'active' : ''}">
                    <button type="button" class="pill-chip-btn" data-action="load-history" data-id="${escapeHtml(h.id)}">${escapeHtml(h.keyword)}</button>
                    <button type="button" class="pill-chip-del" data-action="ask-del" data-id="${escapeHtml(h.id)}" aria-label="Hapus ${escapeHtml(h.keyword)}">×</button>
                </span>
            `;
        }).join('');

        pillShadow.innerHTML = `
            <style>${PILL_STYLES}</style>
            <aside class="pill-card ${uiState.pillCollapsed ? 'collapsed' : ''}" aria-label="Shopping Intelligence Mini Panel">
                <div class="pill-head" data-action="toggle-pill">
                    <span class="pill-brand">
                        <span class="pill-dot ${isCollecting ? 'busy' : ''}"></span>
                        <span>Shopping Intelligence</span>
                    </span>
                    <button type="button" class="pill-toggle" data-action="toggle-pill" aria-label="Perkecil atau perluas panel">${uiState.pillCollapsed ? '^' : 'v'}</button>
                </div>
                <div class="pill-body ${uiState.pillCollapsed ? 'hidden' : ''}">
                    <div class="pill-prog-top">
                        <span>${escapeHtml(progLabel)}</span>
                        ${uiState.cardHidden ? '<button type="button" class="pill-btn pill-btn-xs" data-action="show-card">Tampilkan Kartu</button>' : ''}
                    </div>
                    <div class="pill-track"><div class="pill-fill" style="width:${pct}%;"></div></div>
                    <div class="pill-kw-row">
                        <span class="pill-kw-tag" title="${escapeHtml(uiState.keyword)}">${escapeHtml(uiState.keyword || 'Pencarian')}</span>
                        <button type="button" class="pill-btn pill-btn-xs" data-action="restart">Restart</button>
                    </div>
                    <button type="button" class="pill-btn pill-btn-dark" data-action="open-sidepanel">Buka Side Panel / Dashboard →</button>
                    <button type="button" class="pill-btn pill-btn-primary" data-action="load-more-200" ${isCollecting || isRateLimited ? 'disabled' : ''}>
                        ${isRateLimited ? 'Dijeda sebentar...' : '+ Muat lebih banyak (+200)'}
                    </button>
                    <div>
                        <div class="pill-hist-title">Keyword terakhir (${orderedHistory.length})</div>
                        <div class="pill-chips">${chipsHtml || '<span style="font-size:12px;color:#52524C;">Belum ada riwayat</span>'}</div>
                    </div>
                </div>
            </aside>
        `;
    }

    function renderAll() {
        renderMarketCard();
        renderFloatingPill();
    }

    function triggerDownloadCsv() {
        const store = getStore();
        if (!store) return;
        const csv = store.buildMarketCsv(buildCurrentSessionObject());
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const safeSlug = String(uiState.keyword || 'market').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
        a.href = url;
        a.download = `riset-market-${safeSlug}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function triggerCopyAiPrompt() {
        const store = getStore();
        if (!store) return;
        const promptText = store.buildAiMarketPrompt(buildCurrentSessionObject());
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(promptText);
            } else {
                const ta = document.createElement('textarea');
                ta.value = promptText;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                ta.remove();
            }
            uiState.copySuccess = true;
            renderMarketCard();
            setTimeout(() => {
                uiState.copySuccess = false;
                renderMarketCard();
            }, 2500);
        } catch (_) { }
    }

    function triggerOpenSidePanel() {
        try {
            chrome.runtime?.sendMessage?.({ action: 'OPEN_SIDE_PANEL' });
        } catch (_) { }
    }

    async function triggerValidateExaGemini() {
        const store = getStore();
        if (!store || !uiState.keyword || uiState.items.length === 0) return;
        uiState.validatingCloud = true;
        renderMarketCard();

        const opp = store.computeMarketOpportunity(uiState.items, uiState.excludedIds);
        const ageBuckets = store.buildListingAgeBuckets(uiState.items, uiState.metricKey, uiState.excludedIds);
        const priceBuckets = store.buildPriceRangeBuckets(uiState.items, uiState.metricKey, uiState.excludedIds, 8);

        try {
            const resp = await new Promise((resolve) => {
                if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
                    return resolve({ ok: false, error: 'Runtime messaging tidak tersedia' });
                }
                chrome.runtime.sendMessage({
                    action: 'RUN_EXA_GEMINI_MARKET_VALIDATION',
                    sessionId: uiState.sessionId,
                    keyword: uiState.keyword,
                    marketplace: uiState.marketplace,
                    marketSummary: opp.summary6,
                    buckets: { ageBuckets, priceBuckets },
                    items: uiState.items,
                    excludedIds: uiState.excludedIds
                }, (r) => resolve(r || { ok: false, error: 'Tidak ada respon dari Service Worker' }));
            });

            if (resp && resp.ok) {
                uiState.exaDiag = {
                    statusText: resp.exaStatus || 'Terhubung',
                    latencyMs: resp.exaLatencyMs || 0,
                    results: Array.isArray(resp.exaResults) ? resp.exaResults : []
                };
                uiState.geminiInsight = resp.geminiInsight || null;
            } else {
                uiState.exaDiag = {
                    statusText: resp?.error || 'Gagal validasi cloud',
                    latencyMs: resp?.exaLatencyMs || 0,
                    results: []
                };
            }
        } finally {
            uiState.validatingCloud = false;
            renderMarketCard();
        }
    }

    async function triggerCollect(targetIncrement = 200, restart = false) {
        const collector = getCollector();
        if (!collector || typeof collector.collectProgressive !== 'function') return;
        uiState.status = 'collecting';
        uiState.targetCount = restart ? 40 : Math.min(400, Math.max(200, uiState.items.length + targetIncrement));
        if (restart) {
            uiState.items = [];
            uiState.excludedIds = [];
            uiState.currentPage = 1;
            const store = getStore();
            if (store && uiState.sessionId) {
                await store.resetKeywordSession(uiState.sessionId).catch(() => null);
            }
        }
        renderAll();
        collector.collectProgressive({
            reset: restart,
            seedItems: restart ? [] : uiState.items,
            targetCount: uiState.targetCount,
            maxSessionItems: 400,
            autoPaginate: !restart || targetIncrement >= 200,
            currentPage: restart ? 1 : (uiState.currentPage || 1),
            url: location.href,
            keyword: uiState.keyword,
            marketplace: uiState.marketplace
        }).catch(() => { });
    }

    function bindMarketShadowEvents(shadow) {
        shadow.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-action');

            if (action === 'hide-card') {
                uiState.cardHidden = true;
                renderAll();
                return;
            }
            if (action === 'toggle-guide') {
                uiState.showScoreGuide = !uiState.showScoreGuide;
                renderMarketCard();
                return;
            }
            if (action === 'bar-filter') {
                const axis = btn.getAttribute('data-axis');
                const label = btn.getAttribute('data-label');
                const min = parseFloat(btn.getAttribute('data-min'));
                const maxRaw = btn.getAttribute('data-max');
                const max = maxRaw === '' ? null : parseFloat(maxRaw);
                if (uiState.activeRangeFilter && uiState.activeRangeFilter.axis === axis && uiState.activeRangeFilter.label === label) {
                    uiState.activeRangeFilter = null;
                } else {
                    uiState.activeRangeFilter = { axis, min, max, label };
                }
                renderMarketCard();
                return;
            }
            if (action === 'reset-range') {
                uiState.activeRangeFilter = null;
                renderMarketCard();
                return;
            }
            if (action === 'toggle-exclude') {
                const url = btn.getAttribute('data-url');
                if (!url) return;
                const exSet = new Set(uiState.excludedIds);
                if (exSet.has(url)) exSet.delete(url);
                else exSet.add(url);
                uiState.excludedIds = Array.from(exSet);
                const store = getStore();
                if (store && uiState.sessionId) {
                    await store.toggleExcludedProduct(uiState.sessionId, url).catch(() => null);
                }
                renderMarketCard();
                return;
            }
            if (action === 'load-more-200') {
                await triggerCollect(200, false);
                return;
            }
            if (action === 'resort') {
                renderMarketCard();
                return;
            }
            if (action === 'open-sidepanel') {
                triggerOpenSidePanel();
                return;
            }
            if (action === 'export-csv') {
                triggerDownloadCsv();
                return;
            }
            if (action === 'copy-prompt') {
                await triggerCopyAiPrompt();
                return;
            }
            if (action === 'validate-exa-gemini') {
                await triggerValidateExaGemini();
                return;
            }
            if (action === 'show-all-products') {
                uiState.showAllProducts = true;
                renderMarketCard();
            }
        });

        shadow.addEventListener('change', (e) => {
            const target = e.target;
            if (!target) return;
            const role = target.getAttribute('data-role');
            if (role === 'metric-select') {
                uiState.metricKey = target.value || 'revenue_30d';
                renderMarketCard();
            } else if (role === 'sort-select') {
                uiState.sortBy = target.value || 'avg_monthly_revenue';
                renderMarketCard();
            } else if (role === 'filter-select') {
                uiState.filterBy = target.value || 'all';
                renderMarketCard();
            }
        });

        const showTip = (e) => {
            const col = e.target.closest('.si-bar-col');
            const tipEl = shadow.getElementById('siChartTooltip');
            if (!col || !tipEl) return;
            tipEl.textContent = col.getAttribute('data-tip') || '';
            tipEl.classList.remove('hidden');
        };
        const hideTip = () => {
            const tipEl = shadow.getElementById('siChartTooltip');
            if (tipEl) tipEl.classList.add('hidden');
        };
        shadow.addEventListener('mouseover', showTip);
        shadow.addEventListener('focusin', showTip);
        shadow.addEventListener('mouseout', (e) => {
            if (e.target.closest('.si-bar-col')) hideTip();
        });
        shadow.addEventListener('focusout', (e) => {
            if (e.target.closest('.si-bar-col')) hideTip();
        });
    }

    function bindPillShadowEvents(shadow) {
        shadow.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-action');
            const store = getStore();

            if (action === 'toggle-pill') {
                uiState.pillCollapsed = !uiState.pillCollapsed;
                renderFloatingPill();
                return;
            }
            if (action === 'show-card') {
                uiState.cardHidden = false;
                renderAll();
                return;
            }
            if (action === 'restart') {
                await triggerCollect(40, true);
                return;
            }
            if (action === 'open-sidepanel') {
                triggerOpenSidePanel();
                return;
            }
            if (action === 'load-more-200') {
                await triggerCollect(200, false);
                return;
            }
            if (action === 'ask-del') {
                uiState.pendingDeleteId = btn.getAttribute('data-id');
                renderFloatingPill();
                return;
            }
            if (action === 'cancel-del') {
                uiState.pendingDeleteId = null;
                renderFloatingPill();
                return;
            }
            if (action === 'confirm-del') {
                const id = btn.getAttribute('data-id');
                uiState.pendingDeleteId = null;
                if (store && id) {
                    await store.deleteKeywordSession(id).catch(() => false);
                    uiState.history = await store.getRecentKeywords(12).catch(() => []);
                }
                renderFloatingPill();
                return;
            }
            if (action === 'load-history') {
                const id = btn.getAttribute('data-id');
                if (store && id) {
                    const session = await store.getKeywordSession(id).catch(() => null);
                    if (session) {
                        uiState.sessionId = session.id;
                        uiState.keyword = session.keyword;
                        uiState.marketplace = session.marketplace;
                        uiState.items = session.items || [];
                        uiState.excludedIds = session.excludedIds || [];
                        uiState.status = 'completed';
                        uiState.activeRangeFilter = null;
                        uiState.cardHidden = false;
                        renderAll();
                    }
                }
            }
        });
    }

    async function syncProgressFromCollector(payload) {
        if (!payload) return;
        const store = getStore();
        uiState.status = payload.status || uiState.status;
        uiState.marketplace = payload.marketplace || uiState.marketplace;
        uiState.keyword = payload.keyword || uiState.keyword;
        uiState.currentPage = Number(payload.currentPage) || uiState.currentPage || 1;
        uiState.targetCount = Number(payload.targetCount) || uiState.targetCount;
        uiState.estimatedTotal = Number(payload.estimatedTotal) || uiState.estimatedTotal;
        uiState.notice = payload.notice || payload.statusMessage || '';
        if (Array.isArray(payload.items)) {
            uiState.items = payload.items;
        }

        if (store && uiState.keyword && uiState.items.length > 0) {
            const session = await store.upsertKeywordBatch({
                marketplace: uiState.marketplace,
                keyword: uiState.keyword,
                pageUrl: uiState.pageUrl,
                items: uiState.items,
                excludedIds: uiState.excludedIds
            }).catch(() => null);
            if (session) {
                uiState.sessionId = session.id;
                uiState.excludedIds = session.excludedIds || [];
                uiState.history = await store.getRecentKeywords(12).catch(() => uiState.history);
                if (uiState.status === 'completed') {
                    const opp = store.computeMarketOpportunity(session.items, session.excludedIds);
                    await store.saveSellerResearchSnapshot({
                        id: session.id,
                        keyword: session.keyword,
                        marketplace: session.marketplace,
                        url: uiState.pageUrl,
                        items: session.items,
                        excludedIds: session.excludedIds,
                        opportunityScore: opp,
                        marketSummary: opp.summary6,
                        ageBuckets: store.buildListingAgeBuckets(session.items, uiState.metricKey, session.excludedIds),
                        priceBuckets: store.buildPriceRangeBuckets(session.items, uiState.metricKey, session.excludedIds, 8),
                        exaCrossMarket: uiState.exaDiag?.results || [],
                        geminiInsight: uiState.geminiInsight
                    }).catch(() => false);
                }
            }
        }
        renderAll();
    }

    async function mountInPageOverlay(options = {}) {
        const doc = options.doc || (typeof document !== 'undefined' ? document : null);
        const pageUrl = options.url || (typeof location !== 'undefined' ? location.href : '');
        const classifier = getClassifier();
        const info = options.pageInfo || (classifier?.classifyPageType ? classifier.classifyPageType(pageUrl) : null);
        if (!doc || !info || info.pageType !== 'SRP') return false;

        const store = getStore();
        const collector = getCollector();
        const kw = collector?.extractNaturalKeyword
            ? collector.extractNaturalKeyword(doc, pageUrl, info.keyword || '')
            : (info.keyword || '');

        uiState.marketplace = info.marketplace || 'shopee';
        uiState.keyword = kw || 'pencarian';
        uiState.pageUrl = pageUrl;
        uiState.sessionId = store ? store.buildSessionId(uiState.marketplace, uiState.keyword) : `${uiState.marketplace}::${uiState.keyword.toLowerCase()}`;

        if (store) {
            uiState.history = await store.getRecentKeywords(12).catch(() => []);
            const saved = await store.getKeywordSession(uiState.sessionId).catch(() => null);
            if (saved && Array.isArray(saved.items) && saved.items.length > 0) {
                uiState.items = saved.items;
                uiState.excludedIds = saved.excludedIds || [];
                uiState.status = 'completed';
            }
        }

        if (Array.isArray(options.initialItems) && options.initialItems.length > 0) {
            uiState.items = options.initialItems;
            uiState.status = 'completed';
            if (store) {
                await store.upsertKeywordBatch({
                    marketplace: uiState.marketplace,
                    keyword: uiState.keyword,
                    pageUrl,
                    items: uiState.items
                }).catch(() => null);
                uiState.history = await store.getRecentKeywords(12).catch(() => uiState.history);
            }
        }

        ensureHostsMounted(doc);
        renderAll();

        if (uiState.items.length === 0 && options.autoHarvest !== false && collector && typeof collector.extractSrpCards === 'function') {
            const immediate = collector.extractSrpCards(doc, null, pageUrl, uiState.marketplace);
            if (immediate.length > 0) {
                await syncProgressFromCollector({
                    status: 'completed',
                    marketplace: uiState.marketplace,
                    keyword: uiState.keyword,
                    currentPage: 1,
                    items: immediate
                });
            }
        }
        return true;
    }

    // Auto-mount di konteks browser SRP + dengarkan progres kolektor & SPA Shopee
    if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof module === 'undefined') {
        window.addEventListener('si:srp-progress', (ev) => {
            if (ev && ev.detail) syncProgressFromCollector(ev.detail);
        });

        if (typeof chrome !== 'undefined' && chrome.storage?.onChanged?.addListener) {
            chrome.storage.onChanged.addListener((changes, area) => {
                if (area !== 'local' || !changes.si_keyword_research_v1?.newValue) return;
                const rawMap = changes.si_keyword_research_v1.newValue;
                const sessions = (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) ? rawMap : {};
                uiState.history = Object.values(sessions)
                    .filter((s) => s && s.id && s.keyword)
                    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
                    .slice(0, 12);
                if (uiState.sessionId && sessions[uiState.sessionId]) {
                    const sess = sessions[uiState.sessionId];
                    if (Array.isArray(sess.excludedIds)) {
                        uiState.excludedIds = sess.excludedIds;
                    }
                }
                if (pillShadow) renderFloatingPill();
                if (marketShadow && !uiState.cardHidden) renderMarketCard();
            });
        }

        const tryAutoMount = () => {
            const cls = getClassifier();
            const info = cls?.classifyPageType ? cls.classifyPageType(location.href) : null;
            if (info && info.pageType === 'SRP') {
                mountInPageOverlay({ url: location.href, pageInfo: info });
            }
        };

        setTimeout(tryAutoMount, 650);

        if (typeof MutationObserver === 'function' && document.body) {
            let lastHref = location.href;
            observer = new MutationObserver(() => {
                if (observeTimer) clearTimeout(observeTimer);
                observeTimer = setTimeout(() => {
                    const hrefChanged = location.href !== lastHref;
                    lastHref = location.href;
                    const cls = getClassifier();
                    const info = cls?.classifyPageType ? cls.classifyPageType(location.href) : null;
                    if (info && info.pageType === 'SRP') {
                        if (hrefChanged || !document.getElementById(MARKET_HOST_ID)) {
                            mountInPageOverlay({ url: location.href, pageInfo: info });
                        }
                    } else if (hrefChanged) {
                        document.getElementById(MARKET_HOST_ID)?.remove();
                        document.getElementById(FLOATING_HOST_ID)?.remove();
                        marketShadow = null;
                        pillShadow = null;
                    }
                }, 300);
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }
    }

    const api = {
        MARKET_HOST_ID,
        FLOATING_HOST_ID,
        findSortBarAnchor,
        mountInPageOverlay,
        syncProgressFromCollector,
        getState: () => ({ ...uiState })
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    root.SrpInpageOverlay = api;
    if (typeof window !== 'undefined') {
        window.SrpInpageOverlay = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
