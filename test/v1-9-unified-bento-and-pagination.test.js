const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function transpilePaginationModule() {
    const ts = require(path.join(ROOT, 'web/node_modules/typescript'));
    const raw = readRel('web/src/components/LedgerPagination.tsx');
    // Extract only the two pure helper functions (before 'export interface LedgerPaginationProps')
    const pureSection = raw.split('export interface LedgerPaginationProps')[0].replace("'use client';", '');
    const js = ts.transpileModule(pureSection, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
    }).outputText;
    const mod = { exports: {} };
    const fn = new Function('require', 'module', 'exports', js);
    fn((id) => {
        if (id === 'lucide-react') return {};
        return require(id);
    }, mod, mod.exports);
    return mod.exports;
}

test('v1.9.0 T13.2: Pure pagination helpers (buildPageRange & paginateItems) work across bounds and ellipsis', () => {
    const { buildPageRange, paginateItems } = transpilePaginationModule();

    assert.deepEqual(buildPageRange(1, 5), [1, 2, 3, 4, 5]);
    assert.deepEqual(buildPageRange(2, 12), [1, 2, 3, 4, 5, 'ellipsis', 12]);
    assert.deepEqual(buildPageRange(6, 12), [1, 'ellipsis', 5, 6, 7, 'ellipsis', 12]);
    assert.deepEqual(buildPageRange(11, 12), [1, 'ellipsis', 8, 9, 10, 11, 12]);

    const items = Array.from({ length: 45 }, (_, i) => ({ id: i + 1 }));
    const p1 = paginateItems(items, 1, 10);
    assert.equal(p1.totalPages, 5);
    assert.equal(p1.pageItems.length, 10);
    assert.equal(p1.pageItems[0].id, 1);

    const p5 = paginateItems(items, 99, 10);
    assert.equal(p5.safePage, 5);
    assert.equal(p5.pageItems.length, 5);
    assert.equal(p5.pageItems[0].id, 41);

    const empty = paginateItems([], 2, 10);
    assert.equal(empty.safePage, 1);
    assert.equal(empty.pageItems.length, 0);
});

