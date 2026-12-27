'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(rel) {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('v1.18 Realtime DB: migrasi 009 idempoten mendaftarkan 6 tabel ke supabase_realtime & WorkspaceContext membersihkan channel', () => {
    const sql = readRel('web/supabase/migrations/009_enable_realtime_publications.sql');
    assert.ok(sql.includes('pg_publication_tables'), 'Migrasi wajib cek pg_publication_tables agar idempoten');
    assert.ok(sql.includes('supabase_realtime'));
    for (const tbl of [
        'keyword_sessions',
        'seller_projects',
        'shop_research_snapshots',
        'market_history_snapshots',
        'pdp_audit_snapshots',
        'review_intelligence'
    ]) {
        assert.ok(sql.includes(`'${tbl}'`), `Tabel ${tbl} wajib termasuk dalam publikasi supabase_realtime`);
    }

    const ctx = readRel('web/src/components/WorkspaceContext.tsx');
    assert.ok(ctx.includes('workspace-realtime-${uid}'));
    assert.ok(ctx.includes("'postgres_changes'"));
    assert.ok(ctx.includes('user_id=eq.${uid}'));
    assert.ok(ctx.includes('350'), 'Debounce 350ms wajib ada untuk event Realtime');
    assert.ok(ctx.includes('realtimePull: true'), 'Realtime pull wajib pull-only agar mencegah loop auto-upsert');
    assert.ok(ctx.includes("status === 'SUBSCRIBED'"));
    assert.ok(ctx.includes('supabase.removeChannel(channel)'));
});

test('v1.18 Detail Produk Lintas Konteks: ProductDetailWorkspace melayani Riset Produk, Riset Pasar & Riset Toko', () => {
    const workspaceDetail = readRel('web/src/components/ProductDetailWorkspace.tsx');
    assert.ok(workspaceDetail.includes("effectiveSource === 'market'"));
    assert.ok(workspaceDetail.includes("effectiveSource === 'shop'"));
    assert.ok(workspaceDetail.includes('Kembali ke Riset Pasar'));
    assert.ok(workspaceDetail.includes('Kembali ke Riset Toko'));
    assert.ok(workspaceDetail.includes('Kembali ke Riset Produk'));
    assert.ok(workspaceDetail.includes('+ Simpan ke Riset Produk'));
    assert.ok(workspaceDetail.includes('<ProductHppAiPanel'));
    assert.ok(workspaceDetail.includes('<TitleGeneratorModal'));
    assert.ok(workspaceDetail.includes('<FourMarketResultsGrid'));
    assert.ok(workspaceDetail.includes('<ReviewAuditStudio'));

    assert.ok(readRel('web/src/app/riset-produk/detail/page.tsx').includes('defaultSource="project"'));
    assert.ok(readRel('web/src/app/riset-pasar/detail/page.tsx').includes('defaultSource="market"'));
    assert.ok(readRel('web/src/app/riset-toko/detail/page.tsx').includes('defaultSource="shop"'));

    const marketWs = readRel('web/src/components/MarketResearchWorkspace.tsx');
    assert.ok(marketWs.includes('/riset-pasar/detail?source=market&sessionId='));
    assert.ok(marketWs.includes('Detail Produk'));

    const shopPage = readRel('web/src/app/riset-toko/page.tsx');
    assert.ok(shopPage.includes('/riset-toko/detail?source=shop&shopId='));
    assert.ok(shopPage.includes('Detail Produk'));
});

test('v1.18 Responsive AppShell & DESIGN.md Invariants: 3-zone zero-overlap navbar, Cloud Live, 0 em-dash & 0 full-block orange card', () => {
    const appShell = readRel('web/src/components/AppShell.tsx');
    assert.ok(appShell.includes("'Cloud Live'"));
    assert.ok(appShell.includes('realtimeConnected'));
    assert.ok(appShell.includes('min-w-0 flex-1 items-center justify-center'));
    assert.ok(appShell.includes('max-w-[130px] truncate'));
    assert.ok(appShell.includes('h-9 w-9 shrink-0'));
    assert.ok(appShell.includes('z-50'));
    assert.ok(appShell.includes('Tanya AI'));
    assert.ok(appShell.includes('min-w-0 flex-1 overflow-x-hidden'));
    assert.ok(appShell.includes('fixed inset-0 z-50 lg:hidden'));

    const checkedFiles = [
        'web/src/components/AppShell.tsx',
        'web/src/components/ProductDetailWorkspace.tsx',
        'web/src/components/FourMarketResultsGrid.tsx',
        'web/src/app/riset-pasar/detail/page.tsx',
        'web/src/app/riset-toko/detail/page.tsx',
        'web/src/app/riset-produk/detail/page.tsx'
    ];
    for (const rel of checkedFiles) {
        const src = readRel(rel);
        assert.equal(src.includes('—'), false, `${rel} dilarang memuat karakter em-dash (—)`);
    }
});

