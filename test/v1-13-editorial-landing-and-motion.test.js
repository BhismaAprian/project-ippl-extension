const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const readRel = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v1.13.0 Tactile Motion System: EditorialReveal, AnimatedMetricNumber, AnimatedOpportunityArc & Reduced Motion', () => {
    const motion = readRel('web/src/components/EditorialMotion.tsx');
    const pkg = JSON.parse(readRel('web/package.json'));

    assert.match(motion, /export function EditorialReveal/);
    assert.match(motion, /export function AnimatedMetricNumber/);
    assert.match(motion, /export function AnimatedOpportunityArc/);
    assert.match(motion, /IntersectionObserver/);
    assert.match(motion, /requestAnimationFrame/);
    assert.match(motion, /strokeDashoffset/);
    assert.match(motion, /prefers-reduced-motion: reduce/);
    assert.match(motion, /tabular-nums/);

    // Zero external heavy animation packages (offline-safe)
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    assert.equal(Boolean(deps['framer-motion']), false, 'Zero external framer-motion bloat');
    assert.equal(Boolean(deps.gsap), false, 'Zero external gsap bloat');
});

test('v1.13.0 HeroInteractiveSandbox: Mode Penjual/Pembeli switcher, 3 real scenarios & 4 official marketplace colors', () => {
    const sandbox = readRel('web/src/components/HeroInteractiveSandbox.tsx');

    assert.match(sandbox, /Mode Penjual/);
    assert.match(sandbox, /Mode Pembeli/);
    assert.match(sandbox, /Tas Selempang Anti Air/);
    assert.match(sandbox, /Kursi Kerja Ergonomis/);
    assert.match(sandbox, /Earbuds TWS/);
    assert.match(sandbox, /AnimatedOpportunityArc/);
    assert.match(sandbox, /AnimatedMetricNumber/);
    assert.match(sandbox, /#EE4D2D/);
    assert.match(sandbox, /#00AA5B/);
    assert.match(sandbox, /#0F146D/);
    assert.match(sandbox, /#0086CA/);
});

test('v1.13.0 Asymmetric Editorial Landing Page (/): 7:5 Hero, 4:8 Interactive 3 Steps, 7:5 Features & Paket Preview', () => {
    const page = readRel('web/src/app/page.tsx');

    assert.match(page, /id="simulasi"/);
    assert.match(page, /id="cara-kerja"/);
    assert.match(page, /id="fitur"/);
    assert.match(page, /id="paket"/);
    assert.match(page, /id="faq"/);
    assert.match(page, /HeroInteractiveSandbox/);
    assert.match(page, /lg:col-span-7/);
    assert.match(page, /lg:col-span-5/);
    assert.match(page, /lg:col-span-4/);
    assert.match(page, /lg:col-span-8/);
    assert.match(page, /Pahami Pasar Sebelum Jualan/);
    assert.match(page, /Segera Hadir \/ Sandbox/);
    assert.match(page, /href="\/privacy"/);
    assert.match(page, /href="\/dashboard"/);
});

test('v1.13.0 Upgraded Executive Dashboard (/dashboard): Quick Strip, Collapsible Guide & Animated KPI Cards', () => {
    const dash = readRel('web/src/app/dashboard/page.tsx');

    assert.match(dash, /Buka Riset Pasar/);
    assert.match(dash, /Bedah Toko Pesaing/);
    assert.match(dash, /Hitung HPP &amp; Margin/);
    assert.match(dash, /Alur Riset 3 Langkah/);
    assert.match(dash, /EditorialReveal/);
    assert.match(dash, /AnimatedMetricNumber/);
    assert.match(dash, /border-l-\[3px\] border-l-\[#D44318\]/);
    assert.match(dash, /Estimasi Ukuran Pasar/);
    assert.match(dash, /Total Sesi Riset/);
    assert.match(dash, /Folder Riset Produk/);
    assert.match(dash, /Snapshot Toko/);
});

test('v1.13.0 Anti-AI-Slop & Governance Invariants (CR, 14 SPEC Headings, 0 Em-Dash, 0 Full-Orange, 0 Buzzwords)', () => {
    const crFile = path.join(ROOT, 'docs/changes/CR-20261213-v1-13-0-editorial-landing-page-and-dashboard-craft.md');
    assert.equal(fs.existsSync(crFile), true, 'CR-20261213-v1-13-0-editorial-landing-page-and-dashboard-craft.md wajib ada');

    const spec = readRel('SPEC.md');
    assert.equal((spec.match(/^## /gm) || []).length, 14, 'SPEC.md harus tetap memiliki tepat 14 heading ## ');

    for (const rel of [
        'web/src/components/EditorialMotion.tsx',
        'web/src/components/HeroInteractiveSandbox.tsx',
        'web/src/app/page.tsx',
        'web/src/app/dashboard/page.tsx',
        'web/src/app/privacy/page.tsx'
    ]) {
        const src = readRel(rel);
        assert.equal(src.includes('\u2014'), false, `Zero em-dash allowed in ${rel}`);
        assert.equal(src.includes('ledger-focus-card'), false, `Zero full-orange card allowed in ${rel}`);
        assert.equal(/\b(seamless|revolutionary|cutting edge|next generation|effortless|god-level)\b/i.test(src), false, `Zero banned AI buzzwords in ${rel}`);
    }
});
