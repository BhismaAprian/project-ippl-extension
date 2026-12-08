const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function makeMemoryStorage(initial = {}) {
    const store = { ...initial };
    return {
        data: store,
        async get(keys) {
            const out = {};
            const list = Array.isArray(keys) ? keys : [keys];
            for (const k of list) {
                if (k in store) out[k] = store[k];
            }
            return out;
        },
        async set(obj) {
            Object.assign(store, obj);
        },
        async remove(keys) {
            const list = Array.isArray(keys) ? keys : [keys];
            for (const k of list) delete store[k];
        }
    };
}

function transpileTsModule(relPath, mocks = {}) {
    const ts = require(path.join(ROOT, 'web/node_modules/typescript'));
    const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    const js = ts.transpileModule(src, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2020
        }
    }).outputText;

    const mod = { exports: {} };
    const fn = new Function('require', 'module', 'exports', js);
    fn((id) => {
        if (id in mocks) return mocks[id];
        return require(id);
    }, mod, mod.exports);
    return mod.exports;
}

test('v1.8.0 T12.2: Migration 004 creates pdp_audit_snapshots with (SELECT auth.uid()) RLS & missing FK indexes', () => {
    const sql004 = fs.readFileSync(
        path.join(ROOT, 'web/supabase/migrations/004_extension_pdp_audits_and_watchlist.sql'),
        'utf8'
    );
    assert.ok(sql004.includes('CREATE TABLE IF NOT EXISTS public.pdp_audit_snapshots'));
    assert.ok(sql004.includes('ALTER TABLE public.pdp_audit_snapshots ENABLE ROW LEVEL SECURITY'));
    assert.ok(sql004.includes('(SELECT auth.uid()) = user_id'));
    assert.ok(sql004.includes('idx_bundle_items_product_id'));
    assert.ok(sql004.includes('idx_watchlists_product_id'));
    assert.ok(sql004.includes('trg_pdp_audit_snapshots_updated_at'));
});

