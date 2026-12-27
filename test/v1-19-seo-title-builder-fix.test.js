const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function loadTitleBuilderModule() {
    const ts = require(path.join(ROOT, 'web/node_modules/typescript'));
    const source = readRel('web/src/lib/title-builder.ts');
    const transpiled = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2020
        }
    });
    const mod = { exports: {} };
    vm.runInNewContext(transpiled.outputText, {
        module: mod,
        exports: mod.exports,
        require
    });
    return mod.exports;
}

test('v1.19 SEO Title Builder: phrase-aware extraction eliminates orphan numbers & broken phrases', () => {
    const tb = loadTitleBuilderModule();

    // Kasus 1: Pasar Hijab Voal
    const hijabTitles = [
        'Hijab Voal Premium Laser Cut 115x115 Anti Letoy',
        'Hijab Voal Motif Ultrafine Segi Empat Kemasan Box',
        'Hijab Segi Empat Voal Polos 110x110 Jahit Tepi',
        'Hijab Voal Syari Jumbo 130x130 Bahan Adem Tidak Nerawang',
        'Hijab Voal Watersplash Anti Air Motif Minimalis 115cm',
        'Kerudung Voal Harian Murah Bahan Katun Ringan',
        'Hijab Voal Signature Print Exclusive Hardbox',
        'Hijab Voal Pastel Series Laser Cut 115x115'
    ];
    const hijabKws = tb.extractCompetitorKeywords(hijabTitles, 24);
    assert.ok(hijabKws.length >= 6, 'Harus mengekstrak minimal 6 kata/frasa');
    assert.equal(hijabKws[0].isPrimary, true);
    assert.match(hijabKws[0].keyword, /^Hijab Voal/i, 'Frasa utama pasar Hijab harus dimulai Hijab Voal');
    const hijabComposed = tb.composeSeoTitle({ keywords: hijabKws });
    assert.ok(hijabComposed.title.length >= 75, `Judul awal Hijab harus berisi (aktual ${hijabComposed.title.length}: ${hijabComposed.title})`);
    assert.ok(!/\bAnti\b(?!\s+(Letoy|Air|Bocor|Slip|Karat|Panas|Gores))/i.test(hijabComposed.title), 'Kata "Anti" tidak boleh terpotong sendirian');

    // Kasus 2: 1 produk Kasur Springbed (sebelumnya menghasilkan "10 160x200 Central Deluxe Garansi Kasur")
    const kasurTitle = 'Kasur Springbed Central Deluxe 160x200 Queen Size Garansi Per 10 Tahun';
    const kasurKws = tb.extractCompetitorKeywords([kasurTitle], 24, kasurTitle);
    assert.equal(kasurKws[0].isPrimary, true);
    assert.match(kasurKws[0].keyword, /^Kasur Springbed/i, 'UTAMA harus "Kasur Springbed", bukan angka "10"');
    assert.ok(!kasurKws.some((k) => k.keyword === '10'), 'Angka yatim "10" dilarang berdiri sendiri');
    assert.ok(kasurKws.some((k) => /10 Tahun/i.test(k.keyword)), 'Spesifikasi "10 Tahun" harus tetap utuh');

    // Kasus 3: 1 produk Kipas Angin (sebelumnya menghasilkan "Angin Kecepatan Kencang Kipas Mini Portable")
    const kipasTitle = 'Kipas Angin Mini Portable USB Rechargeable 3 Kecepatan Angin Kencang';
    const kipasKws = tb.extractCompetitorKeywords([kipasTitle], 24, kipasTitle);
    const kipasComposed = tb.composeSeoTitle({ keywords: kipasKws });
    assert.match(kipasComposed.title, /^Kipas Angin Mini/i, `Judul Kipas harus diawali "Kipas Angin Mini", aktual: ${kipasComposed.title}`);
    assert.ok(kipasComposed.title.includes('USB'), 'Akronim USB harus tetap kapital');
    assert.ok(kipasComposed.title.includes('3 Kecepatan'), 'Spesifikasi "3 Kecepatan" harus tetap utuh');
});

