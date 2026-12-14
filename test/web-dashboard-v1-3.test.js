'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const sw = require('../extension/background/service-worker.js');

function createMockStorage(initial = {}) {
    const store = { ...initial };
    return {
        get: async (keys) => {
            const out = {};
            (Array.isArray(keys) ? keys : [keys]).forEach((k) => {
                if (k in store) out[k] = store[k];
            });
            return out;
        },
        set: async (obj) => { Object.assign(store, obj); }
    };
}

test('v1.3.0 T7.2: Service Worker bridge (openDashboardWithSession, getKeywordSessionsForWeb, getLatestPdpAuditForWeb)', async () => {
    const openedUrls = [];
    const mockTabs = {
        create: async ({ url }) => {
            openedUrls.push(url);
            return { id: 901, url };
        }
    };

    const nav = await sw.openDashboardWithSession(
        { target: 'market-research', sessionId: 'shopee::hijab voal' },
        { tabs: mockTabs, runtimeId: 'exttestid123456' }
    );
    assert.equal(nav.ok, true);
    assert.equal(nav.tabId, 901);
    assert.ok(openedUrls[0].startsWith('https://shopping-intelligence-pi.vercel.app/seller/market-research?'));
    assert.ok(openedUrls[0].includes('source=extension'));
    assert.ok(openedUrls[0].includes('extId=exttestid123456'));
    assert.ok(openedUrls[0].includes('session=shopee%3A%3Ahijab+voal') || openedUrls[0].includes('session=shopee%3A%3Ahijab%20voal'));

    const storage = createMockStorage({
        si_keyword_research_v1: {
            'shopee::hijab voal': {
                id: 'shopee::hijab voal',
                keyword: 'hijab voal',
                marketplace: 'shopee',
                updatedAt: '2026-12-07T02:00:00.000Z',
                excludedIds: ['https://shopee.co.id/x-i.1.2'],
                items: [
                    { url: 'https://shopee.co.id/x-i.1.1', title: 'Hijab A', price: 35000, soldCount: 200 },
                    { url: 'https://shopee.co.id/x-i.1.2', title: 'Hijab B', price: 50000, soldCount: 50 }
                ]
            }
        },
        si_seller_keyword_research_v1: {
            'shopee::hijab voal': {
                id: 'shopee::hijab voal',
                keyword: 'hijab voal',
                marketplace: 'shopee',
                updatedAt: '2026-12-07T03:00:00.000Z',
                opportunityScore: { score: 78, categoryLabel: 'Peluang Besar' },
                items: [
                    { url: 'https://shopee.co.id/x-i.1.1', title: 'Hijab A', price: 35000, soldCount: 200 },
                    { url: 'https://shopee.co.id/x-i.1.2', title: 'Hijab B', price: 50000, soldCount: 50 }
                ]
            }
        },
        si_latest_pdp_audit_v1: {
            marketplace: 'shopee',
            product: { title: 'Kasur Busa 160x200', price: 1200000, url: 'https://shopee.co.id/k-i.1.9' },
            deal: { verdict: 'BUY', dealScore: 86 },
            updatedAt: '2026-12-07T03:10:00.000Z'
        }
    });

    const sessionsRes = await sw.getKeywordSessionsForWeb({ sessionId: 'shopee::hijab voal' }, { storage });
    assert.equal(sessionsRes.success, true);
    assert.equal(sessionsRes.sessions.length, 1);
    assert.equal(sessionsRes.latest.opportunityScore.score, 78);
    assert.deepEqual(sessionsRes.latest.excludedIds, ['https://shopee.co.id/x-i.1.2']);

    const pdpRes = await sw.getLatestPdpAuditForWeb({ storage });
    assert.equal(pdpRes.success, true);
    assert.equal(pdpRes.audit.deal.verdict, 'BUY');
});

test('v1.3.0 T7.3: Migrasi Supabase 002_seller_keyword_sessions.sql wajib memiliki RLS auth.uid() = user_id', () => {
    const sqlPath = path.join(ROOT, 'web/supabase/migrations/002_seller_keyword_sessions.sql');
    assert.ok(fs.existsSync(sqlPath), 'File migrasi 002_seller_keyword_sessions.sql harus tersedia');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.keyword_sessions'));
    assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
    assert.ok(sql.includes('auth.uid() = user_id'));
});

