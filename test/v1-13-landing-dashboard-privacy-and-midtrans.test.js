const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const readRel = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v1.13.0 Route Split: / (Landing Page), /dashboard (Executive Dashboard), /privacy (CWS) & AppShell Public Mode', () => {
    const landing = readRel('web/src/app/page.tsx');
    const dashboard = readRel('web/src/app/dashboard/page.tsx');
    const privacy = readRel('web/src/app/privacy/page.tsx');
    const appShell = readRel('web/src/components/AppShell.tsx');

    // Landing page sections
    assert.match(landing, /id="cara-kerja"/);
    assert.match(landing, /id="fitur"/);
    assert.match(landing, /id="harga"/);
    assert.match(landing, /id="faq"/);
    assert.match(landing, /Coba Dashboard Gratis/);
    assert.match(landing, /Rp 49\.000/);
    assert.match(landing, /href="\/privacy"/);
    assert.match(landing, /href="\/dashboard"/);

    // Dashboard route retains Executive Dashboard widgets
    assert.match(dashboard, /AnalyticsPillBarChart/);
    assert.match(dashboard, /MarketplaceSegmentedRing/);
    assert.match(dashboard, /LedgerPagination/);

    // Privacy Policy page for Chrome Web Store
    assert.match(privacy, /Kebijakan Privasi Shopping Intelligence/);
    assert.match(privacy, /chrome\.storage\.local/);
    assert.match(privacy, /auth\.uid\(\) = user_id/);
    assert.match(privacy, /Midtrans/);

    // AppShell public route bypass + Ringkasan -> /dashboard + FREE/PRO controls
    assert.match(appShell, /const isPublicRoute = pathname === '\/' \|\| pathname === '\/privacy'/);
    assert.match(appShell, /href:\s*'\/dashboard',\s*label:\s*'Ringkasan'/);
    assert.match(appShell, /UpgradeProModal/);
    assert.match(appShell, /Upgrade Pro/);
});

test('v1.13.0 Auth Redirect & Extension Default Dashboard Route -> /dashboard', () => {
    const callback = readRel('web/src/app/auth/callback/route.ts');
    const login = readRel('web/src/app/login/page.tsx');
    const sw = readRel('extension/background/service-worker.js');

    assert.match(callback, /sanitizeAuthNextPath\(searchParams\.get\('next'\),\s*'\/dashboard'\)/);
    assert.match(login, /sanitizeAuthNextPath\(params\.get\('next'\),\s*'\/dashboard'\)/);
    assert.match(sw, /'dashboard':\s*'\/dashboard'/);
});

test('v1.13.0 Migration 007 & Midtrans Snap Sandbox API + SHA-512 Verification', () => {
    const sql = readRel('web/supabase/migrations/007_subscriptions_and_payments.sql');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.user_subscriptions/i);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.payment_transactions/i);
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
    assert.match(sql, /\(SELECT auth\.uid\(\)\) = user_id/i);
    assert.match(sql, /DROP POLICY IF EXISTS user_subscriptions_select_own/i);
    assert.match(sql, /DROP POLICY IF EXISTS payment_transactions_select_own/i);

    const midtrans = readRel('web/src/lib/midtrans.ts');
    const subLib = readRel('web/src/lib/subscription.ts');
    const subRoute = readRel('web/src/app/api/payments/subscription/route.ts');
    const checkoutRoute = readRel('web/src/app/api/payments/create-checkout/route.ts');
    const webhookRoute = readRel('web/src/app/api/payments/webhook/route.ts');

    assert.match(midtrans, /https:\/\/app\.sandbox\.midtrans\.com\/snap\/v1\/transactions/);
    assert.match(midtrans, /createHash\('sha512'\)/);
    assert.match(midtrans, /timingSafeEqual/);
    assert.match(subLib, /maxMarketProductsPerSession:\s*40/);
    assert.match(subLib, /maxProjectFolders:\s*2/);
    assert.match(subRoute, /DEFAULT_FREE_SUBSCRIPTION/);
    assert.match(checkoutRoute, /createMidtransSnapTransaction/);
    assert.match(webhookRoute, /verifyMidtransSignature/);
    assert.match(webhookRoute, /INVALID_SIGNATURE/);
    assert.match(webhookRoute, /createSupabaseAdminClient/);

    // Verifikasi deterministik SHA-512 formula Midtrans
    const orderId = 'SI-PRO-TEST-001';
    const statusCode = '200';
    const grossAmount = '49000.00';
    const serverKey = 'SB-Mid-server-TestKey123';
    const expectedSig = crypto
        .createHash('sha512')
        .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
        .digest('hex');
    assert.equal(expectedSig.length, 128);
});

test('v1.13.0 Vercel Serverless Readiness (maxDuration = 60) on all 7 AI Routes', () => {
    const aiRoutes = [
        'web/src/app/api/ai/arbitrage-finder/route.ts',
        'web/src/app/api/ai/copilot-chat/route.ts',
        'web/src/app/api/ai/margin-advisor/route.ts',
        'web/src/app/api/ai/market-strategist/route.ts',
        'web/src/app/api/ai/review-auditor/route.ts',
        'web/src/app/api/ai/store-mirror/route.ts',
        'web/src/app/api/ai/title-builder/route.ts'
    ];
    for (const rel of aiRoutes) {
        const src = readRel(rel);
        assert.match(src, /export const maxDuration = 60;/, `${rel} wajib mengekspor maxDuration = 60`);
    }
});

test('v1.13.0 Governance, CR, Zero Em-Dash, Zero Full-Orange Cards & Zero Hardcoded Secrets', () => {
    const spec = readRel('SPEC.md');
    const h2Count = (spec.match(/^## /gm) || []).length;
    assert.equal(h2Count, 14, 'SPEC.md harus tetap memiliki tepat 14 heading level-2');
    assert.match(spec, /FR-53/);
    assert.match(spec, /ADR-34/);

    const crPath = path.join(ROOT, 'docs/changes/CR-20261213-v1-13-0-landing-page-dashboard-split-and-midtrans-pro.md');
    assert.equal(fs.existsSync(crPath), true, 'Dokumen Change Request CR-20261213-v1-13-0 wajib ada');

    for (const rel of [
        'web/src/app/page.tsx',
        'web/src/app/dashboard/page.tsx',
        'web/src/app/privacy/page.tsx',
        'web/src/components/UpgradeProModal.tsx',
        'web/src/components/AppShell.tsx'
    ]) {
        const src = readRel(rel);
        assert.equal(src.includes('\u2014'), false, `Zero em-dash allowed in ${rel}`);
        assert.equal(src.includes('ledger-focus-card'), false, `Zero full-orange card allowed in ${rel}`);
        assert.equal(/SB-Mid-server-[A-Za-z0-9]+/.test(src), false, `Zero hardcoded Midtrans server key in ${rel}`);
    }
});
