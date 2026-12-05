/**
 * extension/sidepanel/sidepanel.js
 * 
 * Controller utama untuk Chrome Side Panel "Shopping Intelligence Companion":
 * - Render Hero Product (Judul, Harga, Seller, Badges)
 * - Section 1: Ultimate Deal Checker (BUY / CHECK / WAIT, 40-40-20 weighted score)
 * - Section 2: Deep Review Analysis (Interactive click-to-scroll ke ulasan asli di Shopee)
 * - Section 3: Warranty Intelligence (Audit Garansi Sistem vs Deskripsi)
 * - Section 4: Smart Alternatives (3 Rekomendasi serupa DOM + Timbangan Harga Exa/Groq)
 * - Cache lokal per tab URL & Manajemen Kunci API
 */

// === Elemen DOM Side Panel ===
const els = (typeof document !== 'undefined') ? {
    version: document.getElementById('version'),
    reanalyzeBtn: document.getElementById('reanalyzeBtn'),
    loadingState: document.getElementById('loadingState'),
    loadingText: document.getElementById('loadingText'),
    errorState: document.getElementById('errorState'),
    originalProduct: document.getElementById('originalProduct'),

    // Deal Checker Section
    dealCheckerSection: document.getElementById('dealCheckerSection'),
    dealVerdictBadge: document.getElementById('dealVerdictBadge'),
    dealScoreNumber: document.getElementById('dealScoreNumber'),
    dealVerdictReason: document.getElementById('dealVerdictReason'),
    priceScoreVal: document.getElementById('priceScoreVal'),
    priceProgressBar: document.getElementById('priceProgressBar'),
    reviewScoreVal: document.getElementById('reviewScoreVal'),
    reviewProgressBar: document.getElementById('reviewProgressBar'),
    warrantyScoreVal: document.getElementById('warrantyScoreVal'),
    warrantyProgressBar: document.getElementById('warrantyProgressBar'),
    dealCheaperAlert: document.getElementById('dealCheaperAlert'),

    // Review Intelligence Section
    reviewSummarySection: document.getElementById('reviewSummarySection'),
    reviewConfidenceBadge: document.getElementById('reviewConfidenceBadge'),
    reviewLoadingIndicator: document.getElementById('reviewLoadingIndicator'),
    reviewEmptyMessage: document.getElementById('reviewEmptyMessage'),
    reviewFallbackContainer: document.getElementById('reviewFallbackContainer'),
    reviewFallbackMessage: document.getElementById('reviewFallbackMessage'),
    reviewFallbackList: document.getElementById('reviewFallbackList'),
    reviewRisksContainer: document.getElementById('reviewRisksContainer'),
    reviewRisksList: document.getElementById('reviewRisksList'),
    reviewProsConsGrid: document.getElementById('reviewProsConsGrid'),
    reviewProsList: document.getElementById('reviewProsList'),
    reviewConsList: document.getElementById('reviewConsList'),

    // Warranty Section
    warrantySection: document.getElementById('warrantySection'),
    warrantyStatusBadge: document.getElementById('warrantyStatusBadge'),
    warrantyDiscrepancyAlert: document.getElementById('warrantyDiscrepancyAlert'),
    warrantyDiscrepancyText: document.getElementById('warrantyDiscrepancyText'),
    warrantyAttrVal: document.getElementById('warrantyAttrVal'),
    warrantyDescVal: document.getElementById('warrantyDescVal'),
    warrantyTipsText: document.getElementById('warrantyTipsText'),
    verifyWarrantyDeepBtn: document.getElementById('verifyWarrantyDeepBtn'),
    warrantyDeepResult: document.getElementById('warrantyDeepResult'),

    // Smart Cross-Market Deals (Exa Cloud + Groq)
    crossMarketSection: document.getElementById('crossMarketSection'),
    crossMarketCountBadge: document.getElementById('crossMarketCountBadge'),
    crossMarketLoading: document.getElementById('crossMarketLoading'),
    crossMarketEmpty: document.getElementById('crossMarketEmpty'),
    crossMarketEmptyText: document.getElementById('crossMarketEmptyText'),
    bestValueSection: document.getElementById('bestValueSection'),
    cheapestSection: document.getElementById('cheapestSection'),
    otherResultsSection: document.getElementById('otherResultsSection'),

    // Native Similar Recommendations (Shopee "Kamu Mungkin Juga Suka")
    similarRecsSection: document.getElementById('similarRecsSection'),
    similarRecsLoading: document.getElementById('similarRecsLoading'),
    similarRecsEmpty: document.getElementById('similarRecsEmpty'),
    similarRecsList: document.getElementById('similarRecsList'),

    // Settings
    settingsSection: document.getElementById('settingsSection'),
    inputExaKey: document.getElementById('inputExaKey'),
    inputMagpieKey: document.getElementById('inputMagpieKey'),
    inputGroqKey: document.getElementById('inputGroqKey'),
    inputGeminiKey: document.getElementById('inputGeminiKey'),
    saveKeysBtn: document.getElementById('saveKeysBtn'),
    testApisBtn: document.getElementById('testApisBtn'),
    keyStatus: document.getElementById('keyStatus'),
    apiDiagResults: document.getElementById('apiDiagResults'),

    // Phase 6 (T6.7): Web Command Center & Assistive Cart (Pasif)
    webCommandCenterBar: document.getElementById('webCommandCenterBar'),
    saveToWatchlistBtn: document.getElementById('saveToWatchlistBtn'),
    openWebCommandCenterLink: document.getElementById('openWebCommandCenterLink'),
    watchlistSyncFeedback: document.getElementById('watchlistSyncFeedback'),
    assistiveCartSection: document.getElementById('assistiveCartSection'),
    assistiveCartList: document.getElementById('assistiveCartList'),

    // Section 6: Native Alternatives
    nativeSearchBtn: document.getElementById('native-search-btn'),
    exaSearchBtn: document.getElementById('exa-search-btn'),
    searchProgress: document.getElementById('search-progress'),
    searchProgressText: document.getElementById('search-progress-text'),
    searchBlocked: document.getElementById('search-blocked'),
    manualOpenLink: document.getElementById('manual-open-link'),
    marketplaceTabs: document.getElementById('marketplace-tabs'),
    searchResults: document.getElementById('search-results')
} : {};

// Versi Manifest
try {
    if (els.version) els.version.textContent = 'v' + chrome.runtime.getManifest().version;
} catch (e) { }

// State Mutex Flag & Cached Analysis Data
let isProcessing = false;
let currentActiveTabId = null;
let currentAnalysisData = null;

// === State Helpers ===
function show(el) {
    if (el) el.classList.remove('hidden');
}

function hide(el) {
    if (el) el.classList.add('hidden');
}

function setLoadingState(isLoading, message = 'Menganalisis...') {
    isProcessing = isLoading;

    if (els.reanalyzeBtn) {
        els.reanalyzeBtn.disabled = isLoading;
        els.reanalyzeBtn.classList.toggle('disabled', isLoading);
    }
    if (els.saveKeysBtn) {
        els.saveKeysBtn.disabled = isLoading;
    }

    if (isLoading) {
        show(els.loadingState);
        if (els.loadingText) els.loadingText.textContent = message;
        hide(els.errorState);
    } else {
        hide(els.loadingState);
    }
}

function renderError(message, isConnectionError = false) {
    hide(els.loadingState);
    show(els.errorState);
    if (!els.errorState) return;

    const errMsg = String(message || '');
    const isConn = isConnectionError ||
        errMsg.includes('Receiving end does not exist') ||
        errMsg.includes('Could not establish connection') ||
        errMsg.includes('refresh') ||
        errMsg.includes('F5');

    if (isConn) {
        els.errorState.innerHTML = `
            <div style="font-weight: 600; font-size: 0.92rem; margin-bottom: 4px;">Halaman Belum Terhubung</div>
            <div style="margin-bottom: 10px; line-height: 1.45; font-size: 0.80rem; color: #52524C;">
                Muat ulang (F5) halaman marketplace Anda, lalu jalankan analisis lagi.
            </div>
            <button id="refreshTabBtn" class="btn btn-primary btn-sm" type="button">
                Muat Ulang &amp; Analisis
            </button>
        `;
        const btn = document.getElementById('refreshTabBtn');
        if (btn) {
            btn.addEventListener('click', async () => {
                if (currentActiveTabId) {
                    try {
                        await chrome.tabs.reload(currentActiveTabId);
                        setLoadingState(true, 'Memuat ulang halaman marketplace...');
                        setTimeout(() => {
                            onReanalyze();
                        }, 1800);
                    } catch (e) {
                        onReanalyze();
                    }
                } else {
                    onReanalyze();
                }
            });
        }
    } else {
        els.errorState.innerHTML = `
            <div style="font-weight: 600; font-size: 0.92rem; margin-bottom: 4px;">Analisis Tidak Dapat Dilanjutkan</div>
            <div style="font-size: 0.80rem; color: #52524C;">${message}</div>
        `;
    }
}

// === Content Script Injektor & Message Helper ===
const CONTENT_SCRIPTS_TO_INJECT = [
    'shared/constant.js',
    'adapters/base-adapter.js',
    'adapters/shopee-adapter.js',
    'adapters/tokopedia-adapter.js',
    'adapters/lazada-adapter.js',
    'adapters/blibli-adapter.js',
    'shared/ai-client.js',
    'content/marketplace-detector.js'
];

/**
 * Fallback auto-inject jika Content Script belum berjalan di tab
 * (misal tab sudah dibuka sebelum ekstensi di-install/di-reload)
 */
async function ensureContentScriptInjected(tabId) {
    if (!chrome.scripting || typeof chrome.scripting.executeScript !== 'function') {
        console.warn('[SI:AutoInject] chrome.scripting API tidak tersedia.');
        return false;
    }
    try {
        console.log(`[SI:AutoInject] Menyuntikkan content script ke tab ${tabId}...`);
        await chrome.scripting.executeScript({
            target: { tabId },
            files: CONTENT_SCRIPTS_TO_INJECT
        });
        // Jeda singkat agar listener onMessage aktif
        await new Promise(resolve => setTimeout(resolve, 200));
        console.log(`[SI:AutoInject] Injeksi content script sukses pada tab ${tabId}`);
        return true;
    } catch (e) {
        console.warn(`[SI:AutoInject] Injeksi content script gagal pada tab ${tabId}:`, e);
        return false;
    }
}

/**
 * Raw wrapper chrome.tabs.sendMessage dengan pengecekan chrome.runtime.lastError
 */
function sendRawMessage(tabId, message) {
    return new Promise((resolve, reject) => {
        try {
            chrome.tabs.sendMessage(tabId, message, (response) => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                    return;
                }
                resolve(response);
            });
        } catch (callErr) {
            reject(callErr);
        }
    });
}

/**
 * Resilient sendMessage:
 * Jika error "Receiving end does not exist" terjadi, coba Auto-Inject lalu retry sekali lagi.
 * Jika tetap gagal, lemparkan error yang ramah pengguna.
 */
async function sendMessage(tabId, message) {
    try {
        return await sendRawMessage(tabId, message);
    } catch (err) {
        const errMsg = err?.message || '';
        const isConnErr = errMsg.includes('Receiving end does not exist') ||
            errMsg.includes('Could not establish connection');

        if (isConnErr) {
            console.warn(`[SI:Message] Content script tidak terdeteksi di tab ${tabId} (${errMsg}). Mencoba Auto-Inject...`);
            const injected = await ensureContentScriptInjected(tabId);
            if (injected) {
                try {
                    console.log(`[SI:Message] Mencoba kembali kirim pesan ke tab ${tabId}...`);
                    return await sendRawMessage(tabId, message);
                } catch (retryErr) {
                    console.error('[SI:Message] Retry sendMessage setelah Auto-Inject tetap gagal:', retryErr);
                }
            }

            const friendlyError = new Error('Harap refresh (F5) halaman Shopee, lalu coba lagi.');
            friendlyError.isConnectionError = true;
            throw friendlyError;
        }

        throw err;
    }
}

function getActiveTab() {
    return chrome.tabs.query({ active: true, currentWindow: true })
        .then((tabs) => (tabs && tabs[0]) ? tabs[0] : null);
}

function normalizeProductUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    if (typeof window !== 'undefined' && typeof window.canonicalizeUrl === 'function') {
        return window.canonicalizeUrl(rawUrl);
    }
    try {
        const u = new URL(rawUrl);
        return (u.origin + u.pathname).replace(/\/+$/, '');
    } catch (_) {
        return rawUrl.split('?')[0].replace(/\/+$/, '');
    }
}

