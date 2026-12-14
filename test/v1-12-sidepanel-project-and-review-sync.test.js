const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function createMockStorage(initial = {}) {
    const store = { ...initial };
    return {
        _store: store,
        async get(keys) {
            if (!keys) return { ...store };
            const arr = Array.isArray(keys) ? keys : [keys];
            const out = {};
            for (const k of arr) {
                if (Object.prototype.hasOwnProperty.call(store, k)) out[k] = store[k];
            }
            return out;
        },
        async set(obj) {
            Object.assign(store, obj);
        },
        async remove(keys) {
            const arr = Array.isArray(keys) ? keys : [keys];
            for (const k of arr) delete store[k];
        }
    };
}

function createJsonLdDocFromHtml(html) {
    const scripts = [];
    const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = regex.exec(html)) !== null) {
        scripts.push({ textContent: m[1] });
    }
    return {
        querySelector() { return null; },
        querySelectorAll(sel) {
            if (String(sel).includes('application/ld+json')) return scripts;
            return [];
        }
    };
}

test('Side Panel: + Riset Produk menggunakan Project Picker & SAVE_PRODUCT_TO_PROJECT (0 inline handler)', () => {
    const html = fs.readFileSync(path.join(ROOT, 'extension/sidepanel/sidepanel.html'), 'utf8');
    const js = fs.readFileSync(path.join(ROOT, 'extension/sidepanel/sidepanel.js'), 'utf8');

    assert.match(html, /id="projectPickerOverlay"/);
    assert.match(html, /id="projectPickerFolderList"/);
    assert.match(html, /id="projectPickerNewName"/);
    assert.match(html, /id="projectPickerCreateBtn"/);

    // Tidak boleh lagi menggunakan ghost action UPSERT_SELLER_PROJECT_CLOUD di sidepanel.js
    assert.equal(js.includes('UPSERT_SELLER_PROJECT_CLOUD'), false, 'Ghost action UPSERT_SELLER_PROJECT_CLOUD harus dihapus dari sidepanel.js');
    assert.match(js, /action:\s*'SAVE_PRODUCT_TO_PROJECT'/);
    assert.match(js, /data-save-cand-key=/);
    assert.match(js, /action:\s*'UPSERT_REVIEW_INTELLIGENCE'/);

    // Kepatuhan CSP: tidak ada inline onclick=
    assert.equal(/onclick=/i.test(html), false, 'sidepanel.html dilarang memiliki inline onclick');
    assert.equal(/onclick=/i.test(js), false, 'sidepanel.js dilarang menyisipkan inline onclick');
});

test('Side Panel: buildReviewIntelligencePayloadFromAnalysis membentuk entityKey kanonis & ringkasan AI', () => {
    const sp = require(path.join(ROOT, 'extension/sidepanel/sidepanel.js'));
    assert.equal(typeof sp.buildReviewIntelligencePayloadFromAnalysis, 'function');
    assert.equal(typeof sp.normalizeSidepanelProductPayload, 'function');

    const record = sp.buildReviewIntelligencePayloadFromAnalysis(
        {
            marketplace: 'Shopee',
            product: {
                title: 'RAM Laptop DDR4 8GB 3200MHz',
                url: 'https://shopee.co.id/RAM-Laptop-i.123.456/?sp_atk=abc',
                price: 215000,
                imageUrl: 'https://cf.shopee.co.id/file/img123',
                reviews: [
                    { author: 'budi', rating: 5, text: 'Barang original berjalan lancar di laptop saya.' },
                    { author: 'andi', rating: 2, text: 'Pengiriman agak lama dan dus agak penyok sedikit.' }
                ]
            },
            reviewSummary: {
                summary: 'Mayoritas pembeli puas, perhatikan keamanan kemasan.',
                pros: ['Original dan cepat terdeteksi'],
                cons: ['Kemasan dus tipis']
            }
        }
    );

    assert.ok(record);
    assert.equal(record.entityType, 'product');
    assert.equal(record.marketplace, 'shopee');
    assert.equal(record.entityKey, 'product:shopee:https://shopee.co.id/ram-laptop-i.123.456');
    assert.equal(record.reviews.length, 2);
    assert.equal(record.reviews[0].comment, record.reviews[0].text);
    assert.equal(record.ratingDistribution['5'], 1);
    assert.equal(record.ratingDistribution['2'], 1);
    assert.equal(record.aiSummary.topPraises[0], 'Original dan cepat terdeteksi');
    assert.equal(record.aiSummary.topComplaints[0], 'Kemasan dus tipis');
});