test('v1.8.0 T12.3: SupabaseCloudClient auto-refreshes expiring JWT, writes PostgREST, queues offline failures & flushes retry queue', async () => {
    const cloud = require('../extension/shared/supabase-cloud-client.js');
    const mem = makeMemoryStorage();

    await cloud.saveAuthSession(
        {
            accessToken: 'expired-jwt',
            refreshToken: 'refresh-tok-1',
            expiresAt: Math.floor((Date.now() - 10_000) / 1000),
            userId: 'usr-123',
            userEmail: 'seller@example.com'
        },
        { storage: mem }
    );
    assert.equal(mem.data.si_supabase_auth_session_v1.userId, 'usr-123');
    assert.equal(mem.data.supabaseSession.accessToken, 'expired-jwt');

    const calls = [];
    const refreshedFetch = async (url, opts) => {
        calls.push({ url, method: opts.method, headers: opts.headers, body: opts.body ? JSON.parse(opts.body) : null });
        if (url.includes('/auth/v1/token?grant_type=refresh_token')) {
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    access_token: 'fresh-jwt-2',
                    refresh_token: 'refresh-tok-2',
                    expires_in: 3600,
                    user: { id: 'usr-123', email: 'seller@example.com' }
                })
            };
        }
        return {
            ok: true,
            status: 201,
            text: async () => JSON.stringify([{ id: 'row-1' }])
        };
    };

    // 1. Auto-refresh token + upsertKeywordSession
    const kwRes = await cloud.upsertKeywordSession(
        { id: 'shopee::rak susun', keyword: 'rak susun', marketplace: 'shopee', items: [{ title: 'Rak', price: 50000 }], excludedIds: [] },
        { storage: mem, fetchFn: refreshedFetch }
    );
    assert.equal(kwRes.ok, true);
    assert.ok(calls.some((c) => c.url.includes('/auth/v1/token?grant_type=refresh_token')));
    const postCall = calls.find((c) => c.url.includes('/rest/v1/keyword_sessions'));
    assert.ok(postCall, 'Must hit /rest/v1/keyword_sessions');
    assert.equal(postCall.headers.Authorization, 'Bearer fresh-jwt-2');
    assert.equal(mem.data.si_supabase_auth_session_v1.accessToken, 'fresh-jwt-2');

    // 2. Sample records must never upload
    const sampleSkip = await cloud.upsertSellerProject(
        { id: 'proj_sample_1', name: 'Demo', source: 'sample', products: [] },
        { storage: mem, fetchFn: refreshedFetch }
    );
    assert.equal(sampleSkip.skipped, true);

    // 3. Offline failure queues mutation, then flushSyncQueue delivers it when online
    const failingFetch = async () => ({
        ok: false,
        status: 503,
        text: async () => JSON.stringify({ message: 'Service Unavailable' })
    });
    const offlineRes = await cloud.upsertPdpAudit(
        {
            marketplace: 'shopee',
            product: { title: 'Kasur Springbed 160x200', price: 2400000, url: 'https://shopee.co.id/kasur-i.1.2' },
            deal: { verdict: 'BUY', score: 88 }
        },
        { storage: mem, fetchFn: failingFetch }
    );
    assert.equal(offlineRes.ok, false);
    assert.equal(mem.data.si_cloud_sync_queue_v1.length, 1);

    const flushRes = await cloud.flushSyncQueue({ storage: mem, fetchFn: refreshedFetch });
    assert.equal(flushRes.ok, true);
    assert.equal(flushRes.processed, 1);
    assert.equal(mem.data.si_cloud_sync_queue_v1.length, 0);

    // 4. Watchlist PostgREST chain (products -> price_history -> watchlists)
    const wlFetch = async (url) => {
        if (url.includes('/rest/v1/products')) {
            return { ok: true, status: 201, text: async () => JSON.stringify([{ id: 'prod-uuid-99' }]) };
        }
        return { ok: true, status: 201, text: async () => JSON.stringify([{ id: 'wl-uuid-99' }]) };
    };
    const wlRes = await cloud.syncWatchlistItem(
        { product: { source: 'shopee', itemId: '99', url: 'https://shopee.co.id/item-i.1.99', title: 'Item 99', price: 150000 }, targetPrice: 120000 },
        { storage: mem, fetchFn: wlFetch }
    );
    assert.equal(wlRes.ok, true);
    assert.equal(wlRes.product.id, 'prod-uuid-99');
});

test('v1.8.0 Guardrail #1: SYNC_AUTH_SESSION triggers initial extension sync & Service Worker supports direct Supabase watchlist', async () => {
    const calls = [];
    const mem = makeMemoryStorage({
        si_seller_projects_v1: {
            proj_nyata_1: {
                id: 'proj_nyata_1',
                name: 'Project Nyata Sebelum Login',
                products: [{ id: 'https://shopee.co.id/p-i.1.1', url: 'https://shopee.co.id/p-i.1.1', title: 'Produk Nyata', price: 50000 }],
                updatedAt: '2026-12-09T01:00:00Z',
                source: 'extension'
            }
        }
    });
    const fetchMock = async (url, opts) => {
        calls.push({ url, method: opts.method });
        if (opts.method === 'GET') {
            return { ok: true, status: 200, text: async () => JSON.stringify([]) };
        }
        if (url.includes('/rest/v1/products')) {
            return { ok: true, status: 201, text: async () => JSON.stringify([{ id: 'prod-1' }]) };
        }
        return { ok: true, status: 201, text: async () => JSON.stringify([{ id: 'row-1' }]) };
    };

    const sw = require('../extension/background/service-worker.js');
    const ok = await sw.saveSupabaseSession(
        {
            accessToken: 'real-supabase-jwt',
            refreshToken: 'refresh-1',
            expiresAt: Date.now() + 3600_000,
            userId: 'usr-abc',
            userEmail: 'user@gmail.com'
        },
        { storage: mem, fetchFn: fetchMock }
    );
    assert.equal(ok, true);
    await new Promise((r) => setTimeout(r, 25));
    assert.ok(
        calls.some((c) => c.method === 'POST' && c.url.includes('/rest/v1/seller_projects')),
        'Initial sync after SYNC_AUTH_SESSION must push pre-login real local project to Supabase'
    );

    const directWl = await sw.syncProductToWatchlist(
        {
            product: { source: 'shopee', itemId: '777', url: 'https://shopee.co.id/a-i.1.777', title: 'Monitor 24', price: 1500000 },
            targetPrice: 1300000
        },
        { storage: mem, fetchFn: fetchMock }
    );
    assert.equal(directWl.success, true);
    assert.equal(directWl.via, 'supabase_direct');
});