function extractUrlItemId(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    const m = rawUrl.match(/-i\.(\d+)\.(\d+)/i)
        || rawUrl.match(/\/product\/(\d+)\/(\d+)/i)
        || rawUrl.match(/-i(\d+)/i)
        || rawUrl.match(/\/ps--([A-Za-z0-9-]+)/i);
    return m ? (m[2] || m[1] || '') : '';
}

function cacheKeyFor(tab) {
    const normUrl = normalizeProductUrl(tab?.url || '');
    const itemId = extractUrlItemId(tab?.url || '');
    if (!normUrl) return `cache_v3_tabId_${tab?.id || 'unknown'}`;
    return `cache_v3_${normUrl}${itemId ? '_' + itemId : ''}`;
}

function isCacheValidForTab(cachedData, tab) {
    if (!cachedData || !cachedData.product || !tab?.url) return false;
    const cachedNorm = normalizeProductUrl(cachedData.product.url || '');
    const tabNorm = normalizeProductUrl(tab.url || '');
    if (!cachedNorm || !tabNorm || cachedNorm !== tabNorm) return false;
    return Boolean(cachedData.product.title && String(cachedData.product.title).trim().length > 0);
}

// === Format helpers ===
function formatPrice(price, currency = 'IDR') {
    if (price === null || price === undefined || price === '') return '-';
    const value = Number(price);
    if (isNaN(value) || value <= 0) return '-';
    try {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: currency || 'IDR',
            maximumFractionDigits: 0
        }).format(value);
    } catch (e) {
        return `Rp ${value.toLocaleString('id-ID')}`;
    }
}

function getMarketplaceBadge(marketplace) {
    const m = (marketplace || '').toLowerCase();
    if (m.includes('tokopedia')) {
        return { cls: 'badge-tokopedia', label: 'Tokopedia' };
    }
    if (m.includes('shopee')) {
        return { cls: 'badge-shopee', label: 'Shopee' };
    }
    if (m.includes('lazada')) {
        return { cls: 'badge-lazada', label: 'Lazada' };
    }
    if (m.includes('blibli')) {
        return { cls: 'badge-blibli', label: 'Blibli' };
    }
    return { cls: 'badge-other', label: marketplace || 'Marketplace' };
}

// === API Keys ===
async function loadKeys() {
    try {
        const { exaKey, magpieKey, groqKey, geminiKey } = await chrome.storage.local.get([
            'exaKey', 'magpieKey', 'groqKey', 'geminiKey'
        ]);
        if (els.inputExaKey) els.inputExaKey.value = exaKey || '';
        if (els.inputMagpieKey) els.inputMagpieKey.value = magpieKey || '';
        if (els.inputGroqKey) els.inputGroqKey.value = groqKey || '';
        if (els.inputGeminiKey) els.inputGeminiKey.value = geminiKey || '';
    } catch (e) {
        console.error('[Shopping Intelligence] gagal baca API keys:', e);
    }
}

async function saveKeys() {
    try {
        await chrome.storage.local.set({
            exaKey: els.inputExaKey ? els.inputExaKey.value.trim() : '',
            magpieKey: els.inputMagpieKey ? els.inputMagpieKey.value.trim() : '',
            groqKey: els.inputGroqKey ? els.inputGroqKey.value.trim() : '',
            geminiKey: els.inputGeminiKey ? els.inputGeminiKey.value.trim() : ''
        });
        if (els.keyStatus) {
            els.keyStatus.textContent = '✅ 4 API Keys tersimpan di penyimpanan lokal!';
            setTimeout(() => { if (els.keyStatus) els.keyStatus.textContent = ''; }, 3000);
        }
    } catch (e) {
        console.error('[Shopping Intelligence] gagal simpan API keys:', e);
        if (els.keyStatus) els.keyStatus.textContent = '❌ Gagal menyimpan keys.';
    }
}

/**
 * Menguji konektivitas, autentikasi, dan saldo/status HTTP aktual dari 4 Cloud API
 * (Exa, Magpie, Groq, Gemini) menggunakan kunci di form Settings atau chrome.storage.local.
 */