test('v1.18 Exa Deep Search (Exa.txt) & Multi-Listing FourMarketResultsGrid: type="deep", numResults=8, schema <=10 props/<=2 nesting', () => {
    const exaSrc = readRel('web/src/lib/exa-marketplace-search.ts');
    assert.ok(exaSrc.includes("options.mode || 'deep'"), 'Default mode wajib Exa Deep Search (type: deep)');
    assert.ok(exaSrc.includes('options.numResultsPerDomain || 8'), 'Default numResults wajib 8 per marketplace');
    assert.ok(exaSrc.includes('additionalQueries'), 'Deep Search wajib menyertakan additionalQueries');
    assert.ok(exaSrc.includes('systemPrompt'), 'Deep Search wajib menyertakan systemPrompt');
    assert.ok(exaSrc.includes('contents: { highlights: true }'), 'Wajib memakai contents: { highlights: true } sesuai Exa.txt');
    assert.ok(exaSrc.includes("mode: 'deep-lite'"), 'Wajib memiliki fallback ke deep-lite');
    assert.ok(exaSrc.includes("mode: 'auto'"), 'Wajib memiliki fallback akhir ke auto');
    assert.ok(exaSrc.includes('exaModeUsed'), 'Wajib mengembalikan exaModeUsed');
    assert.ok(exaSrc.includes('maxPrice'), 'Summary wajib menyertakan maxPrice');
    assert.ok(exaSrc.includes('items\n    };') || exaSrc.includes('items,'), 'Summary wajib mengembalikan daftar lengkap items per marketplace');

    // Pastikan 0 parameter deprecated Exa.txt
    for (const deprecated of ['useAutoprompt', 'numSentences', 'highlightsPerUrl', 'livecrawl', 'startCrawlDate', 'includeText', 'excludeText']) {
        assert.equal(exaSrc.includes(deprecated), false, `Parameter deprecated ${deprecated} dilarang di exa-marketplace-search.ts`);
    }

    // Validasi aturan keras outputSchema Exa.txt: <= 10 properti total, <= 2 level nesting, array wajib punya items
    const schemaMatch = exaSrc.match(/export const EXA_FOUR_MARKET_OUTPUT_SCHEMA[^=]*=\s*(\{[\s\S]*?\n\});/);
    assert.ok(schemaMatch, 'EXA_FOUR_MARKET_OUTPUT_SCHEMA wajib ditemukan');
    const schema = new Function(`return (${schemaMatch[1]});`)();

    function auditSchema(node, depth = 0) {
        let propCount = 0;
        let maxDepth = depth;
        if (node.properties && typeof node.properties === 'object') {
            for (const val of Object.values(node.properties)) {
                propCount += 1;
                if (val.type === 'array') {
                    assert.ok(val.items && typeof val.items === 'object', 'Array pada outputSchema wajib mendefinisikan items');
                    const sub = auditSchema(val.items, depth + 1);
                    propCount += sub.propCount;
                    maxDepth = Math.max(maxDepth, sub.maxDepth);
                } else if (val.type === 'object') {
                    const sub = auditSchema(val, depth + 1);
                    propCount += sub.propCount;
                    maxDepth = Math.max(maxDepth, sub.maxDepth);
                } else {
                    maxDepth = Math.max(maxDepth, depth + 1);
                }
            }
        }
        return { propCount, maxDepth };
    }
    const audited = auditSchema(schema, 0);
    assert.ok(audited.propCount <= 10, `Total properti outputSchema (${audited.propCount}) melebihi batas keras 10`);
    assert.ok(audited.maxDepth <= 2, `Kedalaman nesting outputSchema (${audited.maxDepth}) melebihi batas keras 2`);

    const gridSrc = readRel('web/src/components/FourMarketResultsGrid.tsx');
    assert.ok(gridSrc.includes('Semua ({allListings.length})'));
    assert.ok(gridSrc.includes('Paling Relevan'));
    assert.ok(gridSrc.includes('Harga Terendah'));
    assert.ok(gridSrc.includes('Harga Tertinggi'));
    assert.ok(gridSrc.includes('Buka Produk'));
    assert.ok(gridSrc.includes('+ Riset Produk'));
    assert.ok(gridSrc.includes('LedgerPagination'));

    const arbRoute = readRel('web/src/app/api/ai/arbitrage-finder/route.ts');
    assert.ok(arbRoute.includes("body?.deep === false ? 'deep-lite' : 'deep'"));
    assert.ok(arbRoute.includes('exaModeUsed'));
});
