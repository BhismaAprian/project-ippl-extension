const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('v1.21 SRP + Riset Produk: centered modal picker, instant non-blocking open, canonical URL lookup & visible card button', () => {
    const overlay = readRel('extension/content/srp-inpage-overlay.js');

    // 1. Modal mengambang terpusat agar tidak pernah terbuka off-screen di atas grid
    assert.ok(overlay.includes('.si-project-modal-backdrop'), 'Harus memakai backdrop modal fixed terpusat');
    assert.ok(overlay.includes('position: fixed;'), 'Modal picker harus position: fixed');
    assert.ok(overlay.includes('z-index: 2147483647;'), 'Modal picker harus di lapisan paling atas');

    // 2. Non-blocking open dengan timeout & chrome.runtime.lastError guard
    assert.ok(overlay.includes('function sendRuntimeMessageSafe('), 'Harus ada helper sendRuntimeMessageSafe dengan timeout');
    assert.ok(overlay.includes('chrome.runtime?.lastError'), 'Harus memeriksa chrome.runtime.lastError');
    assert.ok(overlay.includes('refreshSellerProjectsList({ localOnly: true })'), 'Klik + Riset Produk harus membuka modal instan dari cache lokal dulu');

    // 3. Pencocokan URL kanonikal (anti-mismatch Shopee/Tokopedia/Lazada/Blibli) & simpan snapshot produk
    assert.ok(overlay.includes('function normalizeComparableUrl('), 'Harus menormalisasi URL kanonikal untuk pencocokan item');
    assert.ok(overlay.includes('function findItemByUrlLoose('), 'Harus mencari item secara toleran (exact + canonical)');
    assert.ok(overlay.includes('pendingSaveProduct: null'), 'Harus menyimpan snapshot pendingSaveProduct');
    assert.ok(overlay.includes('function captureProjectModalDraft()'), 'Harus menjaga input user saat re-render');

    // 4. Tombol + Riset Produk langsung tampil di footer kartu & toast konfirmasi/error
    assert.ok(overlay.includes('class="si-card-save-btn'), 'Harus ada tombol + Riset Produk langsung di kartu (tidak hanya hover)');
    assert.ok(overlay.includes('.si-toast-bar'), 'Harus ada toast konfirmasi & error mengambang');
    assert.ok(overlay.includes('open-riset-produk-dashboard'), 'Toast sukses harus menyediakan tombol Buka Riset Produk');

    // 5. Invarian bebas em-dash
    assert.equal(overlay.includes('\u2014'), false, 'Zero em-dash di srp-inpage-overlay.js');
});

test('v1.21 Cross-Marketplace Side Panel SRP save & manifest registration', () => {
    const manifest = JSON.parse(readRel('extension/manifest.json'));
    const allMktJs = manifest.content_scripts[0].js;
    assert.ok(allMktJs.includes('shared/seller-project-store.js'), 'content_scripts[0] lintas 4 marketplace wajib memuat shared/seller-project-store.js');
    assert.deepEqual(manifest.permissions, ['activeTab', 'tabs', 'storage', 'scripting', 'sidePanel', 'alarms']);

    const sidepanel = readRel('extension/sidepanel/sidepanel.js');
    const srpClickIdx = sidepanel.indexOf("button[data-srp-basket-idx]");
    assert.ok(srpClickIdx > 0, 'Handler tombol simpan SRP Side Panel harus ada');
    const handlerSlice = sidepanel.slice(srpClickIdx, srpClickIdx + 600);
    assert.ok(handlerSlice.includes('openSidepanelProjectPicker'), 'Simpan SRP di Side Panel wajib membuka openSidepanelProjectPicker -> SAVE_PRODUCT_TO_PROJECT');
});