async function onTestApisClick() {
    if (!els.apiDiagResults || !els.testApisBtn) return;

    const stored = await chrome.storage.local.get(['exaKey', 'magpieKey', 'groqKey', 'geminiKey']);
    const exaKey = (els.inputExaKey?.value || stored.exaKey || '').trim();
    const magpieKey = (els.inputMagpieKey?.value || stored.magpieKey || '').trim();
    const groqKey = (els.inputGroqKey?.value || stored.groqKey || '').trim();
    const geminiKey = (els.inputGeminiKey?.value || stored.geminiKey || '').trim();

    els.testApisBtn.disabled = true;
    show(els.apiDiagResults);
    els.apiDiagResults.textContent = 'Menguji koneksi ke Exa, Magpie, Groq, dan Gemini...';

    const probe = async (name, fn) => {
        const t0 = Date.now();
        try {
            const res = await fn();
            return { name, ...res, ms: Date.now() - t0 };
        } catch (err) {
            return { name, ok: false, status: null, detail: err.message, ms: Date.now() - t0 };
        }
    };

    const results = await Promise.all([
        probe('Exa API', async () => {
            if (!exaKey) return { ok: false, status: null, detail: 'Key kosong' };
            const r = await fetch('https://api.exa.ai/search', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${exaKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ query: 'laptop asus', type: 'auto', numResults: 1, contents: { highlights: true } })
            });
            return { ok: r.ok, status: r.status, detail: r.ok ? 'Aktif' : `HTTP ${r.status}` };
        }),
        probe('Magpie API', async () => {
            const mp = typeof window.MagpieProvider === 'function' ? new window.MagpieProvider({ apiKey: magpieKey }) : null;
            if (!mp) return { ok: false, status: null, detail: 'MagpieProvider belum termuat' };
            const diag = await mp.checkHealthAndAccount({ apiKey: magpieKey, skipStorage: true });
            const bal = diag.account?.balance ?? diag.account?.credits ?? diag.account?.remaining_credits;
            const balLabel = bal !== undefined && bal !== null ? ` · Saldo: ${bal}` : '';
            return {
                ok: diag.ok,
                status: diag.httpStatus,
                detail: diag.ok ? `Aktif${balLabel}` : (diag.error || `HTTP ${diag.httpStatus}`)
            };
        }),
        probe('Groq API', async () => {
            if (!groqKey) return { ok: false, status: null, detail: 'Key kosong' };
            const r = await fetch('https://api.groq.com/openai/v1/models', {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${groqKey}` }
            });
            return { ok: r.ok, status: r.status, detail: r.ok ? 'Aktif' : `HTTP ${r.status}` };
        }),
        probe('Gemini API', async () => {
            if (!geminiKey) return { ok: false, status: null, detail: 'Key kosong' };
            let r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite', {
                method: 'GET',
                headers: { 'x-goog-api-key': geminiKey }
            });
            if (r.status === 404) {
                r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash', {
                    method: 'GET',
                    headers: { 'x-goog-api-key': geminiKey }
                });
            }
            return { ok: r.ok, status: r.status, detail: r.ok ? 'Aktif' : `HTTP ${r.status}` };
        })
    ]);

    els.apiDiagResults.innerHTML = results.map(item => {
        const icon = item.ok ? '✅' : (item.status ? '❌' : '⚪');
        const codePart = item.status ? ` (HTTP ${item.status})` : '';
        return `<div style="display:flex;justify-content:space-between;padding:2px 0;">
            <span>${icon} <strong>${item.name}</strong></span>
            <span>${item.detail}${codePart} · ${item.ms}ms</span>
        </div>`;
    }).join('');

    els.testApisBtn.disabled = false;
}

// =========================================================================
// RENDERERS
// =========================================================================

/**
 * 1. Render Hero Card Produk Asli
 */
function renderOriginalProduct(product, marketplace = 'Shopee') {
    if (!els.originalProduct) return;
    els.originalProduct.innerHTML = '';

    const heroTag = document.createElement('div');
    heroTag.className = 'hero-tag font-heading';
    heroTag.textContent = `Produk Asli di ${marketplace}`;
    els.originalProduct.appendChild(heroTag);

    const body = document.createElement('div');
    body.className = 'hero-body';

    if (product.imageUrl) {
        const img = document.createElement('img');
        img.className = 'hero-image';
        img.src = product.imageUrl;
        img.alt = product.title || 'Produk';
        img.addEventListener('error', () => img.remove());
        body.appendChild(img);
    }

    const info = document.createElement('div');
    info.className = 'hero-info';

    const titleEl = document.createElement('div');
    titleEl.className = 'hero-title';
    titleEl.textContent = product.title || '-';
    info.appendChild(titleEl);

    const priceEl = document.createElement('div');
    priceEl.className = 'hero-price';
    priceEl.textContent = formatPrice(product.price, product.currency);
    info.appendChild(priceEl);

    const metaParts = [];
    if (product.rating) metaParts.push(`Rating ${product.rating}`);
    if (product.reviewCount) metaParts.push(`${product.reviewCount} ulasan`);
    if (product.soldCount) metaParts.push(`${product.soldCount} terjual`);
    if (product.seller?.name) metaParts.push(product.seller.name);

    if (metaParts.length > 0) {
        const metaEl = document.createElement('div');
        metaEl.className = 'hero-meta';
        metaEl.textContent = metaParts.join(' · ');
        info.appendChild(metaEl);
    }

    // Badges toko (Shopee Mall)
    if (Array.isArray(product.badges) && product.badges.length > 0) {
        const badgesContainer = document.createElement('div');
        badgesContainer.style.marginTop = '4px';
        product.badges.forEach(b => {
            const badge = document.createElement('span');
            badge.className = 'status-badge red';
            badge.textContent = b;
            badgesContainer.appendChild(badge);
        });
        info.appendChild(badgesContainer);
    }

    body.appendChild(info);
    els.originalProduct.appendChild(body);
    show(els.originalProduct);
}

/**
 * 2. Render Ultimate Deal Checker (BUY / CHECK / WAIT)
 */
function renderDealChecker(deal) {
    if (!els.dealCheckerSection || !deal) return;

    const verdict = deal.verdict || 'CHECK';
    els.dealCheckerSection.className = `card card-deal verdict-${verdict.toLowerCase()}`;

    if (els.dealVerdictBadge) {
        els.dealVerdictBadge.className = `verdict-badge ${verdict.toLowerCase()}`;
        els.dealVerdictBadge.textContent = verdict;
    }

    if (els.dealScoreNumber) {
        els.dealScoreNumber.textContent = deal.dealScore || 75;
    }

    if (els.dealVerdictReason) {
        els.dealVerdictReason.textContent = deal.verdictReason || '-';
    }

    // Breakdown Bars
    if (els.priceScoreVal) els.priceScoreVal.textContent = `${deal.priceScore || 80}%`;
    if (els.priceProgressBar) els.priceProgressBar.style.width = `${deal.priceScore || 80}%`;

    if (els.reviewScoreVal) els.reviewScoreVal.textContent = `${deal.reviewScore || 80}%`;
    if (els.reviewProgressBar) els.reviewProgressBar.style.width = `${deal.reviewScore || 80}%`;

    if (els.warrantyScoreVal) els.warrantyScoreVal.textContent = `${deal.warrantyScore || 60}%`;
    if (els.warrantyProgressBar) els.warrantyProgressBar.style.width = `${deal.warrantyScore || 60}%`;

    // Cheaper Alert
    if (deal.cheaperRecommendation) {
        show(els.dealCheaperAlert);
        els.dealCheaperAlert.innerHTML = `
            <div>💡 <strong>Alternatif Lebih Hemat:</strong></div>
            <div style="margin-top: 2px;">
                <a href="${deal.cheaperRecommendation.url}" target="_blank" style="color: #065F46; text-decoration: underline;">
                    ${deal.cheaperRecommendation.title}
                </a> (${deal.cheaperRecommendation.savings || deal.cheaperRecommendation.rawPrice})
            </div>
        `;
    } else {
        hide(els.dealCheaperAlert);
    }

    show(els.dealCheckerSection);
}

/**
 * 3. Render Warranty Intelligence (Audit Garansi)
 */
function renderWarrantyInfo(audit) {
    if (!els.warrantySection || !audit) return;

    if (els.warrantyStatusBadge) {
        let badgeClass = 'green';
        if (audit.badgeType === 'STORE') badgeClass = 'yellow';
        if (audit.badgeType === 'WARNING') badgeClass = 'red';
        if (audit.badgeType === 'NONE') badgeClass = 'gray';

        els.warrantyStatusBadge.className = `status-badge ${badgeClass}`;
        els.warrantyStatusBadge.textContent = audit.title || 'Tanpa Garansi';
    }

    if (audit.hasDiscrepancy) {
        show(els.warrantyDiscrepancyAlert);
        if (els.warrantyDiscrepancyText) {
            els.warrantyDiscrepancyText.textContent = audit.warningMessage || 'Data garansi di sistem berbeda dengan teks deskripsi penjual.';
        }
    } else {
        hide(els.warrantyDiscrepancyAlert);
    }

    if (els.warrantyAttrVal) {
        const attr = audit.rawAttribute;
        els.warrantyAttrVal.textContent = (attr && attr.type) ? `${attr.type} (${attr.duration || '-'})` : 'Tidak Dicantumkan';
    }

    if (els.warrantyDescVal) {
        els.warrantyDescVal.textContent = audit.rawDescription || 'Tidak Tertera di Deskripsi';
    }

    if (els.warrantyTipsText && audit.claimTips) {
        els.warrantyTipsText.textContent = audit.claimTips;
    }

    show(els.warrantySection);
}

/**
 * 4. Render Deep Review Analysis (Interactive Click-to-Scroll & Resilient Raw Fallback)
 */
function renderReviewSummary(summary, tabId, rawReviews = []) {
    hide(els.reviewLoadingIndicator);

    const actualRaw = (summary && Array.isArray(summary.rawReviews) && summary.rawReviews.length > 0)
        ? summary.rawReviews
        : (Array.isArray(rawReviews) ? rawReviews : []);

    // 1. Cek jika benar-benar tidak ada ulasan dari DOM
    if (!summary || (summary.status === 'NO_REVIEWS' && actualRaw.length === 0) || (!summary.pros?.length && !summary.cons?.length && actualRaw.length === 0)) {
        show(els.reviewSummarySection);
        show(els.reviewEmptyMessage);
        hide(els.reviewRisksContainer);
        hide(els.reviewProsConsGrid);
        hide(els.reviewFallbackContainer);
        if (els.reviewConfidenceBadge) {
            els.reviewConfidenceBadge.className = 'status-badge gray';
            els.reviewConfidenceBadge.textContent = '0 Ulasan';
        }
        return;
    }

    // 2. Fallback Review UI: Jika AI gagal merangkum (status FALLBACK_RAW atau pros/cons kosong padahal ulasan mentah ada)
    const isAiFailed = summary.status === 'FALLBACK_RAW' || (!summary.pros?.length && !summary.cons?.length);
    if (isAiFailed && actualRaw.length > 0) {
        show(els.reviewSummarySection);
        hide(els.reviewLoadingIndicator);
        hide(els.reviewEmptyMessage);
        hide(els.reviewRisksContainer);
        hide(els.reviewProsConsGrid);

        if (els.reviewConfidenceBadge) {
            els.reviewConfidenceBadge.className = 'status-badge yellow';
            els.reviewConfidenceBadge.textContent = 'Ulasan Asli';
        }

        renderRawReviewsFallback(actualRaw, tabId);
        return;
    }

    // 3. Render Normal jika AI Berhasil
    show(els.reviewSummarySection);
    hide(els.reviewEmptyMessage);
    hide(els.reviewFallbackContainer);

    if (els.reviewConfidenceBadge) {
        const conf = summary.confidence || 'HIGH';
        if (conf === 'HIGH') {
            els.reviewConfidenceBadge.className = 'status-badge green';
            els.reviewConfidenceBadge.textContent = 'Akurasi Tinggi';
        } else if (conf === 'MEDIUM') {
            els.reviewConfidenceBadge.className = 'status-badge yellow';
            els.reviewConfidenceBadge.textContent = 'Akurasi Sedang';
        } else {
            els.reviewConfidenceBadge.className = 'status-badge gray';
            els.reviewConfidenceBadge.textContent = 'Sampel Terbatas';
        }
    }

    // Helper untuk membuat elemen ulasan interaktif yang bisa diklik
    const createClickableLi = (item) => {
        const li = document.createElement('li');
        li.textContent = item.text || String(item);
        li.title = 'Klik untuk otomatis scroll ke ulasan asli di Shopee';

        li.addEventListener('click', () => {
            if (!tabId) return;
            sendMessage(tabId, {
                action: 'SCROLL_TO_REVIEW',
                cmtId: item.ref_id,
                reviewIndex: item.index,
                textSnippet: (item.text || '').substring(0, 35)
            }).then((res) => {
                if (res && res.success) {
                    li.style.transform = 'scale(0.98)';
                    setTimeout(() => { li.style.transform = ''; }, 150);
                }
            }).catch(console.error);
        });

        return li;
    };

    // Buyer Risks
    const risks = summary.risks || [];
    const validRisks = risks.filter(r => {
        const txt = (r.text || String(r)).toLowerCase();
        return !txt.includes('tidak ditemukan resiko') && !txt.includes('tidak ada resiko') && !txt.includes('no risk');
    });

    if (validRisks.length > 0 && els.reviewRisksList && els.reviewRisksContainer) {
        els.reviewRisksList.innerHTML = '';
        validRisks.forEach(r => els.reviewRisksList.appendChild(createClickableLi(r)));
        show(els.reviewRisksContainer);
    } else {
        hide(els.reviewRisksContainer);
    }

    // Pros
    if (els.reviewProsList) {
        els.reviewProsList.innerHTML = '';
        (summary.pros || []).forEach(p => els.reviewProsList.appendChild(createClickableLi(p)));
    }

    // Cons
    if (els.reviewConsList) {
        els.reviewConsList.innerHTML = '';
        (summary.cons || []).forEach(c => els.reviewConsList.appendChild(createClickableLi(c)));
    }

    show(els.reviewProsConsGrid);
}

/**
 * Render Fallback Ulasan Mentah Pembeli saat AI Gagal Merangkum.
 * Menampilkan pesan "AI gagal merangkum, tetapi berikut adalah ulasan asli dari pembeli:"
 * dan minimal 3 ulasan mentah dari DOM Shopee dengan fitur interaktif click-to-scroll.
 */
function renderRawReviewsFallback(rawReviews, tabId) {
    if (!rawReviews || !Array.isArray(rawReviews) || rawReviews.length === 0) return;

    show(els.reviewSummarySection);
    hide(els.reviewLoadingIndicator);
    hide(els.reviewEmptyMessage);
    hide(els.reviewRisksContainer);
    hide(els.reviewProsConsGrid);

    // Ambil minimal 3 ulasan (atau seluruh ulasan jika ada 3 atau lebih, ambil hingga 6 item)
    const displayReviews = rawReviews.slice(0, Math.min(rawReviews.length, Math.max(3, 6)));

    let container = els.reviewFallbackContainer;
    if (!container) {
        container = document.createElement('div');
        container.id = 'reviewFallbackContainer';
        container.className = 'review-fallback-container';
        if (els.reviewSummarySection) {
            els.reviewSummarySection.appendChild(container);
        }
        els.reviewFallbackContainer = container;
    }

    container.innerHTML = `
        <div class="review-fallback-banner">
            <span class="fallback-icon">⚠️</span>
            <span id="reviewFallbackMessage" class="fallback-text">AI gagal merangkum, tetapi berikut adalah ulasan asli dari pembeli:</span>
        </div>
        <ul class="interactive-list fallback-list" id="reviewFallbackList"></ul>
    `;
    show(container);

    const listEl = container.querySelector('#reviewFallbackList');
    if (!listEl) return;

    displayReviews.forEach((item, idx) => {
        const text = typeof item === 'string' ? item : (item.text || '');
        const cmtId = typeof item === 'object' && item.cmtId ? item.cmtId : null;
        const author = typeof item === 'object' && item.author ? item.author : null;
        const rating = typeof item === 'object' && item.rating ? item.rating : 5;

        const li = document.createElement('li');
        li.title = 'Klik untuk otomatis scroll ke ulasan asli di Shopee';

        // Rating bintang visual
        const starsText = '⭐'.repeat(Math.min(5, Math.max(1, rating)));

        const iconSpan = document.createElement('span');
        iconSpan.style.flexShrink = '0';
        iconSpan.textContent = '💬';

        const contentSpan = document.createElement('span');
        if (author) {
            const authorStrong = document.createElement('strong');
            authorStrong.textContent = author;
            contentSpan.appendChild(authorStrong);
            contentSpan.appendChild(document.createTextNode(` (${starsText}): `));
        } else {
            contentSpan.appendChild(document.createTextNode(`(${starsText}): `));
        }
        contentSpan.appendChild(document.createTextNode(text));

        li.appendChild(iconSpan);
        li.appendChild(contentSpan);

        li.addEventListener('click', () => {
            if (!tabId) return;
            sendMessage(tabId, {
                action: 'SCROLL_TO_REVIEW',
                cmtId: cmtId,
                reviewIndex: typeof item === 'object' && item.index !== undefined ? item.index : idx,
                textSnippet: text.substring(0, 35)
            }).then((res) => {
                if (res && res.success) {
                    li.style.transform = 'scale(0.98)';
                    setTimeout(() => { li.style.transform = ''; }, 150);
                }
            }).catch(console.error);
        });

        listEl.appendChild(li);
    });
}

/**
 * 5. Render Smart Recommendations (Produk "Kamu Mungkin Juga Suka" di Shopee Native)
 * Menggunakan kartu Neo-Brutalist dengan thumbnail 64x64, badge Shopee Native, rating, dan CTA tactile
 */
function renderSimilarRecs(recs = []) {
    hide(els.similarRecsLoading);

    if (!els.similarRecsSection || !els.similarRecsList) return;
    if (!recs || recs.length === 0) {
        show(els.similarRecsSection);
        show(els.similarRecsEmpty);
        els.similarRecsList.innerHTML = '';
        return;
    }

    show(els.similarRecsSection);
    hide(els.similarRecsEmpty);
    els.similarRecsList.innerHTML = '';

    recs.slice(0, 4).forEach(rec => {
        const card = document.createElement('a');
        card.className = 'similar-card';
        card.href = rec.url;
        card.target = '_blank';
        card.rel = 'noopener noreferrer';

        if (rec.imageUrl) {
            const img = document.createElement('img');
            img.className = 'similar-thumb';
            img.src = rec.imageUrl;
            img.alt = rec.title || 'Produk';
            img.addEventListener('error', () => img.remove());
            card.appendChild(img);
        }

        const meta = document.createElement('div');
        meta.className = 'similar-meta';

        // Baris Atas: Badge Shopee Native + Rating Tag
        const tagRow = document.createElement('div');
        tagRow.className = 'similar-tag-row';

        const badge = document.createElement('span');
        badge.className = 'badge-marketplace badge-shopee';
        badge.textContent = 'Shopee Native';
        tagRow.appendChild(badge);

        if (rec.rating) {
            const rating = document.createElement('span');
            rating.className = 'similar-rating-tag';
            rating.textContent = `Rating ${rec.rating}`;
            tagRow.appendChild(rating);
        }

        meta.appendChild(tagRow);

        const title = document.createElement('div');
        title.className = 'similar-title';
        title.textContent = rec.title || '-';
        meta.appendChild(title);

        const bottom = document.createElement('div');
        bottom.className = 'similar-bottom';

        const price = document.createElement('div');
        price.className = 'similar-price';
        price.textContent = rec.rawPrice || (rec.price ? formatPrice(rec.price) : 'Cek Toko');
        bottom.appendChild(price);

        const actionBtn = document.createElement('span');
        actionBtn.className = 'similar-card-btn';
        actionBtn.textContent = 'Lihat';
        bottom.appendChild(actionBtn);

        meta.appendChild(bottom);
        card.appendChild(meta);
        els.similarRecsList.appendChild(card);
    });
}

/**
 * 6. Render Cross-Market Deals (Best Value, Cheapest, Others)
 * Mendukung Playful Geometric Card & Fallback Deterministik saat AI Groq offline
 */
const specMap = {
    EXACT: { cls: 'green', text: 'Cocok' },
    UPGRADE: { cls: 'neutral', text: 'Spec Naik' },
    DOWNGRADE: { cls: 'red', text: 'Spec Turun' },
    DIFFERENT: { cls: 'yellow', text: 'Spec Beda' },
    UNKNOWN: { cls: 'gray', text: 'Belum Dicek' }
};

/**
 * Menyeimbangkan urutan kandidat produk lintas marketplace agar tidak didominasi satu platform (ADR-12 / T4.16)
 * @param {Array<object>} items 
 * @returns {Array<object>}
 */
function balanceByMarketplace(items) {
    if (!Array.isArray(items) || items.length <= 1) return items || [];
    const grouped = {};
    for (const item of items) {
        const m = (item.marketplace || (item.url ? new window.SearchClient().getMarketplace(item.url) : 'other')).toLowerCase();
        if (!grouped[m]) grouped[m] = [];
        grouped[m].push(item);
    }
    const result = [];
    const keys = Object.keys(grouped);
    let added = true;
    let round = 0;
    while (added) {
        added = false;
        for (const k of keys) {
            if (round < grouped[k].length) {
                result.push(grouped[k][round]);
                added = true;
            }
        }
        round++;
    }
    return result;
}

const PRODUCT_FALLBACK_SVG = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#64748B" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`;

/**
 * Prioritaskan kandidat yang memiliki harga valid (>= 100) dan imageUrl !== null (CR-004B)
 */
function prioritizeCandidates(candidates) {
    if (!Array.isArray(candidates)) return [];
    return [...candidates].sort((a, b) => {
        const aPrice = (a && a.price && a.price >= 100) ? 1 : 0;
        const bPrice = (b && b.price && b.price >= 100) ? 1 : 0;
        if (aPrice !== bPrice) return bPrice - aPrice;

        const aImg = (a && a.imageUrl) ? 1 : 0;
        const bImg = (b && b.imageUrl) ? 1 : 0;
        if (aImg !== bImg) return bImg - aImg;

        return (a?.price || 0) - (b?.price || 0);
    });
}

/**
 * Hubungkan kandidat dari evaluasi AI dengan kandidat hasil pencarian agar gambar, harga, dan marketplace terisi penuh
 */
function enrichFromSearchResults(item, searchResults) {
    if (!item) return item;
    const matched = searchResults.find(s => {
        if (item.url && s.url) {
            if (item.url === s.url) return true;
            try {
                const u1 = new URL(item.url);
                const u2 = new URL(s.url);
                if (u1.hostname === u2.hostname && u1.pathname === u2.pathname) return true;
            } catch (e) {}
        }
        if (item.title && s.title) {
            const t1 = item.title.trim().toLowerCase();
            const t2 = s.title.trim().toLowerCase();
            if (t1 === t2 || t1.includes(t2) || t2.includes(t1)) return true;
        }
        return false;
    });

    if (matched) {
        if (!item.imageUrl && matched.imageUrl) item.imageUrl = matched.imageUrl;
        if (!item.marketplace && matched.marketplace) item.marketplace = matched.marketplace;
        if ((!item.price || item.price < 100) && (matched.price && matched.price >= 100)) {
            item.price = matched.price;
        }
        if (!item.url && matched.url) item.url = matched.url;
        if (!item.title && matched.title) item.title = matched.title;
    }
    return item;
}

function renderCrossMarketDeals(evaluation, searchResults = [], originalPrice = 0) {
    hide(els.crossMarketLoading);

    const totalCount = (searchResults && searchResults.length) || 0;
    if (els.crossMarketCountBadge) {
        els.crossMarketCountBadge.textContent = `${totalCount} Alternatif`;
    }

    if (totalCount === 0) {
        show(els.crossMarketSection);
        show(els.crossMarketEmpty);
        hide(els.bestValueSection);
        hide(els.cheapestSection);
        hide(els.otherResultsSection);
        return;
    }

    show(els.crossMarketSection);
    hide(els.crossMarketEmpty);

    // Helper untuk render 1 kartu deal highlight (Best Value / Cheapest)
    // Susun hierarki visual 4 elemen: Gambar + Lencana, Judul (maks 2 baris), Harga tebal + Selisih hemat, 1 baris catatan
    const renderDealCard = (container, dealType, kindBadge, candidate, reason, specStatus) => {
        if (!container || !candidate || !candidate.title) {
            hide(container);
            return;
        }

        // Larangan keras menampilkan Rp 0 pada kartu utama (Best Value / Cheapest)
        const priceNum = candidate.price || 0;
        const hasValidPrice = priceNum >= 100;
        if (!hasValidPrice) {
            hide(container);
            return;
        }

        const market = getMarketplaceBadge(
            candidate.marketplace || (candidate.url ? new window.SearchClient().getMarketplace(candidate.url) : 'Marketplace')
        );
        const savingsText = (originalPrice > 0 && priceNum > 0 && priceNum < originalPrice)
            ? `Hemat Rp ${(originalPrice - priceNum).toLocaleString('id-ID')}`
            : null;

        const specInfo = specMap[specStatus || candidate.spec_status || candidate.specStatus] || null;

        const imgHtml = candidate.imageUrl
            ? `<img src="${candidate.imageUrl}" alt="${candidate.title || 'Produk'}" class="deal-card-thumb" data-fallback-thumb="1" /><div class="deal-card-thumb-placeholder" style="display:none;">${PRODUCT_FALLBACK_SVG}</div>`
            : `<div class="deal-card-thumb-placeholder">${PRODUCT_FALLBACK_SVG}</div>`;

        container.innerHTML = `
            <div class="deal-card-header">
                <div style="display: flex; align-items: center; gap: 6px;">
                    <span class="status-badge ${dealType === 'best' ? 'green' : 'yellow'}">${kindBadge}</span>
                    <span class="badge-marketplace ${market.cls}">${market.label}</span>
                </div>
                ${specInfo ? `<span class="status-badge ${specInfo.cls}">${specInfo.text}</span>` : ''}
            </div>
            <div style="display: flex; gap: 10px; align-items: flex-start; margin-top: 8px;">
                ${imgHtml}
                <div style="flex: 1; min-width: 0;">
                    <div class="deal-card-title">${candidate.title}</div>
                    <div class="deal-card-price-row">
                        <span class="deal-card-price">${formatPrice(priceNum)}</span>
                        ${savingsText ? `<span class="deal-card-savings">${savingsText}</span>` : ''}
                    </div>
                    ${reason ? `<div class="deal-card-reason">${reason}</div>` : ''}
                </div>
            </div>
            <a href="${candidate.url || '#'}" target="_blank" rel="noopener noreferrer" class="deal-card-link-btn">
                Buka di ${market.label || 'Toko'}
            </a>
        `;
        show(container);
    };

    // Prioritaskan kandidat berharga valid dan bergambar di urutan teratas (CR-004B)
    const prioritizedResults = prioritizeCandidates(searchResults);

    // Kasus 1: Evaluasi AI Groq berhasil
    if (evaluation && (evaluation.best_value || evaluation.cheapest)) {
        let best = enrichFromSearchResults(evaluation.best_value, prioritizedResults);
        let cheap = enrichFromSearchResults(evaluation.cheapest, prioritizedResults);

        // Jika best_value atau cheapest dari AI tidak memiliki harga valid, gunakan kandidat berharga valid teratas
        const validPriceItems = prioritizedResults.filter(c => c.price && c.price >= 100);
        if ((!best || !best.price || best.price < 100) && validPriceItems.length > 0) {
            best = validPriceItems[0];
        }
        if ((!cheap || !cheap.price || cheap.price < 100) && validPriceItems.length > 0) {
            cheap = [...validPriceItems].sort((a, b) => a.price - b.price)[0];
        }

        renderDealCard(els.bestValueSection, 'best', 'Best Value', best, best?.reason, best?.spec_status);
        renderDealCard(els.cheapestSection, 'cheapest', 'Termurah', cheap, cheap?.reason, cheap?.spec_status);

        // Render Alternatif Lainnya
        const enrichedOthers = (evaluation.others || []).map(o => enrichFromSearchResults(o, prioritizedResults));
        const selectedUrls = new Set([best?.url, cheap?.url].filter(Boolean));
        const remainingItems = [
            ...enrichedOthers.filter(o => !selectedUrls.has(o.url)),
            ...prioritizedResults.filter(r => !selectedUrls.has(r.url))
        ];

        // Deduplikasi berdasarkan URL
        const seenUrls = new Set();
        const uniqueOthers = [];
        for (const it of remainingItems) {
            if (!it || !it.url || seenUrls.has(it.url)) continue;
            seenUrls.add(it.url);
            uniqueOthers.push(it);
        }

        const prioritizedOthers = prioritizeCandidates(uniqueOthers);
        const others = balanceByMarketplace(prioritizedOthers);

        if (others.length > 0 && els.otherResultsSection) {
            const displayCount = Math.min(others.length, MAX_DISPLAY_CANDIDATES);
            els.otherResultsSection.innerHTML = `
                <div class="section-title-wrap" style="margin-bottom: 6px;">
                    <h3 class="section-title font-heading">Alternatif Lainnya (${displayCount})</h3>
                </div>
                <div class="other-deals-list">
                    ${others.slice(0, MAX_DISPLAY_CANDIDATES).map(o => {
                        const m = getMarketplaceBadge(o.marketplace || (o.url ? new window.SearchClient().getMarketplace(o.url) : 'Marketplace'));
                        const sStatus = o.spec_status || o.specStatus || 'EXACT';
                        const sInfo = specMap[sStatus] || specMap.EXACT;
                        const imgOtherHtml = o.imageUrl
                            ? `<img src="${o.imageUrl}" alt="${o.title || 'Produk'}" class="other-deal-thumb" data-fallback-thumb="1" /><div class="other-deal-thumb-placeholder" style="display:none;">${PRODUCT_FALLBACK_SVG}</div>`
                            : `<div class="other-deal-thumb-placeholder">${PRODUCT_FALLBACK_SVG}</div>`;
                        const hasPrice = o.price && o.price >= 100;
                        const priceDisplay = hasPrice
                            ? `<span class="other-deal-price">${formatPrice(o.price)}</span>`
                            : `<span class="deal-card-check-price">Lihat Harga di Toko</span>`;

                        return `
                            <div class="other-deal-item">
                                <div style="display: flex; gap: 10px; align-items: flex-start;">
                                    ${imgOtherHtml}
                                    <div style="flex: 1; min-width: 0;">
                                        <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                                            <div style="display: flex; align-items: center; gap: 6px;">
                                                <span class="badge-marketplace ${m.cls}">${m.label}</span>
                                                <span class="status-badge ${sInfo.cls}">${sInfo.text}</span>
                                            </div>
                                            ${priceDisplay}
                                        </div>
                                        <div class="other-deal-title" style="margin-top: 4px;">
                                            ${o.title}
                                        </div>
                                        ${o.reason ? `<div class="other-deal-reason">${o.reason}</div>` : ''}
                                        <a href="${o.url || '#'}" target="_blank" rel="noopener noreferrer" class="marketplace-candidate-link">
                                            Kunjungi Toko
                                        </a>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
            show(els.otherResultsSection);
        } else {
            hide(els.otherResultsSection);
        }
    } else {
        // Kasus 2: RESILIENT FALLBACK (Groq offline atau format error)
        console.warn('[SI:CrossMarket] Evaluasi AI Groq null -> Menjalankan Fallback Deterministik dari Exa');
        const prioritized = prioritizeCandidates(searchResults);
        const validPriceCandidates = prioritized.filter(c => c.price && c.price >= 100).sort((a, b) => a.price - b.price);
        const cheapestPick = validPriceCandidates[0] || null;
        const bestPick = prioritized.find(c => c.price && c.price >= 100 && c !== cheapestPick) || validPriceCandidates[0] || null;

        if (bestPick) {
            renderDealCard(
                els.bestValueSection,
                'best',
                'Pilihan Teratas',
                bestPick,
                'Kandidat relevan teratas dari pencarian',
                'EXACT'
            );
        } else {
            hide(els.bestValueSection);
        }

        if (cheapestPick && cheapestPick !== bestPick) {
            renderDealCard(
                els.cheapestSection,
                'cheapest',
                'Harga Termurah',
                cheapestPick,
                'Kandidat dengan nominal harga terendah di marketplace',
                'EXACT'
            );
        } else {
            hide(els.cheapestSection);
        }

        const remaining = balanceByMarketplace(prioritized.filter(c => c !== bestPick && c !== cheapestPick));
        if (remaining.length > 0 && els.otherResultsSection) {
            const displayCount = Math.min(remaining.length, MAX_DISPLAY_CANDIDATES);
            els.otherResultsSection.innerHTML = `
                <div class="section-title-wrap" style="margin-bottom: 6px;">
                    <h3 class="section-title font-heading">Alternatif Lainnya (${displayCount})</h3>
                </div>
                <div class="other-deals-list">
                    ${remaining.slice(0, MAX_DISPLAY_CANDIDATES).map(o => {
                        const m = getMarketplaceBadge(o.marketplace || (o.url ? new window.SearchClient().getMarketplace(o.url) : 'Marketplace'));
                        const sStatus = o.spec_status || o.specStatus || 'EXACT';
                        const sInfo = specMap[sStatus] || specMap.EXACT;
                        const imgOtherHtml = o.imageUrl
                            ? `<img src="${o.imageUrl}" alt="${o.title || 'Produk'}" class="other-deal-thumb" data-fallback-thumb="1" /><div class="other-deal-thumb-placeholder" style="display:none;">${PRODUCT_FALLBACK_SVG}</div>`
                            : `<div class="other-deal-thumb-placeholder">${PRODUCT_FALLBACK_SVG}</div>`;
                        const hasPrice = o.price && o.price >= 100;
                        const priceDisplay = hasPrice
                            ? `<span class="other-deal-price">${formatPrice(o.price)}</span>`
                            : `<span class="deal-card-check-price">Lihat Harga di Toko</span>`;

                        return `
                            <div class="other-deal-item">
                                <div style="display: flex; gap: 10px; align-items: flex-start;">
                                    ${imgOtherHtml}
                                    <div style="flex: 1; min-width: 0;">
                                        <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                                            <div style="display: flex; align-items: center; gap: 6px;">
                                                <span class="badge-marketplace ${m.cls}">${m.label}</span>
                                                <span class="status-badge ${sInfo.cls}">${sInfo.text}</span>
                                            </div>
                                            ${priceDisplay}
                                        </div>
                                        <div class="other-deal-title" style="margin-top: 4px;">
                                            ${o.title}
                                        </div>
                                        <a href="${o.url || '#'}" target="_blank" rel="noopener noreferrer" class="marketplace-candidate-link">
                                            Kunjungi Toko
                                        </a>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
            show(els.otherResultsSection);
        } else {
            hide(els.otherResultsSection);
        }
    }
}

/**
 * Master Renderer: Menggambar seluruh data dari cache atau hasil analisis
 */
function renderAll(data, tabId) {
    if (!data) return;
    currentAnalysisData = data;
    const { marketplace, product, reviewSummary, evaluation, searchResults, ultimateDeal } = data;

    renderOriginalProduct(product, marketplace);

    if (product.warrantyAudit) {
        renderWarrantyInfo(product.warrantyAudit);
    }

    if (product.similarRecommendations) {
        renderSimilarRecs(product.similarRecommendations);
    }

    if (reviewSummary) {
        renderReviewSummary(reviewSummary, tabId, product?.reviews || reviewSummary?.rawReviews);
    }

    renderCrossMarketDeals(evaluation, searchResults || [], product.price || 0);
    if (searchResults && searchResults.length > 0) {
        renderNativeCandidates(searchResults);
    }

    if (ultimateDeal) {
        renderDealChecker(ultimateDeal);
    }
}

// =========================================================================
// PIPELINE ANALISIS UTAMA
// =========================================================================

async function analyze(tab) {
    if (!tab || !tab.id) {
        throw new Error('Tidak ada tab aktif.');
    }
    currentActiveTabId = tab.id;

    // 1. Deteksi Halaman
    console.log('[SI:Pipeline] Step 1: Deteksi halaman marketplace...');
    setLoadingState(true, 'Mendeteksi halaman produk...');
    let detection = null;
    try {
        detection = await sendMessage(tab.id, { action: 'DETECT_PAGE' });
    } catch (e) {
        console.error('[SI:Pipeline] DETECT_PAGE error:', e);
        throw e;
    }

    if (!detection || !detection.isProduct) {
        const reason = (detection && detection.reason) ? detection.reason : 'Buka halaman produk di Shopee, Tokopedia, atau Lazada.';
        throw new Error(reason);
    }

    const marketplace = detection.marketplace || 'Shopee';
    console.log(`[SI:Pipeline] Halaman produk terdeteksi di: ${marketplace}`);

    // 2. Ekstraksi Data Produk (Layer 1-3 God-Level Scraper)
    console.log('[SI:Pipeline] Step 2: Ekstraksi data produk...');
    setLoadingState(true, `Mengekstrak data produk dari ${marketplace}...`);
    let extraction = null;
    try {
        extraction = await sendMessage(tab.id, { action: 'EXTRACT_PRODUCT' });
    } catch (e) {
        console.error('[SI:Pipeline] EXTRACT_PRODUCT error:', e);
        throw e;
    }

    if (!extraction || !extraction.success || !extraction.product) {
        const errDetail = (extraction && extraction.error) ? extraction.error : `Gagal membaca informasi produk dari ${marketplace}.`;
        throw new Error(errDetail);
    }

    const product = extraction.product;
    console.log('[SI:Pipeline] Produk berhasil diekstrak:', {
        title: product.title,
        price: product.price,
        rating: product.rating,
        reviewsCount: product.reviewCount,
        hasInitialSimilar: (product.similarRecommendations || []).length
    });

    // Segera tampilkan Hero dan Warranty
    renderOriginalProduct(product, marketplace);
    if (product.warrantyAudit) renderWarrantyInfo(product.warrantyAudit);

    // =====================================================================
    // Branch A: Review Intelligence (Force Render & Wait + Groq AI)
    // =====================================================================
    show(els.reviewSummarySection);
    show(els.reviewLoadingIndicator);
    hide(els.reviewEmptyMessage);
    hide(els.reviewRisksContainer);
    hide(els.reviewProsConsGrid);

    const reviewPromise = (async () => {
        let reviews = [];
        try {
            console.log('[SI:Reviews] Memulai ekstraksi ulasan pembeli via Content Script...');
            let reviewRes = await sendMessage(tab.id, { action: 'EXTRACT_REVIEWS' });
            reviews = (reviewRes && Array.isArray(reviewRes.reviews)) ? reviewRes.reviews : [];
            console.log(`[SI:Reviews] Ekstraksi tahap 1: ditemukan ${reviews.length} ulasan.`);

            // Two-Stage Retry: Jika ulasan masih 0, tunggu 1.2 detik lalu ulangi sekali lagi
            // guna mengantisipasi delay IntersectionObserver dan dynamic render Shopee
            if (reviews.length === 0) {
                console.log('[SI:Reviews] Ulasan 0 di tahap 1, menunggu 1.2s untuk Two-Stage Retry...');
                await new Promise(resolve => setTimeout(resolve, 1200));
                reviewRes = await sendMessage(tab.id, { action: 'EXTRACT_REVIEWS' });
                reviews = (reviewRes && Array.isArray(reviewRes.reviews)) ? reviewRes.reviews : [];
                console.log(`[SI:Reviews] Ekstraksi tahap 2 (Retry): ditemukan ${reviews.length} ulasan.`);
            }

            if (reviews.length === 0) {
                const emptyData = {
                    status: 'NO_REVIEWS',
                    pros: [],
                    cons: [],
                    risks: [],
                    confidence: 'LOW',
                    message: 'Belum ada ulasan pembeli yang dapat dianalisis untuk produk ini.'
                };
                renderReviewSummary(emptyData, tab.id, []);
                return emptyData;
            }

            console.log(`[SI:Reviews] Mengirim ${reviews.length} ulasan ke Groq AI untuk dianalisis...`);
            let summary = null;
            try {
                const ai = new window.AIClient();
                summary = await ai.summarizeReviews(product.title, reviews);
                console.log('[SI:Reviews] Ringkasan ulasan Groq sukses:', summary);
            } catch (aiErr) {
                console.warn('[SI:Reviews] Groq summarizeReviews gagal:', aiErr);
                summary = null;
            }

            // Jika AI gagal mengembalikan hasil (null/error) atau pros & cons kosong padahal ulasan mentah ada
            if (!summary || summary.status !== 'SUCCESS' || (!summary.pros?.length && !summary.cons?.length)) {
                console.warn('[SI:Reviews] AI gagal menghasilkan ringkasan. Mengaktifkan fallback ulasan asli.');
                const fallbackData = {
                    status: 'FALLBACK_RAW',
                    rawReviews: reviews,
                    pros: [],
                    cons: [],
                    risks: [],
                    confidence: reviews.length >= 5 ? 'MEDIUM' : 'LOW',
                    fallbackMessage: 'AI gagal merangkum, tetapi berikut adalah ulasan asli dari pembeli:'
                };
                renderReviewSummary(fallbackData, tab.id, reviews);
                return fallbackData;
            }

            renderReviewSummary(summary, tab.id, reviews);
            return summary;
        } catch (err) {
            console.warn('[SI:Reviews] Review Intelligence error:', err);
            // Fallback juga jika terjadi exception tak terduga, selama ulasan mentah ada
            if (reviews && Array.isArray(reviews) && reviews.length > 0) {
                const fallbackData = {
                    status: 'FALLBACK_RAW',
                    rawReviews: reviews,
                    pros: [],
                    cons: [],
                    risks: [],
                    confidence: reviews.length >= 5 ? 'MEDIUM' : 'LOW',
                    fallbackMessage: 'AI gagal merangkum, tetapi berikut adalah ulasan asli dari pembeli:'
                };
                renderReviewSummary(fallbackData, tab.id, reviews);
                return fallbackData;
            }
            hide(els.reviewLoadingIndicator);
            show(els.reviewEmptyMessage);
            if (els.reviewEmptyMessage) {
                els.reviewEmptyMessage.textContent = `Analisis ulasan terkendala: ${err.message || 'Gagal memproses ulasan'}`;
            }
            return null;
        }
    })();

    // =====================================================================
    // Branch B: Native Recommendations ("Kamu Mungkin Juga Suka")
    // =====================================================================
    show(els.similarRecsSection);
    show(els.similarRecsLoading);
    hide(els.similarRecsEmpty);

    const nativeRecsPromise = (async () => {
        let recs = Array.isArray(product.similarRecommendations) && product.similarRecommendations.length > 0
            ? product.similarRecommendations
            : [];

        if (recs.length === 0) {
            console.log('[SI:Native] Rekomendasi di hero kosong, mencoba asinkron EXTRACT_SIMILAR_RECS...');
            try {
                const recRes = await sendMessage(tab.id, {
                    action: 'EXTRACT_SIMILAR_RECS',
                    product: { title: product.title, price: product.price }
                });
                if (recRes && Array.isArray(recRes.recommendations) && recRes.recommendations.length > 0) {
                    recs = recRes.recommendations;
                }
            } catch (e) {
                console.warn('[SI:Native] Async EXTRACT_SIMILAR_RECS error:', e);
            }
        }

        console.log(`[SI:Native] Rekomendasi native diperoleh: ${recs.length} item.`);
        renderSimilarRecs(recs);
        product.similarRecommendations = recs;
        return recs;
    })();

    // =====================================================================
    // Branch C: Cross-Market Deals melalui ProviderRegistry (Exa + Magpie)
    // =====================================================================
    show(els.crossMarketSection);
    show(els.crossMarketLoading);
    hide(els.crossMarketEmpty);

    const crossMarketPromise = (async () => {
        const crossMarketStartedAt = Date.now();
        const { exaKey, magpieKey, groqKey, geminiKey } = await chrome.storage.local.get([
            'exaKey', 'magpieKey', 'groqKey', 'geminiKey'
        ]);

        let aiData = null;
        try {
            console.log('[SI:AI] Menjalankan understandProduct (cache per URL + Groq -> Gemini failover)...');
            const ai = new window.AIClient();
            aiData = await getCachedProductUnderstanding(product, ai, { groqKey, geminiKey });
            console.log('[SI:AI] understandProduct sukses:', aiData);
        } catch (e) {
            console.warn('[SI:AI] understandProduct gagal, menggunakan fallback title:', e);
        }

        let searchResults = [];
        const searchClient = new window.SearchClient();
        const searchQuery = aiData?.clean_query || aiData?.search_query || product.title || '';

        try {
            if (!exaKey && !magpieKey) {
                if (els.crossMarketEmptyText) {
                    els.crossMarketEmptyText.textContent = 'Isi Exa API Key atau Magpie API Key di menu Settings untuk mencari alternatif lintas marketplace.';
                }
            } else {
                const registry = new window.ProviderRegistry();
                const exaProvider = new window.ExaProvider({ apiKey: exaKey || null });
                registry.registerProvider(exaProvider);

                if (typeof window.MagpieProvider === 'function') {
                    registry.registerProvider(new window.MagpieProvider({ apiKey: magpieKey || null }));
                }
                if (typeof window.ShopeeNativeProvider === 'function') {
                    registry.registerProvider(new window.ShopeeNativeProvider(window.shopeeManifest || null));
                }
                if (typeof window.TokopediaNativeProvider === 'function') {
                    registry.registerProvider(new window.TokopediaNativeProvider(window.tokopediaManifest || null));
                }
                if (typeof window.LazadaNativeProvider === 'function') {
                    registry.registerProvider(new window.LazadaNativeProvider(window.lazadaManifest || null));
                }
                if (typeof window.BlibliNativeProvider === 'function') {
                    registry.registerProvider(new window.BlibliNativeProvider(window.blibliManifest || null));
                }

                const remainingForDiscovery = Math.max(4000, 15000 - (Date.now() - crossMarketStartedAt));
                const discovery = await registry.discoverCrossMarketCandidates(product, {
                    aiData,
                    rawProduct: product,
                    fingerprint: aiData,
                    maxShopeeHydrate: 3,
                    partitioned: true,
                    numResultsPerDomain: 8,
                    enablePassiveHtmlRescue: true,
                    enableNativeFallback: true,
                    nativeFallbackMarkets: ['blibli', 'shopee'],
                    totalBudgetMs: remainingForDiscovery
                });
                searchResults = (Array.isArray(discovery?.candidates) ? discovery.candidates : []).slice(0, MAX_DISPLAY_CANDIDATES);
                console.log('[SI:Discovery] Hasil Cascade Union (Resep H):', discovery?.telemetry);

                if (searchResults.length > 0
                    && searchResults.some(c => c.price === null || !c.imageUrl)
                    && (Date.now() - crossMarketStartedAt) < 12000) {
                    try {
                        if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                            const enrichRes = await new Promise((resolve) => {
                                chrome.runtime.sendMessage({
                                    action: 'ENRICH_MISSING_DATA',
                                    candidates: searchResults
                                }, (res) => resolve(res));
                            });
                            if (enrichRes && enrichRes.success && Array.isArray(enrichRes.candidates)) {
                                searchResults = enrichRes.candidates.slice(0, MAX_DISPLAY_CANDIDATES);
                            }
                        }
                    } catch (enrichErr) {
                        console.warn('[SI:Discovery] Deep Enrichment fallback error:', enrichErr);
                    }
                }
            }
        } catch (e) {
            console.error('[SI:Discovery] Search alternatives error:', e);
            if (els.crossMarketEmptyText) {
                els.crossMarketEmptyText.textContent = `Pencarian alternatif gagal: ${e.message}`;
            }
        }

        // Telemetry Debug Audit
        const countByMarket = (items, filterFn = () => true) => {
            const counts = { shopee: 0, tokopedia: 0, lazada: 0, blibli: 0 };
            for (const it of items) {
                if (!filterFn(it)) continue;
                const m = (it.marketplace || it.source || (it.url ? searchClient.getMarketplace(it.url) : '')).toLowerCase();
                for (const k of Object.keys(counts)) {
                    if (m.includes(k)) counts[k]++;
                }
            }
            return counts;
        };

        console.info('[ShoppingIntel:SearchAudit]', {
            tier: 'four-api-standalone',
            query: searchQuery,
            tierQueries: [searchQuery],
            rawPerMarketplace: countByMarket(searchResults),
            pdpFilterPassed: countByMarket(searchResults, it => it.isDirectProduct !== false),
            gatekeeperPassed: countByMarket(searchResults),
            afterDeepEnrichment: countByMarket(searchResults, it => it.price !== null || it.imageUrl)
        });

        let evaluation = null;
        if (searchResults && searchResults.length > 0) {
            try {
                console.log('[SI:AI] Mengevaluasi kandidat deals (Gemini -> Groq -> deterministik)...');
                const ai = new window.AIClient();
                evaluation = await ai.evaluateDeals(product, searchResults, aiData, { groqKey, geminiKey });
                console.log('[SI:AI] evaluateDeals sukses:', evaluation);
            } catch (e) {
                console.warn('[SI:AI] evaluateDeals gagal, masuk mode fallback deterministik:', e);
            }
        }

        renderCrossMarketDeals(evaluation, searchResults, product.price);
        if (searchResults && searchResults.length > 0) {
            renderNativeCandidates(searchResults);
        }
        return { aiData, searchResults, evaluation };
    })();

    // Eksekusi Semua Cabang Paralel
    console.log('[SI:Pipeline] Step 3: Menjalankan cabang analisis paralel...');
    const [reviewSettled, nativeSettled, crossMarketSettled] = await Promise.allSettled([
        reviewPromise,
        nativeRecsPromise,
        crossMarketPromise
    ]);

    const reviewSummary = reviewSettled.status === 'fulfilled' ? reviewSettled.value : null;
    const nativeRecs = nativeSettled.status === 'fulfilled' ? nativeSettled.value : [];
    const dealsResult = crossMarketSettled.status === 'fulfilled'
        ? crossMarketSettled.value
        : { aiData: null, searchResults: [], evaluation: null };
    const { aiData, searchResults, evaluation } = dealsResult;

    // =====================================================================
    // Branch D: Ultimate Deal Checker (BUY / CHECK / WAIT)
    // =====================================================================
    console.log('[SI:DealChecker] Menghitung Ultimate Deal Score...');
    setLoadingState(true, 'Menghitung Deal Score...');
    let ultimateDeal = null;
    try {
        const ai = new window.AIClient();
        const combinedRecs = [
            ...(nativeRecs || []),
            ...(searchResults || [])
        ];
        ultimateDeal = await ai.evaluateUltimateDeal(product, combinedRecs, reviewSummary, aiData);
        console.log('[SI:DealChecker] Ultimate Deal Score:', ultimateDeal.dealScore, ultimateDeal.verdict);
        renderDealChecker(ultimateDeal);
    } catch (e) {
        console.warn('[SI:DealChecker] evaluateUltimateDeal error:', e);
    }

    return {
        marketplace,
        product,
        reviewSummary,
        aiData,
        searchResults,
        evaluation,
        ultimateDeal
    };
}

async function analyzeAndCache(tab) {
    const cacheKey = cacheKeyFor(tab);
    try {
        const data = await analyze(tab);
        renderAll(data, tab.id);
        try {
            await chrome.storage.local.set({ [cacheKey]: data });
        } catch (e) { }
    } catch (err) {
        console.error('[Shopping Intelligence] analyze error:', err);
        renderError(err.message || 'Terjadi kesalahan saat menganalisis produk.', err.isConnectionError);
    } finally {
        setLoadingState(false);
    }
}

async function onReanalyze() {
    if (isProcessing) return;
    const tab = await getActiveTab();
    if (!tab) {
        renderError('Tidak ada tab aktif.');
        return;
    }
    const cacheKey = cacheKeyFor(tab);
    await chrome.storage.local.remove([cacheKey]);
    await analyzeAndCache(tab);
}

let lastAnalyzedNormUrl = '';

function resetPanelState() {
    currentAnalysisData = null;
    currentCandidatesList = [];
    activeMarketplaceTab = 'all';

    document.querySelectorAll('.marketplace-tab-btn').forEach(b => {
        const isAll = b.getAttribute('data-source') === 'all';
        b.classList.toggle('active', isAll);
        b.setAttribute('aria-selected', isAll ? 'true' : 'false');
    });

    [
        els.errorState,
        els.originalProduct,
        els.dealCheckerSection,
        els.reviewSummarySection,
        els.warrantySection,
        els.crossMarketSection,
        els.similarRecsSection,
        els.bestValueSection,
        els.cheapestSection,
        els.otherResultsSection
    ].forEach(el => hide(el));

    if (els.searchResults) els.searchResults.innerHTML = '';
    if (els.similarRecsList) els.similarRecsList.innerHTML = '';
    setLoadingState(true, 'Mendeteksi halaman produk...');
}

async function handleTabOrUrlChange(tab, { force = false } = {}) {
    if (!tab || !tab.id) return;
    const normUrl = normalizeProductUrl(tab.url || '');
    if (!force && tab.id === currentActiveTabId && normUrl && normUrl === lastAnalyzedNormUrl) {
        return;
    }

    currentActiveTabId = tab.id;
    lastAnalyzedNormUrl = normUrl;
    resetPanelState();

    const cacheKey = cacheKeyFor(tab);
    const cached = await chrome.storage.local.get([cacheKey]);
    if (!force && cached && isCacheValidForTab(cached[cacheKey], tab)) {
        console.log('[Shopping Intelligence] Strict Cache Hit:', cacheKey);
        renderAll(cached[cacheKey], tab.id);
        setLoadingState(false);
        return;
    }

    await analyzeAndCache(tab);
}

// === Lifecycle Init ===
async function init() {
    await loadKeys();

    if (els.reanalyzeBtn) {
        els.reanalyzeBtn.addEventListener('click', onReanalyze);
    }
    if (els.saveKeysBtn) {
        els.saveKeysBtn.addEventListener('click', saveKeys);
    }
    if (els.testApisBtn) {
        els.testApisBtn.addEventListener('click', onTestApisClick);
    }
    if (els.nativeSearchBtn) {
        els.nativeSearchBtn.addEventListener('click', onNativeSearchClick);
    }
    if (els.exaSearchBtn) {
        els.exaSearchBtn.addEventListener('click', onExaSearchClick);
    }
    if (els.saveToWatchlistBtn) {
        els.saveToWatchlistBtn.addEventListener('click', onSaveToWatchlistClick);
    }
    if (els.verifyWarrantyDeepBtn) {
        els.verifyWarrantyDeepBtn.addEventListener('click', onVerifyWarrantyDeepClick);
    }

    // Phase 6 (T6.7): Aktifkan listener Realtime & sinkronisasi Web Command Center
    initWebCommandCenterSync();

    // Inisialisasi Tab Navigation Marketplace (CR-005)
    const tabBtns = document.querySelectorAll('.marketplace-tab-btn');
    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            tabBtns.forEach(b => {
                b.classList.remove('active');
                b.setAttribute('aria-selected', 'false');
            });
            btn.classList.add('active');
            btn.setAttribute('aria-selected', 'true');
            activeMarketplaceTab = btn.getAttribute('data-source') || 'all';
            renderMarketplaceTabResults();
        });
    });

    // Listener perubahan tab & navigasi URL/SPA (mencegah stale state antar produk)
    if (typeof chrome !== 'undefined' && chrome.tabs) {
        if (chrome.tabs.onActivated?.addListener) {
            chrome.tabs.onActivated.addListener(async ({ tabId }) => {
                try {
                    const tab = await chrome.tabs.get(tabId);
                    if (tab) await handleTabOrUrlChange(tab);
                } catch (_) { }
            });
        }
        if (chrome.tabs.onUpdated?.addListener) {
            chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
                if (tabId === currentActiveTabId && (changeInfo.url || changeInfo.status === 'complete')) {
                    handleTabOrUrlChange(tab);
                }
            });
        }
    }

    const tab = await getActiveTab();
    if (!tab) {
        renderError('Tidak ada tab aktif.');
        return;
    }
    await handleTabOrUrlChange(tab);
}

