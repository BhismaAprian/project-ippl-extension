const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('v1.11.0 T15.1-T15.2: Governance, 14 SPEC headings & 005 Review Intelligence + Storage policies', () => {
    const spec = readRel('SPEC.md');
    assert.equal((spec.match(/^## /gm) || []).length, 14, 'SPEC.md must preserve exact 14 ## headings');
    assert.ok(spec.includes('FR-51'));
    assert.ok(spec.includes('ADR-32'));

    const cr = readRel('docs/changes/CR-20261210-v1-11-0-review-db-media-storage-floating-ui-and-trend-tab.md');
    assert.ok(cr.includes('## 1. Latar Belakang'));
    assert.ok(cr.includes('## 2. Bagian SPEC'));
    assert.ok(cr.includes('## 3. Usulan Perubahan'));
    assert.ok(cr.includes('## 4. Analisis Dampak'));
    assert.ok(cr.includes('## 5. Dampak terhadap Test Suite'));

    const sql005 = readRel('web/supabase/migrations/005_review_intelligence_and_media_persistence.sql');
    assert.ok(sql005.includes('CREATE TABLE IF NOT EXISTS public.review_intelligence'));
    assert.ok(sql005.includes('ENABLE ROW LEVEL SECURITY'));
    assert.ok(sql005.includes('ADD COLUMN IF NOT EXISTS stored_image_url'));
    assert.ok(sql005.includes("'product-images'"));
    assert.ok(sql005.includes('(storage.foldername(name))[1] = (SELECT auth.uid())::text'));
});

test('v1.11.0 T15.3: SSRF guard in media-guard.ts, persist-image API & ProductThumbnail', () => {
    const guard = readRel('web/src/lib/server/media-guard.ts');
    assert.ok(guard.includes('isPrivateOrReservedIp'));
    assert.ok(guard.includes("redirect: 'manual'"));
    assert.ok(guard.includes('MAX_IMAGE_BYTES'));
    assert.ok(guard.includes('169'));
    assert.ok(guard.includes('assertPublicDnsResolution'));

    const route = readRel('web/src/app/api/media/persist-image/route.ts');
    assert.ok(route.includes('fetchImageSafely'));
    assert.ok(route.includes('SUPABASE_SERVICE_ROLE_KEY'));
    assert.ok(route.includes("from('product-images')"));

    const thumb = readRel('web/src/components/ProductThumbnail.tsx');
    assert.ok(thumb.includes('storedImageUrl'));
    assert.ok(thumb.includes('loading="lazy"'));
});

test('v1.11.0 T15.4: Review Intelligence store, API, review-auditor & cloud-sync persistence', () => {
    const store = readRel('web/src/lib/review-intelligence-store.ts');
    assert.ok(store.includes('computeRatingDistribution'));
    assert.ok(store.includes('computeSentimentScore'));

    const api = readRel('web/src/app/api/review-intelligence/route.ts');
    assert.ok(api.includes("from('review_intelligence')"));
    assert.ok(api.includes("mode: 'guest'"));

    const auditor = readRel('web/src/app/api/ai/review-auditor/route.ts');
    assert.ok(auditor.includes('persistToDb'));
    assert.ok(auditor.includes('ratingDistribution'));
    assert.ok(auditor.includes('executiveSummary'));
    assert.ok(auditor.includes('NO_REAL_REVIEWS_FOUND'));

    const cloudSync = readRel('web/src/lib/cloud-sync.ts');
    assert.ok(cloudSync.includes('upsertReviewIntelligenceToCloud'));
    assert.ok(cloudSync.includes('pullReviewIntelligenceFromCloud'));
    assert.ok(cloudSync.includes('stored_image_url'));
});

test('v1.11.0 T15.5: Extension TikTok Shop / Shop|Tokopedia classification, UMD-Lite & review sync', () => {
    const classifier = require('../extension/shared/pdp-url-classifier.js');
    assert.equal(classifier.classifyPageType('https://shop.tiktok.com/pdp/123456').pageType, 'PDP');
    assert.equal(classifier.classifyPageType('https://shop.tiktok.com/pdp/123456').marketplace, 'tiktok_shop');
    assert.equal(classifier.classifyPageType('https://shop-id.tokopedia.com/pdp/999').pageType, 'PDP');
    assert.equal(classifier.classifyPageType('https://shop-id.tokopedia.com/pdp/999').marketplace, 'tiktok_shop');
    assert.equal(classifier.classifyPageType('https://shop.tiktok.com/shop/id/toko-bagus').pageType, 'SHOP');
    assert.equal(classifier.classifyPageType('https://www.tiktok.com/@user/video/999').pageType, 'OTHER');

    const manifest = JSON.parse(readRel('extension/manifest.json'));
    assert.match(manifest.version, /^1\.(11|12)\.\d+$/);
    assert.ok(manifest.host_permissions.includes('https://shop.tiktok.com/*'));
    assert.ok(manifest.host_permissions.includes('https://shop-id.tokopedia.com/*'));

    const pdpBar = readRel('extension/content/pdp-action-bar.js');
    const shopBar = readRel('extension/content/shop-research-bar.js');
    const cloudExt = readRel('extension/shared/supabase-cloud-client.js');
    const sw = readRel('extension/background/service-worker.js');

    assert.ok(pdpBar.includes('UPSERT_REVIEW_INTELLIGENCE'));
    assert.ok(pdpBar.includes('multiStar: true'));
    assert.ok(shopBar.includes('collectShopReviewsAllStars'));
    assert.ok(shopBar.includes('UPSERT_REVIEW_INTELLIGENCE'));
    assert.ok(shopBar.includes('secsdk-captcha'));
    assert.ok(cloudExt.includes('upsertReviewIntelligence'));
    assert.ok(sw.includes('UPSERT_REVIEW_INTELLIGENCE'));
    const inlineHandlerRe = /\bon(?:click|change|input|submit|load|error|focus|blur|keydown|keyup|mouseover)\s*=\s*["']/i;
    assert.equal(inlineHandlerRe.test(pdpBar), false, 'Zero inline handlers in pdp-action-bar.js');
    assert.equal(inlineHandlerRe.test(shopBar), false, 'Zero inline handlers in shop-research-bar.js');
    assert.equal(/\bexport\s+(default|const|function)\b/m.test(cloudExt), false, 'UMD-Lite compliance in supabase-cloud-client.js');
});

test('v1.11.0 T15.6-T15.8: 4-MP thumbnails, Floating Shell, /tren-historis, ReviewAuditStudio & 0 UI em-dashes', () => {
    const exaSearch = readRel('web/src/lib/exa-marketplace-search.ts');
    assert.ok(exaSearch.includes('topImageUrl'));
    assert.ok(exaSearch.includes('sanitizeExaImageUrl'));

    const grid = readRel('web/src/components/FourMarketResultsGrid.tsx');
    assert.ok(grid.includes('ProductThumbnail'));
    assert.ok(grid.includes('topImageUrl'));

    const shell = readRel('web/src/components/AppShell.tsx');
    assert.ok(shell.includes('floating-shell-panel'));
    assert.ok(shell.includes('/tren-historis'));

    const manifest = JSON.parse(readRel('extension/manifest.json'));
    const zipScript = readRel('scripts/build-cws-zip.js');
    assert.ok(zipScript.includes(`RELEASE_VERSION = '${manifest.version}'`));

    const uiFiles = [
        'web/src/components/AppShell.tsx',
        'web/src/components/ProductThumbnail.tsx',
        'web/src/components/ReviewAuditStudio.tsx',
        'web/src/components/FourMarketResultsGrid.tsx',
        'web/src/components/MarketResearchWorkspace.tsx',
        'web/src/components/AddToProjectModal.tsx',
        'web/src/app/tren-historis/page.tsx',
        'web/src/app/riset-toko/page.tsx',
        'web/src/app/riset-produk/page.tsx',
        'web/src/app/seller/competitor-lab/page.tsx',
        'web/src/app/assistant/page.tsx',
        'web/src/app/insight-ai/page.tsx',
        'web/src/app/page.tsx'
    ];
    for (const rel of uiFiles) {
        const src = readRel(rel);
        assert.equal(src.includes('—'), false, `Em-dash found in UI file ${rel}`);
    }
});