test('SupabaseCloudClient: syncAllExtensionData menjaga skema { activeProjectId, projects } pada si_seller_projects_v1', async () => {
    const cloud = require(path.join(ROOT, 'extension/shared/supabase-cloud-client.js'));
    const uploadedTables = [];
    const mockStorage = createMockStorage({
        si_supabase_auth_session_v1: {
            accessToken: 'jwt_test_token_123456',
            refreshToken: 'ref_test_token',
            expiresAt: Math.floor(Date.now() / 1000) + 3600,
            userId: 'user-uuid-1',
            userEmail: 'tester@example.com'
        },
        si_seller_projects_v1: {
            activeProjectId: 'proj_lokal',
            projects: [
                {
                    id: 'proj_lokal',
                    name: 'Riset RAM',
                    products: [{ id: 'sku1', title: 'RAM 8GB', price: 200000, url: 'https://shopee.co.id/a-i.1.2' }],
                    updatedAt: '2026-12-13T10:00:00.000Z'
                }
            ]
        }
    });

    const mockFetch = async (url, init = {}) => {
        const method = init.method || 'GET';
        if (method === 'POST') {
            uploadedTables.push(String(url));
            return { ok: true, status: 200, async text() { return '[]'; } };
        }
        if (String(url).includes('seller_projects?')) {
            return {
                ok: true,
                status: 200,
                async text() {
                    return JSON.stringify([
                        {
                            project_id: 'proj_cloud',
                            name: 'Project Cloud',
                            products_json: [{ id: 'sku2', title: 'SSD 512GB', price: 450000, url: 'https://tokopedia.com/toko/ssd' }],
                            updated_at: '2026-12-13T11:00:00.000Z'
                        }
                    ]);
                }
            };
        }
        return { ok: true, status: 200, async text() { return '[]'; } };
    };

    const res = await cloud.syncAllExtensionData({ storage: mockStorage, fetchFn: mockFetch });
    assert.equal(res.ok, true);
    assert.ok(uploadedTables.some((u) => u.includes('seller_projects')), 'Project lokal wajib ikut di-upsert ke Supabase');

    const stored = mockStorage._store.si_seller_projects_v1;
    assert.ok(stored && typeof stored === 'object');
    assert.equal(Array.isArray(stored.projects), true, 'si_seller_projects_v1 wajib tetap berbentuk { activeProjectId, projects: [] }');
    assert.equal(stored.projects.length, 2);
    assert.equal(stored.activeProjectId, 'proj_lokal');
});

test('Service Worker: saveProductToProject mendukung createNewName, await cloud, dan self-heal flat map', async () => {
    const sw = require(path.join(ROOT, 'extension/background/service-worker.js'));
    const mockStorage = createMockStorage({
        si_seller_projects_v1: {
            proj_legacy: {
                id: 'proj_legacy',
                name: 'Folder Lama',
                products: [],
                updatedAt: '2026-12-10T00:00:00.000Z'
            }
        }
    });

    const readRes = await sw.getSellerProjectsForWeb({ storage: mockStorage });
    assert.equal(readRes.success, true);
    assert.equal(readRes.projects.length, 1);
    assert.equal(readRes.projects[0].id, 'proj_legacy');

    const saveRes = await sw.saveProductToProject(
        {
            createNewName: 'Folder Baru Sidepanel',
            product: {
                title: 'Keyboard Mechanical 75%',
                price: 399000,
                url: 'https://www.tokopedia.com/toko/keyboard-75',
                marketplace: 'tokopedia'
            }
        },
        { storage: mockStorage }
    );
    assert.equal(saveRes.ok, true);
    assert.equal(saveRes.success, true);
    assert.equal(saveRes.project.name, 'Folder Baru Sidepanel');
    assert.equal(saveRes.project.products.length, 1);
    assert.equal(Array.isArray(mockStorage._store.si_seller_projects_v1.projects), true);
});