const MAX_DISPLAY_CANDIDATES = 15;
const understandProductCache = new Map();

async function getCachedProductUnderstanding(product, ai, keys) {
    const rawUrl = product?.url || '';
    const canonUrl = (typeof window !== 'undefined' && typeof window.canonicalizeUrl === 'function' && rawUrl)
        ? window.canonicalizeUrl(rawUrl)
        : rawUrl.split('?')[0];
    const cacheKey = canonUrl ? `si_ai_norm_${canonUrl}` : null;

    if (cacheKey && understandProductCache.has(cacheKey)) {
        return understandProductCache.get(cacheKey);
    }

    if (cacheKey && typeof chrome !== 'undefined' && chrome.storage?.local) {
        try {
            const stored = await chrome.storage.local.get([cacheKey]);
            const entry = stored?.[cacheKey];
            if (entry && entry.aiData && (Date.now() - (entry.savedAt || 0) < 86400000)) {
                understandProductCache.set(cacheKey, entry.aiData);
                return entry.aiData;
            }
        } catch (_) { }
    }

    const aiData = await ai.understandProduct(product, keys);
    if (cacheKey && aiData) {
        understandProductCache.set(cacheKey, aiData);
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
            try {
                await chrome.storage.local.set({ [cacheKey]: { aiData, savedAt: Date.now() } });
            } catch (_) { }
        }
    }
    return aiData;
}

