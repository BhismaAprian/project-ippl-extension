const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('v1.12.0 Antislop: DESIGN.md declares dials & R-31 decisions, logo.jpeg exists, zero colored left-stripe', () => {
    assert.equal(fs.existsSync(path.join(ROOT, 'web/public/logo.jpeg')), true, 'web/public/logo.jpeg must exist');

    const design = readRel('DESIGN.md');
    assert.ok(design.includes('ENERGY 2 / RHYTHM 3 / MOTION 1'));
    assert.ok(design.includes('Decision Ledger'));
    assert.ok(design.includes('DM Sans'));

    const globals = readRel('web/src/app/globals.css');
    assert.equal(globals.includes('border-left: 3px solid #D44318'), false, 'Colored left-stripe must be removed');
    assert.ok(globals.includes('.carbon-focus-card'));
    assert.ok(globals.includes('#F3F3F1'));
});

test('v1.12.0 Antislop Top Pill Navigation: No left sidebar, logo.jpeg sized + fetchPriority, keyboard + mobile sheet', () => {
    const shell = readRel('web/src/components/AppShell.tsx');
    assert.equal(shell.includes('<aside'), false, 'AppShell must remove desktop <aside> sidebar');
    assert.ok(shell.includes('src="/logo.jpeg"'));
    assert.ok(shell.includes('width={28}') && shell.includes('height={28}'));
    assert.ok(shell.includes('fetchPriority="high"'));
    assert.ok(shell.includes('aria-expanded={moreOpen}'));
    assert.ok(shell.includes('aria-expanded={accountOpen}'));
    assert.ok(shell.includes('aria-expanded={mobileOpen}'));
    assert.ok(shell.includes('/tren-historis'));
});

test('v1.12.0 Sculpted Widgets & Compact Overhauls on Dashboard, Riset Toko & Riset Produk', () => {
    const charts = readRel('web/src/components/BentoCharts.tsx');
    assert.ok(charts.includes('export function AnalyticsPillBarChart'));
    assert.ok(charts.includes('export function MarketplaceSegmentedRing'));
    assert.ok(charts.includes('export function SegmentedCapsuleMeter'));

    const home = readRel('web/src/app/dashboard/page.tsx');
    assert.ok(home.includes('AnalyticsPillBarChart'));
    assert.ok(home.includes('MarketplaceSegmentedRing'));
    assert.ok(home.includes('SegmentedCapsuleMeter'));
    assert.ok(home.includes('carbon-focus-card'));
    assert.equal(home.includes('Panduan Alur Kerja Cepat'), false, 'Generic 3-step template strip must be removed');

    const shopPage = readRel('web/src/app/riset-toko/page.tsx');
    assert.ok(shopPage.includes('AnalyticsPillBarChart'));
    assert.ok(shopPage.includes('carbon-focus-card'));
    assert.ok(shopPage.includes('OOS Sniper'));

    const prodPage = readRel('web/src/app/riset-produk/page.tsx');
    assert.ok(prodPage.includes('xl:grid-cols-2'), 'Riset Produk must use 2-col compact card grid');
    assert.ok(prodPage.includes('Detail & HPP'), 'Riset Produk must keep HPP/detail in collapsible drawer');
    assert.ok(prodPage.includes('SegmentedCapsuleMeter'));

    for (const rel of [
        'web/src/components/AppShell.tsx',
        'web/src/components/BentoCharts.tsx',
        'web/src/app/page.tsx',
        'web/src/app/dashboard/page.tsx',
        'web/src/app/privacy/page.tsx',
        'web/src/app/riset-toko/page.tsx',
        'web/src/app/riset-produk/page.tsx'
    ]) {
        const src = readRel(rel);
        assert.equal(src.includes('\u2014'), false, `Zero em-dash allowed in ${rel}`);
        assert.equal(/\b(seamless|revolutionary|cutting edge|next generation|effortless|god-level)\b/i.test(src), false, `Zero AI buzzwords in ${rel}`);
    }
});
