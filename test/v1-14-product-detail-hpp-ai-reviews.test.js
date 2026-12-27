const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('v1.14.0 T18.1: SPEC.md keeps exact 14 level-2 headings and includes FR-54 + CR document', () => {
    const spec = readRel('SPEC.md');
    const h2Count = (spec.match(/^## /gm) || []).length;
    assert.equal(h2Count, 14, 'SPEC.md must keep exactly 14 level-2 headings');
    assert.ok(spec.includes('FR-54'), 'SPEC.md must include FR-54');
    assert.ok(
        fs.existsSync(path.join(ROOT, 'docs/changes/CR-20261214-v1-14-0-product-detail-hpp-ai-and-reviews.md')),
        'CR-20261214-v1-14-0 document must exist'
    );
});

test('v1.14.0 T18.2: review-intelligence-store & ReviewAuditStudio unify product reviews and 5-aspect breakdown', () => {
    const storeSrc = readRel('web/src/lib/review-intelligence-store.ts');
    assert.ok(storeSrc.includes('export function matchProductReviewIntelligence('));
    assert.ok(storeSrc.includes('export function collectProjectFolderReviews('));
    assert.ok(storeSrc.includes('lowStarReviews'));
    assert.ok(storeSrc.includes('positiveReviews'));

    const studioSrc = readRel('web/src/components/ReviewAuditStudio.tsx');
    assert.ok(studioSrc.includes('hideArchiveSelector'));
    assert.ok(studioSrc.includes('Peta 5 Aspek Keluhan & Pujian Pembeli'));
    assert.ok(studioSrc.includes('...(normalizedSeedReviews'));
});

test('v1.14.0 T18.3: ProductHppAiPanel provides 4-MP presets, cost breakdown bar, HPP save, and AI margin advisor', () => {
    const hppSrc = readRel('web/src/components/ProductHppAiPanel.tsx');
    assert.ok(hppSrc.includes('export function ProductHppAiPanel('));
    assert.ok(hppSrc.includes('/api/ai/margin-advisor'));
    assert.ok(hppSrc.includes('/api/ai/arbitrage-finder'));
    assert.ok(hppSrc.includes('Simpan HPP ke Project'));
    assert.ok(hppSrc.includes('Komposisi Harga Jual'));
    assert.ok(hppSrc.includes('Evaluasi Harga & Margin (AI)'));
    assert.ok(hppSrc.includes('border-l-[3px] border-l-[#D44318]'));
});

test('v1.14.0 T18.4: Product Detail page (/riset-produk/detail) integrates HPP+AI, Reviews, and 4-MP SEO safely', () => {
    const pageSrc = readRel('web/src/app/riset-produk/detail/page.tsx');
    assert.ok(pageSrc.includes('ProductDetailWorkspace'));
    const detailSrc = readRel('web/src/components/ProductDetailWorkspace.tsx');
    assert.ok(detailSrc.includes('Suspense'), 'Detail page must wrap useSearchParams in Suspense');
    assert.ok(detailSrc.includes('ProductHppAiPanel'));
    assert.ok(detailSrc.includes('ReviewAuditStudio'));
    assert.ok(detailSrc.includes('FourMarketResultsGrid'));
    assert.ok(detailSrc.includes('TitleGeneratorModal'));
    assert.ok(detailSrc.includes('AnimatedMetricNumber'));
    assert.ok(detailSrc.includes('HPP, Profit &amp; Evaluasi AI'));
    assert.ok(detailSrc.includes('Ulasan Nyata &amp; Audit AI'));
    assert.ok(detailSrc.includes('Banding 4 Marketplace &amp; Judul SEO'));
    assert.ok(detailSrc.includes('matchProductReviewIntelligence'));
});

test('v1.14.0 T18.5: /riset-produk hub includes folder-wide Catatan Keluhan & Ulasan Nyata tab and Detail Produk links', () => {
    const hubSrc = readRel('web/src/app/riset-produk/page.tsx');
    assert.ok(hubSrc.includes('collectProjectFolderReviews'));
    assert.ok(hubSrc.includes('matchProductReviewIntelligence'));
    assert.ok(hubSrc.includes('/riset-produk/detail?'));
    assert.ok(hubSrc.includes('Buka Detail Produk'));
    assert.ok(hubSrc.includes('Catatan Keluhan &amp; Ulasan Nyata'));
    assert.ok(hubSrc.includes('Peta 5 Aspek Keluhan Pembeli di Folder Ini'));
    assert.ok(hubSrc.includes('xl:grid-cols-2'));
    assert.ok(hubSrc.includes('Detail & HPP'));
    assert.ok(hubSrc.includes('SegmentedCapsuleMeter'));
});

test('v1.14.0 T18.6: Strict DESIGN.md invariants (0 em-dash, 0 full-orange cards, 0 AI buzzwords) across new/updated UI', () => {
    const uiFiles = [
        'web/src/components/ProductHppAiPanel.tsx',
        'web/src/app/riset-produk/detail/page.tsx',
        'web/src/app/riset-produk/page.tsx',
        'web/src/components/ReviewAuditStudio.tsx'
    ];
    for (const rel of uiFiles) {
        const src = readRel(rel);
        assert.equal(src.includes('\u2014'), false, `Zero em-dash allowed in ${rel}`);
        assert.equal(src.includes('ledger-focus-card'), false, `Zero full-orange focus card allowed in ${rel}`);
        assert.equal(
            /\b(seamless|revolutionary|cutting edge|next generation|effortless|god-level)\b/i.test(src),
            false,
            `Zero AI buzzwords allowed in ${rel}`
        );
    }
});