function handleThumbnailError(event) {
    const img = event?.target;
    if (!img || img.tagName !== 'IMG') return;
    if (img.dataset && img.dataset.fallbackThumb === '1') {
        img.style.display = 'none';
        const next = img.nextElementSibling;
        if (next) next.style.display = 'flex';
    }
}

if (typeof document !== 'undefined') {
    document.addEventListener('error', handleThumbnailError, true);
    document.addEventListener('DOMContentLoaded', init);
}

// =========================================================================
// SECTION 6: NATIVE SEARCH PROTOCOL ORCHESTRATION (PHASE 3)
// =========================================================================

// State untuk Tabbed Marketplace Navigation (CR-005)
let currentCandidatesList = [];
let activeMarketplaceTab = 'all';

/**
 * Mengelompokkan kandidat produk berdasarkan marketplace sumber (CR-005)
 * @param {Array<object>} candidates 
 * @returns {{ all: Array, shopee: Array, tokopedia: Array, lazada: Array, blibli: Array, exa: Array }}
 */
function groupCandidatesBySource(candidates) {
    const groups = {
        all: [],
        shopee: [],
        tokopedia: [],
        lazada: [],
        blibli: [],
        exa: []
    };

    if (!Array.isArray(candidates)) return groups;

    for (const cand of candidates) {
        if (!cand) continue;
        groups.all.push(cand);

        const src = (cand.source || cand.marketplace || '').toLowerCase().trim();
        const prov = (cand.provenance || '').toLowerCase().trim();

        if (src.includes('shopee')) {
            groups.shopee.push(cand);
        } else if (src.includes('tokopedia') || src.includes('tokped')) {
            groups.tokopedia.push(cand);
        } else if (src.includes('lazada')) {
            groups.lazada.push(cand);
        } else if (src.includes('blibli')) {
            groups.blibli.push(cand);
        } else if (src === 'exa') {
            groups.exa.push(cand);
        }

        // Kandidat dari Exa Fallback juga dimasukkan ke tab Exa
        if (prov === 'exa-fallback' && src !== 'exa') {
            groups.exa.push(cand);
        }
    }

    return groups;
}

