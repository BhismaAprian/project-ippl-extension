const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function loadKeywordResearchStore() {
    const code = readRel('extension/shared/keyword-research-store.js');
    const context = {
        window: {},
        module: { exports: {} },
        exports: {},
        console,
        Date,
        Math,
        Set,
        Map,
        Array,
        Object,
        Number,
        String,
        Boolean,
        JSON,
        Promise
    };
    vm.createContext(context);
    vm.runInContext(code, context);
    return context.module.exports || context.window.KeywordResearchStore;
}

test('v1.12.0 T16.1: Governance CR-20261211-v1-12-0, FR-52, ADR-33, SPEC 14 headings & migration 006', () => {
    const spec = readRel('SPEC.md');
    const h2Count = spec.split(/\r?\n/).filter((line) => /^## /.test(line)).length;
    assert.equal(h2Count, 14, 'SPEC.md must keep exact 14 level-2 headings');
    assert.ok(spec.includes('#### FR-52:'));
    assert.ok(spec.includes('### ADR-33:'));
    assert.ok(spec.includes('interface LaypersonOpportunitySubCard'));
    assert.ok(spec.includes('interface TitleBuilderKeywordRow'));
    assert.ok(spec.includes('interface HeadToHeadComparisonRow'));

    const cr = readRel('docs/changes/CR-20261211-v1-12-0-deploy-readiness-layperson-chart-title-builder-and-store-vs.md');
    assert.ok(cr.includes('## 1. Latar Belakang & Konteks'));
    assert.ok(cr.includes('## 5. Dampak terhadap Test Suite'));

    const mig6 = readRel('web/supabase/migrations/006_rls_initplan_optimization.sql');
    assert.ok(mig6.includes('(SELECT auth.uid()) = user_id'));
    assert.ok(mig6.includes('(SELECT auth.uid()) = id'));
    assert.ok(mig6.includes('DROP POLICY IF EXISTS seller_projects_select_own'));
});

test('v1.12.0 T16.2: Single-server deployment readiness (zero localhost:3000 fallback, dual-mode persist-image, same-origin APIs, dynamic extension origin)', () => {
    const client = readRel('web/src/lib/supabase/client.ts');
    assert.equal(client.includes("'http://localhost:3000'"), false, 'client.ts must not fallback to localhost:3000');
    assert.ok(client.includes("return ''"), 'getBackendApiUrl must default to same-origin empty string');

    const persistImage = readRel('web/src/app/api/media/persist-image/route.ts');
    assert.ok(persistImage.includes('createSupabaseServerClient'));
    assert.ok(persistImage.includes('upsert: true'));
    assert.ok(persistImage.includes('STORED_USER_SCOPED'));

    assert.equal(fs.existsSync(path.join(ROOT, 'web/src/app/api/gear/route.ts')), true);
    assert.equal(fs.existsSync(path.join(ROOT, 'web/src/app/api/gear/[id]/route.ts')), true);
    assert.equal(fs.existsSync(path.join(ROOT, 'web/src/app/api/tryon/analyze/route.ts')), true);
    assert.equal(fs.existsSync(path.join(ROOT, 'web/src/app/api/tryon/photo/route.ts')), true);

    const sw = readRel('extension/background/service-worker.js');
    assert.ok(sw.includes('si_web_app_base_url_v1'));
    assert.equal(sw.includes("const BACKEND_SYNC_BASE = 'http://localhost:3001/api'"), false);

    const sidepanelJs = readRel('extension/sidepanel/sidepanel.js');
    assert.ok(sidepanelJs.includes('si_web_app_base_url_v1'));
});

test('v1.12.0 T16.3: Layperson Shopee in-page market chart (gauge, 4 zones, 4 diagnostic subCards, bar top labels, 0 em-dash, UMD-Lite + CSP)', () => {
    const store = loadKeywordResearchStore();
    const opp = store.computeMarketOpportunity([
        { url: 'https://shopee.co.id/a', title: 'Hijab Voal Premium', price: 35000, soldCount: 2500, listingAgeMonths: 3, shopName: 'TokoA' },
        { url: 'https://shopee.co.id/b', title: 'Hijab Voal Motif', price: 49000, soldCount: 1800, listingAgeMonths: 4, shopName: 'TokoB' },
        { url: 'https://shopee.co.id/c', title: 'Hijab Polos Voal', price: 65000, soldCount: 900, listingAgeMonths: 8, shopName: 'TokoC' },
        { url: 'https://shopee.co.id/d', title: 'Hijab Segi Empat', price: 89000, soldCount: 400, listingAgeMonths: 14, shopName: 'TokoD' }
    ]);

    assert.equal(opp.subCards.length, 4);
    assert.ok(['berat', 'strategi', 'layak', 'besar'].includes(opp.zoneKey));
    assert.ok(typeof opp.verdictSummary === 'string' && opp.verdictSummary.length > 10);
    for (const sc of opp.subCards) {
        assert.ok(typeof sc.sublabel === 'string' && sc.sublabel.length > 3);
        assert.ok(typeof sc.benchmarkHint === 'string' && sc.benchmarkHint.length > 3);
        assert.ok(typeof sc.barPct === 'number' && sc.barPct >= 0 && sc.barPct <= 100);
    }

    const overlay = readRel('extension/content/srp-inpage-overlay.js');
    assert.ok(overlay.includes('si-gauge-svg'));
    assert.ok(overlay.includes('siOppScore'));
    assert.ok(overlay.includes('si-opp-zones'));
    assert.ok(overlay.includes('si-bar-val'));
    assert.ok(overlay.includes('Cara membaca skor ini'));
    assert.equal(overlay.includes('\u2014'), false, 'srp-inpage-overlay.js must not contain em-dash');
    assert.equal(/\son(click|change|input|mouseover)=/i.test(overlay), false, 'Zero inline CSP handlers in overlay');

    const marketWs = readRel('web/src/components/MarketResearchWorkspace.tsx');
    assert.ok(marketWs.includes('computeLaypersonMarketOpportunity'));
    assert.ok(marketWs.includes('LabelList'));
});

test('v1.12.0 T16.4: Interactive Title & Pricing Builder logic, API & Modal wiring', () => {
    const tb = readRel('web/src/lib/title-builder.ts');
    assert.ok(tb.includes('export function extractCompetitorKeywords'));
    assert.ok(tb.includes('export function composeSeoTitle'));
    assert.ok(tb.includes('export function computeCompetitivePriceBand'));

    const tbApi = readRel('web/src/app/api/ai/title-builder/route.ts');
    assert.ok(tbApi.includes('export async function POST'));

    const modal = readRel('web/src/components/TitleGeneratorModal.tsx');
    assert.ok(modal.includes('Pengaturan Generate Judul'));
    assert.ok(modal.includes('HASIL GENERATE JUDUL'));
    assert.ok(modal.includes('Analisis dengan AI'));
    assert.ok(modal.includes('Tulis dengan Gemini'));
    assert.ok(modal.includes('Kata Awalan'));
    assert.ok(modal.includes('Kata Sisipan'));
    assert.ok(modal.includes('Kata Akhiran'));
    assert.ok(modal.includes('Rekomendasi Harga Jual'));
    assert.ok(modal.includes('95 - 255'));

    assert.ok(readRel('web/src/app/riset-produk/page.tsx').includes('TitleGeneratorModal'));
    assert.ok(readRel('web/src/components/MarketResearchWorkspace.tsx').includes('TitleGeneratorModal'));
    assert.ok(readRel('web/src/components/ReviewAuditStudio.tsx').includes('TitleGeneratorModal'));
});

test('v1.12.0 T16.5-T16.6: Head-to-Head VS Store & Keyword comparison, version 1.12.0 & zero em-dash', () => {
    const analytics = readRel('web/src/lib/market-analytics.ts');
    assert.ok(analytics.includes('export function buildStoreHeadToHeadComparison'));
    assert.ok(analytics.includes('export function buildKeywordHeadToHeadComparison'));
    assert.ok(analytics.includes('compareLower(parA.paretoTop3Pct, parB.paretoTop3Pct)'));

    const vsPanel = readRel('web/src/components/EntityComparisonVsPanel.tsx');
    assert.ok(vsPanel.includes('VS'));
    assert.ok(vsPanel.includes('Omzet Lebih Tinggi'));
    assert.equal(vsPanel.includes('\u2014'), false);

    const shopPage = readRel('web/src/app/riset-toko/page.tsx');
    assert.ok(shopPage.includes('Bandingkan 2 Toko (VS)'));
    assert.ok(shopPage.includes('EntityComparisonVsPanel'));

    const manifest = JSON.parse(readRel('extension/manifest.json'));
    assert.equal(manifest.version, '1.12.0');
    assert.equal(manifest.permissions.includes('notifications'), false, 'Unused notifications permission must be removed (CWS Purple Potassium)');
    assert.deepEqual(manifest.permissions, ['activeTab', 'tabs', 'storage', 'scripting', 'sidePanel', 'alarms']);
    const zipScript = readRel('scripts/build-cws-zip.js');
    assert.ok(zipScript.includes("RELEASE_VERSION = '1.12.0'"));

    for (const rel of [
        'web/src/components/TitleGeneratorModal.tsx',
        'web/src/components/EntityComparisonVsPanel.tsx',
        'web/src/components/MarketResearchWorkspace.tsx',
        'web/src/components/ReviewAuditStudio.tsx',
        'web/src/app/riset-produk/page.tsx',
        'web/src/app/riset-toko/page.tsx'
    ]) {
        assert.equal(readRel(rel).includes('\u2014'), false, `Zero em-dash allowed in ${rel}`);
    }
});
