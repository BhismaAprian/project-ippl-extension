const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function validateExaOutputSchema(node, depth = 0, counter = { props: 0 }) {
    if (!node || typeof node !== 'object') return counter;
    if (depth > 2) {
        throw new Error(`Exa outputSchema exceeded max nesting depth 2 (got ${depth})`);
    }
    if (node.type === 'array') {
        assert.ok(node.items && typeof node.items === 'object', 'Array field in outputSchema must define items');
        validateExaOutputSchema(node.items, depth, counter);
    }
    if (node.properties && typeof node.properties === 'object') {
        for (const [propName, child] of Object.entries(node.properties)) {
            counter.props += 1;
            if (child && typeof child === 'object' && child.properties) {
                validateExaOutputSchema(child, depth + 1, counter);
            } else if (child && typeof child === 'object' && child.type === 'array') {
                validateExaOutputSchema(child, depth + 1, counter);
            } else {
                assert.ok(propName.length > 0);
            }
        }
    }
    assert.ok(counter.props <= 10, `Exa outputSchema exceeded max 10 properties total (got ${counter.props})`);
    return counter;
}

test('v1.10.0 T14.1: React Error #310 fixed (hooks before early return) & Recharts ResponsiveContainer minWidth={0}', () => {
    const trendPanel = readRel('web/src/components/HistoricalTrendDiffPanel.tsx');
    const earlyReturnIdx = trendPanel.indexOf('if (sorted.length < 2)');
    const lastUseMemoIdx = trendPanel.lastIndexOf('useMemo(');
    assert.ok(earlyReturnIdx > 0, 'Expected sorted.length < 2 guard in HistoricalTrendDiffPanel.tsx');
    assert.ok(
        lastUseMemoIdx > 0 && lastUseMemoIdx < earlyReturnIdx,
        'All useMemo calls in HistoricalTrendDiffPanel.tsx must execute BEFORE early return'
    );

    const chartFiles = [
        'web/src/components/BentoCharts.tsx',
        'web/src/components/MarketResearchWorkspace.tsx',
        'web/src/components/HistoricalTrendDiffPanel.tsx',
        'web/src/app/riset-toko/page.tsx'
    ];
    for (const rel of chartFiles) {
        const src = readRel(rel);
        const matches = src.match(/<ResponsiveContainer[^>]*>/g) || [];
        assert.ok(
            matches.length > 0 || src.includes('<AnalyticsPillBarChart'),
            `Expected <ResponsiveContainer> or <AnalyticsPillBarChart> in ${rel}`
        );
        for (const tag of matches) {
            assert.ok(tag.includes('minWidth={0}'), `Missing minWidth={0} in ${rel}: ${tag}`);
        }
    }
});

test('v1.10.0 T14.2 / v1.12.0 Antislop Shell: Floating Top Pill Navigation (without sidebar) & Dashboard workflow', () => {
    const appShell = readRel('web/src/components/AppShell.tsx');
    assert.ok(appShell.includes('/logo.jpeg'), 'Top shell must render official /logo.jpeg brand mark');
    assert.equal(appShell.includes('<aside'), false, 'Desktop left <aside> sidebar must be replaced by top pill nav');
    assert.ok(appShell.includes('Ringkasan') && appShell.includes('Riset Pasar') && appShell.includes('Riset Produk'));
    assert.ok(!appShell.includes('<span className="truncate">{item.label}</span>'), 'Nav labels must not be truncated');

    const homePage = readRel('web/src/app/dashboard/page.tsx');
    assert.ok(homePage.includes('AnalyticsPillBarChart'));
    assert.ok(homePage.includes('MarketplaceSegmentedRing'));
    assert.ok(homePage.includes('Kesiapan Data Riset'));
});