/**
 * Membuat kartu produk alternatif dengan gaya Playful Geometric (CR-005)
 * WAJIB menampilkan: Gambar produk (kotak border hitam 2px), Judul, Harga, Rating, dan Nama Toko.
 */
function createCandidateCard(cand, showMarketplaceBadge = false) {
    const item = document.createElement('div');
    item.className = 'marketplace-candidate-card';

    const formattedPrice = (cand.price && cand.price >= 100)
        ? formatPrice(cand.price)
        : 'Lihat Harga di Toko';

    const ratingBadge = (cand.rating && cand.rating > 0)
        ? `Rating ${Number(cand.rating).toFixed(1)}`
        : 'Rating -';

    const shopName = cand.shopName
        || cand.seller
        || cand.raw?.shop_name
        || cand.raw?.seller
        || 'Toko Resmi';

    const rawMarket = cand.marketplace || cand.source || (cand.url ? new window.SearchClient().getMarketplace(cand.url) : 'Marketplace');
    const market = getMarketplaceBadge(rawMarket);

    const imgHtml = cand.imageUrl
        ? `<img src="${cand.imageUrl}" alt="${cand.title || 'Produk'}" class="marketplace-candidate-img" data-fallback-thumb="1" /><div class="marketplace-candidate-img-placeholder" style="display:none;">${PRODUCT_FALLBACK_SVG}</div>`
        : `<div class="marketplace-candidate-img-placeholder">${PRODUCT_FALLBACK_SVG}</div>`;

    const badgeHtml = showMarketplaceBadge
        ? `<span class="badge-marketplace ${market.cls}">${market.label}</span>`
        : '';

    const cleanMarketLabel = market.label || 'Toko';

    item.innerHTML = `
        ${imgHtml}
        <div class="marketplace-candidate-info">
            <div class="marketplace-candidate-meta-row">
                ${badgeHtml}
                <span class="marketplace-candidate-shop" title="${shopName}">${shopName}</span>
            </div>
            <div class="marketplace-candidate-title" title="${cand.title || ''}">
                ${cand.title || 'Tanpa Judul'}
            </div>
            <div class="marketplace-candidate-bottom-row">
                <span class="marketplace-candidate-price">${formattedPrice}</span>
                <span class="marketplace-candidate-rating">${ratingBadge}</span>
            </div>
            <a href="${cand.url || '#'}" target="_blank" rel="noopener noreferrer" class="marketplace-candidate-link">
                Buka di ${cleanMarketLabel}
            </a>
        </div>
    `;
    return item;
}