test('v1.9.0 Visual Unification: Zero full-block orange cards, zero legacy green gradients, zero em-dashes in UI', () => {
    const globalsCss = readRel('web/src/app/globals.css');
    assert.equal(/linear-gradient\(155deg,\s*#D44318/i.test(globalsCss), false, 'globals.css must not have full-orange .ledger-focus-card gradient');

    const spCss = readRel('extension/sidepanel/sidepanel.css');
    assert.equal(/linear-gradient\(155deg,\s*var\(--accent-vermilion\)/i.test(spCss), false, 'sidepanel.css must not have full-orange .deal-focal-hero gradient');
    assert.equal(/\.buyer-hero-accent/.test(spCss), false, 'sidepanel.css must remove .buyer-hero-accent');
    assert.equal(/linear-gradient\([^)]*#00AA5B/i.test(spCss), false, 'sidepanel.css must remove emerald green gradients');

    const srpOverlay = readRel('extension/content/srp-inpage-overlay.js');
    assert.equal(/\.si-opp-wrap\s*\{[^}]*linear-gradient\(155deg,\s*#D44318/i.test(srpOverlay), false, 'srp-inpage-overlay.js .si-opp-wrap must be clean white Bento');

    const uiFilesToCheck = [
        'web/src/components/AppShell.tsx',
        'web/src/components/LedgerPagination.tsx',
        'web/src/components/BentoCharts.tsx',
        'web/src/components/HistoricalTrendDiffPanel.tsx',
        'web/src/components/MarketResearchWorkspace.tsx',
        'web/src/app/page.tsx',
        'web/src/app/dashboard/page.tsx',
        'web/src/app/privacy/page.tsx',
        'web/src/app/riset-produk/page.tsx',
        'web/src/app/riset-toko/page.tsx',
        'web/src/app/seller/competitor-lab/page.tsx',
        'web/src/app/assistant/page.tsx',
        'web/src/app/insight-ai/page.tsx',
        'extension/sidepanel/sidepanel.html',
        'extension/manifest.json'
    ];
    for (const rel of uiFilesToCheck) {
        const src = readRel(rel);
        assert.equal(/\u2014/.test(src), false, `Zero em-dash allowed in UI file ${rel}`);
    }
    const analyticsSrc = readRel('web/src/lib/market-analytics.ts');
    assert.equal(/vsMedianLabel\s*=\s*`[^`]*\u2014/.test(analyticsSrc), false, 'Zero em-dash allowed in UI strings in market-analytics.ts');

    // Also verify none of the 7 Web pages use dark text-white inside .ledger-focus-card / .ledger-highlight-card headers
    for (const rel of [
        'web/src/app/page.tsx',
        'web/src/components/MarketResearchWorkspace.tsx',
        'web/src/app/riset-produk/page.tsx',
        'web/src/app/riset-toko/page.tsx',
        'web/src/app/seller/competitor-lab/page.tsx',
        'web/src/app/assistant/page.tsx'
    ]) {
        const src = readRel(rel);
        assert.equal(src.includes('ledger-focus-card'), false, `${rel} must not use legacy .ledger-focus-card class`);
    }
});

test('v1.9.0 Universal Pagination wired across all 7 Web surfaces & Extension SidePanel/SRP Overlay', () => {
    const paginatedWebFiles = [
        'web/src/app/dashboard/page.tsx',
        'web/src/components/MarketResearchWorkspace.tsx',
        'web/src/app/riset-produk/page.tsx',
        'web/src/app/riset-toko/page.tsx',
        'web/src/components/HistoricalTrendDiffPanel.tsx',
        'web/src/app/assistant/page.tsx',
        'web/src/app/insight-ai/page.tsx'
    ];
    for (const rel of paginatedWebFiles) {
        const src = readRel(rel);
        assert.ok(src.includes('<LedgerPagination'), `${rel} must render <LedgerPagination />`);
    }

    const spHtml = readRel('extension/sidepanel/sidepanel.html');
    const spJs = readRel('extension/sidepanel/sidepanel.js');
    assert.ok(spHtml.includes('id="srpPaginationBar"'));
    assert.ok(spHtml.includes('id="otherResultsPaginationBar"'));
    assert.ok(spJs.includes('renderCompactPagination'));

    const srpOverlay = readRel('extension/content/srp-inpage-overlay.js');
    assert.ok(srpOverlay.includes('siGridPagination'));
    assert.ok(srpOverlay.includes('data-action="goto-page"'));
});

test('v1.9.0 Complete Removal of Buyer Watchlist & Price History + Zero Dead /watchlist Links', () => {
    assert.equal(fs.existsSync(path.join(ROOT, 'extension/shared/price-history-store.js')), false);
    assert.equal(fs.existsSync(path.join(ROOT, 'web/src/app/watchlist/page.tsx')), false);

    const extFiles = [
        'extension/sidepanel/sidepanel.html',
        'extension/sidepanel/sidepanel.js',
        'extension/background/service-worker.js',
        'extension/shared/supabase-cloud-client.js',
        'extension/manifest.json'
    ];
    for (const rel of extFiles) {
        const src = readRel(rel);
        for (const forbidden of [
            'si_local_watchlist_v1',
            'si_price_history_v1',
            'quickWatchlistBtn',
            'saveToWatchlistBtn',
            'buyerTabSaved',
            'priceHistoryWatchlistSection',
            'price-history-store.js',
            'SYNC_PRODUCT_TO_WATCHLIST',
            'CHECK_LOCAL_WATCHLIST_NOW',
            'syncWatchlistItem'
        ]) {
            assert.equal(src.includes(forbidden), false, `${rel} must not contain removed Watchlist symbol ${forbidden}`);
        }
    }

    const spHtml = readRel('extension/sidepanel/sidepanel.html');
    assert.equal((spHtml.match(/data-buyer-tab=/g) || []).length, 2, 'Buyer Mode must have exactly 2 focused tabs');

    for (const rel of [
        'web/src/components/AppShell.tsx',
        'web/src/components/Navbar.tsx',
        'web/src/app/layout.tsx',
        'web/src/components/WorkspaceContext.tsx'
    ]) {
        const src = readRel(rel);
        assert.equal(src.includes('/watchlist'), false, `${rel} must not contain dead /watchlist links`);
    }
});

test('v1.9.0 Governance, UMD-Lite, CSP & Version Sync Invariants', () => {
    const spec = readRel('SPEC.md');
    assert.equal((spec.match(/^## /gm) || []).length, 14, 'SPEC.md must preserve exact 14 ## headings');
    assert.ok(spec.includes('FR-49'));
    assert.ok(spec.includes('ADR-30'));

    const cr = readRel('docs/changes/CR-20261209-v1-9-0-unified-bento-ui-pagination-and-declutter.md');
    assert.ok(cr.includes('## 1. Latar Belakang'));
    assert.ok(cr.includes('AT-13.1') && cr.includes('AT-13.4'));

    const manifest = JSON.parse(readRel('extension/manifest.json'));
    const zipScript = readRel('scripts/build-cws-zip.js');
    assert.match(manifest.version, /^1\.(9|10|11|12)\.\d+$/);
    assert.ok(zipScript.includes(`RELEASE_VERSION = '${manifest.version}'`));

    const srpOverlay = readRel('extension/content/srp-inpage-overlay.js');
    const spHtml = readRel('extension/sidepanel/sidepanel.html');
    assert.equal(/\bon[a-z]+\s*=/i.test(srpOverlay), false, 'Zero inline handlers in srp-inpage-overlay.js');
    assert.equal(/\bon[a-z]+\s*=/i.test(spHtml), false, 'Zero inline handlers in sidepanel.html');
});