test('Adapters 4 Marketplace: ekstraksi ulasan DOM & JSON-LD fallback terhadap snapshot HTML offline', async () => {
    const { ShopeeAdapter } = require(path.join(ROOT, 'extension/adapters/shopee-adapter.js'));
    const { TokopediaAdapter } = require(path.join(ROOT, 'extension/adapters/tokopedia-adapter.js'));
    const { LazadaAdapter } = require(path.join(ROOT, 'extension/adapters/lazada-adapter.js'));
    const { BlibliAdapter } = require(path.join(ROOT, 'extension/adapters/blibli-adapter.js'));

    // 1. Shopee offline snapshot (verifikasi keberadaan selector [data-cmtid] + fallback JSON-LD)
    const shopeePath = path.join(
        ROOT,
        'shopee/Jual RAM LAPTOP DDR4 8GB 3200MHZ SODIMM SAMSUNG SK HYNIX CORSAIR _ Shopee Indonesia.html'
    );
    const shopeeHtml = fs.readFileSync(shopeePath, 'utf8');
    assert.ok((shopeeHtml.match(/data-cmtid=/g) || []).length >= 5, 'Snapshot Shopee wajib memiliki elemen data-cmtid');
    const shopeeAdapter = new ShopeeAdapter();
    const shopeeLdDoc = createJsonLdDocFromHtml(`
        <script type="application/ld+json">
            {"@type":"Product","review":[{"author":{"name":"Aji"},"reviewRating":{"ratingValue":5},"reviewBody":"RAM terdeteksi normal 3200MHz di laptop Asus."}]}
        </script>
    `);
    const shopeeRevs = await shopeeAdapter.extractReviews({ doc: shopeeLdDoc, skipEnsureLoaded: true });
    assert.equal(shopeeRevs.length, 1);
    assert.equal(shopeeRevs[0].comment, shopeeRevs[0].text);

    // 2. Blibli snapshot offline ContohProduk-BliBli.html + JSON-LD fallback
    const blibliHtml = fs.readFileSync(path.join(ROOT, 'ContohProduk-BliBli.html'), 'utf8');
    const blibliAdapter = new BlibliAdapter();
    const blibliRevs = await blibliAdapter.extractReviews({ doc: createJsonLdDocFromHtml(blibliHtml), skipEnsureLoaded: true });
    assert.equal(Array.isArray(blibliRevs), true);

    // 3. Tokopedia DOM review extraction & noise stripping
    const mockTokpedNode = {
        getAttribute: () => 'rev-101',
        querySelector(sel) {
            if (sel.includes('lblItemUlasan')) return { textContent: 'Bahannya tipis dan jahitan kurang rapi di bagian lengan. Membantu' };
            if (sel.includes('lblVarian')) return { textContent: 'Varian: Hitam XL' };
            if (sel.includes('icnStarRating')) return { getAttribute: () => 'bintang 2' };
            if (sel.includes('lblReviewerName')) return { textContent: 'Rina' };
            return null;
        },
        querySelectorAll: () => []
    };
    const tokpedDoc = {
        querySelector: () => null,
        querySelectorAll(sel) {
            if (sel.includes('reviewCard')) return [mockTokpedNode];
            return [];
        }
    };
    const tokpedAdapter = new TokopediaAdapter();
    const tokpedRevs = await tokpedAdapter.extractReviews({ doc: tokpedDoc, skipEnsureLoaded: true });
    assert.equal(tokpedRevs.length, 1);
    assert.equal(tokpedRevs[0].rating, 2);
    assert.equal(tokpedRevs[0].variant, 'Hitam XL');
    assert.equal(tokpedRevs[0].comment.includes('Membantu'), false);

    // 4. Lazada JSON-LD fallback
    const lazadaDoc = createJsonLdDocFromHtml(`
        <script type="application/ld+json">
            {"@type":"Product","name":"Earbuds","review":[{"author":{"name":"Dedi"},"reviewRating":{"ratingValue":5},"reviewBody":"Suara jernih dan bass mantap sekali dipakai harian."}]}
        </script>
    `);
    const lazadaAdapter = new LazadaAdapter();
    const lazadaRevs = await lazadaAdapter.extractReviews({ doc: lazadaDoc, skipEnsureLoaded: true });
    assert.equal(lazadaRevs.length, 1);
    assert.equal(lazadaRevs[0].author, 'Dedi');
    assert.equal(lazadaRevs[0].comment, lazadaRevs[0].text);
});

test('Web App Bridge & WorkspaceContext: menarik GET_REVIEW_INTELLIGENCE dan menampilkan arsip di ReviewAuditStudio', () => {
    const bridgeSrc = fs.readFileSync(path.join(ROOT, 'web/src/lib/extension-bridge.ts'), 'utf8');
    const ctxSrc = fs.readFileSync(path.join(ROOT, 'web/src/components/WorkspaceContext.tsx'), 'utf8');
    const studioSrc = fs.readFileSync(path.join(ROOT, 'web/src/components/ReviewAuditStudio.tsx'), 'utf8');
    const assistantSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/assistant/page.tsx'), 'utf8');

    assert.match(bridgeSrc, /export async function fetchReviewIntelligenceFromExtension/);
    assert.match(bridgeSrc, /action:\s*'GET_REVIEW_INTELLIGENCE'/);
    assert.match(ctxSrc, /fetchReviewIntelligenceFromExtension\(extId\)/);
    assert.match(ctxSrc, /upsertReviewIntelligenceToCloud/);
    assert.match(studioSrc, /id="reviewArchiveSelect"/);
    assert.match(assistantSrc, /<ReviewAuditStudio/);
});