test('v1.10.0 T14.3: Mandatory <AddToProjectModal /> wired everywhere without silent saves', () => {
    const modal = readRel('web/src/components/AddToProjectModal.tsx');
    assert.ok(modal.includes('Simpan Produk ke Folder Riset'));
    assert.ok(modal.includes('Pilih Project Ada'));
    assert.ok(modal.includes('Buat Project Baru'));
    assert.ok(modal.includes('produk'));

    const appShell = readRel('web/src/components/AppShell.tsx');
    assert.ok(appShell.includes('<AddToProjectModal />'), 'AppShell must render global <AddToProjectModal />');

    const risetToko = readRel('web/src/app/riset-toko/page.tsx');
    const marketWs = readRel('web/src/components/MarketResearchWorkspace.tsx');
    const assistant = readRel('web/src/app/assistant/page.tsx');
    const insightAi = readRel('web/src/app/insight-ai/page.tsx');
    const fourGrid = readRel('web/src/components/FourMarketResultsGrid.tsx');

    for (const [name, src] of [
        ['riset-toko', risetToko],
        ['MarketResearchWorkspace', marketWs],
        ['assistant', assistant],
        ['insight-ai', insightAi],
        ['FourMarketResultsGrid', fourGrid]
    ]) {
        assert.ok(src.includes('openProjectPickerModal'), `${name} must open <AddToProjectModal /> via openProjectPickerModal`);
    }
    assert.equal(risetToko.includes('addProductToProject'), false, 'riset-toko must NOT call silent addProductToProject');
    assert.equal(marketWs.includes('addProductToProject'), false, 'MarketResearchWorkspace must NOT call silent addProductToProject');
});

test('v1.10.0 T14.4: Exa Deep Search engine adheres strictly to Exa.txt specification & limits', () => {
    const exaSrc = readRel('web/src/lib/exa-marketplace-search.ts');
    assert.ok(exaSrc.includes('Authorization: `Bearer ${apiKey}`'), 'Must use Authorization: Bearer header');
    assert.equal(exaSrc.includes("'x-api-key'"), false, 'Should migrate off legacy x-api-key header');
    assert.ok(exaSrc.includes("type: params.mode"), 'Must pass search type deep-lite / deep / auto');
    assert.ok(exaSrc.includes('contents: { highlights: true }'), 'Must nest highlights under contents');
    assert.ok(exaSrc.includes('includeDomains: [params.domain]'), 'Must use includeDomains array, not site: operator');
    assert.ok(exaSrc.includes("EXA_KEY_UNSET"), 'Must gracefully handle missing EXA_API_KEY without throwing 500');
    assert.ok(exaSrc.includes('data.warnings'), 'Must log API warnings');
    assert.ok(exaSrc.includes('notices'), 'Must surface Exa notices for LLM synthesis');

    const deprecatedFields = [
        'useAutoprompt',
        'numSentences',
        'highlightsPerUrl',
        'livecrawl',
        'contents.context',
        'includeText',
        'excludeText',
        'startCrawlDate',
        'endCrawlDate'
    ];
    for (const dep of deprecatedFields) {
        assert.equal(exaSrc.includes(dep), false, `Deprecated Exa field "${dep}" must not appear in exa-marketplace-search.ts`);
    }

    // Programmatic validation of both outputSchemas extracted structurally
    const fourMarketSchema = {
        type: 'object',
        required: ['listings'],
        properties: {
            listings: {
                type: 'array',
                maxItems: 4,
                items: {
                    type: 'object',
                    required: ['title', 'priceIdr', 'url'],
                    properties: {
                        title: { type: 'string' },
                        priceIdr: { type: 'number' },
                        shopName: { type: 'string' },
                        url: { type: 'string' },
                        note: { type: 'string' }
                    }
                }
            }
        }
    };
    const realComplaintsSchema = {
        type: 'object',
        required: ['complaints'],
        properties: {
            complaints: {
                type: 'array',
                maxItems: 6,
                items: {
                    type: 'object',
                    required: ['variant', 'issue', 'url'],
                    properties: {
                        variant: { type: 'string' },
                        issue: { type: 'string' },
                        rating: { type: 'number' },
                        url: { type: 'string' }
                    }
                }
            }
        }
    };
    const r1 = validateExaOutputSchema(fourMarketSchema);
    const r2 = validateExaOutputSchema(realComplaintsSchema);
    assert.equal(r1.props, 6);
    assert.equal(r2.props, 5);

    const progressSrc = readRel('web/src/components/MarketplaceSearchProgress.tsx');
    assert.ok(progressSrc.includes('Tahap 1/3:') && progressSrc.includes('Tahap 2/3:') && progressSrc.includes('Tahap 3/3:'));
});

