const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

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
        if (id.startsWith('@/')) {
            const candidate = path.join('web/src', `${id.slice(2)}.ts`);
            if (fs.existsSync(path.join(ROOT, candidate))) {
                return transpileTsModule(candidate, mocks);
            }
        }
        return require(id);
    }, mod, mod.exports);
    return mod.exports;
}

test('v1.7.0 T11.2: Migrations 002 & 003 enforce idempotent DDL, strict RLS (auth.uid() = user_id) & updated_at trigger', () => {
    const sql002 = fs.readFileSync(path.join(ROOT, 'web/supabase/migrations/002_seller_keyword_sessions.sql'), 'utf8');
    const sql003 = fs.readFileSync(path.join(ROOT, 'web/supabase/migrations/003_seller_projects_shops_history.sql'), 'utf8');

    assert.ok(sql002.includes('CREATE TABLE IF NOT EXISTS public.keyword_sessions'));
    assert.ok(sql002.includes('ENABLE ROW LEVEL SECURITY'));
    assert.ok(sql002.includes('auth.uid() = user_id'));

    const requiredTables = [
        'public.seller_projects',
        'public.shop_research_snapshots',
        'public.market_history_snapshots'
    ];
    for (const tbl of requiredTables) {
        assert.ok(sql003.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing idempotent CREATE TABLE for ${tbl}`);
        assert.ok(sql003.includes(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY`), `Missing RLS enable for ${tbl}`);
    }

    assert.ok(sql003.includes('CREATE OR REPLACE FUNCTION public.set_seller_updated_at()'));
    assert.ok(sql003.includes('DROP TRIGGER IF EXISTS trg_seller_projects_updated_at'));
    assert.ok(sql003.includes('DROP TRIGGER IF EXISTS trg_shop_research_updated_at'));
    const policyMatches = sql003.match(/auth\.uid\(\)\s*=\s*user_id/g) || [];
    assert.ok(policyMatches.length >= 12, `Expected SELECT/INSERT/UPDATE/DELETE RLS expressions across 3 tables, got ${policyMatches.length}`);
});

test('v1.7.0 T11.3: sanitizeAuthNextPath rejects open-redirect payloads & allows safe internal routes', () => {
    const { sanitizeAuthNextPath } = transpileTsModule('web/src/lib/auth-redirect.ts');

    assert.equal(sanitizeAuthNextPath('https://evil.com/phish'), '/');
    assert.equal(sanitizeAuthNextPath('http://127.0.0.1:9999'), '/');
    assert.equal(sanitizeAuthNextPath('//evil.com'), '/');
    assert.equal(sanitizeAuthNextPath('/\\evil.com'), '/');
    assert.equal(sanitizeAuthNextPath('javascript:alert(1)'), '/');
    assert.equal(sanitizeAuthNextPath(''), '/');
    assert.equal(sanitizeAuthNextPath(null), '/');
    assert.equal(sanitizeAuthNextPath('/riset-toko?shop=shopee::caoshop_'), '/riset-toko?shop=shopee::caoshop_');
    assert.equal(sanitizeAuthNextPath('/assistant'), '/assistant');
});