test('v1.8.0 Guardrail #2 & Web UI Polish: Zero Sample Data on Auth, PDP Audit Cloud Pull, /login extension handshake & sticky table', async () => {
    const { pullAndMergeCloudWorkspace, stripSampleItemsFromState } = transpileTsModule('web/src/lib/cloud-sync.ts');

    const cleaned = stripSampleItemsFromState({
        sessions: [{ id: 's1', source: 'sample' }, { id: 's2', source: 'extension' }],
        projects: [{ id: 'p1', source: 'sample' }],
        shops: [{ id: 'sh1', source: 'sample' }],
        keywordHistory: { 's1': [{ snapshotId: 'kw_sample_0_7', capturedAt: '2026-12-01T00:00:00Z' }] },
        shopHistory: { 'sh1': [{ snapshotId: 'sh_sample_0_7', capturedAt: '2026-12-01T00:00:00Z' }] }
    });
    assert.equal(cleaned.sessions.length, 1);
    assert.equal(cleaned.projects.length, 0);
    assert.equal(cleaned.shops.length, 0);
    assert.deepEqual(cleaned.keywordHistory, {});
    assert.deepEqual(cleaned.shopHistory, {});

    const mockSupabaseEmpty = {
        from() {
            return {
                select() {
                    const chain = {
                        eq() { return chain; },
                        order() { return chain; },
                        async limit() { return { data: [], error: null }; }
                    };
                    return chain;
                }
            };
        }
    };
    const pullRes = await pullAndMergeCloudWorkspace(mockSupabaseEmpty, 'usr-new', {
        sessions: [{ id: 'sample-1', keyword: 'hijab voal', marketplace: 'shopee', items: [], excludedIds: [], updatedAt: '2026-12-09T00:00:00Z', source: 'sample' }],
        projects: [{ id: 'proj_sample_1', name: 'Sample', createdAt: '2026-12-09T00:00:00Z', updatedAt: '2026-12-09T00:00:00Z', products: [], source: 'sample' }],
        shops: [{ id: 'shopee::sample', marketplace: 'shopee', shopSlug: 'sample', shopName: 'Sample', shopUrl: '', totalActiveProducts: 1, estMonthlySold: 1, estMonthlyRevenueIdr: 1, priceDistribution: [], categoryDistribution: [], topProducts: [], lowStarComplaints: [], updatedAt: '2026-12-09T00:00:00Z', source: 'sample' }],
        keywordHistory: { 'sample-1': [{ snapshotId: 'kw_sample_0', keywordKey: 'sample-1', keyword: 'hijab', marketplace: 'shopee', capturedAt: '2026-12-09T00:00:00Z', totalProducts: 0, medianPrice: 0, avgPrice: 0, estMonthlySold: 0, estMonthlyRevenueIdr: 0, officialSharePct: 0, topItems: [] }] },
        shopHistory: {}
    });
    assert.equal(pullRes.ok, true);
    assert.equal(pullRes.sessions.length, 0, 'Authenticated empty cloud account must receive 0 sample sessions');
    assert.equal(pullRes.projects.length, 0, 'Authenticated empty cloud account must receive 0 sample projects');
    assert.equal(pullRes.shops.length, 0, 'Authenticated empty cloud account must receive 0 sample shops');

    // UI & Workspace checks
    const wsSrc = fs.readFileSync(path.join(ROOT, 'web/src/components/WorkspaceContext.tsx'), 'utf8');
    const loginSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/login/page.tsx'), 'utf8');
    const shellSrc = fs.readFileSync(path.join(ROOT, 'web/src/components/AppShell.tsx'), 'utf8');
    const mrwSrc = fs.readFileSync(path.join(ROOT, 'web/src/components/MarketResearchWorkspace.tsx'), 'utf8');
    const prodSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/riset-produk/page.tsx'), 'utf8');
    const asstSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/assistant/page.tsx'), 'utf8');

    assert.ok(wsSrc.includes('saveLocalKeywordSessions(res.sessions)'));
    assert.ok(loginSrc.includes("params.get('source') === 'extension'"));
    assert.ok(shellSrc.includes('ALAT PENJUAL') && shellSrc.includes('Supabase Cloud'));
    assert.ok(mrwSrc.includes('sticky top-0 z-10'));
    assert.ok(mrwSrc.includes('Belum ada sesi Riset Pasar di akun Anda'));
    assert.ok(prodSrc.includes('Belum ada folder Riset Produk di akun Anda'));
    assert.ok(asstSrc.includes('workspacePdpAudit'));
});