test('v1.19 SEO Title Builder: prefix truly at front, anti-folder contamination & natural fallback', () => {
    const tb = loadTitleBuilderModule();

    // Anti-kontaminasi folder campuran (Hijab + Tumbler)
    const focus = 'Hijab Voal Premium Laser Cut 115x115 Anti Letoy';
    const mixedFolder = [
        focus,
        'Hijab Segi Empat Voal Polos 110x110 Jahit Tepi',
        'Tumbler Vacuum Stainless Steel 600ml Tahan Dingin 12 Jam',
        'Botol Minum Vacuum 1000ml Sedotan Lipat Anti Bocor'
    ];
    const filteredKws = tb.extractCompetitorKeywords(mixedFolder, 24, focus);
    assert.ok(!filteredKws.some((k) => /tumbler|botol|sedotan/i.test(k.keyword)), 'Produk berbeda kategori dalam folder campuran tidak boleh mencemari kata kunci');

    // Kata Awalan wajib tepat di depan, diikuti UTAMA
    const composedWithPrefix = tb.composeSeoTitle({
        keywords: filteredKws,
        prefix: '[Bisa COD]',
        infix: 'Nyaman Seharian',
        suffix: 'Packing Rapi'
    });
    assert.ok(composedWithPrefix.title.startsWith('[Bisa COD] Hijab Voal'), `Kata Awalan harus tepat di depan sebelum UTAMA, aktual: ${composedWithPrefix.title}`);
    assert.ok(composedWithPrefix.title.endsWith('Packing Rapi'), 'Kata Akhiran harus berada di ujung akhir');

    // Fallback deterministik alami menghasilkan 3 variasi terstruktur
    const fb = tb.buildNaturalFallbackTitle({
        productTitle: focus,
        primaryKeyword: 'Hijab Voal',
        selectedKeywords: filteredKws.filter((k) => k.selected).map((k) => k.keyword),
        marketplace: 'shopee'
    });
    assert.equal(fb.variants.length, 3);
    assert.ok(fb.rewrittenTitle.length >= 90, `Fallback title harus memadai, aktual ${fb.rewrittenTitle.length}`);
    assert.equal(fb.rewrittenTitle.includes('\u2014'), false, 'Zero em-dash');
});

test('v1.19 AI Providers, API Route & Modal UX contracts', () => {
    const providers = readRel('web/src/lib/server/ai-providers.ts');
    assert.ok(providers.includes('gemini-3.5-flash-lite'), 'Model utama Gemini aktif harus gemini-3.5-flash-lite');
    assert.ok(providers.includes('gemini-3.8-flash'), 'Fallback Gemini harus menyertakan gemini-3.8-flash');
    assert.equal(providers.includes('gemini-2.0-flash'), false, 'Model Gemini deprecated 404 wajib dihapus');
    assert.ok(providers.includes('llama-3.3-70b-versatile'), 'Fallback Groq wajib model aktif llama-3.3-70b-versatile');
    assert.equal(providers.includes('llama-3.1-70b-versatile'), false, 'Model Groq decommissioned wajib dihapus');

    const route = readRel('web/src/app/api/ai/title-builder/route.ts');
    assert.ok(route.includes('productTitle'));
    assert.ok(route.includes('competitorTitles'));
    assert.ok(route.includes('buildNaturalFallbackTitle'));
    assert.ok(route.includes('usedFallback'));
    assert.ok(route.includes('variants'));

    const modal = readRel('web/src/components/TitleGeneratorModal.tsx');
    assert.ok(modal.includes('Layar HP:'), 'Harus menampilkan pratinjau layar HP 58 karakter');
    assert.ok(modal.includes('Kosongkan (SEO Terbaik)'), 'Harus menyediakan preset modern Kata Awalan');
    assert.ok(modal.includes('Pakai Saran Awalan/Sisipan/Akhiran AI'));
    assert.ok(modal.includes('productTitle: focusProductTitle'));
    assert.equal(modal.includes('\u2014'), false, 'Zero em-dash di TitleGeneratorModal.tsx');
});