/**
 * Merender daftar hasil kandidat berdasarkan tab marketplace yang aktif (CR-005)
 */
function renderMarketplaceTabResults() {
    if (!els.searchResults) return;
    els.searchResults.innerHTML = '';

    const groups = groupCandidatesBySource(currentCandidatesList);
    const activeCandidates = groups[activeMarketplaceTab] || [];

    if (activeCandidates.length === 0) {
        let emptyMsg = 'Tidak ada produk alternatif ditemukan.';
        if (activeMarketplaceTab === 'shopee') emptyMsg = 'Tidak ada produk ditemukan di Shopee';
        else if (activeMarketplaceTab === 'tokopedia') emptyMsg = 'Tidak ada produk ditemukan di Tokopedia';
        else if (activeMarketplaceTab === 'lazada') emptyMsg = 'Tidak ada produk ditemukan di Lazada';
        else if (activeMarketplaceTab === 'blibli') emptyMsg = 'Tidak ada produk ditemukan di Blibli';
        else if (activeMarketplaceTab === 'exa') emptyMsg = 'Tidak ada produk ditemukan di Exa';

        els.searchResults.innerHTML = `
            <div class="marketplace-empty-notice font-heading" style="font-size: 0.82rem; color: #64748B; padding: 18px 12px; text-align: center; border: 2px dashed #CBD5E1; border-radius: 12px; background: #F8FAFC;">
                ${emptyMsg}
            </div>
        `;
        return;
    }

    const showBadge = (activeMarketplaceTab === 'all');
    activeCandidates.forEach(cand => {
        const card = createCandidateCard(cand, showBadge);
        els.searchResults.appendChild(card);
    });
}

function renderNativeCandidates(candidates = []) {
    currentCandidatesList = Array.isArray(candidates) ? candidates : [];
    renderMarketplaceTabResults();
}

async function onNativeSearchClick() {
    if (!currentAnalysisData || !currentAnalysisData.product) {
        alert('Harap tunggu analisis produk selesai sebelum mencari rekomendasi native.');
        return;
    }

    const product = currentAnalysisData.product;
    const aiData = currentAnalysisData.aiData || {};

    // 1. Cek Rate Limiting (Maks 1x per 2 menit per user per marketplace)
    const now = Date.now();
    const rateLimitKey = 'rate_limit_shopee_native';
    const lastSearch = (await chrome.storage.local.get([rateLimitKey]))?.[rateLimitKey] || 0;
    const elapsed = now - lastSearch;

    if (elapsed < 120000) {
        const remainingSec = Math.ceil((120000 - elapsed) / 1000);
        alert(`Harap tunggu ${remainingSec} detik lagi sebelum memicu pencarian native Shopee berikutnya.`);
        return;
    }

    // 2. Cek Cache 30 Menit: (fingerprint, marketplace)
    const brand = aiData?.brand || product.brand || 'unknown';
    const model = aiData?.model || product.model || '';
    const cacheKey = `native_cache_${brand}_${model}_shopee`.replace(/\s+/g, '_').toLowerCase();

    const cachedData = (await chrome.storage.local.get([cacheKey]))?.[cacheKey];
    if (cachedData && cachedData.candidates && (now - cachedData.timestamp < 1800000)) {
        console.log('[Shopping Intelligence] Native Search Cache Hit (<30 menit):', cacheKey);
        hide(els.searchBlocked);
        hide(els.searchProgress);
        renderNativeCandidates(cachedData.candidates);
        return;
    }

    // 3. Tampilkan UI Progress
    show(els.searchProgress);
    hide(els.searchBlocked);
    if (els.searchProgressText) {
        els.searchProgressText.textContent = 'Membuka pencarian Shopee sebentar. Jangan tutup tab ini...';
    }
    if (els.searchResults) {
        els.searchResults.innerHTML = '';
    }

    try {
        const manifest = window.shopeeManifest;
        const provider = new window.ShopeeNativeProvider(manifest);

        const candidates = await provider.search(product, {
            fingerprint: aiData,
            timeout: 15000
        });

        // Simpan Cache 30 menit & Perbarui Rate Limit
        await chrome.storage.local.set({
            [cacheKey]: { candidates: candidates, timestamp: now },
            [rateLimitKey]: now
        });

        hide(els.searchProgress);
        renderNativeCandidates(candidates);

    } catch (err) {
        hide(els.searchProgress);
        console.warn('[Shopping Intelligence] Native search error:', err);

        if (err.status === 'BLOCKED') {
            show(els.searchBlocked);
            if (els.manualOpenLink) {
                const queryText = (aiData?.search_query || product.title || '').trim();
                els.manualOpenLink.href = `https://shopee.co.id/search?keyword=${encodeURIComponent(queryText)}`;
            }
        } else if (err.status === 'CANCELLED_BY_USER') {
            if (els.searchResults) {
                els.searchResults.innerHTML = `
                    <div style="font-size: 0.8rem; color: #EA580C; background: #FFF7ED; border: 1.5px solid #FDBA74; border-radius: 8px; padding: 8px;">
                        ⚠️ Tab Shopee ditutup sebelum selesai membaca hasil. Tekan tombol lagi jika ingin mencari ulang.
                    </div>
                `;
            }
        } else if (err.status === 'TIMEOUT') {
            if (els.searchResults) {
                els.searchResults.innerHTML = `
                    <div style="font-size: 0.8rem; color: #64748B; background: #F8FAFC; border: 1.5px solid #CBD5E1; border-radius: 8px; padding: 8px;">
                        ⏱️ Halaman Shopee membutuhkan waktu hidrasi lebih lama dari biasanya. Coba cari ulang atau gunakan tombol Exa di bawah.
                    </div>
                `;
            }
        } else {
            if (els.searchResults) {
                els.searchResults.innerHTML = `
                    <div style="font-size: 0.8rem; color: #DC2626; background: #FEF2F2; border: 1.5px solid #FCA5A5; border-radius: 8px; padding: 8px;">
                        ❌ Terjadi kesalahan: ${err.message}
                    </div>
                `;
            }
        }
    }
}

