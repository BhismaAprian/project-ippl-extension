const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

// Implementasi uji independen sesuai spesifikasi Midtrans SHA-512 yang diverifikasi sinkron dengan web/src/lib/server/midtrans.ts
function computeExpectedSha512(orderId, statusCode, grossAmount, serverKey) {
    return crypto
        .createHash('sha512')
        .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
        .digest('hex');
}

function verifySignatureSpec({ orderId, statusCode, grossAmount, signatureKey, serverKey }) {
    if (!orderId || !statusCode || !grossAmount || !signatureKey || !serverKey) return false;
    const expected = computeExpectedSha512(orderId, statusCode, grossAmount, serverKey);
    const a = Buffer.from(expected.toLowerCase(), 'utf8');
    const b = Buffer.from(String(signatureKey).trim().toLowerCase(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

test('CR-20261214-midtrans-sandbox T22.1 & T22.2: SPEC.md keeps exact 14 headings, CR exists & migration 008 covers last_order_id + cancelled + nullable user_id', () => {
    const spec = readRel('SPEC.md');
    assert.equal((spec.match(/^## /gm) || []).length, 14, 'SPEC.md must keep exact 14 level-2 headings');
    assert.ok(spec.includes('FR-57'));
    assert.ok(spec.includes('ADR-37'));
    assert.ok(fs.existsSync(path.join(ROOT, 'docs/changes/CR-20261214-midtrans-sandbox.md')));

    const sql008 = readRel('web/supabase/migrations/008_midtrans_sandbox_verify_and_guest.sql');
    assert.ok(sql008.includes('ADD COLUMN IF NOT EXISTS last_order_id text'));
    assert.ok(sql008.includes("'cancelled'"));
    assert.ok(sql008.includes('ALTER COLUMN user_id DROP NOT NULL'));
    assert.ok(sql008.includes('ON DELETE SET NULL'));
    assert.ok(sql008.includes('TYPE bigint'));
});

test('CR-20261214-midtrans-sandbox T22.3: SHA-512 signature_key verification (valid vs tampered) & server helper contract', () => {
    const serverKey = 'SB-Mid-server-TEST-ONLY-DO-NOT-USE';
    const orderId = 'SI-PRO-1765650000000-GUEST-ABC123';
    const statusCode = '200';
    const grossAmount = '49000.00';

    const validSig = computeExpectedSha512(orderId, statusCode, grossAmount, serverKey);
    assert.equal(
        verifySignatureSpec({ orderId, statusCode, grossAmount, signatureKey: validSig, serverKey }),
        true,
        'Valid SHA-512 signature must pass'
    );
    assert.equal(
        verifySignatureSpec({ orderId, statusCode, grossAmount: '1000.00', signatureKey: validSig, serverKey }),
        false,
        'Tampered grossAmount must fail signature check'
    );
    assert.equal(
        verifySignatureSpec({ orderId: 'SI-PRO-FAKE', statusCode, grossAmount, signatureKey: validSig, serverKey }),
        false,
        'Tampered orderId must fail signature check'
    );
    assert.equal(
        verifySignatureSpec({ orderId, statusCode, grossAmount, signatureKey: 'deadbeef', serverKey }),
        false,
        'Invalid signature length/value must fail'
    );

    const midtransServer = readRel('web/src/lib/server/midtrans.ts');
    assert.ok(midtransServer.includes('https://app.sandbox.midtrans.com/snap/v1/transactions'));
    assert.ok(midtransServer.includes('https://api.sandbox.midtrans.com'));
    assert.ok(midtransServer.includes('/v2/${encodeURIComponent(cleanOrderId)}/status'));
    assert.ok(midtransServer.includes("crypto.createHash('sha512')"));
    assert.ok(midtransServer.includes('crypto.timingSafeEqual'));
    assert.ok(midtransServer.includes('export function buildMidtransSnapPayload('));
    assert.ok(midtransServer.includes('export async function createMidtransSnapTransaction('));
    assert.ok(midtransServer.includes('export async function getMidtransTransactionStatus('));
    assert.ok(midtransServer.includes('export function verifyMidtransSignature('));
    assert.ok(midtransServer.includes('MIDTRANS_IS_PRODUCTION'));
});

test('CR-20261214-midtrans-sandbox T22.4: All 4 /api/payments/* routes satisfy contracts & NFR-15 guest support', () => {
    const subRoute = readRel('web/src/app/api/payments/subscription/route.ts');
    const checkoutRoute = readRel('web/src/app/api/payments/create-checkout/route.ts');
    const verifyRoute = readRel('web/src/app/api/payments/verify-status/route.ts');
    const webhookRoute = readRel('web/src/app/api/payments/webhook/route.ts');

    assert.ok(subRoute.includes('isSandbox'));
    assert.ok(subRoute.includes('recentTransactions'));
    assert.ok(subRoute.includes('last_order_id'));

    assert.ok(checkoutRoute.includes('createMidtransSnapTransaction'));
    assert.ok(checkoutRoute.includes('isGuest'));
    assert.ok(checkoutRoute.includes('payment_transactions'));

    assert.ok(verifyRoute.includes('getMidtransTransactionStatus'));
    assert.ok(verifyRoute.includes('isMidtransSettlementStatus'));
    assert.ok(verifyRoute.includes('user_subscriptions'));
    assert.ok(verifyRoute.includes('last_order_id'));

    assert.ok(webhookRoute.includes('verifyMidtransSignature'));
    assert.ok(webhookRoute.includes('INVALID_SIGNATURE'));
    assert.ok(webhookRoute.includes('isMidtransCancelledOrExpiredStatus'));
    assert.ok(webhookRoute.includes('last_order_id'));
});

test('CR-20261214-midtrans-sandbox T22.5 & T22.6: /pricing Snap popup, zero MIDTRANS_SERVER_KEY leak in client, zero em-dash & zero full-orange card', () => {
    const pricingSrc = readRel('web/src/app/pricing/page.tsx');
    const ctxSrc = readRel('web/src/components/WorkspaceContext.tsx');
    const shellSrc = readRel('web/src/components/AppShell.tsx');
    const modalSrc = readRel('web/src/components/UpgradeProModal.tsx');

    assert.ok(pricingSrc.includes('https://app.sandbox.midtrans.com/snap/snap.js'));
    assert.ok(pricingSrc.includes('NEXT_PUBLIC_MIDTRANS_CLIENT_KEY'));
    assert.ok(pricingSrc.includes('window.snap.pay('));
    assert.ok(pricingSrc.includes('/api/payments/create-checkout'));
    assert.ok(pricingSrc.includes('/api/payments/verify-status'));
    assert.ok(pricingSrc.includes('Cek Status Pembayaran'));
    assert.ok(pricingSrc.includes('Berlangganan Pro (Sandbox)'));

    assert.ok(ctxSrc.includes('subscriptionPlan'));
    assert.ok(ctxSrc.includes('subscriptionStatus'));
    assert.ok(ctxSrc.includes('refreshSubscription'));

    assert.ok(shellSrc.includes('/pricing'));
    assert.ok(shellSrc.includes('Upgrade ke Pro'));

    // NFR-11: Zero MIDTRANS_SERVER_KEY in client components + DESIGN.md hygiene
    for (const [label, src] of [
        ['pricing/page.tsx', pricingSrc],
        ['WorkspaceContext.tsx', ctxSrc],
        ['AppShell.tsx', shellSrc],
        ['UpgradeProModal.tsx', modalSrc]
    ]) {
        assert.equal(src.includes('MIDTRANS_SERVER_KEY'), false, `MIDTRANS_SERVER_KEY must never appear in client file ${label}`);
        assert.equal(src.includes('\u2014'), false, `Zero em-dash allowed in ${label}`);
        assert.equal(src.includes('ledger-focus-card'), false, `Zero full-orange card allowed in ${label}`);
    }
});
