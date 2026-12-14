const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SellerProjectStore = require(path.join(ROOT, 'extension/shared/seller-project-store.js'));
const SW = require(path.join(ROOT, 'extension/background/service-worker.js'));

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function createMemoryStorage(initial = {}) {
    const store = { ...initial };
    return {
        _store: store,
        async get(keys) {
            if (Array.isArray(keys)) {
                const out = {};
                for (const k of keys) out[k] = store[k];
                return out;
            }
            return { ...store };
        },
        async set(patch) {
            Object.assign(store, patch);
        },
        async remove(keys) {
            for (const k of Array.isArray(keys) ? keys : [keys]) {
                delete store[k];
            }
        }
    };
}

test('CR-20261214-pdp-save-reviews-and-audit-sync T21.1: CR exists & SPEC.md keeps exact 14 headings', () => {
    const spec = readRel('SPEC.md');
    assert.equal((spec.match(/^## /gm) || []).length, 14);
    assert.ok(fs.existsSync(path.join(ROOT, 'docs/changes/CR-20261214-pdp-save-reviews-and-audit-sync.md')));
});

test('CR-20261214-pdp-save-reviews-and-audit-sync T21.2: Simpan Ulasan button sits right beside Audit Deal & Ulasan with parallel auto-save & single-flight lock', () => {
    const pdpBarSrc = readRel('extension/content/pdp-action-bar.js');

    const actionsMatch = pdpBarSrc.match(/<div class="bar-actions">([\s\S]*?)<\/div>/);
    assert.ok(actionsMatch, '.bar-actions block must exist');
    const actionsHtml = actionsMatch[1];
    const auditIdx = actionsHtml.indexOf('data-action="audit-deal"');
    const saveIdx = actionsHtml.indexOf('data-action="save-reviews-to-dashboard"');
    const compareIdx = actionsHtml.indexOf('data-action="compare-4mp"');

    assert.ok(auditIdx > 0, 'Audit Deal button must exist');
    assert.ok(saveIdx > auditIdx, 'Simpan Ulasan button must appear right after Audit Deal & Ulasan');
    assert.ok(compareIdx > saveIdx, 'Simpan Ulasan button must appear before Bandingkan 4 Marketplace');
    assert.ok(pdpBarSrc.includes("'Simpan Ulasan'"), 'Button label Simpan Ulasan must exist');
    assert.ok(pdpBarSrc.includes('__SI_PDP_REVIEW_HARVEST_PROMISE__'), 'Single-flight harvest lock must exist');
    assert.ok(pdpBarSrc.includes('__SI_PDP_REVIEW_HARVEST_CACHE__'), 'Shared harvest cache must exist');
    assert.ok(pdpBarSrc.includes("triggerSource: 'audit-deal'"), 'Audit Deal click must trigger parallel review auto-save');
    assert.equal(/\bon(?:click|change|input|submit)\s*=/i.test(pdpBarSrc), false, 'Zero inline event handlers allowed');
    assert.equal(pdpBarSrc.includes('\u2014'), false, 'Zero em-dash allowed');
});

test('CR-20261214-pdp-save-reviews-and-audit-sync T21.3: syncHarvestedPdpReviews forwards aiSummary, strips query params & matches SKU across projects when projectId is empty', async () => {
    const storage = createMemoryStorage({
        si_seller_projects_v1: {
            activeProjectId: 'proj_sendok',
            projects: [{
                id: 'proj_sendok',
                name: 'Sendok',
                products: [{
                    id: 'https://shopee.co.id/Zoku-Two-Tone-Pocket-Straw-i.20458759.17285739592',
                    url: 'https://shopee.co.id/Zoku-Two-Tone-Pocket-Straw-i.20458759.17285739592',
                    marketplace: 'shopee',
                    title: 'Zoku Two Tone Pocket Straw',
                    price: 237380,
                    reviewHarvestStatus: 'pending',
                    lowStarReviews: [],
                    positiveReviews: []
                }]
            }]
        }
    });

    let capturedReviewRow = null;
    let capturedProjectRow = null;
    const syncRes = await SW.syncHarvestedPdpReviews(
        {
            projectId: '',
            url: 'https://shopee.co.id/product/20458759/17285739592?is_from_login=true&sp_atk=abc',
            title: 'Zoku Two Tone Pocket Straw',
            marketplace: 'shopee',
            reviews: [
                { rating: 1, comment: 'Sikat pembersih terlalu pendek untuk sedotan', variant: 'Mint' },
                { rating: 5, comment: 'Praktis dibawa traveling dan bahan kokoh', variant: 'Teal' }
            ],
            aiSummary: {
                executiveSummary: 'Kualitas kokoh namun sikat dinilai pendek.',
                sentimentScore: 76,
                topComplaints: ['Sikat pembersih pendek'],
                topPraises: ['Praktis dan kokoh']
            }
        },
        {
            storage,
            cloudClient: {
                async upsertReviewIntelligence(rec) {
                    capturedReviewRow = rec;
                    return { ok: true };
                },
                async upsertSellerProject(proj) {
                    capturedProjectRow = proj;
                    return { ok: true };
                }
            }
        }
    );

    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.matchedProjects, 1);
    assert.equal(syncRes.reviewCloudSynced, true);
    assert.equal(syncRes.projectsCloudSynced, 1);
    assert.ok(capturedReviewRow);
    assert.equal(capturedReviewRow.sourceUrl, 'https://shopee.co.id/product/20458759/17285739592');
    assert.equal(capturedReviewRow.aiSummary.executiveSummary, 'Kualitas kokoh namun sikat dinilai pendek.');
    assert.ok(capturedProjectRow);
    const updatedSku = capturedProjectRow.products[0];
    assert.equal(updatedSku.reviewHarvestStatus, 'harvested');
    assert.equal(updatedSku.lowStarReviews.length, 1);
    assert.equal(updatedSku.positiveReviews.length, 1);
});

test('CR-20261214-pdp-save-reviews-and-audit-sync T21.3: SellerProjectStore.normalizeProduct extracts seller.name instead of [object Object]', () => {
    const normalized = SellerProjectStore.normalizeProduct({
        url: 'https://shopee.co.id/Tomkins-Sepatu-i.48707777.17595580597',
        title: 'Tomkins Sepatu Sekolah',
        price: 249000,
        seller: { name: 'Tomkins Official Shop', badge: 'Mall' }
    });
    assert.ok(normalized);
    assert.equal(normalized.shopName, 'Tomkins Official Shop');
    assert.notEqual(normalized.shopName, '[object Object]');
});

test('CR-20261214-pdp-save-reviews-and-audit-sync T21.4: Side Panel saves reviews immediately inside reviewPromise + exposes manual Save button & marketplace-detector reuses lock', () => {
    const spJs = readRel('extension/sidepanel/sidepanel.js');
    const spHtml = readRel('extension/sidepanel/sidepanel.html');
    const mdJs = readRel('extension/content/marketplace-detector.js');

    assert.ok(spJs.includes('async function persistAuditReviewsToDashboard('));
    assert.ok(spJs.includes("action: 'SYNC_HARVESTED_PDP_REVIEWS'"));
    const revPromiseIdx = spJs.indexOf('const reviewPromise = (async () =>');
    const crossPromiseIdx = spJs.indexOf('const crossMarketPromise = (async () =>');
    const instantPersistIdx = spJs.indexOf('void persistAuditReviewsToDashboard(', revPromiseIdx);
    assert.ok(
        instantPersistIdx > revPromiseIdx && instantPersistIdx < crossPromiseIdx,
        'persistAuditReviewsToDashboard must be invoked inside reviewPromise before crossMarketPromise'
    );

    assert.ok(spHtml.includes('id="reviewDashboardSyncStatus"'));
    assert.ok(spHtml.includes('id="saveReviewsToDashboardBtn"'));
    assert.ok(spHtml.includes('Simpan Ulasan ke Dashboard'));
    assert.equal(spHtml.includes('\u2014'), false, 'Zero em-dash allowed in sidepanel.html');

    assert.ok(mdJs.includes('__SI_PDP_REVIEW_HARVEST_CACHE__'));
    assert.ok(mdJs.includes('__SI_PDP_REVIEW_HARVEST_PROMISE__'));
    assert.ok(mdJs.includes('5500'));
});