test('v1.7.0 Guardrail #2: Pull-Merge-Upsert excludes sample seeds (0 sample uploads) & resolves conflicts by newest timestamp', async () => {
    const {
        isSampleKeywordSession,
        isSampleSellerProject,
        isSampleShopSnapshot,
        isSampleHistorySnapshot,
        mergeByUpdatedAt,
        mergeHistoryByCapturedAt,
        pullAndMergeCloudWorkspace
    } = transpileTsModule('web/src/lib/cloud-sync.ts');

    assert.equal(isSampleKeywordSession({ id: 's1', source: 'sample' }), true);
    assert.equal(isSampleKeywordSession({ id: 's1', source: 'extension' }), false);
    assert.equal(isSampleSellerProject({ id: 'p1', source: 'sample' }), true);
    assert.equal(isSampleShopSnapshot({ id: 'sh1', source: 'sample' }), true);
    assert.equal(isSampleHistorySnapshot({ snapshotId: 'kw_sample_0_14' }), true);
    assert.equal(isSampleHistorySnapshot({ snapshotId: 'sh_sample_1_7' }), true);
    assert.equal(isSampleHistorySnapshot({ snapshotId: 'kw_shopee_hijab_1700000' }), false);

    // 1. Sample-only local state -> ZERO uploads to Supabase
    const recordedUpserts = [];
    const mockEmptyCloudSupabase = {
        from(table) {
            return {
                select() {
                    const chain = {
                        eq() { return chain; },
                        order() { return chain; },
                        async limit() { return { data: [], error: null }; }
                    };
                    return chain;
                },
                async upsert(rows) {
                    recordedUpserts.push({ table, rows });
                    return { error: null };
                }
            };
        }
    };

    const sampleOnlyRes = await pullAndMergeCloudWorkspace(mockEmptyCloudSupabase, 'user-123', {
        sessions: [{ id: 'shopee::hijab voal', keyword: 'hijab voal', marketplace: 'shopee', url: '', updatedAt: '2026-12-09T01:00:00Z', items: [], excludedIds: [], source: 'sample' }],
        projects: [{ id: 'proj_sample_1', name: 'Sample Project', createdAt: '2026-12-09T01:00:00Z', updatedAt: '2026-12-09T01:00:00Z', products: [], source: 'sample' }],
        shops: [{ id: 'shopee::sample-shop', marketplace: 'shopee', shopSlug: 'sample-shop', shopName: 'Sample', shopUrl: '', totalActiveProducts: 1, estMonthlySold: 1, estMonthlyRevenueIdr: 1000, priceDistribution: [], categoryDistribution: [], topProducts: [], lowStarComplaints: [], updatedAt: '2026-12-09T01:00:00Z', source: 'sample' }],
        keywordHistory: { 'shopee::hijab voal': [{ snapshotId: 'kw_sample_0_7', keywordKey: 'shopee::hijab voal', keyword: 'hijab voal', marketplace: 'shopee', capturedAt: '2026-12-02T01:00:00Z', totalProducts: 1, medianPrice: 1000, avgPrice: 1000, estMonthlySold: 1, estMonthlyRevenueIdr: 1000, officialSharePct: 0, topItems: [] }] },
        shopHistory: { 'shopee::sample-shop': [{ snapshotId: 'sh_sample_0_7', shopKey: 'shopee::sample-shop', marketplace: 'shopee', shopSlug: 'sample-shop', shopName: 'Sample', capturedAt: '2026-12-02T01:00:00Z', totalActiveProducts: 1, estMonthlySold: 1, estMonthlyRevenueIdr: 1000, avgPrice: 1000, topItems: [] }] }
    });

    assert.equal(sampleOnlyRes.ok, true);
    assert.equal(recordedUpserts.length, 0, 'Zero upsert calls allowed when local workspace only contains sample seeds');
    assert.deepEqual(sampleOnlyRes.uploadedCounts, { sessions: 0, projects: 0, shops: 0, keywordHistory: 0, shopHistory: 0 });

    // 2. Timestamp conflict merge: local newer wins & uploads; cloud newer wins & does not re-upload
    const mockPopulatedCloud = {
        from(table) {
            const rowsByTable = {
                keyword_sessions: [{
                    session_key: 'shopee::rak',
                    keyword: 'rak',
                    marketplace: 'shopee',
                    source_url: 'https://shopee.co.id/search?keyword=rak',
                    opportunity_score: 78,
                    summary_json: { categoryLabel: 'Peluang Bagus' },
                    items_json: [],
                    excluded_ids: [],
                    ai_strategy_json: null,
                    updated_at: '2026-12-09T05:00:00.000Z'
                }],
                seller_projects: [{
                    project_id: 'proj_real_1',
                    name: 'Folder Lama di Cloud',
                    products_json: [],
                    created_at: '2026-12-01T00:00:00.000Z',
                    updated_at: '2026-12-02T00:00:00.000Z'
                }],
                shop_research_snapshots: [],
                market_history_snapshots: []
            };
            return {
                select() {
                    const chain = {
                        eq() { return chain; },
                        order() { return chain; },
                        async limit() { return { data: rowsByTable[table] || [], error: null }; }
                    };
                    return chain;
                },
                async upsert(rows) {
                    recordedUpserts.push({ table, rows });
                    return { error: null };
                }
            };
        }
    };

    const mergeRes = await pullAndMergeCloudWorkspace(mockPopulatedCloud, 'user-123', {
        sessions: [{ id: 'shopee::rak', keyword: 'rak', marketplace: 'shopee', url: '', updatedAt: '2026-12-08T01:00:00.000Z', items: [], excludedIds: [], source: 'extension' }],
        projects: [{ id: 'proj_real_1', name: 'Folder Baru Lokal', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-09T08:00:00.000Z', products: [], source: 'local' }],
        shops: [],
        keywordHistory: {},
        shopHistory: {}
    });

    assert.equal(mergeRes.ok, true);
    assert.equal(mergeRes.projects[0].name, 'Folder Baru Lokal');
    assert.equal(mergeRes.sessions[0].opportunityScore.score, 78);
    assert.equal(mergeRes.uploadedCounts.projects, 1);
    assert.equal(mergeRes.uploadedCounts.sessions, 0);

    const histMerge = mergeHistoryByCapturedAt(
        {
            'shopee::rak': [
                { snapshotId: 'kw_sample_ignore', capturedAt: '2026-12-09T00:00:00Z' },
                { snapshotId: 'kw_real_2', capturedAt: '2026-12-09T01:00:00Z' }
            ]
        },
        {
            'shopee::rak': [
                { snapshotId: 'kw_real_1', capturedAt: '2026-12-08T01:00:00Z' }
            ]
        }
    );
    assert.equal(histMerge.merged['shopee::rak'].length, 2);
    assert.equal(histMerge.toUpload.length, 1);
    assert.equal(histMerge.toUpload[0].snapshot.snapshotId, 'kw_real_2');
});

test('v1.7.0 T11.3: Service Worker saveSupabaseSession & clearSupabaseSession manage chrome.storage.local cleanly', async () => {
    const store = {};
    let clearedAlarm = false;
    global.chrome = {
        storage: {
            local: {
                async get(k) { return { [k]: store[k] }; },
                async set(v) { Object.assign(store, v); },
                async remove(keys) { (Array.isArray(keys) ? keys : [keys]).forEach((k) => delete store[k]); }
            }
        },
        alarms: {
            create() {},
            async clear() { clearedAlarm = true; }
        }
    };

    const sw = require('../extension/background/service-worker.js');
    await sw.saveSupabaseSession({ accessToken: 'tok-abc', userEmail: 'seller@example.com' });
    assert.equal(store.supabaseSession.accessToken, 'tok-abc');

    const ok = await sw.clearSupabaseSession();
    assert.equal(ok, true);
    assert.equal(store.supabaseSession, undefined);
    assert.equal(clearedAlarm, true);
});

test('v1.7.0 Security & Governance Invariants: 14 SPEC headings, DESIGN.md /login, AppShell auth badges & NFR-11 secrets', () => {
    const spec = fs.readFileSync(path.join(ROOT, 'SPEC.md'), 'utf8');
    const h2Count = (spec.match(/^## /gm) || []).length;
    assert.equal(h2Count, 14, `SPEC.md must preserve exactly 14 ## headings, got ${h2Count}`);

    const callbackSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/auth/callback/route.ts'), 'utf8');
    const loginSrc = fs.readFileSync(path.join(ROOT, 'web/src/app/login/page.tsx'), 'utf8');
    const shellSrc = fs.readFileSync(path.join(ROOT, 'web/src/components/AppShell.tsx'), 'utf8');
    const bridgeSrc = fs.readFileSync(path.join(ROOT, 'web/src/lib/extension-bridge.ts'), 'utf8');
    const syncSrc = fs.readFileSync(path.join(ROOT, 'web/src/lib/cloud-sync.ts'), 'utf8');

    assert.ok(callbackSrc.includes('sanitizeAuthNextPath'));
    assert.ok(callbackSrc.includes(".from('users')"));

    assert.ok(loginSrc.includes('ledger-card'));
    assert.ok(loginSrc.includes('Masuk dengan Google'));
    assert.ok(loginSrc.includes('Lanjutkan dalam Mode Tamu'));
    assert.ok(loginSrc.includes('clearExtensionAuthSession'));
    assert.equal(/bg-brutal-yellow|border-2 border-black/.test(loginSrc), false, 'login page must follow DESIGN.md, not Neo-Brutalism');
    assert.equal(/\u2014/.test(loginSrc), false, 'Zero em-dash in login page');

    assert.ok(shellSrc.includes('Mode Tamu (Lokal)'));
    assert.ok(shellSrc.includes('Masuk Google'));
    assert.ok(shellSrc.includes('Cloud Tersinkron'));
    assert.ok(shellSrc.includes('Keluar'));
    assert.ok(bridgeSrc.includes('CLEAR_AUTH_SESSION'));

    const clientFiles = [loginSrc, shellSrc, bridgeSrc, syncSrc];
    for (const src of clientFiles) {
        assert.equal(/SUPABASE_SERVICE_ROLE_KEY|GEMINI_API_KEY|GROQ_API_KEY|EXA_API_KEY|AIza|gsk_/.test(src), false, 'Zero server secrets allowed in client code (NFR-11)');
        assert.equal(/\b(seamless|powerful|ultimate|god-level|overpower)\b/i.test(src), false, 'Zero promo buzzwords allowed (AGENTS.md)');
    }
});