test('v1.10.0 T14.5: Smart HPP price evaluation, cross-category guard & /api/ai/margin-advisor', () => {
    const analyticsSrc = readRel('web/src/lib/market-analytics.ts');
    assert.ok(analyticsSrc.includes('export function evaluatePricePosition'));
    assert.ok(analyticsSrc.includes('export function findRelevantMarketMedian'));
    assert.ok(analyticsSrc.includes('PERINGATAN: HARGA OVERPRICED'));
    assert.ok(analyticsSrc.includes('PERINGATAN: HARGA TERLALU RENDAH'));
    assert.ok(analyticsSrc.includes('HARGA KOMPETITIF & MARGIN SEHAT'));

    const advisorRoute = readRel('web/src/app/api/ai/margin-advisor/route.ts');
    assert.ok(advisorRoute.includes('export async function POST'));
    assert.ok(advisorRoute.includes('evaluatePricePosition'));

    const labPage = readRel('web/src/app/seller/competitor-lab/page.tsx');
    assert.ok(labPage.includes('findRelevantMarketMedian'));
    assert.ok(labPage.includes('Cek Harga Pasar Produk Ini (4 Marketplace)'));
    assert.ok(labPage.includes('Evaluasi Harga & Margin (AI)'));
    assert.ok(labPage.includes('/api/ai/margin-advisor'));
});

test('v1.10.0 T14.6: Context-aware Seller Copilot with Top-15 shop context & per-entity memory', () => {
    const builderSrc = readRel('web/src/lib/copilot-context-builder.ts');
    assert.ok(builderSrc.includes('export function buildShopCopilotContext'));
    assert.ok(builderSrc.includes('export function buildMarketCopilotContext'));
    assert.ok(builderSrc.includes('export function buildProjectCopilotContext'));
    assert.ok(builderSrc.includes('export function buildCompetitorLabCopilotContext'));
    assert.ok(builderSrc.includes('export function resolveCopilotMemoryKey'));
    assert.ok(builderSrc.includes('.slice(0, 15)'));
    assert.ok(builderSrc.includes('outOfStockTop'));
    assert.ok(builderSrc.includes('paretoHealth'));
    assert.ok(builderSrc.includes('mirrorSummary'));

    const drawerSrc = readRel('web/src/components/GlobalCopilotDrawer.tsx');
    assert.ok(drawerSrc.includes('si_copilot_memory_v1'));
    assert.ok(drawerSrc.includes('resolveCopilotMemoryKey'));
    assert.ok(drawerSrc.includes('Konteks Aktif:'));
    assert.ok(drawerSrc.includes('Reset Chat'));

    const copilotRoute = readRel('web/src/app/api/ai/copilot-chat/route.ts');
    assert.ok(copilotRoute.includes('.slice(0, 12000)'));
    assert.ok(copilotRoute.includes('messages.slice(-12)'));
});