test('v1.8.0 Extension Hygiene & Governance Invariants: UMD-Lite, SidePanel Account Card, Zero Secrets/Em-Dash/Buzzwords & 14 SPEC Headings', () => {
    const spec = fs.readFileSync(path.join(ROOT, 'SPEC.md'), 'utf8');
    assert.equal((spec.match(/^## /gm) || []).length, 14);

    const cloudClientSrc = fs.readFileSync(path.join(ROOT, 'extension/shared/supabase-cloud-client.js'), 'utf8');
    assert.equal(/^\s*(import|export)\s+/m.test(cloudClientSrc), false, 'Must use UMD-Lite without ESM import/export');
    assert.equal(/service_role|AIza|gsk_|exa_/i.test(cloudClientSrc), false, 'Zero server/AI secrets in client bundle (NFR-11)');
    assert.equal(/\u2014/.test(cloudClientSrc), false, 'Zero em-dash in extension code');
    assert.equal(/\b(seamless|powerful|ultimate|god-level|overpower)\b/i.test(cloudClientSrc), false, 'Zero promo buzzwords');

    const sandbox = vm.createContext({ chrome: undefined, window: {}, globalThis: {} });
    vm.runInContext(cloudClientSrc, sandbox);
    assert.equal(typeof sandbox.window.SupabaseCloudClient.upsertKeywordSession, 'function');

    const spHtml = fs.readFileSync(path.join(ROOT, 'extension/sidepanel/sidepanel.html'), 'utf8');
    const spJs = fs.readFileSync(path.join(ROOT, 'extension/sidepanel/sidepanel.js'), 'utf8');
    assert.ok(spHtml.includes('id="cloudAccountBar"'));
    assert.ok(spHtml.includes('id="connectGoogleBtn"'));
    assert.ok(spHtml.includes('id="cloudSyncNowBtn"'));
    assert.ok(spHtml.includes('supabase-cloud-client.js'));
    assert.equal(/\bon[a-z]+\s*=/i.test(spHtml), false, 'Zero inline handlers in sidepanel.html');
    assert.ok(spJs.includes('CLOUD_UPSERT_PDP_AUDIT'));
    assert.ok(spJs.includes('CLOUD_SYNC_NOW'));
    assert.ok(spJs.includes('GET_AUTH_SESSION'));
});
