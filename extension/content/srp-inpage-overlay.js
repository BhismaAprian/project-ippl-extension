/**
 * extension/content/srp-inpage-overlay.js
 *
 * In-Page Marketplace SRP Market Research UI terisolasi di dalam Shadow DOM (NFR-09 & ADR-25):
 * Mengadopsi sistem visual DESIGN.md (Warm-Paper Editorial Ledger):
 * - Kanvas hangat #F4F4F2, permukaan kartu #FFFFFF (1px #E6E6E0), sub-kartu #F9F9F7
 * - Clean Light Editorial Bento: kartu putih #FFFFFF + garis aksen kiri #D44318 (0 blok full-oranye)
 * - Batang chart berarsir diagonal 45deg (#E85324/#D44318), meter track arsir diagonal & paginasi ringkas < 1 2 3 >
 * - Tipografi tunggal Plus Jakarta Sans dengan angka KPI besar weight 400 tabular-nums
 * - Chip identitas marketplace (Shopee #EE4D2D, Tokopedia #00AA5B, Lazada #0F146D, Blibli #0086CA)
 * - Mendukung Shopee (fieldset.shopee-sort-bar) & Tokopedia PCRV4 ([data-testid="result-header-wrapper"])
 * - Tombol hover ke-4 "+ Riset Produk" untuk menyimpan kompetitor ke folder project si_seller_projects_v1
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

    function getProjectStore() {
        return (typeof window !== 'undefined' && window.SellerProjectStore) || root.SellerProjectStore || null;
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

    function getMarketplaceChipInfo(marketplace) {
        const key = String(marketplace || 'shopee').toLowerCase();
        if (key === 'tokopedia') return { label: 'Tokopedia', cls: 'tokopedia' };
        if (key === 'lazada') return { label: 'Lazada', cls: 'lazada' };
        if (key === 'blibli') return { label: 'Blibli', cls: 'blibli' };
        return { label: 'Shopee', cls: 'shopee' };
    }

    /**
     * Mencari titik jangkar injeksi kartu Riset Market:
     * - Shopee: tepat di bawah fieldset.shopee-sort-bar / .shopee-sort-bar
     * - Tokopedia: tepat di bawah [data-testid="result-header-wrapper"] (atau fallback [data-ssr="tabSRPSSR"])
     */
    function findSortBarAnchor(doc) {
        if (!doc || typeof doc.querySelector !== 'function') return null;

        // Khusus Lazada: inject tepat setelah header xYcXp (di atas [data-qa-locator="general-products"])
        try {
            const lazadaGrid = doc.querySelector('[data-qa-locator="general-products"]');
            if (lazadaGrid && lazadaGrid.previousElementSibling && lazadaGrid.previousElementSibling.parentElement) {
                return { mode: 'after', el: lazadaGrid.previousElementSibling, isFallback: false, selector: 'general-products-prev' };
            }
            const lazadaHeader = doc.querySelector('div.xYcXp, [data-qa-locator="search-result-header"]');
            if (lazadaHeader && lazadaHeader.parentElement) {
                return { mode: 'after', el: lazadaHeader, isFallback: false, selector: 'div.xYcXp' };
            }
        } catch (_) { }

        const definiteSelectors = [
            'fieldset.shopee-sort-bar',
            '.shopee-sort-bar',
            '[class*="shopee-sort-bar"]',
            '[data-testid="result-header-wrapper"]',
            '.search-page__right-section.header-wrapper',
            '[data-testid="srp-sort-bar"]',
            '[data-testid="dweb-sort-bar"]'
        ];
        for (const sel of definiteSelectors) {
            try {
                const el = doc.querySelector(sel);
                if (el && el.parentElement) {
                    return { mode: 'after', el, isFallback: false, selector: sel };
                }
            } catch (_) { }
        }

        // Heuristik teks bar Urutkan lintas marketplace
        try {
            const candidates = Array.from(doc.querySelectorAll('fieldset, div, section'));
            const sortContainer = candidates.find((el) => {
                const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
                return txt.length >= 16 && txt.length <= 180
                    && (/\bUrutkan\b/i.test(txt) || /\bUrutkan berdasarkan\b/i.test(txt))
                    && (/\bTerkait\b/i.test(txt) || /\bTerlaris\b/i.test(txt) || /\bPaling Sesuai\b/i.test(txt) || /\bTerbaru\b/i.test(txt));
            });
            if (sortContainer && sortContainer.parentElement) {
                return { mode: 'after', el: sortContainer, isFallback: false, selector: 'urutkan-heuristic' };
            }
        } catch (_) { }

        const tabSsr = doc.querySelector('[data-ssr="tabSRPSSR"]');
        if (tabSsr && tabSsr.parentElement) {
            return { mode: 'after', el: tabSsr, isFallback: true, selector: '[data-ssr="tabSRPSSR"]' };
        }

        const gridSelectors = [
            'ul.shopee-search-item-result__items',
            '.shopee-search-item-result__items',
            '[data-testid="divSRPContentProducts"]',
            '#searchProductListContentDiv',
            '#productContentDiv',
            '[data-qa-locator="general-products"]',
            '#grid',
            'main'
        ];
        for (const sel of gridSelectors) {
            try {
                const el = doc.querySelector(sel);
                if (el && el.parentElement) {
                    return { mode: 'before', el, isFallback: true, selector: sel };
                }
            } catch (_) { }
        }

        return doc.body ? { mode: 'prepend', el: doc.body, isFallback: true, selector: 'body' } : null;
    }

    const MARKET_STYLES = `
        :host {
            all: initial;
            display: block;
            width: 100%;
            margin: 14px 0 18px;
            font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            color: #1A1918;
            font-size: 14px;
            line-height: 1.45;
            box-sizing: border-box;
        }
        *, *::before, *::after { box-sizing: border-box; }
        .hidden { display: none !important; }
        button, select, input, a { font-family: inherit; }
        button, select, a[href] { cursor: pointer; }
        button:disabled { cursor: not-allowed; opacity: 0.55; }
        :focus-visible { outline: 2px solid #D44318; outline-offset: 2px; }

        .si-card {
            background: #FFFFFF;
            border: 1px solid #E6E6E0;
            border-radius: 18px;
            padding: 16px;
            display: flex;
            flex-direction: column;
            gap: 14px;
        }
        .si-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            border-bottom: 1px solid #E6E6E0;
            padding-bottom: 12px;
        }
        .si-head-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .si-title { font-size: 16px; font-weight: 600; color: #1A1918; margin: 0; letter-spacing: -0.015em; }
        .si-mkt-badge {
            display: inline-flex;
            align-items: center;
            padding: 3px 9px;
            border-radius: 8px;
            font-size: 11.5px;
            font-weight: 600;
            color: #FFFFFF;
            letter-spacing: 0.01em;
        }
        .si-mkt-badge.shopee { background: #EE4D2D; }
        .si-mkt-badge.tokopedia { background: #00AA5B; }
        .si-mkt-badge.lazada { background: #0F146D; }
        .si-mkt-badge.blibli { background: #0086CA; }
        .si-kw-chip {
            background: #F9F9F7;
            color: #1A1918;
            border: 1px solid #E6E6E0;
            border-radius: 8px;
            padding: 3px 10px;
            font-size: 12px;
            font-weight: 500;
        }
        .si-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

        .si-btn {
            font-size: 13px;
            font-weight: 600;
            min-height: 38px;
            padding: 7px 14px;
            border-radius: 9999px;
            border: 1px solid #DCDCD4;
            background: #FFFFFF;
            color: #1A1918;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            text-decoration: none;
            transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
        }
        .si-btn:hover:not(:disabled) { background: #F4F4F2; border-color: #C9C9C0; }
        .si-btn-primary {
            background: #1A1918;
            color: #FFFFFF;
            border-color: #1A1918;
        }
        .si-btn-primary:hover:not(:disabled) { background: #2E2D2B; border-color: #2E2D2B; }
        .si-btn-vermilion {
            background: #1A1918;
            color: #FFFFFF;
            border-color: #1A1918;
        }
        .si-btn-vermilion:hover:not(:disabled) { background: #2E2D2B; border-color: #2E2D2B; }
        .si-btn-success {
            background: #166534 !important;
            color: #FFFFFF !important;
            border-color: #166534 !important;
        }
        .si-btn-round {
            width: 32px;
            height: 32px;
            min-height: 32px;
            padding: 0;
            border-radius: 9999px;
            background: #FDECEC;
            color: #B91C1C;
            border-color: #F3C5C5;
            font-size: 12px;
            font-weight: 600;
        }

        /* Kartu Skor Peluang Pasar Clean Light Editorial Bento (Zero Full-Orange Block) */
        .si-opp-wrap {
            background: #FFFFFF;
            color: #1A1918;
            border: 1px solid #E6E6E0;
            border-radius: 14px;
            padding: 14px 16px;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        .si-opp-top { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
        .si-opp-gauge-row { display: flex; align-items: center; gap: 14px; flex: 1; min-width: 0; }
        .si-gauge-box {
            position: relative;
            width: 112px;
            height: 66px;
            flex-shrink: 0;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: flex-end;
        }
        .si-gauge-svg { position: absolute; inset: 0; width: 112px; height: 66px; overflow: visible; }
        .si-opp-score {
            position: relative;
            z-index: 1;
            font-size: 26px;
            font-weight: 400;
            line-height: 1;
            letter-spacing: -0.025em;
            font-variant-numeric: tabular-nums;
            color: #1A1918;
        }
        .si-gauge-max { font-size: 10px; color: #787871; margin-top: 2px; position: relative; z-index: 1; }
        .si-opp-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px; }
        .si-opp-title-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .si-opp-label { font-size: 14px; font-weight: 700; color: #1A1918; }
        .si-opp-zone-pill {
            display: inline-flex;
            align-items: center;
            padding: 2px 9px;
            border-radius: 9999px;
            font-size: 11.5px;
            font-weight: 600;
            background: #FFF1EE;
            color: #B8320D;
            border: 1px solid #F6CBBF;
        }
        .si-opp-cat { font-size: 12.5px; font-weight: 500; color: #52524C; line-height: 1.4; }
        .si-opp-zones {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 4px;
        }
        .si-zone-seg {
            background: #F4F4F2;
            border: 1px solid #E6E6E0;
            border-radius: 8px;
            padding: 4px 8px;
            text-align: center;
            font-size: 11px;
            font-weight: 500;
            color: #52524C;
        }
        .si-zone-seg.active {
            background: #1A1918;
            border-color: #1A1918;
            color: #FFFFFF;
            font-weight: 600;
        }
        .si-acc-btn {
            background: #F9F9F7;
            border: 1px solid #DCDCD4;
            border-radius: 9999px;
            color: #1A1918;
            font-size: 12px;
            font-weight: 600;
            padding: 6px 12px;
            shrink: 0;
        }
        .si-acc-btn:hover { background: #EFEFEA; }
        .si-acc-body {
            font-size: 12.5px;
            color: #1A1918;
            background: #F9F9F7;
            border: 1px solid #E6E6E0;
            border-radius: 10px;
            padding: 10px 12px;
            line-height: 1.5;
        }
        .si-subgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
        .si-subcard {
            background: #FFFFFF;
            color: #1A1918;
            border-radius: 12px;
            border: 1px solid #E6E6E0;
            padding: 10px 12px;
            display: flex;
            flex-direction: column;
            gap: 4px;
            min-width: 0;
        }
        .si-sub-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
        .si-sub-sublabel { font-size: 11px; color: #52524C; line-height: 1.3; }
        .si-sub-bar-track {
            width: 100%;
            height: 6px;
            border-radius: 9999px;
            background: #EAEAE4;
            overflow: hidden;
            margin: 2px 0;
        }
        .si-sub-bar-fill { height: 100%; border-radius: 9999px; background: #D44318; }
        .si-sub-bar-fill.green { background: #16A34A; }
        .si-sub-bar-fill.yellow { background: #D97706; }
        .si-sub-bar-fill.red { background: #DC2626; }
        .si-sub-hint { font-size: 10.5px; color: #787871; line-height: 1.35; }
        .si-delta-strip {
            background: #F9F9F7;
            border: 1px solid #E6E6E0;
            border-radius: 10px;
            padding: 8px 12px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            font-size: 12px;
            color: #1A1918;
        }
        .si-delta-pill {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 2px 8px;
            border-radius: 8px;
            font-weight: 600;
            font-variant-numeric: tabular-nums;
            background: #FFFFFF;
            border: 1px solid #E6E6E0;
        }
        .si-delta-pill.up { color: #166534; background: #EBF7EE; border-color: #BBF7D0; }
        .si-delta-pill.down { color: #B91C1C; background: #FDECEC; border-color: #FECACA; }
        .si-sub-badge {
            display: inline-block;
            border-radius: 8px;
            padding: 1px 7px;
            font-size: 11px;
            font-weight: 600;
        }
        .si-sub-badge.green { background: #EBF7EE; color: #166534; }
        .si-sub-badge.yellow { background: #FEF3C7; color: #92400E; }
        .si-sub-badge.red { background: #FDECEC; color: #B91C1C; }

        .si-k-label { font-size: 12px; color: #52524C; font-weight: 500; }
        .si-k-val {
            font-size: 18px;
            font-weight: 400;
            color: #1A1918;
            margin-top: 3px;
            letter-spacing: -0.02em;
            font-variant-numeric: tabular-nums;
        }
        .si-k-val-sm {
            font-size: 14px;
            font-weight: 500;
            color: #1A1918;
            margin-top: 3px;
            font-variant-numeric: tabular-nums;
        }

        .si-sum6 { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
        .si-sum6-box {
            background: #F9F9F7;
            border: 1px solid #E6E6E0;
            border-radius: 12px;
            padding: 10px 12px;
        }

        .si-charts-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
        .si-charts-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; position: relative; min-width: 0; }
        .si-chart-card {
            background: #FFFFFF;
            border: 1px solid #E6E6E0;
            border-radius: 12px;
            padding: 12px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            position: relative;
            min-width: 0;
            overflow: hidden;
        }
        .si-chart-title { font-size: 13.5px; font-weight: 600; color: #1A1918; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .si-chart-hint { font-size: 11.5px; color: #52524C; font-weight: 400; }
        .si-bars {
            display: grid;
            grid-template-columns: repeat(8, minmax(0, 1fr));
            gap: 4px;
            height: 158px;
            align-items: stretch;
            padding: 10px 6px 4px;
            background: #F9F9F7;
            border: 1px solid #E6E6E0;
            border-radius: 10px;
            min-width: 0;
            overflow: hidden;
        }
        .si-bar-col {
            display: flex;
            flex-direction: column;
            align-items: center;
            height: 100%;
            gap: 3px;
            min-width: 0;
            border: none;
            background: transparent;
            padding: 0;
        }
        .si-bar-val {
            font-size: 9.5px;
            font-weight: 600;
            color: #1A1918;
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 100%;
            line-height: 1.1;
        }
        .si-bar-track { flex: 1; width: 100%; display: flex; align-items: flex-end; justify-content: center; min-height: 0; }
        /* Motif arsir diagonal 45deg DESIGN.md */
        .si-bar-fill {
            width: 100%;
            max-width: 28px;
            background: repeating-linear-gradient(45deg, #E85324 0 4px, #D44318 4px 8px);
            border-radius: 6px 6px 3px 3px;
            min-height: 6px;
            transition: filter 150ms ease, height 180ms ease;
        }
        .si-bar-col:hover .si-bar-fill, .si-bar-col:focus-visible .si-bar-fill {
            background: #1A1918;
        }
        .si-bar-col.active .si-bar-fill {
            background: #1A1918;
            box-shadow: 0 0 0 2px #D44318;
        }
        .si-bar-lbl { font-size: 11px; color: #52524C; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
        .si-tooltip {
            position: absolute;
            left: 12px;
            right: 12px;
            bottom: 10px;
            background: #1A1918;
            color: #FFFFFF;
            font-size: 12px;
            font-weight: 500;
            padding: 7px 11px;
            border-radius: 8px;
            z-index: 20;
            pointer-events: none;
        }

        .si-toolbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            padding: 10px 12px;
            background: #F4F4F2;
            border: 1px solid #E6E6E0;
            border-radius: 12px;
        }
        .si-toolbar-group { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .si-select {
            font-size: 12.5px;
            font-weight: 500;
            min-height: 36px;
            padding: 6px 10px;
            border: 1px solid #DCDCD4;
            border-radius: 10px;
            background: #FFFFFF;
            color: #1A1918;
        }
        .si-range-pill {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            background: #FEF3C7;
            color: #92400E;
            border-radius: 8px;
            padding: 4px 10px;
            font-size: 12px;
            font-weight: 600;
        }

        .si-project-popover {
            background: #F9F9F7;
            border: 1px solid #DCDCD4;
            border-radius: 12px;
            padding: 12px 14px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
        }
        .si-project-modal-backdrop {
            position: fixed;
            inset: 0;
            z-index: 2147483647;
            background: rgba(22, 22, 21, 0.52);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
        }
        .si-project-modal {
            width: 100%;
            max-width: 460px;
            background: #FFFFFF;
            border: 1px solid #E6E6E0;
            border-radius: 18px;
            padding: 18px;
            box-shadow: 0 20px 48px rgba(22, 22, 21, 0.22);
            display: flex;
            flex-direction: column;
            gap: 12px;
            color: #1A1918;
        }
        .si-project-modal-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 10px;
        }
        .si-project-modal-title {
            font-size: 15px;
            font-weight: 700;
            color: #1A1918;
            margin: 0;
        }
        .si-project-modal-sub {
            font-size: 12px;
            color: #52524C;
            margin: 3px 0 0;
            line-height: 1.4;
        }
        .si-project-modal-field {
            display: flex;
            flex-direction: column;
            gap: 5px;
            font-size: 12px;
            font-weight: 600;
            color: #52524C;
        }
        .si-project-modal-actions {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 8px;
            padding-top: 4px;
        }
        .si-toast-bar {
            position: fixed;
            bottom: 20px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 2147483646;
            max-width: min(560px, calc(100vw - 32px));
            background: #FFFFFF;
            border: 1px solid #BBE5C8;
            color: #166534;
            border-radius: 9999px;
            padding: 10px 14px;
            box-shadow: 0 12px 32px rgba(22, 22, 21, 0.16);
            display: flex;
            align-items: center;
            gap: 10px;
            font-size: 12.5px;
            font-weight: 600;
        }
        .si-toast-bar.error {
            background: #FFF5F5;
            border-color: #F3C5C5;
            color: #B91C1C;
        }
        .si-card-save-btn {
            margin-top: 6px;
            width: 100%;
            min-height: 32px;
            padding: 6px 10px;
            border-radius: 9999px;
            border: 1px solid #1A1918;
            background: #1A1918;
            color: #FFFFFF;
            font-size: 12px;
            font-weight: 600;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 4px;
            cursor: pointer;
            transition: background 140ms ease, border-color 140ms ease;
        }
        .si-card-save-btn:hover { background: #D44318; border-color: #D44318; }
        .si-card-save-btn.saved { background: #EBF7EE; color: #166534; border-color: #BBE5C8; }
        .si-card-save-btn.saved:hover { background: #DCF2E2; border-color: #166534; }
        .si-input {
            min-height: 36px;
            padding: 6px 10px;
            border: 1px solid #DCDCD4;
            border-radius: 10px;
            background: #FFFFFF;
            color: #1A1918;
            font-size: 12.5px;
        }

        .si-diag-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        .si-diag-box {
            background: #F9F9F7;
            border: 1px solid #E6E6E0;
            border-radius: 12px;
            padding: 10px 12px;
            font-size: 12.5px;
            color: #1A1918;
        }
        .si-diag-box ul { margin: 6px 0 0; padding-left: 16px; }
        .si-diag-box a { color: #D44318; text-decoration: underline; }

        .si-rank-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
        .si-rank-title { font-size: 15px; font-weight: 600; color: #1A1918; margin: 0; }
        .si-pagination {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            padding-top: 10px;
            border-top: 1px solid #E6E6E0;
        }
        .si-page-info { font-size: 12px; color: #52524C; font-variant-numeric: tabular-nums; }
        .si-page-btns { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
        .si-page-btn {
            min-width: 30px;
            height: 30px;
            padding: 0 9px;
            border-radius: 9999px;
            border: 1px solid #E6E6E0;
            background: #FFFFFF;
            color: #1A1918;
            font-size: 12px;
            font-weight: 600;
            font-variant-numeric: tabular-nums;
        }
        .si-page-btn:hover:not(:disabled) { background: #F9F9F7; }
        .si-page-btn.active { background: #1A1918; border-color: #1A1918; color: #FFFFFF; }
        .si-page-btn:disabled { opacity: 0.4; cursor: not-allowed; }
        .si-prod-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
        .si-prod-card {
            background: #FFFFFF;
            border: 1px solid #E6E6E0;
            border-radius: 12px;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            transition: border-color 150ms ease, opacity 150ms ease;
            position: relative;
        }
        .si-prod-card:hover { border-color: #1A1918; }
        .si-prod-card.excluded { opacity: 0.48; filter: grayscale(0.65); border-style: dashed; }
        .si-prod-img-wrap { position: relative; width: 100%; aspect-ratio: 1 / 1; background: #F4F4F2; overflow: hidden; }
        .si-prod-img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .si-prod-rank {
            position: absolute;
            top: 8px;
            left: 8px;
            background: #1A1918;
            color: #FFFFFF;
            font-size: 11.5px;
            font-weight: 600;
            padding: 2px 7px;
            border-radius: 6px;
            font-variant-numeric: tabular-nums;
        }
        .si-hover-actions {
            position: absolute;
            inset: 0;
            background: rgba(26, 25, 24, 0.78);
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 6px;
            padding: 10px;
            opacity: 0;
            transition: opacity 150ms ease;
        }
        .si-prod-img-wrap:hover .si-hover-actions,
        .si-prod-img-wrap:focus-within .si-hover-actions,
        .si-prod-card.excluded .si-hover-actions { opacity: 1; }
        .si-hover-btn {
            width: 100%;
            max-width: 158px;
            justify-content: center;
            font-size: 12px;
            font-weight: 600;
            padding: 6px 10px;
            border-radius: 9999px;
            border: 1px solid #DCDCD4;
            background: #FFFFFF;
            color: #1A1918;
            text-decoration: none;
            display: inline-flex;
            align-items: center;
        }
        .si-hover-btn:hover { background: #F4F4F2; }
        .si-hover-btn.save-proj { background: #1A1918; color: #FFFFFF; border-color: #1A1918; }
        .si-hover-btn.save-proj:hover { background: #D44318; border-color: #D44318; }
        .si-hover-btn.saved { background: #EBF7EE; color: #166534; border-color: #166534; }
        .si-hover-btn.exclude { background: #FDECEC; color: #B91C1C; border-color: #F3C5C5; }
        .si-hover-btn.include { background: #EBF7EE; color: #166534; border-color: #BBE5C8; }

        .si-prod-body { padding: 11px; display: flex; flex-direction: column; gap: 5px; flex: 1; }
        .si-prod-title {
            font-size: 13px;
            font-weight: 500;
            color: #1A1918;
            line-height: 1.38;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            min-height: 36px;
        }
        .si-prod-price { font-size: 16px; font-weight: 400; color: #1A1918; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
        .si-prod-meta { font-size: 11.5px; color: #52524C; display: flex; flex-wrap: wrap; gap: 6px; }
        .si-prod-m4 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; margin-top: auto; padding-top: 6px; }
        .si-m4-box { background: #F9F9F7; border: 1px solid #E6E6E0; border-radius: 8px; padding: 5px 7px; }
        .si-m4-lbl { font-size: 11px; color: #52524C; }
        .si-m4-val { font-size: 12.5px; font-weight: 500; color: #1A1918; font-variant-numeric: tabular-nums; }

        @media (max-width: 1120px) { .si-sum6 { grid-template-columns: repeat(3, minmax(0, 1fr)); } .si-prod-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } .si-subgrid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 780px) { .si-charts-grid, .si-diag-row { grid-template-columns: 1fr; } .si-prod-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
    `;

    const PILL_STYLES = `
        :host {
            all: initial;
            position: fixed;
            right: 16px;
            bottom: 16px;
            z-index: 2147483000;
            font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            font-size: 13.5px;
            color: #1A1918;
        }
        *, *::before, *::after { box-sizing: border-box; }
        .hidden { display: none !important; }
        button { font-family: inherit; cursor: pointer; }
        button:disabled { cursor: not-allowed; opacity: 0.55; }
        :focus-visible { outline: 2px solid #D44318; outline-offset: 2px; }

        .pill-card {
            width: 318px;
            max-width: calc(100vw - 24px);
            background: #FFFFFF;
            border: 1px solid #DCDCD4;
            border-radius: 18px;
            box-shadow: 0 10px 26px rgba(26, 25, 24, 0.14);
            overflow: hidden;
        }
        .pill-card.collapsed { width: auto; }
        .pill-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 10px 14px;
            background: #1A1918;
            color: #FFFFFF;
            cursor: pointer;
        }
        .pill-brand { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; }
        .pill-dot { width: 8px; height: 8px; border-radius: 50%; background: #16A34A; display: inline-block; }
        .pill-dot.busy { background: #E85324; }
        .pill-toggle {
            border: 1px solid rgba(255,255,255,0.35);
            background: transparent;
            color: #FFFFFF;
            border-radius: 8px;
            width: 26px;
            height: 24px;
            font-size: 12px;
            font-weight: 600;
        }
        .pill-body { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
        .pill-prog-top { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums; }
        .pill-track {
            width: 100%;
            height: 10px;
            background: repeating-linear-gradient(45deg, #EAEAE4 0 4px, #F4F4F2 4px 8px);
            border-radius: 9999px;
            overflow: hidden;
            border: 1px solid #E6E6E0;
        }
        .pill-fill { height: 100%; background: #E85324; transition: width 150ms ease; }
        .pill-kw-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
        .pill-kw-tag {
            background: #F9F9F7;
            color: #1A1918;
            border: 1px solid #E6E6E0;
            border-radius: 8px;
            padding: 3px 9px;
            font-size: 12px;
            font-weight: 600;
            max-width: 195px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .pill-btn {
            font-size: 12.5px;
            font-weight: 600;
            min-height: 36px;
            padding: 7px 12px;
            border-radius: 9999px;
            border: 1px solid #DCDCD4;
            background: #FFFFFF;
            color: #1A1918;
            text-align: center;
            transition: background-color 150ms ease;
        }
        .pill-btn:hover:not(:disabled) { background: #F4F4F2; }
        .pill-btn-primary { background: #1A1918; color: #FFFFFF; border-color: #1A1918; width: 100%; }
        .pill-btn-primary:hover:not(:disabled) { background: #2E2D2B; }
        .pill-btn-vermilion { background: #1A1918; color: #FFFFFF; border-color: #1A1918; width: 100%; }
        .pill-btn-vermilion:hover:not(:disabled) { background: #2E2D2B; }
        .pill-btn-xs { min-height: 28px; padding: 3px 10px; font-size: 11.5px; }
        .pill-hist-title { font-size: 11.5px; font-weight: 600; color: #52524C; margin-bottom: 5px; }
        .pill-chips { display: flex; flex-wrap: wrap; gap: 5px; max-height: 92px; overflow-y: auto; }
        .pill-chip {
            display: inline-flex;
            align-items: center;
            gap: 3px;
            border: 1px solid #DCDCD4;
            border-radius: 8px;
            padding: 2px 7px;
            font-size: 12px;
            font-weight: 500;
            background: #F9F9F7;
            color: #1A1918;
        }
        .pill-chip.active { background: #1A1918; color: #FFFFFF; border-color: #1A1918; }
        .pill-chip-btn { border: none; background: transparent; color: inherit; font: inherit; padding: 1px 3px; }
        .pill-chip-del { border: none; background: transparent; color: inherit; font-size: 13px; font-weight: 600; padding: 0 3px; }
        .pill-confirm-btn { border: 1px solid #DCDCD4; border-radius: 6px; background: #FFFFFF; color: #1A1918; font-size: 11.5px; font-weight: 600; padding: 1px 6px; }
        .pill-confirm-btn.yes { background: #B91C1C; color: #FFFFFF; border-color: #B91C1C; }
    `;

    const uiState = {
        marketplace: 'shopee',
        keyword: '',
        pageUrl: '',
        sessionId: '',
        status: 'idle',
        currentPage: 1,
        gridPage: 1,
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
        projects: [],
        pendingSaveProductUrl: null,
        pendingSaveProduct: null,
        projectDraftSelect: '',
        projectDraftName: '',
        savingProject: false,
        savedProjectUrls: [],
        projectStatusNotice: '',
        projectStatusTone: 'ok',
        autoHarvestReviewsOnSave: false,
        reviewQueueStatus: null,
        exaDiag: null,
        geminiInsight: null,
        validatingCloud: false,
        anchorIsFallback: false,
        snapshotDelta: null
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

    let toastTimer = null;

    function normalizeComparableUrl(rawUrl) {
        const cleaned = String(rawUrl || '').trim().split('#')[0].split('?')[0].replace(/\/+$/, '').toLowerCase();
        const sp1 = cleaned.match(/-i\.(\d+)\.(\d+)$/i);
        if (sp1 && cleaned.includes('shopee.co.id')) return `shopee:${sp1[1]}.${sp1[2]}`;
        const sp2 = cleaned.match(/\/product\/(\d+)\/(\d+)$/i);
        if (sp2 && cleaned.includes('shopee.co.id')) return `shopee:${sp2[1]}.${sp2[2]}`;
        return cleaned;
    }

    function findItemByUrlLoose(targetUrl) {
        if (!targetUrl) return null;
        const store = getStore();
        const targetNorm = normalizeComparableUrl(targetUrl);
        for (const rawIt of (uiState.items || [])) {
            if (!rawIt || !rawIt.url) continue;
            if (rawIt.url === targetUrl || normalizeComparableUrl(rawIt.url) === targetNorm) {
                return store ? (store.normalizeItem(rawIt, uiState.marketplace) || rawIt) : rawIt;
            }
        }
        return null;
    }

    function sendRuntimeMessageSafe(payload, timeoutMs = 4500) {
        return new Promise((resolve) => {
            if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
                return resolve({ ok: false, success: false, error: 'RUNTIME_UNAVAILABLE' });
            }
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    resolve({ ok: false, success: false, error: 'TIMEOUT' });
                }
            }, timeoutMs);
            try {
                chrome.runtime.sendMessage(payload, (resp) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    const lastErr = chrome.runtime?.lastError;
                    if (lastErr) {
                        return resolve({ ok: false, success: false, error: lastErr.message || 'RUNTIME_ERROR' });
                    }
                    resolve(resp || { ok: false, success: false, error: 'EMPTY_RESPONSE' });
                });
            } catch (err) {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    resolve({ ok: false, success: false, error: err?.message || 'SEND_FAILED' });
                }
            }
        });
    }

    function showProjectToast(message, tone = 'ok') {
        uiState.projectStatusNotice = message || '';
        uiState.projectStatusTone = tone === 'error' ? 'error' : 'ok';
        if (toastTimer) clearTimeout(toastTimer);
        if (message) {
            toastTimer = setTimeout(() => {
                uiState.projectStatusNotice = '';
                renderMarketCard();
            }, 6500);
        }
    }

    function captureProjectModalDraft() {
        if (!marketShadow || !uiState.pendingSaveProduct) return;
        const sel = marketShadow.getElementById('siProjectSelect');
        const inp = marketShadow.getElementById('siNewProjectInput');
        if (sel) uiState.projectDraftSelect = sel.value || '';
        if (inp) uiState.projectDraftName = inp.value || '';
    }

    async function refreshSellerProjectsList(opts = {}) {
        const pStore = getProjectStore();
        // 1. Baca cache lokal terlebih dahulu agar modal tidak pernah kosong/lambat
        if (pStore && typeof pStore.listProjects === 'function') {
            try {
                const localRes = await pStore.listProjects();
                if (Array.isArray(localRes?.projects) && localRes.projects.length > 0) {
                    uiState.projects = localRes.projects;
                }
            } catch (_) { }
        }
        if (opts.localOnly) return;

        // 2. Tarik daftar terbaru dari Service Worker / Cloud dengan batas waktu aman
        const cloudRes = await sendRuntimeMessageSafe({ action: 'CLOUD_PULL_SELLER_PROJECTS' }, 4500);
        if (cloudRes && Array.isArray(cloudRes.projects) && cloudRes.projects.length > 0) {
            uiState.projects = cloudRes.projects;
            return;
        }
        const swRes = await sendRuntimeMessageSafe({ action: 'GET_SELLER_PROJECTS' }, 3000);
        if (swRes && Array.isArray(swRes.projects) && swRes.projects.length > 0) {
            uiState.projects = swRes.projects;
        }
    }

    async function saveItemToSellerProject(product, projectId, projectName) {
        if (!product || !product.url) {
            showProjectToast('Data produk tidak ditemukan. Coba klik + Riset Produk lagi.', 'error');
            return false;
        }
        const productWithStatus = {
            ...product,
            marketplace: product.marketplace || uiState.marketplace || 'shopee',
            reviewHarvestStatus: product.reviewHarvestStatus || 'pending'
        };
        const markSavedAndNotify = (savedProj, savedProd, allProjects) => {
            if (Array.isArray(allProjects)) uiState.projects = allProjects;
            const normKey = normalizeComparableUrl(product.url);
            if (!uiState.savedProjectUrls.includes(product.url)) uiState.savedProjectUrls.push(product.url);
            if (normKey && !uiState.savedProjectUrls.includes(normKey)) uiState.savedProjectUrls.push(normKey);
            showProjectToast(`Tersimpan ke folder "${savedProj?.name || projectName || 'Riset Utama'}".`, 'ok');
            dispatchReviewLayers(savedProj?.id || projectId, savedProd || productWithStatus);
        };
        const dispatchReviewLayers = (savedProjId, savedProd) => {
            if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
            const targetProd = savedProd || productWithStatus;
            try {
                // Lapis 1: Silent Background Enrichment via Exa / review-auditor (non-blocking)
                chrome.runtime.sendMessage({
                    action: 'ENRICH_PROJECT_PRODUCT_SILENT',
                    projectId: savedProjId || null,
                    product: targetProd
                }, () => { void chrome.runtime?.lastError; });
            } catch (_) { }
            if (uiState.autoHarvestReviewsOnSave) {
                try {
                    // Lapis 2: Sequential Brief Active Window Review Queue (ADR-04 + ADR-08)
                    chrome.runtime.sendMessage({
                        action: 'ENQUEUE_PROJECT_REVIEWS',
                        projectId: savedProjId || null,
                        items: [{
                            id: targetProd.id || targetProd.url,
                            url: targetProd.url,
                            title: targetProd.title,
                            marketplace: targetProd.marketplace || uiState.marketplace,
                            imageUrl: targetProd.imageUrl || null
                        }]
                    }, (qRes) => {
                        void chrome.runtime?.lastError;
                        if (qRes?.status) {
                            uiState.reviewQueueStatus = qRes.status;
                            renderFloatingPill();
                        }
                    });
                } catch (_) { }
            }
        };

        // Jalur utama: SAVE_PRODUCT_TO_PROJECT via Service Worker (atomik lokal + Supabase Cloud)
        const swRes = await sendRuntimeMessageSafe({
            action: 'SAVE_PRODUCT_TO_PROJECT',
            projectId,
            projectName,
            createNewName: projectId === '__new__' ? projectName : undefined,
            sourceKeyword: uiState.keyword,
            product: productWithStatus
        }, 7000);

        if (swRes && swRes.success) {
            markSavedAndNotify(swRes.project, swRes.product, swRes.projects);
            return true;
        }

        // Jalur cadangan: SellerProjectStore lokal langsung + cloud upsert
        const pStore = getProjectStore();
        if (pStore && typeof pStore.addProductToProject === 'function') {
            try {
                const res = await pStore.addProductToProject(projectId, productWithStatus, {
                    sourceKeyword: uiState.keyword,
                    projectName
                });
                if (res?.projects) {
                    if (res.project && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                        try {
                            chrome.runtime.sendMessage({ action: 'CLOUD_UPSERT_SELLER_PROJECT', project: res.project }, () => { void chrome.runtime?.lastError; });
                        } catch (_) { }
                    }
                    markSavedAndNotify(res.project, res.product, res.projects);
                    return true;
                }
            } catch (_) { }
        }

        const errHint = swRes?.error && /context invalidated/i.test(String(swRes.error))
            ? 'Ekstensi baru diperbarui. Refresh halaman (F5) lalu coba simpan lagi.'
            : 'Gagal menyimpan produk ke Riset Produk. Coba refresh halaman atau reload ekstensi.';
        showProjectToast(errHint, 'error');
        return false;
    }

    function placeMarketHost(doc, marketHost, anchor) {
        if (!anchor || !marketHost) return;
        if (anchor.mode === 'after' && anchor.el.parentElement) {
            anchor.el.insertAdjacentElement('afterend', marketHost);
        } else if (anchor.mode === 'before' && anchor.el.parentElement) {
            anchor.el.insertAdjacentElement('beforebegin', marketHost);
        } else if (doc.body) {
            doc.body.prepend(marketHost);
        }
        uiState.anchorIsFallback = Boolean(anchor.isFallback);
    }

    function ensureHostsMounted(doc = document) {
        if (!doc || !doc.body) return;

        let marketHost = doc.getElementById(MARKET_HOST_ID);
        if (!marketHost) {
            marketHost = doc.createElement('div');
            marketHost.id = MARKET_HOST_ID;
            const anchor = findSortBarAnchor(doc);
            placeMarketHost(doc, marketHost, anchor);
            marketShadow = marketHost.attachShadow({ mode: 'open' });
            bindMarketShadowEvents(marketShadow);
        } else {
            if (!marketShadow && marketHost.shadowRoot) {
                marketShadow = marketHost.shadowRoot;
            }
            if (uiState.anchorIsFallback) {
                const betterAnchor = findSortBarAnchor(doc);
                if (betterAnchor && !betterAnchor.isFallback) {
                    placeMarketHost(doc, marketHost, betterAnchor);
                }
            }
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

        captureProjectModalDraft();
        const exSet = new Set(uiState.excludedIds);
        const savedSet = new Set(uiState.savedProjectUrls);
        const s6 = opp.summary6;
        const isCollecting = uiState.status === 'collecting' || uiState.status === 'paginating' || uiState.status === 'waiting';
        const isRateLimited = uiState.status === 'paused_rate_limit' || uiState.status === 'rate_limited_paused';
        const mktChip = getMarketplaceChipInfo(uiState.marketplace);

        const formatCompactBarValue = (val) => {
            const num = Number(val) || 0;
            if (uiState.metricKey !== 'revenue_30d') {
                return num >= 1000 ? `${(num / 1000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}rb` : `${num}`;
            }
            if (num <= 0) return 'Rp0';
            if (num >= 1000000000) return `Rp${(num / 1000000000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}M`;
            if (num >= 1000000) return `Rp${Math.round(num / 1000000)}jt`;
            if (num >= 1000) return `Rp${Math.round(num / 1000)}rb`;
            return `Rp${Math.round(num)}`;
        };

        const renderChartBars = (buckets, axis) => {
            if (!buckets || buckets.length === 0) {
                return '<div style="grid-column:1/-1;display:flex;align-items:center;justify-content:center;font-size:12.5px;color:#52524C;">Menunggu data produk...</div>';
            }
            const maxVal = Math.max(1, ...buckets.map((b) => Number(b.value) || 0));
            return buckets.map((b, idx) => {
                const pct = Math.max(6, Math.round(((Number(b.value) || 0) / maxVal) * 100));
                const valTxt = uiState.metricKey === 'revenue_30d' ? formatRp(b.value) : `${Number(b.value || 0).toLocaleString('id-ID')}`;
                const barTopLabel = formatCompactBarValue(b.value);
                const isActive = uiState.activeRangeFilter
                    && uiState.activeRangeFilter.axis === axis
                    && uiState.activeRangeFilter.label === b.label;
                const tip = `${b.label} | ${valTxt} | ${b.count} produk`;
                return `
                    <button type="button" class="si-bar-col ${isActive ? 'active' : ''}" data-action="bar-filter" data-axis="${axis}" data-idx="${idx}" data-min="${b.min}" data-max="${b.max === null ? '' : b.max}" data-label="${escapeHtml(b.label)}" data-tip="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}">
                        <span class="si-bar-val">${escapeHtml(barTopLabel)}</span>
                        <div class="si-bar-track"><div class="si-bar-fill" style="height:${pct}%;"></div></div>
                        <span class="si-bar-lbl">${escapeHtml(b.label)}</span>
                    </button>
                `;
            }).join('');
        };

        const GRID_PAGE_SIZE = 12;
        const totalRanked = rankedItems.length;
        const totalGridPages = Math.max(1, Math.ceil(totalRanked / GRID_PAGE_SIZE));
        uiState.gridPage = Math.min(Math.max(1, uiState.gridPage || 1), totalGridPages);
        const gridStart = (uiState.gridPage - 1) * GRID_PAGE_SIZE;
        const visibleGrid = rankedItems.slice(gridStart, gridStart + GRID_PAGE_SIZE);

        const gridWinStart = Math.max(1, Math.min(uiState.gridPage - 1, totalGridPages - 2));
        const gridWinEnd = Math.min(totalGridPages, gridWinStart + 2);
        const gridPageButtons = [];
        for (let p = gridWinStart; p <= gridWinEnd; p++) gridPageButtons.push(p);

        const paginationHtml = totalRanked > GRID_PAGE_SIZE ? `
            <div class="si-pagination" id="siGridPagination" aria-label="Paginasi produk overlay">
                <span class="si-page-info">Menampilkan ${gridStart + 1}-${Math.min(totalRanked, gridStart + GRID_PAGE_SIZE)} dari ${totalRanked} produk</span>
                <div class="si-page-btns">
                    <button type="button" class="si-page-btn" data-action="goto-page" data-page="${Math.max(1, uiState.gridPage - 1)}" ${uiState.gridPage <= 1 ? 'disabled' : ''} aria-label="Halaman sebelumnya">&lt;</button>
                    ${gridPageButtons.map((p) => `<button type="button" class="si-page-btn ${p === uiState.gridPage ? 'active' : ''}" data-action="goto-page" data-page="${p}" aria-current="${p === uiState.gridPage ? 'page' : 'false'}">${p}</button>`).join('')}
                    <button type="button" class="si-page-btn" data-action="goto-page" data-page="${Math.min(totalGridPages, uiState.gridPage + 1)}" ${uiState.gridPage >= totalGridPages ? 'disabled' : ''} aria-label="Halaman berikutnya">&gt;</button>
                </div>
            </div>
        ` : '';

        const productCardsHtml = visibleGrid.map((rawIt, idx) => {
            const it = store ? (store.normalizeItem(rawIt, uiState.marketplace) || rawIt) : rawIt;
            const isExcluded = exSet.has(it.url);
            const isSaved = savedSet.has(it.url) || savedSet.has(normalizeComparableUrl(it.url));
            const priceText = (it.hasPriceRange && it.priceMax > it.priceMin)
                ? `${formatShortRp(it.priceMin)} - ${formatShortRp(it.priceMax)}`
                : formatRp(it.price);
            const reviewerPct = it.soldCount > 0 ? Math.min(100, Math.round(((it.reviewCount || 0) / it.soldCount) * 100)) : 0;
            const similarUrl = buildSimilarSearchUrl(it.title, uiState.marketplace);
            const mSold = store ? store.computeMonthlySold(it) : (it.monthlySoldEst || 0);
            const mRev = (Number(it.price) || 0) * mSold;
            const totalSold = store ? store.parseSoldNumber(it.soldCount ?? it.sold) : (it.soldCount || 0);
            const ageM = store ? store.estimateListingAgeMonths(it) : (it.listingAgeMonths || 1);
            const avgRevMonth = ageM > 0 ? Math.round(((Number(it.price) || 0) * totalSold) / ageM) : mRev;
            const isExactSold = it.soldDataSource === 'exact_json';
            const isExactAge = it.ageDataSource === 'exact_ctime';
            const isLowerBound = !isExactSold && Boolean(it.soldRounded || (totalSold >= 1000 && totalSold % 1000 === 0));
            const monthlySoldLabel = isExactSold
                ? mSold.toLocaleString('id-ID')
                : (isLowerBound ? `>= ${mSold.toLocaleString('id-ID')}` : `~${mSold.toLocaleString('id-ID')}`);
            const totalSoldLabel = `${totalSold.toLocaleString('id-ID')}${isLowerBound ? '+' : ''}`;
            const ageLabel = isExactAge ? `${ageM} bln` : `~${ageM} bln`;

            return `
                <article class="si-prod-card ${isExcluded ? 'excluded' : ''}" data-prod-url="${escapeHtml(it.url)}">
                    <div class="si-prod-img-wrap">
                        ${it.imageUrl ? `<img class="si-prod-img" src="${escapeHtml(it.imageUrl)}" alt="${escapeHtml(it.title)}" loading="lazy" />` : ''}
                        <span class="si-prod-rank">#${gridStart + idx + 1}</span>
                        <div class="si-hover-actions">
                            <button type="button" class="si-hover-btn ${isSaved ? 'saved' : 'save-proj'}" data-action="open-save-project" data-url="${escapeHtml(it.url)}">
                                ${isSaved ? 'Tersimpan ✓' : '+ Riset Produk'}
                            </button>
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
                            <span>Umur: ${ageLabel}</span>
                            <span>Rating ${it.rating || '-'} (${it.reviewCount || 0} | ${reviewerPct}%)</span>
                            ${it.location ? `<span>${escapeHtml(it.location)}</span>` : ''}
                            ${it.shopName ? `<span>${escapeHtml(it.shopName)}</span>` : ''}
                        </div>
                        <div class="si-prod-m4">
                            <div class="si-m4-box"><div class="si-m4-lbl">Terjual/Bln</div><div class="si-m4-val">${monthlySoldLabel}</div></div>
                            <div class="si-m4-box"><div class="si-m4-lbl">Omzet/Bln</div><div class="si-m4-val">${isExactSold ? formatShortRp(mRev) : (isLowerBound ? `>= ${formatShortRp(mRev)}` : `~${formatShortRp(mRev)}`)}</div></div>
                            <div class="si-m4-box"><div class="si-m4-lbl">Total Terjual</div><div class="si-m4-val">${totalSoldLabel}</div></div>
                            <div class="si-m4-box"><div class="si-m4-lbl">Rata-rata/Bln</div><div class="si-m4-val">${isExactAge && isExactSold ? formatShortRp(avgRevMonth) : `~${formatShortRp(avgRevMonth)}`}</div></div>
                        </div>
                        <button type="button" class="si-card-save-btn ${isSaved ? 'saved' : ''}" data-action="open-save-project" data-url="${escapeHtml(it.url)}">
                            ${isSaved ? 'Tersimpan di Riset Produk ✓' : '+ Riset Produk'}
                        </button>
                    </div>
                </article>
            `;
        }).join('');

        const pendingProd = uiState.pendingSaveProduct || findItemByUrlLoose(uiState.pendingSaveProductUrl);
        const selectedProjectVal = uiState.projectDraftSelect || (uiState.projects?.[0]?.id || '__new__');

        const projectPopoverHtml = pendingProd
            ? `<div class="si-project-modal-backdrop" data-action="cancel-save-project" role="dialog" aria-modal="true" aria-label="Pilih Folder Project Riset Produk">
                <div class="si-project-modal" data-modal-inner="1">
                    <div class="si-project-modal-head">
                        <div>
                            <h3 class="si-project-modal-title">Simpan ke Riset Produk</h3>
                            <p class="si-project-modal-sub">${escapeHtml((pendingProd.title || 'Produk Marketplace').slice(0, 95))}${pendingProd.price ? ` · ${escapeHtml(formatRp(pendingProd.price))}` : ''}</p>
                        </div>
                        <button type="button" class="si-btn si-btn-round" data-action="cancel-save-project" aria-label="Tutup modal">✕</button>
                    </div>
                    <label class="si-project-modal-field">
                        <span>Pilih Folder Project</span>
                        <select class="si-select" id="siProjectSelect" aria-label="Pilih folder project" style="width:100%;">
                            ${(uiState.projects || []).map((p) => `<option value="${escapeHtml(p.id)}" ${selectedProjectVal === p.id ? 'selected' : ''}>${escapeHtml(p.name)} (${(p.products || []).length} produk)</option>`).join('')}
                            <option value="__new__" ${selectedProjectVal === '__new__' || !(uiState.projects || []).length ? 'selected' : ''}>+ Buat Project Baru</option>
                        </select>
                    </label>
                    <label class="si-project-modal-field">
                        <span>Atau Buat Nama Folder Baru (opsional)</span>
                        <input type="text" id="siNewProjectInput" class="si-input" value="${escapeHtml(uiState.projectDraftName || '')}" placeholder="Contoh: ${escapeHtml(uiState.keyword || 'Hijab Voal')}" style="width:100%;" />
                    </label>
                    <label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:#52524C;cursor:pointer;">
                        <input type="checkbox" data-role="toggle-auto-harvest-reviews" ${uiState.autoHarvestReviewsOnSave ? 'checked' : ''} />
                        <span>Auto-panen ulasan saat simpan (1 tab bergantian, jeda 1,5-2,5 dtk)</span>
                    </label>
                    <div class="si-project-modal-actions">
                        <button type="button" class="si-btn" data-action="cancel-save-project" ${uiState.savingProject ? 'disabled' : ''}>Batal</button>
                        <button type="button" class="si-btn si-btn-primary" data-action="confirm-save-project" data-url="${escapeHtml(pendingProd.url)}" ${uiState.savingProject ? 'disabled' : ''}>
                            ${uiState.savingProject ? 'Menyimpan...' : 'Simpan ke Project'}
                        </button>
                    </div>
                </div>
               </div>`
            : '';

        const projectToastHtml = uiState.projectStatusNotice
            ? `<div class="si-toast-bar ${uiState.projectStatusTone === 'error' ? 'error' : ''}" role="status" aria-live="polite">
                <span>${escapeHtml(uiState.projectStatusNotice)}</span>
                ${uiState.projectStatusTone !== 'error' ? '<button type="button" class="si-btn si-btn-primary" style="min-height:28px;padding:4px 10px;font-size:11.5px;" data-action="open-riset-produk-dashboard">Buka Riset Produk</button>' : ''}
                <button type="button" class="si-btn si-btn-round" style="min-height:26px;width:26px;padding:0;" data-action="dismiss-project-toast" aria-label="Tutup notifikasi">✕</button>
               </div>`
            : '';

        const exaBoxHtml = uiState.exaDiag
            ? `<div class="si-diag-box">
                <div><strong>Diagnostik Exa API:</strong> ${escapeHtml(uiState.exaDiag.statusText)} (${uiState.exaDiag.latencyMs || 0} ms) | ${(uiState.exaDiag.results || []).length} referensi lintas marketplace</div>
                ${(uiState.exaDiag.results || []).length > 0
                    ? `<ul>${uiState.exaDiag.results.slice(0, 4).map((r) => `<li><a href="${escapeHtml(r.url || '#')}" target="_blank" rel="noopener noreferrer">[${escapeHtml(r.marketplace || 'Web')}] ${escapeHtml((r.title || 'Produk').slice(0, 62))}${r.price ? ` | ${formatRp(r.price)}` : ''}</a></li>`).join('')}</ul>`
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
                        <h2 class="si-title">Riset Market | Shopping Intelligence</h2>
                        <span class="si-mkt-badge ${mktChip.cls}">${escapeHtml(mktChip.label)}</span>
                        <span class="si-kw-chip">keyword: ${escapeHtml(uiState.keyword || 'pencarian')}</span>
                    </div>
                    <div class="si-head-actions">
                        <button type="button" class="si-btn si-btn-primary" data-action="${isCollecting ? 'stop-collect' : 'load-more-200'}" ${isRateLimited ? 'disabled' : ''}>
                            ${isRateLimited ? 'Dijeda sebentar...' : (isCollecting ? `Mengumpulkan (${uiState.items.length} | Hal ${uiState.currentPage})... klik untuk berhenti` : '+ Muat lebih banyak (+200)')}
                        </button>
                        <button type="button" class="si-btn" data-action="hide-card">Sembunyikan</button>
                    </div>
                </div>

                ${(() => {
                    const scoreNum = Math.max(0, Math.min(100, Number(opp.score) || 0));
                    const arcLen = 138.2; // pi * 44
                    const dashOffset = (arcLen * (1 - scoreNum / 100)).toFixed(1);
                    const zoneKey = opp.zoneKey || (scoreNum >= 75 ? 'besar' : scoreNum >= 55 ? 'layak' : scoreNum >= 35 ? 'strategi' : 'berat');
                    const statusTxt = opp.statusText || opp.categoryLabel || 'Menunggu Data';
                    const summaryTxt = opp.verdictSummary || 'Kumpulkan produk di halaman ini untuk melihat analisis peluang pasar.';
                    const zones = [
                        { key: 'berat', label: 'Berat' },
                        { key: 'strategi', label: 'Perlu strategi' },
                        { key: 'layak', label: 'Layak' },
                        { key: 'besar', label: 'Besar' }
                    ];
                    return `
                <div class="si-opp-wrap">
                    <div class="si-opp-top">
                        <div class="si-opp-gauge-row">
                            <div class="si-gauge-box" aria-label="Gauge skor peluang ${scoreNum} dari 100">
                                <svg class="si-gauge-svg" viewBox="0 0 112 66" aria-hidden="true">
                                    <path d="M 12 56 A 44 44 0 0 1 100 56" fill="none" stroke="#EAEAE4" stroke-width="10" stroke-linecap="round" />
                                    <path d="M 12 56 A 44 44 0 0 1 100 56" fill="none" stroke="#D44318" stroke-width="10" stroke-linecap="round" stroke-dasharray="${arcLen}" stroke-dashoffset="${dashOffset}" />
                                </svg>
                                <span class="si-opp-score" id="siOppScore">${scoreNum}</span>
                                <span class="si-gauge-max">/100</span>
                            </div>
                            <div class="si-opp-copy">
                                <div class="si-opp-title-line">
                                    <span class="si-opp-label">Skor Peluang Pasar</span>
                                    <span class="si-opp-zone-pill">${escapeHtml(statusTxt)}</span>
                                    ${opp.excludedCount > 0 ? `<span class="si-kw-chip">${opp.excludedCount} produk dikecualikan</span>` : ''}
                                </div>
                                <div class="si-opp-cat">${escapeHtml(summaryTxt)}</div>
                            </div>
                        </div>
                        <button type="button" class="si-acc-btn" data-action="toggle-guide" aria-expanded="${uiState.showScoreGuide ? 'true' : 'false'}">
                            ${uiState.showScoreGuide ? 'Tutup panduan skor' : 'Cara membaca skor ini'}
                        </button>
                    </div>
                    <div class="si-opp-zones" aria-label="Skala 4 zona peluang">
                        ${zones.map((z) => `<div class="si-zone-seg ${z.key === zoneKey ? 'active' : ''}">${escapeHtml(z.label)}</div>`).join('')}
                    </div>
                    <div class="si-acc-body ${uiState.showScoreGuide ? '' : 'hidden'}">
                        Skor 0-100 adalah rata-rata 4 indikator ramah penjual: <strong>Besar Pasar</strong> (omzet 30 hari &gt;= Rp 160 jt), <strong>Tingkat Monopoli</strong> (Top 3 toko &lt;= 50%), <strong>Peluang Toko Baru</strong> (listing &lt; 6 bln &gt;= 18%), dan <strong>Sebaran Harga Laku</strong> (rentang P25-P75 lebar).
                    </div>
                    <div class="si-subgrid">
                        ${opp.subCards.map((sc) => `
                            <div class="si-subcard">
                                <div class="si-sub-top">
                                    <span class="si-k-label">${escapeHtml(sc.label)}</span>
                                    <span class="si-sub-badge ${sc.status}">${sc.score}/100</span>
                                </div>
                                <div class="si-k-val-sm">${escapeHtml(sc.valueText)}</div>
                                ${sc.sublabel ? `<div class="si-sub-sublabel">${escapeHtml(sc.sublabel)}</div>` : ''}
                                <div class="si-sub-bar-track" aria-hidden="true">
                                    <div class="si-sub-bar-fill ${sc.status}" style="width:${Math.max(8, Math.min(100, Number(sc.barPct || sc.score) || 8))}%;"></div>
                                </div>
                                ${sc.benchmarkHint ? `<div class="si-sub-hint">${escapeHtml(sc.benchmarkHint)}</div>` : ''}
                            </div>
                        `).join('')}
                    </div>
                </div>`;
                })()}

                <div class="si-sum6">
                    <div class="si-sum6-box"><div class="si-k-label">Produk dianalisis</div><div class="si-k-val" id="siAnalyzedCount">${s6.totalProducts}</div></div>
                    <div class="si-sum6-box"><div class="si-k-label">Rentang harga</div><div class="si-k-val-sm">${s6.minPrice > 0 ? `${formatShortRp(s6.minPrice)} - ${formatShortRp(s6.maxPrice)}` : '-'}</div></div>
                    <div class="si-sum6-box"><div class="si-k-label">Market size 30 hari</div><div class="si-k-val">~${formatShortRp(s6.marketSizeEst30d)}</div></div>
                    <div class="si-sum6-box"><div class="si-k-label">Rata-rata omzet/bln</div><div class="si-k-val">~${formatShortRp(s6.avgRevenueEst30d)}</div></div>
                    <div class="si-sum6-box"><div class="si-k-label">Terjual/bln (pasar)</div><div class="si-k-val">~${(s6.monthlySoldEst || 0).toLocaleString('id-ID')}</div></div>
                    <div class="si-sum6-box"><div class="si-k-label">Umur listing</div><div class="si-k-val-sm">${escapeHtml(s6.ageRangeLabel)}</div></div>
                </div>

                ${uiState.snapshotDelta ? `
                <div class="si-delta-strip" id="siDeltaStrip" aria-label="Delta Historis Snapshot">
                    <span style="font-weight:600;">Delta vs Snapshot Lalu (${uiState.snapshotDelta.snapshotCount} sesi):</span>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <span class="si-delta-pill ${uiState.snapshotDelta.revDeltaPct >= 0 ? 'up' : 'down'}">Omzet ${uiState.snapshotDelta.revDeltaPct >= 0 ? '+' : ''}${uiState.snapshotDelta.revDeltaPct}%</span>
                        <span class="si-delta-pill">Harga Median ${uiState.snapshotDelta.priceDeltaIdr >= 0 ? '+' : '-'}${formatRp(Math.abs(uiState.snapshotDelta.priceDeltaIdr))}</span>
                        <span class="si-delta-pill ${uiState.snapshotDelta.soldDelta >= 0 ? 'up' : 'down'}">Terjual/bln ${uiState.snapshotDelta.soldDelta >= 0 ? '+' : ''}${uiState.snapshotDelta.soldDelta.toLocaleString('id-ID')}</span>
                    </div>
                </div>
                ` : ''}

                <div class="si-charts-head">
                    <strong style="font-size:14.5px;font-weight:600;">Distribusi Pasar per Umur Listing &amp; Harga (klik batang untuk menyaring)</strong>
                    <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:500;">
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
                        <div class="si-chart-title"><span>Di mana omzet berkumpul menurut Umur Listing?</span><span class="si-chart-hint">8 rentang</span></div>
                        <div class="si-bars" id="siAgeBars">${renderChartBars(ageBuckets, 'age')}</div>
                    </div>
                    <div class="si-chart-card">
                        <div class="si-chart-title"><span>Di mana rentang harga paling laku?</span><span class="si-chart-hint">8 rentang</span></div>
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
                            <option value="rev_gte_10m" ${uiState.filterBy === 'rev_gte_10m' ? 'selected' : ''}>Omzet/bln >= Rp10jt</option>
                            <option value="rating_gte_45" ${uiState.filterBy === 'rating_gte_45' ? 'selected' : ''}>Rating >= 4.5</option>
                            <option value="has_reviews" ${uiState.filterBy === 'has_reviews' ? 'selected' : ''}>Sudah ada ulasan</option>
                            <option value="new_listing" ${uiState.filterBy === 'new_listing' ? 'selected' : ''}>Listing baru (&lt; 6 bln)</option>
                        </select>
                        ${uiState.activeRangeFilter ? `
                            <span class="si-range-pill">Rentang: ${escapeHtml(uiState.activeRangeFilter.label)}</span>
                            <button type="button" class="si-btn si-btn-round" data-action="reset-range" title="Reset filter rentang" aria-label="Reset filter rentang">✕</button>
                        ` : ''}
                        <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:9999px;border:1px solid #E6E6E0;background:#F9F9F7;font-size:12px;color:#1A1918;cursor:pointer;">
                            <input type="checkbox" data-role="toggle-auto-harvest-reviews" ${uiState.autoHarvestReviewsOnSave ? 'checked' : ''} />
                            <span>Auto-panen ulasan saat simpan</span>
                        </label>
                    </div>
                    <div class="si-toolbar-group">
                        <button type="button" class="si-btn si-btn-primary" data-action="validate-exa-gemini" ${uiState.validatingCloud ? 'disabled' : ''}>
                            ${uiState.validatingCloud ? 'Memvalidasi...' : 'Validasi Exa + Gemini'}
                        </button>
                        <button type="button" class="si-btn" data-action="resort" title="Urutkan Ulang">Urutkan Ulang</button>
                        <button type="button" class="si-btn" data-action="open-dashboard" title="Buka Web Dashboard Lengkap">Buka Dashboard</button>
                        <button type="button" class="si-btn" data-action="open-sidepanel" title="Buka Chrome Side Panel">Side Panel</button>
                        <button type="button" class="si-btn" data-action="export-csv" title="Unduh CSV (16 kolom)">Unduh CSV</button>
                        <button type="button" class="si-btn ${uiState.copySuccess ? 'si-btn-success' : ''}" data-action="copy-prompt" title="Salin Prompt Analisis AI">
                            ${uiState.copySuccess ? 'Tersalin ✓' : 'Salin Prompt AI'}
                        </button>
                    </div>
                </div>

                ${(exaBoxHtml || geminiBoxHtml) ? `<div class="si-diag-row">${exaBoxHtml}${geminiBoxHtml}</div>` : ''}

                <div class="si-rank-head">
                    <h3 class="si-rank-title" id="siRankHeading">Peringkat seluruh produk (${rankedItems.length})</h3>
                </div>
                <div class="si-prod-grid" id="siProdGrid">
                    ${productCardsHtml || '<div style="grid-column:1/-1;padding:18px;text-align:center;color:#52524C;">Belum ada produk cocok dengan filter aktif.</div>'}
                </div>
                ${paginationHtml}
            </section>
            ${projectPopoverHtml}
            ${projectToastHtml}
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
            : `${count} / ±${uiState.targetCount >= 200 ? 200 : uiState.estimatedTotal} | Hal ${uiState.currentPage || 1}`;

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

        const rq = uiState.reviewQueueStatus;
        const reviewQueueHtml = rq && rq.status === 'running'
            ? `<div style="padding:8px 10px;border-radius:10px;background:#F9F9F7;border:1px solid #E6E6E0;font-size:11.5px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <span style="color:#1A1918;font-weight:600;">Panen ulasan: ${Math.min((rq.processed || 0) + 1, rq.total || 1)}/${rq.total || 1} produk...</span>
                <button type="button" class="pill-btn pill-btn-xs" data-action="cancel-review-queue">Hentikan</button>
               </div>`
            : (rq && rq.status === 'blocked'
                ? `<div style="padding:8px 10px;border-radius:10px;background:#FDECEC;border:1px solid #FCA5A5;font-size:11px;color:#B91C1C;font-weight:600;">
                    CAPTCHA terdeteksi. Antrean panen ulasan dihentikan otomatis (ADR-08).
                   </div>`
                : '');

        pillShadow.innerHTML = `
            <style>${PILL_STYLES}</style>
            <aside class="pill-card ${uiState.pillCollapsed ? 'collapsed' : ''}" aria-label="Shopping Intelligence Mini Panel">
                <div class="pill-head" data-action="toggle-pill">
                    <span class="pill-brand">
                        <span class="pill-dot ${isCollecting || rq?.status === 'running' ? 'busy' : ''}"></span>
                        <span>Shopping Intelligence</span>
                    </span>
                    <button type="button" class="pill-toggle" data-action="toggle-pill" aria-label="Perkecil atau perluas panel">${uiState.pillCollapsed ? '^' : 'v'}</button>
                </div>
                <div class="pill-body ${uiState.pillCollapsed ? 'hidden' : ''}">
                    ${reviewQueueHtml}
                    <div class="pill-prog-top">
                        <span>${escapeHtml(progLabel)}</span>
                        ${uiState.cardHidden ? '<button type="button" class="pill-btn pill-btn-xs" data-action="show-card">Tampilkan Kartu</button>' : ''}
                    </div>
                    <div class="pill-track"><div class="pill-fill" style="width:${pct}%;"></div></div>
                    <div class="pill-kw-row">
                        <span class="pill-kw-tag" title="${escapeHtml(uiState.keyword)}">${escapeHtml(uiState.keyword || 'Pencarian')}</span>
                        <button type="button" class="pill-btn pill-btn-xs" data-action="restart">Restart</button>
                    </div>
                    <button type="button" class="pill-btn pill-btn-primary" data-action="open-dashboard">Buka Dashboard</button>
                    <button type="button" class="pill-btn pill-btn-vermilion" data-action="${isCollecting ? 'stop-collect' : 'load-more-200'}" ${isRateLimited ? 'disabled' : ''}>
                        ${isRateLimited ? 'Dijeda sebentar...' : (isCollecting ? 'Mengumpulkan... klik untuk berhenti' : '+ Muat lebih banyak (+200)')}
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

    function triggerOpenDashboard() {
        try {
            chrome.runtime?.sendMessage?.({
                action: 'OPEN_DASHBOARD_WITH_SESSION',
                target: 'market-research',
                sessionId: uiState.sessionId || ''
            });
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
                uiState.gridPage = 1;
                renderMarketCard();
                return;
            }
            if (action === 'reset-range') {
                uiState.activeRangeFilter = null;
                uiState.gridPage = 1;
                renderMarketCard();
                return;
            }
            if (action === 'open-save-project') {
                e.stopPropagation();
                const url = btn.getAttribute('data-url');
                const product = findItemByUrlLoose(url);
                if (!product) {
                    showProjectToast('Produk belum siap disimpan. Coba klik lagi.', 'error');
                    renderMarketCard();
                    return;
                }
                // Buka modal INSTAN tanpa menunggu jaringan cloud
                await refreshSellerProjectsList({ localOnly: true });
                uiState.pendingSaveProduct = product;
                uiState.pendingSaveProductUrl = product.url;
                uiState.projectDraftSelect = uiState.projects?.[0]?.id || '__new__';
                uiState.projectDraftName = '';
                uiState.savingProject = false;
                renderMarketCard();
                // Segarkan daftar folder dari cloud di latar belakang tanpa mereset ketikan user
                refreshSellerProjectsList({ localOnly: false }).then(() => {
                    if (uiState.pendingSaveProduct) renderMarketCard();
                }).catch(() => {});
                return;
            }
            if (action === 'cancel-save-project') {
                // Abaikan klik di dalam box modal (hanya tutup saat klik backdrop luar atau tombol Batal/X)
                if (btn.classList.contains('si-project-modal-backdrop') && e.target !== btn) {
                    return;
                }
                uiState.pendingSaveProduct = null;
                uiState.pendingSaveProductUrl = null;
                uiState.projectDraftName = '';
                uiState.savingProject = false;
                renderMarketCard();
                return;
            }
            if (action === 'dismiss-project-toast') {
                uiState.projectStatusNotice = '';
                renderMarketCard();
                return;
            }
            if (action === 'open-riset-produk-dashboard') {
                try {
                    chrome.runtime?.sendMessage?.({
                        action: 'OPEN_DASHBOARD_WITH_SESSION',
                        target: 'riset-produk',
                        route: '/riset-produk'
                    }, () => { void chrome.runtime?.lastError; });
                } catch (_) { }
                return;
            }
            if (action === 'confirm-save-project') {
                const url = btn.getAttribute('data-url');
                const product = uiState.pendingSaveProduct || findItemByUrlLoose(url);
                const selectEl = shadow.getElementById('siProjectSelect');
                const inputEl = shadow.getElementById('siNewProjectInput');
                const selectedId = selectEl ? selectEl.value : (uiState.projectDraftSelect || '__new__');
                const typedName = inputEl ? inputEl.value.trim() : (uiState.projectDraftName || '').trim();
                const projectId = typedName ? '__new__' : (selectedId || '__new__');
                const projectName = typedName || (projectId === '__new__' ? `Riset ${uiState.keyword || 'Utama'}` : '');
                uiState.savingProject = true;
                renderMarketCard();
                await saveItemToSellerProject(product, projectId, projectName);
                uiState.savingProject = false;
                uiState.pendingSaveProduct = null;
                uiState.pendingSaveProductUrl = null;
                uiState.projectDraftName = '';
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
                    const updatedSess = await store.toggleExcludedProduct(uiState.sessionId, url).catch(() => null);
                    if (updatedSess && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                        try {
                            chrome.runtime.sendMessage({ action: 'CLOUD_UPSERT_KEYWORD_SESSION', session: updatedSess });
                        } catch (_) { }
                    }
                }
                renderMarketCard();
                return;
            }
            if (action === 'load-more-200') {
                await triggerCollect(200, false);
                return;
            }
            if (action === 'cancel-review-queue') {
                if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                    try {
                        chrome.runtime.sendMessage({ action: 'CANCEL_REVIEW_QUEUE' }, (r) => {
                            uiState.reviewQueueStatus = r?.status || { status: 'cancelled' };
                            renderFloatingPill();
                        });
                    } catch (_) { }
                }
                return;
            }
            if (action === 'stop-collect') {
                const collector = getCollector();
                if (collector && typeof collector.stopCollection === 'function') {
                    collector.stopCollection();
                } else {
                    uiState.status = 'stopped';
                }
                uiState.status = 'stopped';
                renderAll();
                return;
            }
            if (action === 'resort') {
                renderMarketCard();
                return;
            }
            if (action === 'open-dashboard') {
                triggerOpenDashboard();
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
            if (action === 'goto-page') {
                const nextP = parseInt(btn.getAttribute('data-page') || '1', 10);
                uiState.gridPage = Number.isFinite(nextP) && nextP >= 1 ? nextP : 1;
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
                uiState.gridPage = 1;
                renderMarketCard();
            } else if (role === 'filter-select') {
                uiState.filterBy = target.value || 'all';
                uiState.gridPage = 1;
                renderMarketCard();
            } else if (role === 'toggle-auto-harvest-reviews') {
                uiState.autoHarvestReviewsOnSave = Boolean(target.checked);
                if (typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
                    try {
                        chrome.storage.local.set({ si_srp_auto_harvest_pref_v1: uiState.autoHarvestReviewsOnSave });
                    } catch (_) { }
                }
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
            if (action === 'open-dashboard') {
                triggerOpenDashboard();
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
            if (action === 'cancel-review-queue') {
                if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                    try {
                        chrome.runtime.sendMessage({ action: 'CANCEL_REVIEW_QUEUE' }, (r) => {
                            uiState.reviewQueueStatus = r?.status || { status: 'cancelled' };
                            renderFloatingPill();
                        });
                    } catch (_) { }
                }
                return;
            }
            if (action === 'stop-collect') {
                const collector = getCollector();
                if (collector && typeof collector.stopCollection === 'function') {
                    collector.stopCollection();
                } else {
                    uiState.status = 'stopped';
                }
                uiState.status = 'stopped';
                renderAll();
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
                    const snapshotPayload = {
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
                        geminiInsight: uiState.geminiInsight,
                        updatedAt: new Date().toISOString()
                    };
                    await store.saveSellerResearchSnapshot(snapshotPayload).catch(() => false);
                    let recordedHist = null;
                    if (typeof store.recordKeywordSnapshot === 'function') {
                        recordedHist = await store.recordKeywordSnapshot(session).catch(() => null);
                    }
                    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                        try {
                            chrome.runtime.sendMessage({ action: 'CLOUD_UPSERT_KEYWORD_SESSION', session: snapshotPayload });
                            if (recordedHist && recordedHist.snapshotId) {
                                chrome.runtime.sendMessage({
                                    action: 'CLOUD_UPSERT_HISTORY',
                                    kind: 'keyword',
                                    entityKey: session.id,
                                    snapshot: recordedHist
                                });
                            }
                        } catch (_) { }
                    }
                    if (typeof store.getKeywordHistory === 'function') {
                        const histList = await store.getKeywordHistory(uiState.keyword, { marketplace: uiState.marketplace }).catch(() => []);
                        if (Array.isArray(histList) && histList.length >= 2) {
                            const curr = histList[0];
                            const prev = histList[1];
                            const baseRev = Math.max(1, Number(prev.estMonthlyRevenueIdr) || 0);
                            uiState.snapshotDelta = {
                                snapshotCount: histList.length,
                                revDeltaPct: Math.round(((Number(curr.estMonthlyRevenueIdr) - Number(prev.estMonthlyRevenueIdr)) / baseRev) * 1000) / 10,
                                priceDeltaIdr: Math.round((Number(curr.medianPrice) || 0) - (Number(prev.medianPrice) || 0)),
                                soldDelta: Math.round((Number(curr.estMonthlySold) || 0) - (Number(prev.estMonthlySold) || 0))
                            };
                        } else {
                            uiState.snapshotDelta = null;
                        }
                    }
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
        const normKw = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const kw = collector?.extractNaturalKeyword
            ? collector.extractNaturalKeyword(doc, pageUrl, info.keyword || '')
            : (info.keyword || '');
        const nextMarketplace = info.marketplace || 'shopee';
        const nextKeyword = kw || 'pencarian';
        const searchChanged =
            Boolean(uiState.marketplace && uiState.marketplace !== nextMarketplace) ||
            Boolean(uiState.keyword && normKw(uiState.keyword) !== normKw(nextKeyword));

        if (searchChanged) {
            uiState.items = [];
            uiState.excludedIds = [];
            uiState.status = 'idle';
            uiState.currentPage = 1;
            uiState.snapshotDelta = null;
            uiState.exaDiag = null;
            uiState.geminiInsight = null;
            if (collector && typeof collector.clearActiveJob === 'function') {
                await collector.clearActiveJob().catch(() => null);
            }
        }

        uiState.marketplace = nextMarketplace;
        uiState.keyword = nextKeyword;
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
            if (typeof store.getKeywordHistory === 'function') {
                const histList = await store.getKeywordHistory(uiState.keyword, { marketplace: uiState.marketplace }).catch(() => []);
                if (Array.isArray(histList) && histList.length >= 2) {
                    const curr = histList[0];
                    const prev = histList[1];
                    const baseRev = Math.max(1, Number(prev.estMonthlyRevenueIdr) || 0);
                    uiState.snapshotDelta = {
                        snapshotCount: histList.length,
                        revDeltaPct: Math.round(((Number(curr.estMonthlyRevenueIdr) - Number(prev.estMonthlyRevenueIdr)) / baseRev) * 1000) / 10,
                        priceDeltaIdr: Math.round((Number(curr.medianPrice) || 0) - (Number(prev.medianPrice) || 0)),
                        soldDelta: Math.round((Number(curr.estMonthlySold) || 0) - (Number(prev.estMonthlySold) || 0))
                    };
                }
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

    // Auto-mount di konteks browser SRP + re-anchor SPA Tokopedia/Shopee + dengarkan progres kolektor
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

        if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
            try {
                chrome.storage.local.get(['si_srp_auto_harvest_pref_v1', 'si_review_harvest_queue_v1'], (res) => {
                    if (typeof res?.si_srp_auto_harvest_pref_v1 === 'boolean') {
                        uiState.autoHarvestReviewsOnSave = res.si_srp_auto_harvest_pref_v1;
                    }
                    if (res?.si_review_harvest_queue_v1) {
                        uiState.reviewQueueStatus = res.si_review_harvest_queue_v1;
                    }
                    if (pillShadow) renderFloatingPill();
                });
            } catch (_) { }
        }
        if (typeof chrome !== 'undefined' && chrome.storage?.onChanged?.addListener) {
            chrome.storage.onChanged.addListener((changes, area) => {
                if (area !== 'local') return;
                if (changes.si_review_harvest_queue_v1) {
                    uiState.reviewQueueStatus = changes.si_review_harvest_queue_v1.newValue || null;
                    if (pillShadow) renderFloatingPill();
                }
            });
        }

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
                        const existingHost = document.getElementById(MARKET_HOST_ID);
                        const collector = getCollector();
                        const normKw = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
                        const nextKw = normKw(collector?.extractNaturalKeyword
                            ? collector.extractNaturalKeyword(document, location.href, info.keyword || '')
                            : (info.keyword || ''));
                        const sameSearch = info.marketplace === uiState.marketplace && nextKw === normKw(uiState.keyword);
                        const activeBusy = uiState.status === 'collecting' || uiState.status === 'paginating' || uiState.status === 'waiting';

                        if (hrefChanged && sameSearch && activeBusy && existingHost) {
                            // Jangan reset UI atau menghentikan auto-pagination saat URL ?page= berubah di keyword yang sama
                            uiState.pageUrl = location.href;
                            ensureHostsMounted(document);
                            renderAll();
                        } else if (hrefChanged || !existingHost) {
                            if (hrefChanged && !sameSearch && activeBusy && collector?.stopCollection) {
                                collector.stopCollection();
                            }
                            mountInPageOverlay({ url: location.href, pageInfo: info });
                        } else if (uiState.anchorIsFallback) {
                            ensureHostsMounted(document);
                        }
                    } else if (hrefChanged) {
                        const collector = getCollector();
                        if (collector?.stopCollection && (uiState.status === 'collecting' || uiState.status === 'paginating' || uiState.status === 'waiting')) {
                            collector.stopCollection();
                        }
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