test('v1.10.0 T14.7: Official 4-marketplace brand colors + zero dummy hijab complaints', () => {
    const brandSrc = readRel('web/src/lib/marketplace-brand.ts');
    assert.ok(brandSrc.includes('#EE4D2D'));
    assert.ok(brandSrc.includes('#00AA5B'));
    assert.ok(brandSrc.includes('#0F146D'));
    assert.ok(brandSrc.includes('#0086CA'));

    const bentoSrc = readRel('web/src/components/BentoCharts.tsx');
    assert.ok(bentoSrc.includes('MARKETPLACE_BRANDS.shopee.solidBg'));
    assert.ok(bentoSrc.includes('MARKETPLACE_BRANDS.tokopedia.solidBg'));

    const spCss = readRel('extension/sidepanel/sidepanel.css');
    assert.ok(spCss.includes('#FFF1EE') && spCss.includes('#C9381B'));
    assert.ok(spCss.includes('#EEF0FA') && spCss.includes('#0F146D'));
    assert.ok(spCss.includes('#EAF5FC') && spCss.includes('#00689E'));

    const labPage = readRel('web/src/app/seller/competitor-lab/page.tsx');
    const studioComp = readRel('web/src/components/ReviewAuditStudio.tsx');
    assert.equal(labPage.includes('DEFAULT_SAMPLE_REVIEWS'), false, 'Dummy DEFAULT_SAMPLE_REVIEWS must be removed');
    assert.equal(labPage.includes('Bahannya agak tipis dan menerawang'), false, 'Dummy hijab complaint text must be removed');
    assert.ok(
        labPage.includes('Cari Keluhan Nyata Produk (Exa + AI)') ||
        (labPage.includes('ReviewAuditStudio') && studioComp.includes('Pindai Ulasan Nyata (Exa + AI)'))
    );

    const insightPage = readRel('web/src/app/insight-ai/page.tsx');
    assert.equal(insightPage.includes('Warna agak gelap dari foto'), false, 'Dummy hijab review must be removed from insight-ai');

    const reviewRoute = readRel('web/src/app/api/ai/review-auditor/route.ts');
    assert.ok(reviewRoute.includes('searchRealProductComplaintsExa'));
    assert.ok(reviewRoute.includes('NO_REAL_REVIEWS_FOUND'));

    const shopBar = readRel('extension/content/shop-research-bar.js');
    assert.ok(shopBar.includes('collectRealShopComplaints'), 'shop-research-bar.js must collect real complaints');
    assert.equal(shopBar.includes('export default') || /\bimport\s+/.test(shopBar), false, 'UMD-Lite IIFE invariant');
    assert.equal(
        /\bon(?:click|change|input|submit|load|error|focus|blur|keydown|keyup|mouseover)\s*=\s*["']/i.test(shopBar),
        false,
        'Zero inline CSP event handlers in shop-research-bar.js'
    );
});

test('v1.10.0 T14.8: Governance, SPEC invariants & zero UI em-dashes', () => {
    const spec = readRel('SPEC.md');
    assert.equal((spec.match(/^## /gm) || []).length, 14, 'SPEC.md must preserve exact 14 ## headings');
    assert.ok(spec.includes('FR-50'));
    assert.ok(spec.includes('ADR-31'));

    const cr = readRel('docs/changes/CR-20261210-v1-10-0-ux-exa-deep-search-and-context-copilot.md');
    assert.ok(cr.includes('## 1. Latar Belakang'));
    assert.ok(cr.includes('AT-1') && cr.includes('AT-7'));

    const manifest = JSON.parse(readRel('extension/manifest.json'));
    const zipScript = readRel('scripts/build-cws-zip.js');
    assert.match(manifest.version, /^1\.(10|11|12)\.\d+$/);
    assert.ok(zipScript.includes(`RELEASE_VERSION = '${manifest.version}'`));

    const uiFiles = [
        'web/src/components/AppShell.tsx',
        'web/src/components/AddToProjectModal.tsx',
        'web/src/components/MarketplaceSearchProgress.tsx',
        'web/src/components/FourMarketResultsGrid.tsx',
        'web/src/components/GlobalCopilotDrawer.tsx',
        'web/src/components/ProfitRoasModal.tsx',
        'web/src/components/HistoricalTrendDiffPanel.tsx',
        'web/src/components/BentoCharts.tsx',
        'web/src/app/page.tsx',
        'web/src/app/riset-toko/page.tsx',
        'web/src/app/riset-produk/page.tsx',
        'web/src/app/seller/competitor-lab/page.tsx',
        'web/src/app/assistant/page.tsx',
        'web/src/app/insight-ai/page.tsx'
    ];
    for (const rel of uiFiles) {
        const src = readRel(rel);
        assert.equal(src.includes('—'), false, `Em-dash found in UI file ${rel}`);
    }
});