test('v1.3.0 T7.4 & T7.5: Menu deferred disembunyikan non-destruktif, Guest-first middleware, offline-safe font & 3 rute AI server', () => {
    const navbar = fs.readFileSync(path.join(ROOT, 'web/src/components/Navbar.tsx'), 'utf8');
    const layout = fs.readFileSync(path.join(ROOT, 'web/src/app/layout.tsx'), 'utf8');
    const middleware = fs.readFileSync(path.join(ROOT, 'web/src/lib/supabase/middleware.ts'), 'utf8');
    const envExample = fs.readFileSync(path.join(ROOT, 'web/.env.example'), 'utf8');

    // Menu deferred (/try-on, /gear, /watchlist) tidak boleh tampil di Navbar & Footer
    for (const deferred of ['/try-on', '/gear', '/watchlist']) {
        assert.equal(navbar.includes(deferred), false, `Navbar tidak boleh menampilkan menu deferred ${deferred}`);
        assert.equal(layout.includes(deferred), false, `Footer layout tidak boleh menampilkan menu deferred ${deferred}`);
    }

    // Berkas rute deferred non-watchlist tetap dipertahankan; /watchlist dihapus pada v1.9.0
    assert.ok(fs.existsSync(path.join(ROOT, 'web/src/app/try-on/page.tsx')));
    assert.ok(fs.existsSync(path.join(ROOT, 'web/src/app/gear/page.tsx')));
    assert.equal(fs.existsSync(path.join(ROOT, 'web/src/app/watchlist/page.tsx')), false);

    // 3 modul inti wajib terpasang di Navbar
    assert.ok(navbar.includes('/seller/market-research'));
    assert.ok(navbar.includes('/seller/competitor-lab'));
    assert.ok(navbar.includes('/assistant'));
    assert.ok(navbar.includes('Mode Pembeli') && navbar.includes('Mode Penjual'));

    // Offline-safe Google Fonts via <link> stylesheet
    assert.ok(layout.includes('fonts.googleapis.com/css2?family=Plus+Jakarta+Sans'));
    assert.equal(layout.includes('next/font/google'), false, 'Dilarang memakai next/font/google agar build offline-safe');

    // Middleware tidak boleh memaksa redirect /login untuk Mode Tamu
    assert.equal(middleware.includes("redirect(new URL('/login'"), false, 'Middleware harus mendukung Mode Tamu tanpa redirect paksa /login');

    // Kunci API rahasia tidak boleh memakai prefix NEXT_PUBLIC_ (NFR-11)
    for (const secretName of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'EXA_API_KEY', 'MAGPIE_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) {
        assert.ok(envExample.includes(`${secretName}=`), `.env.example harus mencantumkan placeholder ${secretName}`);
        assert.equal(envExample.includes(`NEXT_PUBLIC_${secretName}`), false, `${secretName} tidak boleh memakai prefix NEXT_PUBLIC_`);
    }

    // 3 rute agen AI + bundler mandiri + sesi cloud tersedia
    for (const rel of [
        'web/src/app/api/ai/market-strategist/route.ts',
        'web/src/app/api/ai/review-auditor/route.ts',
        'web/src/app/api/ai/copilot-chat/route.ts',
        'web/src/app/api/assistant/chat/route.ts',
        'web/src/app/api/bundles/[id]/prepare-cart/route.ts',
        'web/src/app/api/seller/sessions/route.ts'
    ]) {
        assert.ok(fs.existsSync(path.join(ROOT, rel)), `API route ${rel} harus tersedia`);
    }
});

test('v1.3.0 T7.6: Kepatuhan SPEC.md (14 heading ## ), bebas kata promosi terlarang & hygiene ekstensi', () => {
    const spec = fs.readFileSync(path.join(ROOT, 'SPEC.md'), 'utf8');
    const h2Count = (spec.match(/^## /gm) || []).length;
    assert.equal(h2Count, 14, `SPEC.md wajib memiliki tepat 14 heading ## , aktual: ${h2Count}`);

    const filesToScan = [
        'docs/changes/CR-20261207-v1-3-0-lean-dual-persona-web-dashboard.md',
        'web/src/components/Navbar.tsx',
        'web/src/components/CopilotPanel.tsx',
        'web/src/app/page.tsx',
        'web/src/app/seller/market-research/page.tsx',
        'web/src/app/seller/competitor-lab/page.tsx',
        'web/src/app/assistant/page.tsx',
        'web/src/lib/market-analytics.ts'
    ];
    const forbiddenRe = /\b(seamless|powerful|ultimate|god-level|overpower)\b/i;
    for (const rel of filesToScan) {
        const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(forbiddenRe.test(txt), false, `Ditemukan kata promosi terlarang (AGENTS.md §3.8) pada ${rel}`);
    }

    // Hygiene Side Panel & Overlay (0 em-dash & 0 inline event handler)
    for (const rel of ['extension/sidepanel/sidepanel.html', 'extension/sidepanel/sidepanel.js']) {
        const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(txt.includes('\u2014'), false, `Dilarang ada em-dash di ${rel}`);
    }
    for (const rel of ['extension/sidepanel/sidepanel.html', 'extension/content/srp-inpage-overlay.js']) {
        const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(/\son(?:click|input|change|submit)\s*=/i.test(txt), false, `0 inline event handler di ${rel}`);
    }
});