async function onExaSearchClick() {
    if (!currentAnalysisData || !currentAnalysisData.product) {
        alert('Harap tunggu analisis produk selesai sebelum mencari alternatif.');
        return;
    }

    const product = currentAnalysisData.product;
    const aiData = currentAnalysisData.aiData || null;

    show(els.searchProgress);
    hide(els.searchBlocked);
    if (els.searchProgressText) {
        els.searchProgressText.textContent = 'Mencari alternatif melalui Exa Neural Search...';
    }

    try {
        const { exaKey } = await chrome.storage.local.get(['exaKey']);
        const exaProvider = new window.ExaProvider({ apiKey: exaKey });

        const rawResults = await exaProvider.search(product, {
            aiData: aiData,
            rawProduct: product
        });

        let normalized = rawResults.map(r => {
            return window.CandidateNormalizer.normalizeCandidate(r, r.marketplace, 'exa-fallback', { allowNullPrice: true });
        }).filter(Boolean);

        // Deep Enrichment trigger untuk kandidat tanpa harga / gambar (ADR-09 / CR-006)
        if (normalized.some(c => c.price === null || !c.imageUrl)) {
            if (els.searchProgressText) {
                els.searchProgressText.textContent = 'Mengambil detail harga & gambar (Deep Enrichment)...';
            }
            try {
                if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                    const enrichRes = await new Promise((resolve) => {
                        chrome.runtime.sendMessage({
                            action: 'ENRICH_MISSING_DATA',
                            candidates: normalized
                        }, (res) => resolve(res));
                    });
                    if (enrichRes && enrichRes.success && Array.isArray(enrichRes.candidates)) {
                        normalized = enrichRes.candidates;
                    }
                }
            } catch (enrichErr) {
                console.warn('[SI:Exa] Deep Enrichment failed or skipped:', enrichErr);
            }
        }

        // Telemetry Audit Logging (CR-006)
        const auditData = exaProvider.lastSearchAudit || {};
        const countByMarket = (items, filterFn = () => true) => {
            const counts = { shopee: 0, tokopedia: 0, lazada: 0, blibli: 0 };
            for (const it of items) {
                if (!filterFn(it)) continue;
                const m = (it.marketplace || it.source || (it.url ? new window.SearchClient().getMarketplace(it.url) : '')).toLowerCase();
                for (const k of Object.keys(counts)) {
                    if (m.includes(k)) counts[k]++;
                }
            }
            return counts;
        };

        console.info('[ShoppingIntel:SearchAudit]', {
            tier: 'exa-fallback',
            query: auditData.query || aiData?.clean_query || product.title,
            tierQueries: auditData.tierQueries || [auditData.query || product.title],
            rawPerMarketplace: auditData.rawPerMarketplace || countByMarket(rawResults),
            pdpFilterPassed: auditData.pdpFilterPassed || countByMarket(rawResults),
            gatekeeperPassed: auditData.gatekeeperPassed || countByMarket(normalized),
            afterDeepEnrichment: countByMarket(normalized, it => it.price !== null || it.imageUrl)
        });

        hide(els.searchProgress);
        renderNativeCandidates(normalized);

    } catch (err) {
        hide(els.searchProgress);
        if (els.searchResults) {
            els.searchResults.innerHTML = `
                <div style="font-size: 0.8rem; color: #DC2626; background: #FEF2F2; border: 1.5px solid #FCA5A5; border-radius: 8px; padding: 8px;">
                    ❌ Pencarian Exa gagal: ${err.message}
                </div>
            `;
        }
    }
}

// Runtime Message Listener untuk Progress Updates
if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message) => {
        if (message.action === 'SEARCH_PROGRESS') {
            if (els.searchProgressText) {
                if (message.current && message.total) {
                    els.searchProgressText.textContent = `${message.message} (${message.current}/${message.total})`;
                } else {
                    els.searchProgressText.textContent = message.message;
                }
            }
        }
    });
}

// Auto-cancel on Sidepanel Unload / Close
if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => {
        try {
            chrome.runtime.sendMessage({ action: 'CANCEL_NATIVE_SEARCH', reason: 'sidepanel_closed' });
        } catch (e) { }
    });

    window.groupCandidatesBySource = groupCandidatesBySource;
    window.renderNativeCandidates = renderNativeCandidates;
}

// =========================================================================
// PHASE 6 (T6.7): WEB COMMAND CENTER SYNC, REALTIME & ASSISTIVE CART
// =========================================================================
let sidepanelRealtimeSocket = null;
let sidepanelHeartbeatTimer = null;

function renderBundleChecklist(bundle) {
    if (!bundle || !els.assistiveCartSection || !els.assistiveCartList) return;
    const items = Array.isArray(bundle.items) ? bundle.items : [];
    if (items.length === 0) return;

    els.assistiveCartList.innerHTML = '';
    items.forEach((item) => {
        const li = document.createElement('li');
        li.style.cssText = 'border: 2px solid #000; border-radius: 10px; background: #fff; padding: 8px; display: flex; flex-direction: column; gap: 4px;';

        const row = document.createElement('label');
        row.style.cssText = 'display: flex; align-items: flex-start; gap: 8px; cursor: pointer; font-size: 0.8rem;';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = item.cart_prep_status === 'CHECKED';

        const textWrap = document.createElement('div');
        const titleDiv = document.createElement('div');
        titleDiv.style.fontWeight = '700';
        titleDiv.textContent = `[${item.role_label || 'Produk'}] ${item.title || '-'}`;

        const metaDiv = document.createElement('div');
        metaDiv.style.cssText = 'font-size: 0.74rem; color: #475569;';
        const variantPart = item.selected_variant ? `Varian: ${item.selected_variant} · ` : '';
        metaDiv.textContent = `${variantPart}${(item.marketplace || '').toUpperCase()} · Rp ${Number(item.price || 0).toLocaleString('id-ID')}`;

        textWrap.appendChild(titleDiv);
        textWrap.appendChild(metaDiv);
        row.appendChild(checkbox);
        row.appendChild(textWrap);
        li.appendChild(row);

        const targetUrl = item.product_url || item.url;
        if (targetUrl) {
            const link = document.createElement('a');
            link.href = targetUrl;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.style.cssText = 'font-size: 0.72rem; font-weight: 700; color: #6D28D9; text-decoration: underline;';
            link.textContent = 'Buka Tab Produk untuk Checkout Manual ↗';
            li.appendChild(link);
        }

        els.assistiveCartList.appendChild(li);
    });

    show(els.assistiveCartSection);
}

async function onSaveToWatchlistClick() {
    if (!currentAnalysisData || !currentAnalysisData.product) {
        if (els.watchlistSyncFeedback) {
            show(els.watchlistSyncFeedback);
            els.watchlistSyncFeedback.textContent = 'Analisis produk belum selesai. Buka halaman produk terlebih dahulu.';
        }
        return;
    }

    if (els.saveToWatchlistBtn) els.saveToWatchlistBtn.disabled = true;
    if (els.watchlistSyncFeedback) {
        show(els.watchlistSyncFeedback);
        els.watchlistSyncFeedback.textContent = 'Menyimpan produk ke Watchlist...';
    }

    try {
        const res = await new Promise((resolve) => {
            chrome.runtime.sendMessage({
                action: 'SYNC_PRODUCT_TO_WATCHLIST',
                product: currentAnalysisData.product,
                allowLocalDevBypass: true
            }, (reply) => resolve(reply));
        });

        if (els.watchlistSyncFeedback) {
            if (res && res.success) {
                els.watchlistSyncFeedback.textContent = '✅ Tersimpan ke Smart Watchlist! Pantau grafik di Web Command Center.';
            } else {
                els.watchlistSyncFeedback.textContent = `⚠️ ${res?.error || 'Gagal menyimpan ke Watchlist.'}`;
            }
        }
    } catch (err) {
        if (els.watchlistSyncFeedback) {
            els.watchlistSyncFeedback.textContent = `❌ ${err.message}`;
        }
    } finally {
        if (els.saveToWatchlistBtn) els.saveToWatchlistBtn.disabled = false;
    }
}

/**
 * Menghubungkan listener Supabase Realtime aktif selama Side Panel terbuka
 * agar sinyal READY_FOR_CHECKOUT langsung diterima tanpa menunggu alarm SW.
 */
function connectSidepanelRealtime(session, WebSocketCtor = (typeof WebSocket !== 'undefined' ? WebSocket : null)) {
    if (!session?.supabaseUrl || !session?.supabaseAnonKey || !session?.accessToken || !WebSocketCtor) {
        return null;
    }

    try {
        if (sidepanelRealtimeSocket) {
            sidepanelRealtimeSocket.close();
            sidepanelRealtimeSocket = null;
        }
        if (sidepanelHeartbeatTimer) {
            clearInterval(sidepanelHeartbeatTimer);
            sidepanelHeartbeatTimer = null;
        }

        const wsBase = session.supabaseUrl.replace(/^https?:\/\//i, (m) => (m.toLowerCase().startsWith('https') ? 'wss://' : 'ws://'));
        const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(session.supabaseAnonKey)}&vsn=1.0.0`;
        const ws = new WebSocketCtor(wsUrl);
        sidepanelRealtimeSocket = ws;

        ws.addEventListener('open', () => {
            ws.send(JSON.stringify({
                topic: 'realtime:public:bundles',
                event: 'phx_join',
                payload: {
                    config: {
                        postgres_changes: [
                            { event: 'UPDATE', schema: 'public', table: 'bundles' }
                        ]
                    },
                    access_token: session.accessToken
                },
                ref: '1'
            }));

            sidepanelHeartbeatTimer = setInterval(() => {
                if (ws.readyState === 1) {
                    ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: 'hb' }));
                }
            }, 25000);
        });

        ws.addEventListener('message', (evt) => {
            try {
                const msg = JSON.parse(evt.data);
                const record = msg?.payload?.data?.record || msg?.payload?.record;
                if (record && record.status === 'READY_FOR_CHECKOUT') {
                    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                        chrome.runtime.sendMessage({ action: 'POLL_PENDING_BUNDLES' });
                    }
                }
            } catch (e) { }
        });

        return ws;
    } catch (err) {
        return null;
    }
}

async function onVerifyWarrantyDeepClick() {
    if (!currentAnalysisData || !currentAnalysisData.product) {
        return;
    }
    if (!els.warrantyDeepResult || !els.verifyWarrantyDeepBtn) return;

    const { exaKey } = await chrome.storage.local.get(['exaKey']);
    if (!exaKey) {
        show(els.warrantyDeepResult);
        els.warrantyDeepResult.textContent = '⚠️ Isi Exa API Key di menu Settings untuk menjalankan Audit Garansi Resmi.';
        return;
    }

    els.verifyWarrantyDeepBtn.disabled = true;
    show(els.warrantyDeepResult);
    els.warrantyDeepResult.textContent = 'Memeriksa kebijakan garansi resmi melalui Exa Deep Search...';

    try {
        const exaProvider = new window.ExaProvider({ apiKey: exaKey });
        const prod = currentAnalysisData.product;
        const aiData = currentAnalysisData.aiData || {};
        const res = await exaProvider.verifyWarranty({
            title: prod.title,
            brand: aiData.brand || prod.brand || '',
            model: aiData.model || prod.model || ''
        });

        const content = res?.content;
        const grounding = Array.isArray(res?.grounding) ? res.grounding : [];

        if (!content) {
            els.warrantyDeepResult.textContent = 'Tidak ditemukan informasi garansi resmi yang terstruktur.';
            return;
        }

        const citationsHtml = grounding
            .flatMap(g => (Array.isArray(g.citations) ? g.citations : []))
            .slice(0, 3)
            .map(c => `<li><a href="${c.url}" target="_blank" rel="noopener noreferrer" style="color:#0284C7;text-decoration:underline;">${c.title || c.url}</a></li>`)
            .join('');

        els.warrantyDeepResult.innerHTML = `
            <div style="font-weight:700; margin-bottom:4px;">
                ${content.hasOfficialWarranty ? '✅ Kebijakan Garansi Resmi Terverifikasi' : '⚠️ Perlu Verifikasi Garansi'}
                (${content.warrantyPeriod || '-'})
            </div>
            <div style="color:#334155; margin-bottom:4px;">${content.summary || '-'}</div>
            ${citationsHtml ? `<ul style="margin:4px 0 0 16px; padding:0;">${citationsHtml}</ul>` : ''}
        `;
    } catch (err) {
        els.warrantyDeepResult.textContent = `❌ Audit garansi gagal: ${err.message}`;
    } finally {
        els.verifyWarrantyDeepBtn.disabled = false;
    }
}

function initWebCommandCenterSync() {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return;

    chrome.storage.local.get(['supabaseSession', 'activeBundleChecklist'], (data) => {
        if (data?.activeBundleChecklist) {
            renderBundleChecklist(data.activeBundleChecklist);
        }
        if (data?.supabaseSession) {
            show(els.webCommandCenterBar);
            connectSidepanelRealtime(data.supabaseSession);
        } else {
            hide(els.webCommandCenterBar);
        }
    });

    if (chrome.runtime?.onMessage?.addListener) {
        chrome.runtime.onMessage.addListener((message) => {
            if (message?.action === 'BUNDLE_CHECKLIST_READY' && message.bundle) {
                renderBundleChecklist(message.bundle);
            }
        });
    }

    if (chrome.storage?.onChanged?.addListener) {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local') return;
            if (changes.supabaseSession?.newValue) {
                connectSidepanelRealtime(changes.supabaseSession.newValue);
            }
            if (changes.activeBundleChecklist?.newValue) {
                renderBundleChecklist(changes.activeBundleChecklist.newValue);
            }
        });
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        MAX_DISPLAY_CANDIDATES,
        getCachedProductUnderstanding,
        normalizeProductUrl,
        cacheKeyFor,
        isCacheValidForTab,
        groupCandidatesBySource,
        renderNativeCandidates,
        renderBundleChecklist,
        connectSidepanelRealtime
    };
}
