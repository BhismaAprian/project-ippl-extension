/**
 * extension/sidepanel/sidepanel.js
 * 
 * Controller utama untuk Chrome Side Panel "Shopping Intelligence Companion":
 * - Render Hero Product (Judul, Harga, Seller, Badges)
 * - Section 1: Weighted Deal Checker (BUY / CHECK / WAIT, 40-40-20 weighted score)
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
    reviewDashboardSyncStatus: document.getElementById('reviewDashboardSyncStatus'),
    saveReviewsToDashboardBtn: document.getElementById('saveReviewsToDashboardBtn'),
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

    // Smart Cross-Market Deals (Exa Cloud + Groq + DeepSearch 30s)
    crossMarketSection: document.getElementById('crossMarketSection'),
    crossMarketCountBadge: document.getElementById('crossMarketCountBadge'),
    crossMarketLoading: document.getElementById('crossMarketLoading'),
    deepSearchTimerText: document.getElementById('deepSearchTimerText'),
    deepSearchStopBtn: document.getElementById('deepSearchStopBtn'),
    deepSearchProgressBar: document.getElementById('deepSearchProgressBar'),
    deepSearchProgressFill: document.getElementById('deepSearchProgressFill'),
    deepSearchStageText: document.getElementById('deepSearchStageText'),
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

    // Phase 6 (T6.7) & v1.8.0 Cloud Account Card
    cloudAccountBar: document.getElementById('cloudAccountBar'),
    cloudAuthBadge: document.getElementById('cloudAuthBadge'),
    cloudAuthUserLabel: document.getElementById('cloudAuthUserLabel'),
    connectGoogleBtn: document.getElementById('connectGoogleBtn'),
    cloudSyncNowBtn: document.getElementById('cloudSyncNowBtn'),
    cloudSyncStatusText: document.getElementById('cloudSyncStatusText'),
    webCommandCenterBar: document.getElementById('webCommandCenterBar'),
    openWebCommandCenterLink: document.getElementById('openWebCommandCenterLink'),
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
    searchResults: document.getElementById('search-results'),

    // Pinned Session Banner & Progressive SRP Collector
    backToSrpBtn: document.getElementById('backToSrpBtn'),
    otherTabBanner: document.getElementById('otherTabBanner'),
    otherTabLabel: document.getElementById('otherTabLabel'),
    switchToActiveTabBtn: document.getElementById('switchToActiveTabBtn'),
    dismissOtherTabBtn: document.getElementById('dismissOtherTabBtn'),
    srpCollectorSection: document.getElementById('srpCollectorSection'),
    srpMarketBadge: document.getElementById('srpMarketBadge'),
    srpKeywordLabel: document.getElementById('srpKeywordLabel'),
    srpToggleMinimizeBtn: document.getElementById('srpToggleMinimizeBtn'),
    srpStatusText: document.getElementById('srpStatusText'),
    srpProgressCount: document.getElementById('srpProgressCount'),
    srpProgressBar: document.getElementById('srpProgressBar'),
    srpProgressFill: document.getElementById('srpProgressFill'),
    srpNoticeBox: document.getElementById('srpNoticeBox'),
    srpStartBtn: document.getElementById('srpStartBtn'),
    srpCollect200Btn: document.getElementById('srpCollect200Btn'),
    srpOpenDashboardBtn: document.getElementById('srpOpenDashboardBtn'),
    srpPauseBtn: document.getElementById('srpPauseBtn'),
    srpMoreBtn: document.getElementById('srpMoreBtn'),
    srpRestartBtn: document.getElementById('srpRestartBtn'),
    srpStopBtn: document.getElementById('srpStopBtn'),
    srpMarketOpportunityCard: document.getElementById('srpMarketOpportunityCard'),
    srpOppCategory: document.getElementById('srpOppCategory'),
    srpOppScoreNum: document.getElementById('srpOppScoreNum'),
    srpOppSubCards: document.getElementById('srpOppSubCards'),
    srpSummary6Grid: document.getElementById('srpSummary6Grid'),
    srpValidateExaGeminiBtn: document.getElementById('srpValidateExaGeminiBtn'),
    srpExaDiagBox: document.getElementById('srpExaDiagBox'),
    srpGeminiStrategyBox: document.getElementById('srpGeminiStrategyBox'),
    srpChartsCard: document.getElementById('srpChartsCard'),
    srpMetricSelect: document.getElementById('srpMetricSelect'),
    srpAgeChart: document.getElementById('srpAgeChart'),
    srpPriceChart: document.getElementById('srpPriceChart'),
    chartTooltip: document.getElementById('chartTooltip'),
    srpSummaryGrid: document.getElementById('srpSummaryGrid'),
    srpStatCount: document.getElementById('srpStatCount'),
    srpStatMin: document.getElementById('srpStatMin'),
    srpStatMedian: document.getElementById('srpStatMedian'),
    srpStatMax: document.getElementById('srpStatMax'),
    srpToolbar: document.getElementById('srpToolbar'),
    srpFilterOfficial: document.getElementById('srpFilterOfficial'),
    srpFilterRating: document.getElementById('srpFilterRating'),
    srpFilterGatekeeper: document.getElementById('srpFilterGatekeeper'),
    srpExportCsvBtn: document.getElementById('srpExportCsvBtn'),
    srpCopyJsonBtn: document.getElementById('srpCopyJsonBtn'),
    srpHistoryWrap: document.getElementById('srpHistoryWrap'),
    srpHistoryTitle: document.getElementById('srpHistoryTitle'),
    srpHistoryChips: document.getElementById('srpHistoryChips'),
    srpResultsList: document.getElementById('srpResultsList'),
    srpPaginationBar: document.getElementById('srpPaginationBar'),
    otherResultsPaginationBar: document.getElementById('otherResultsPaginationBar'),
    searchResultsPaginationBar: document.getElementById('searchResultsPaginationBar'),

    // v1.9.0 - Unified Bento Buyer Workspace & Settings Drawer
    settingsDrawerToggleBtn: document.getElementById('settingsDrawerToggleBtn'),
    apiStatusDot: document.getElementById('apiStatusDot'),
    settingsDrawerOverlay: document.getElementById('settingsDrawerOverlay'),
    settingsDrawer: document.getElementById('settingsDrawer'),
    settingsDrawerCloseBtn: document.getElementById('settingsDrawerCloseBtn'),
    quickActionsBar: document.getElementById('quickActionsBar'),
    quickProjectBtn: document.getElementById('quickProjectBtn'),
    buyerWorkspace: document.getElementById('buyer-workspace'),
    buyerSubTabs: document.getElementById('buyerSubTabs'),
    copilotSection: document.getElementById('copilotSection'),
    copilotAnswerWrap: document.getElementById('copilotAnswerWrap'),
    copilotCloseAnswerBtn: document.getElementById('copilotCloseAnswerBtn'),
    copilotModeBadge: document.getElementById('copilotModeBadge'),
    copilotQuickChips: document.getElementById('copilotQuickChips'),
    copilotInput: document.getElementById('copilotInput'),
    copilotAskBtn: document.getElementById('copilotAskBtn'),
    copilotAnswerBox: document.getElementById('copilotAnswerBox'),
    variantReviewSection: document.getElementById('variantReviewSection'),
    variantReviewBadge: document.getElementById('variantReviewBadge'),
    variantReviewList: document.getElementById('variantReviewList'),
    projectPickerOverlay: document.getElementById('projectPickerOverlay'),
    projectPickerCloseBtn: document.getElementById('projectPickerCloseBtn'),
    projectPickerProductTitle: document.getElementById('projectPickerProductTitle'),
    projectPickerProductMeta: document.getElementById('projectPickerProductMeta'),
    projectPickerFolderList: document.getElementById('projectPickerFolderList'),
    projectPickerNewName: document.getElementById('projectPickerNewName'),
    projectPickerCreateBtn: document.getElementById('projectPickerCreateBtn'),
    projectPickerStatus: document.getElementById('projectPickerStatus')
} : {};

// Versi Manifest
try {
    if (els.version) els.version.textContent = 'v' + chrome.runtime.getManifest().version;
} catch (e) { }

// State Mutex Flag, Single-Flight Anti-Loop Guard (v1.1.2), Pinned Session & SRP State
let isProcessing = false;
let isAnalyzing = false;
let currentRunId = 0;
let lastAnalyzedUrl = '';
let analyzeRunCount = 0;
let tabChangeDebounceTimer = null;
const DEEPSEARCH_TIMEOUT_MS = 30000;
let deepSearchControl = {
    active: false,
    cancelled: false,
    runId: 0,
    timerId: null,
    startedAt: 0,
    collected: [],
    product: null
};
let currentActiveTabId = null;
let currentAnalysisData = null;
let pendingOtherTab = null;
let pinnedSession = {
    tabId: null,
    url: '',
    normUrl: '',
    product: null,
    analysis: null,
    isLocked: false
};
const SRP_HISTORY_STORAGE_KEY = 'si_srp_history';
let srpState = {
    tabId: null,
    marketplace: '',
    keyword: '',
    pageUrl: '',
    currentPage: 1,
    autoPaginate: false,
    status: 'idle',
    targetCount: 40,
    estimatedTotal: 80,
    notice: '',
    items: [],
    excludedIds: [],
    minimized: false,
    filters: {
        official: false,
        ratingHigh: false,
        gatekeeper: false
    },
    pendingDeleteKey: null,
    activeSessionId: null,
    exaCrossMarket: [],
    geminiInsight: null,
    history: []
};
let lastSrpContext = null;

function setSidePanelContextMode(mode) {
    if (mode === 'SRP' || mode === 'HOME') {
        show(els.srpCollectorSection);
        hide(els.buyerWorkspace);
        hide(els.originalProduct);
        hide(els.quickActionsBar);
        hide(els.backToSrpBtn);
        hide(els.copilotSection);
        hide(els.errorState);
    } else {
        hide(els.srpCollectorSection);
        show(els.buyerWorkspace);
        show(els.copilotSection);
        if (els.backToSrpBtn) {
            if (lastSrpContext && lastSrpContext.url && lastSrpContext.keyword) {
                els.backToSrpBtn.textContent = `← Kembali ke Riset "${lastSrpContext.keyword}"`;
                show(els.backToSrpBtn);
            } else {
                hide(els.backToSrpBtn);
            }
        }
    }
}

function formatShortRupiah(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return '-';
    if (n >= 1000000) {
        const jt = (n / 1000000).toFixed(n >= 10000000 ? 1 : 2).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1').replace('.', ',');
        return `Rp ${jt} jt`;
    }
    if (n >= 1000) {
        return `Rp ${Math.round(n / 1000).toLocaleString('id-ID')} rb`;
    }
    return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

// === State Helpers ===
function show(el) {
    if (el) el.classList.remove('hidden');
}

function hide(el) {
    if (el) el.classList.add('hidden');
}

function setGlobalLoading(isLoading, message = 'Menganalisis...') {
    isProcessing = Boolean(isLoading);

    if (els.reanalyzeBtn) {
        els.reanalyzeBtn.disabled = Boolean(isLoading);
        els.reanalyzeBtn.classList.toggle('disabled', Boolean(isLoading));
    }
    if (els.saveKeysBtn) {
        els.saveKeysBtn.disabled = Boolean(isLoading);
    }

    if (isLoading) {
        show(els.loadingState);
        if (els.loadingText) els.loadingText.textContent = message;
        hide(els.errorState);
    } else {
        hide(els.loadingState);
        // Guard 5 (v1.1.2): Pastikan seluruh skeleton loading ikut disembunyikan saat loading selesai
        hide(els.reviewLoadingIndicator);
        stopDeepSearchProgress();
        hide(els.similarRecsLoading);
        hide(els.searchProgress);
    }
}

function updateDeepSearchProgress(stageLabel, pct = 15) {
    if (els.deepSearchStageText && stageLabel) {
        els.deepSearchStageText.textContent = stageLabel;
    }
    const clamped = Math.max(5, Math.min(100, Math.round(pct)));
    if (els.deepSearchProgressFill) {
        els.deepSearchProgressFill.style.width = `${clamped}%`;
    }
    if (els.deepSearchProgressBar) {
        els.deepSearchProgressBar.setAttribute('aria-valuenow', String(clamped));
    }
}

function startDeepSearchProgress(runId, product, initialStage = '1/4 Menyaring query umum...') {
    stopDeepSearchProgress();
    deepSearchControl = {
        active: true,
        cancelled: false,
        runId,
        timerId: null,
        startedAt: Date.now(),
        collected: [],
        product: product || null
    };
    show(els.crossMarketSection);
    show(els.crossMarketLoading);
    hide(els.crossMarketEmpty);
    updateDeepSearchProgress(initialStage, 15);
    if (els.deepSearchTimerText) {
        els.deepSearchTimerText.textContent = 'Memindai lintas marketplace... 0d / maks 30d';
    }
    if (els.deepSearchStopBtn) {
        els.deepSearchStopBtn.disabled = false;
    }
    deepSearchControl.timerId = setInterval(() => {
        if (!deepSearchControl.active || deepSearchControl.cancelled) return;
        const elapsedSec = Math.min(30, Math.floor((Date.now() - deepSearchControl.startedAt) / 1000));
        if (els.deepSearchTimerText) {
            els.deepSearchTimerText.textContent = `Memindai lintas marketplace... ${elapsedSec}d / maks 30d`;
        }
    }, 500);
}

function stopDeepSearchProgress() {
    if (deepSearchControl.timerId) {
        clearInterval(deepSearchControl.timerId);
        deepSearchControl.timerId = null;
    }
    deepSearchControl.active = false;
    hide(els.crossMarketLoading);
}

function onStopDeepSearchClick() {
    if (!deepSearchControl.active) {
        hide(els.crossMarketLoading);
        return;
    }
    deepSearchControl.cancelled = true;
    if (els.deepSearchStopBtn) els.deepSearchStopBtn.disabled = true;
    try {
        chrome.runtime?.sendMessage?.({ action: 'CANCEL_NATIVE_SEARCH', reason: 'user_stop_deepsearch' });
    } catch (_) { }
    const partial = Array.isArray(deepSearchControl.collected) ? [...deepSearchControl.collected] : [];
    const origPrice = deepSearchControl.product?.price || 0;
    stopDeepSearchProgress();
    if (partial.length > 0) {
        renderCrossMarketDeals(null, partial, origPrice);
        renderNativeCandidates(partial);
    } else if (els.crossMarketEmptyText) {
        els.crossMarketEmptyText.textContent = 'DeepSearch dihentikan oleh pengguna sebelum kandidat ditemukan.';
        show(els.crossMarketEmpty);
    }
}

const setLoadingState = setGlobalLoading;

/**
 * Helper hard timeout agar tidak ada Promise IPC / API yang menggantung selamanya (v1.1.1).
 */
function withTimeout(promise, timeoutMs, label = 'Operasi') {
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
            const err = new Error(`${label} melebihi batas waktu (${timeoutMs} ms).`);
            err.isTimeout = true;
            reject(err);
        }, timeoutMs);
    });
    return Promise.race([Promise.resolve(promise), timeoutPromise]).finally(() => {
        if (timer) clearTimeout(timer);
    });
}

function isSupportedMarketplaceUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
        const u = new URL(rawUrl);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
        const h = u.hostname.toLowerCase();
        return h.includes('shopee.co.id')
            || h.includes('tokopedia.com')
            || h.includes('lazada.co.id')
            || h.includes('blibli.com');
    } catch (_) {
        return false;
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
    'shared/pdp-url-classifier.js',
    'adapters/base-adapter.js',
    'adapters/shopee-adapter.js',
    'adapters/tokopedia-adapter.js',
    'adapters/lazada-adapter.js',
    'adapters/blibli-adapter.js',
    'shared/ai-client.js',
    'content/marketplace-detector.js'
];

const SRP_SCRIPTS_TO_INJECT = [
    'shared/pdp-url-classifier.js',
    'shared/keyword-research-store.js',
    'manifest/marketplace-manifest/shopee.js',
    'manifest/marketplace-manifest/tokopedia.js',
    'manifest/marketplace-manifest/lazada.js',
    'manifest/marketplace-manifest/blibli.js',
    'content/native-search-parser.js',
    'content/srp-collector.js',
    'content/srp-inpage-overlay.js'
];

async function ensureSrpCollectorInjected(tabId) {
    if (!chrome.scripting || typeof chrome.scripting.executeScript !== 'function') {
        return false;
    }
    try {
        await chrome.scripting.executeScript({
            target: { tabId },
            files: SRP_SCRIPTS_TO_INJECT
        });
        await new Promise((resolve) => setTimeout(resolve, 150));
        return true;
    } catch (e) {
        console.warn(`[SI:SrpInject] Gagal menyuntikkan srp-collector ke tab ${tabId}:`, e);
        return false;
    }
}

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
 * Guard 3 (v1.1.2): Hard Promise.race timeout untuk chrome.tabs.sendMessage.
 * Selalu me-resolve { ok: false, error: 'TIMEOUT' | lastError } agar pipeline mustahil menggantung.
 */
function sendTabMessageWithTimeout(tabId, payload, timeoutMs = 4000) {
    let timer = null;
    const msgPromise = new Promise((resolve) => {
        try {
            chrome.tabs.sendMessage(tabId, payload, (response) => {
                if (chrome.runtime?.lastError) {
                    resolve({ ok: false, error: chrome.runtime.lastError.message || 'RUNTIME_ERROR' });
                    return;
                }
                resolve({ ok: true, data: response });
            });
        } catch (callErr) {
            resolve({ ok: false, error: callErr?.message || 'SEND_ERROR' });
        }
    });

    const timeoutPromise = new Promise((resolve) => {
        timer = setTimeout(() => {
            resolve({ ok: false, error: 'TIMEOUT' });
        }, timeoutMs);
    });

    return Promise.race([msgPromise, timeoutPromise]).finally(() => {
        if (timer) clearTimeout(timer);
    });
}

/**
 * Raw wrapper berbasis sendTabMessageWithTimeout
 */
async function sendRawMessage(tabId, message, timeoutMs = 4000) {
    const res = await sendTabMessageWithTimeout(tabId, message, timeoutMs);
    if (!res.ok) {
        const err = new Error(res.error || 'TIMEOUT');
        if (res.error === 'TIMEOUT') err.isTimeout = true;
        throw err;
    }
    return res.data;
}

/**
 * Resilient sendMessage (v1.1.2):
 * Jika error "Receiving end does not exist" terjadi, coba Auto-Inject 1x lalu retry.
 * Selalu terikat hard timeout Promise.race agar tidak pernah mengalami infinite loading.
 */
async function sendMessage(tabId, message, timeoutMs = 4000) {
    const first = await sendTabMessageWithTimeout(tabId, message, timeoutMs);
    if (first.ok) {
        return first.data;
    }

    const errMsg = String(first.error || '');
    const isConnErr = errMsg.includes('Receiving end does not exist') ||
        errMsg.includes('Could not establish connection');

    if (isConnErr) {
        console.warn(`[SI:Message] Content script tidak terdeteksi di tab ${tabId} (${errMsg}). Mencoba Auto-Inject...`);
        const injected = await ensureContentScriptInjected(tabId);
        if (injected) {
            const retry = await sendTabMessageWithTimeout(tabId, message, timeoutMs);
            if (retry.ok) {
                return retry.data;
            }
            console.error('[SI:Message] Retry sendMessage setelah Auto-Inject gagal:', retry.error);
        }

        const friendlyError = new Error('Harap refresh (F5) halaman marketplace, lalu coba lagi.');
        friendlyError.isConnectionError = true;
        throw friendlyError;
    }

    const err = new Error(errMsg || 'TIMEOUT');
    if (errMsg === 'TIMEOUT') err.isTimeout = true;
    throw err;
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

// === API Keys & Status Dot ===
function updateApiStatusDot(keysObj = {}) {
    if (!els.apiStatusDot) return;
    const count = ['exaKey', 'magpieKey', 'groqKey', 'geminiKey']
        .filter((k) => Boolean(String(keysObj[k] || '').trim())).length;
    els.apiStatusDot.classList.toggle('ok', count > 0);
    els.apiStatusDot.classList.toggle('warn', count === 0);
    els.apiStatusDot.title = count > 0
        ? `${count}/4 Kunci API tersimpan secara lokal`
        : 'Belum ada API Key aktif (mode lokal deterministik)';
}

async function loadKeys() {
    try {
        const { exaKey, magpieKey, groqKey, geminiKey } = await chrome.storage.local.get([
            'exaKey', 'magpieKey', 'groqKey', 'geminiKey'
        ]);
        if (els.inputExaKey) els.inputExaKey.value = exaKey || '';
        if (els.inputMagpieKey) els.inputMagpieKey.value = magpieKey || '';
        if (els.inputGroqKey) els.inputGroqKey.value = groqKey || '';
        if (els.inputGeminiKey) els.inputGeminiKey.value = geminiKey || '';
        updateApiStatusDot({ exaKey, magpieKey, groqKey, geminiKey });
    } catch (e) {
        console.error('[Shopping Intelligence] gagal baca API keys:', e);
    }
}

async function saveKeys() {
    try {
        const nextKeys = {
            exaKey: els.inputExaKey ? els.inputExaKey.value.trim() : '',
            magpieKey: els.inputMagpieKey ? els.inputMagpieKey.value.trim() : '',
            groqKey: els.inputGroqKey ? els.inputGroqKey.value.trim() : '',
            geminiKey: els.inputGeminiKey ? els.inputGeminiKey.value.trim() : ''
        };
        await chrome.storage.local.set(nextKeys);
        updateApiStatusDot(nextKeys);
        if (els.keyStatus) {
            els.keyStatus.textContent = '4 API Keys tersimpan di penyimpanan lokal.';
            setTimeout(() => { if (els.keyStatus) els.keyStatus.textContent = ''; }, 3000);
        }
    } catch (e) {
        console.error('[Shopping Intelligence] gagal simpan API keys:', e);
        if (els.keyStatus) els.keyStatus.textContent = 'Gagal menyimpan keys.';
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

let srpUiPage = 1;
const SRP_UI_PAGE_SIZE = 8;
let otherResultsPage = 1;
const OTHER_RESULTS_PAGE_SIZE = 6;
let searchResultsPage = 1;
const SEARCH_RESULTS_PAGE_SIZE = 6;

function renderCompactPagination(containerEl, totalItems, currentPage, pageSize, onPageChange) {
    if (!containerEl || typeof document === 'undefined') return 1;
    const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
    const safePage = Math.min(Math.max(1, currentPage), totalPages);
    containerEl.innerHTML = '';

    if (totalItems <= pageSize) {
        hide(containerEl);
        return safePage;
    }

    const start = (safePage - 1) * pageSize + 1;
    const end = Math.min(totalItems, safePage * pageSize);

    const info = document.createElement('span');
    info.className = 'compact-page-info';
    info.textContent = `${start}-${end} dari ${totalItems}`;
    containerEl.appendChild(info);

    const bar = document.createElement('div');
    bar.className = 'compact-page-btns';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'compact-page-btn';
    prevBtn.textContent = '<';
    prevBtn.disabled = safePage <= 1;
    prevBtn.setAttribute('aria-label', 'Halaman sebelumnya');
    prevBtn.addEventListener('click', () => onPageChange(Math.max(1, safePage - 1)));
    bar.appendChild(prevBtn);

    const winStart = Math.max(1, Math.min(safePage - 1, totalPages - 2));
    const winEnd = Math.min(totalPages, winStart + 2);
    for (let p = winStart; p <= winEnd; p++) {
        const pBtn = document.createElement('button');
        pBtn.type = 'button';
        pBtn.className = `compact-page-btn${p === safePage ? ' active' : ''}`;
        pBtn.textContent = String(p);
        pBtn.setAttribute('aria-current', p === safePage ? 'page' : 'false');
        pBtn.addEventListener('click', () => onPageChange(p));
        bar.appendChild(pBtn);
    }

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'compact-page-btn';
    nextBtn.textContent = '>';
    nextBtn.disabled = safePage >= totalPages;
    nextBtn.setAttribute('aria-label', 'Halaman berikutnya');
    nextBtn.addEventListener('click', () => onPageChange(Math.min(totalPages, safePage + 1)));
    bar.appendChild(nextBtn);

    containerEl.appendChild(bar);
    show(containerEl);
    return safePage;
}

/**
 * 2. Render Weighted Deal Checker (LAYAK BELI / PERLU CEK / TUNDA)
 */
function renderDealChecker(deal) {
    if (!els.dealCheckerSection || !deal) return;

    const verdict = deal.verdict || 'CHECK';
    const verdictLabels = { BUY: 'LAYAK BELI', CHECK: 'PERLU CEK', WAIT: 'TUNDA' };
    els.dealCheckerSection.className = `card card-deal verdict-${verdict.toLowerCase()}`;

    if (els.dealVerdictBadge) {
        els.dealVerdictBadge.className = `verdict-badge ${verdict.toLowerCase()}`;
        els.dealVerdictBadge.textContent = verdictLabels[verdict] || verdict;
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

    // Helper untuk membuat elemen ulasan interaktif yang bisa diklik (mendukung lintas tab bintang 1-2)
    const createClickableLi = (item) => {
        const li = document.createElement('li');
        li.textContent = item.text || String(item);
        li.title = 'Klik untuk otomatis scroll ke ulasan asli di Shopee';
        const matchedRaw = actualRaw.find((r) => (item.ref_id && r.cmtId === item.ref_id) || (item.index !== undefined && r.index === item.index));
        const starRating = item.starRating || matchedRaw?.starRating || matchedRaw?.rating || null;
        const starBucket = item.starBucket || matchedRaw?.starBucket || (starRating && starRating <= 2 ? `${starRating}_star` : 'all');

        li.addEventListener('click', () => {
            if (!tabId) return;
            sendMessage(tabId, {
                action: 'SCROLL_TO_REVIEW',
                cmtId: item.ref_id || matchedRaw?.cmtId || null,
                reviewIndex: item.index,
                starRating,
                starBucket,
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

        const starRating = typeof item === 'object' ? (item.starRating || item.rating || 5) : 5;
        const starBucket = typeof item === 'object' ? (item.starBucket || (starRating <= 2 ? `${starRating}_star` : 'all')) : 'all';

        li.addEventListener('click', () => {
            if (!tabId) return;
            sendMessage(tabId, {
                action: 'SCROLL_TO_REVIEW',
                cmtId: cmtId,
                reviewIndex: typeof item === 'object' && item.index !== undefined ? item.index : idx,
                starRating,
                starBucket,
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
 * Compact Horizontal List Card (v1.1.3): 64x64 kiri, judul 2 baris + harga + badge tengah, tombol Lihat kanan.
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

    recs.slice(0, 6).forEach(rec => {
        let safePrice = Number(rec.price);
        if (!Number.isFinite(safePrice) || safePrice <= 0) safePrice = null;
        if (safePrice !== null && safePrice > 100000000) {
            safePrice = Math.round(safePrice / 100000);
        }

        const card = document.createElement('div');
        card.className = 'compact-product-card similar-card';

        if (rec.imageUrl) {
            const img = document.createElement('img');
            img.className = 'compact-card-thumb similar-thumb';
            img.src = rec.imageUrl;
            img.alt = rec.title || 'Produk';
            img.dataset.fallbackThumb = '1';
            card.appendChild(img);

            const fallbackThumb = document.createElement('div');
            fallbackThumb.className = 'compact-card-thumb-placeholder';
            fallbackThumb.style.display = 'none';
            fallbackThumb.innerHTML = PRODUCT_FALLBACK_SVG;
            card.appendChild(fallbackThumb);
        } else {
            const fallbackThumb = document.createElement('div');
            fallbackThumb.className = 'compact-card-thumb-placeholder';
            fallbackThumb.innerHTML = PRODUCT_FALLBACK_SVG;
            card.appendChild(fallbackThumb);
        }

        const center = document.createElement('div');
        center.className = 'compact-card-body similar-meta';

        const title = document.createElement('div');
        title.className = 'compact-card-title similar-title';
        title.textContent = rec.title || '-';
        title.title = rec.title || '';
        center.appendChild(title);

        const priceRow = document.createElement('div');
        priceRow.className = 'compact-card-meta-row similar-bottom';

        const price = document.createElement('span');
        price.className = 'compact-card-price similar-price';
        price.textContent = safePrice ? formatPrice(safePrice) : (rec.rawPrice || 'Cek Toko');
        priceRow.appendChild(price);

        const badge = document.createElement('span');
        badge.className = 'badge-marketplace badge-shopee';
        badge.textContent = 'Shopee Native';
        priceRow.appendChild(badge);

        if (rec.rating) {
            const rating = document.createElement('span');
            rating.className = 'similar-rating-tag';
            rating.textContent = `${rec.rating}`;
            priceRow.appendChild(rating);
        }

        center.appendChild(priceRow);
        card.appendChild(center);

        const actionBtn = document.createElement('a');
        actionBtn.className = 'compact-card-cta similar-card-btn';
        actionBtn.href = rec.url || '#';
        actionBtn.target = '_blank';
        actionBtn.rel = 'noopener noreferrer';
        actionBtn.textContent = 'Lihat';
        card.appendChild(actionBtn);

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
            ? `<img src="${candidate.imageUrl}" alt="${candidate.title || 'Produk'}" class="compact-card-thumb deal-card-thumb" data-fallback-thumb="1" /><div class="compact-card-thumb-placeholder deal-card-thumb-placeholder" style="display:none;">${PRODUCT_FALLBACK_SVG}</div>`
            : `<div class="compact-card-thumb-placeholder deal-card-thumb-placeholder">${PRODUCT_FALLBACK_SVG}</div>`;

        const saveKey = registerSaveCandidate({
            ...candidate,
            marketplace: candidate.marketplace || market.label
        });

        container.innerHTML = `
            <div class="deal-card-header">
                <div class="deal-card-badges">
                    <span class="status-badge ${dealType === 'best' ? 'green' : 'yellow'}">${kindBadge}</span>
                    ${specInfo ? `<span class="status-badge ${specInfo.cls}">${specInfo.text}</span>` : ''}
                </div>
                ${savingsText ? `<span class="deal-card-savings">${savingsText}</span>` : ''}
            </div>
            <div class="compact-product-card compact-product-card-inline">
                ${imgHtml}
                <div class="compact-card-body">
                    <div class="compact-card-title deal-card-title" title="${escapeHtml(candidate.title || '')}">${escapeHtml(candidate.title || '')}</div>
                    <div class="compact-card-meta-row deal-card-price-row">
                        <span class="compact-card-price deal-card-price">${formatPrice(priceNum)}</span>
                        <span class="badge-marketplace ${market.cls}">${market.label}</span>
                    </div>
                    ${reason ? `<div class="deal-card-reason">${escapeHtml(reason)}</div>` : ''}
                </div>
                <div class="compact-card-actions">
                    <a href="${escapeHtml(candidate.url || '#')}" target="_blank" rel="noopener noreferrer" class="compact-card-cta">Lihat</a>
                    <button type="button" class="compact-card-save-btn" data-save-cand-key="${escapeHtml(saveKey)}">+ Riset</button>
                </div>
            </div>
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

        const renderPagedOthers = () => {
            if (!(others.length > 0 && els.otherResultsSection)) {
                hide(els.otherResultsSection);
                if (els.otherResultsPaginationBar) hide(els.otherResultsPaginationBar);
                return;
            }
            const capped = others.slice(0, MAX_DISPLAY_CANDIDATES);
            const totalPages = Math.max(1, Math.ceil(capped.length / OTHER_RESULTS_PAGE_SIZE));
            otherResultsPage = Math.min(Math.max(1, otherResultsPage), totalPages);
            const start = (otherResultsPage - 1) * OTHER_RESULTS_PAGE_SIZE;
            const visibleOthers = capped.slice(start, start + OTHER_RESULTS_PAGE_SIZE);

            els.otherResultsSection.innerHTML = `
                <div class="section-title-wrap" style="margin-bottom: 6px;">
                    <h3 class="section-title font-heading">Pilihan Toko Lainnya (${capped.length})</h3>
                </div>
                <div class="other-deals-list">
                    ${visibleOthers.map(o => {
                        const m = getMarketplaceBadge(o.marketplace || (o.url ? new window.SearchClient().getMarketplace(o.url) : 'Marketplace'));
                        const sStatus = o.spec_status || o.specStatus || 'EXACT';
                        const sInfo = specMap[sStatus] || specMap.EXACT;
                        const imgOtherHtml = o.imageUrl
                            ? `<img src="${o.imageUrl}" alt="${o.title || 'Produk'}" class="compact-card-thumb other-deal-thumb" data-fallback-thumb="1" /><div class="compact-card-thumb-placeholder other-deal-thumb-placeholder" style="display:none;">${PRODUCT_FALLBACK_SVG}</div>`
                            : `<div class="compact-card-thumb-placeholder other-deal-thumb-placeholder">${PRODUCT_FALLBACK_SVG}</div>`;
                        const hasPrice = o.price && o.price >= 100;
                        const priceDisplay = hasPrice
                            ? `<span class="compact-card-price other-deal-price">${formatPrice(o.price)}</span>`
                            : `<span class="deal-card-check-price">Cek Harga</span>`;

                        const saveKey = registerSaveCandidate({
                            ...o,
                            marketplace: o.marketplace || m.label
                        });

                        return `
                            <div class="compact-product-card other-deal-item">
                                ${imgOtherHtml}
                                <div class="compact-card-body">
                                    <div class="compact-card-title other-deal-title" title="${escapeHtml(o.title || '')}">${escapeHtml(o.title || '')}</div>
                                    <div class="compact-card-meta-row">
                                        ${priceDisplay}
                                        <span class="badge-marketplace ${m.cls}">${m.label}</span>
                                        <span class="status-badge ${sInfo.cls}">${sInfo.text}</span>
                                    </div>
                                </div>
                                <div class="compact-card-actions">
                                    <a href="${escapeHtml(o.url || '#')}" target="_blank" rel="noopener noreferrer" class="compact-card-cta">Lihat</a>
                                    <button type="button" class="compact-card-save-btn" data-save-cand-key="${escapeHtml(saveKey)}">+ Riset</button>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
            show(els.otherResultsSection);
            if (els.otherResultsPaginationBar) {
                renderCompactPagination(
                    els.otherResultsPaginationBar,
                    capped.length,
                    otherResultsPage,
                    OTHER_RESULTS_PAGE_SIZE,
                    (p) => {
                        otherResultsPage = p;
                        renderPagedOthers();
                    }
                );
            }
        };
        renderPagedOthers();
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
        const renderPagedFallbackOthers = () => {
            if (!(remaining.length > 0 && els.otherResultsSection)) {
                hide(els.otherResultsSection);
                if (els.otherResultsPaginationBar) hide(els.otherResultsPaginationBar);
                return;
            }
            const capped = remaining.slice(0, MAX_DISPLAY_CANDIDATES);
            const totalPages = Math.max(1, Math.ceil(capped.length / OTHER_RESULTS_PAGE_SIZE));
            otherResultsPage = Math.min(Math.max(1, otherResultsPage), totalPages);
            const start = (otherResultsPage - 1) * OTHER_RESULTS_PAGE_SIZE;
            const visibleOthers = capped.slice(start, start + OTHER_RESULTS_PAGE_SIZE);

            els.otherResultsSection.innerHTML = `
                <div class="section-title-wrap" style="margin-bottom: 6px;">
                    <h3 class="section-title font-heading">Pilihan Toko Lainnya (${capped.length})</h3>
                </div>
                <div class="other-deals-list">
                    ${visibleOthers.map(o => {
                        const m = getMarketplaceBadge(o.marketplace || (o.url ? new window.SearchClient().getMarketplace(o.url) : 'Marketplace'));
                        const sStatus = o.spec_status || o.specStatus || 'EXACT';
                        const sInfo = specMap[sStatus] || specMap.EXACT;
                        const imgOtherHtml = o.imageUrl
                            ? `<img src="${o.imageUrl}" alt="${o.title || 'Produk'}" class="compact-card-thumb other-deal-thumb" data-fallback-thumb="1" /><div class="compact-card-thumb-placeholder other-deal-thumb-placeholder" style="display:none;">${PRODUCT_FALLBACK_SVG}</div>`
                            : `<div class="compact-card-thumb-placeholder other-deal-thumb-placeholder">${PRODUCT_FALLBACK_SVG}</div>`;
                        const hasPrice = o.price && o.price >= 100;
                        const priceDisplay = hasPrice
                            ? `<span class="compact-card-price other-deal-price">${formatPrice(o.price)}</span>`
                            : `<span class="deal-card-check-price">Cek Harga</span>`;

                        const saveKey = registerSaveCandidate({
                            ...o,
                            marketplace: o.marketplace || m.label
                        });

                        return `
                            <div class="compact-product-card other-deal-item">
                                ${imgOtherHtml}
                                <div class="compact-card-body">
                                    <div class="compact-card-title other-deal-title" title="${escapeHtml(o.title || '')}">${escapeHtml(o.title || '')}</div>
                                    <div class="compact-card-meta-row">
                                        ${priceDisplay}
                                        <span class="badge-marketplace ${m.cls}">${m.label}</span>
                                        <span class="status-badge ${sInfo.cls}">${sInfo.text}</span>
                                    </div>
                                </div>
                                <div class="compact-card-actions">
                                    <a href="${escapeHtml(o.url || '#')}" target="_blank" rel="noopener noreferrer" class="compact-card-cta">Lihat</a>
                                    <button type="button" class="compact-card-save-btn" data-save-cand-key="${escapeHtml(saveKey)}">+ Riset</button>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
            show(els.otherResultsSection);
            if (els.otherResultsPaginationBar) {
                renderCompactPagination(
                    els.otherResultsPaginationBar,
                    capped.length,
                    otherResultsPage,
                    OTHER_RESULTS_PAGE_SIZE,
                    (p) => {
                        otherResultsPage = p;
                        renderPagedFallbackOthers();
                    }
                );
            }
        };
        renderPagedFallbackOthers();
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
    show(els.quickActionsBar);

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

    // v1.1.2: Sinkronisasi Buyer Workspace (Variant Pain Points & Riwayat Harga)
    updateBuyerWorkspaceFromAnalysis(data, tabId);
}

// =========================================================================
// PIPELINE ANALISIS UTAMA (v1.1.1 PROGRESSIVE STREAMING + HARD TIMEOUTS)
// =========================================================================

async function analyze(tab, runId = currentRunId) {
    if (!tab || !tab.id) {
        throw new Error('Tidak ada tab aktif.');
    }
    const isStaleRun = () => runId !== currentRunId;
    currentActiveTabId = tab.id;

    // Fast-path: halaman non-marketplace (chrome://, about:, situs lain) -> tampilkan Keyword Terakhir (N) jika ada
    if (tab.url && !isSupportedMarketplaceUrl(tab.url)) {
        if (typeof window.KeywordResearchStore?.getRecentKeywords === 'function') {
            const recent = await window.KeywordResearchStore.getRecentKeywords(12).catch(() => []);
            if (recent.length > 0) {
                srpState.history = recent;
                srpState.status = 'completed';
                srpState.items = recent[0].items || [];
                srpState.keyword = recent[0].keyword || '';
                srpState.marketplace = recent[0].marketplace || 'shopee';
                srpState.pageUrl = recent[0].url || '';
                srpState.activeSessionId = recent[0].id;
                srpState.currentPage = 1;
                setGlobalLoading(false);
                setSidePanelContextMode('HOME');
                renderSrpSection();
                return { pageType: 'SRP_HISTORY_HOME', tab };
            }
        }
        setSidePanelContextMode('PDP');
        throw new Error('Buka halaman produk atau pencarian di Shopee, Tokopedia, Lazada, atau Blibli untuk mulai menganalisis.');
    }

    // Fast-path klasifikasi URL SRP sebelum menunggu IPC agar halaman pencarian langsung terdeteksi (v1.2.0)
    const preClassify = (typeof window.PdpUrlClassifier?.classifyPageType === 'function' && tab.url)
        ? window.PdpUrlClassifier.classifyPageType(tab.url)
        : null;

    // 1. Deteksi Halaman (Hard Timeout 2500ms)
    console.log('[SI:Pipeline] Step 1: Deteksi halaman marketplace...');
    setGlobalLoading(true, 'Mendeteksi halaman...');
    let detection = null;
    try {
        detection = await sendMessage(tab.id, { action: 'DETECT_PAGE' }, 2500);
    } catch (e) {
        if (preClassify && preClassify.pageType === 'SRP') {
            detection = {
                isProduct: false,
                isSrp: true,
                pageType: 'SRP',
                marketplace: preClassify.marketplace,
                keyword: preClassify.keyword || '',
                url: tab.url
            };
        } else {
            console.error('[SI:Pipeline] DETECT_PAGE error:', e);
            throw e;
        }
    }
    if (isStaleRun()) return null;

    if ((!detection || (!detection.isProduct && !detection.isSrp && detection.pageType !== 'SRP')) && preClassify?.pageType === 'SRP') {
        detection = {
            isProduct: false,
            isSrp: true,
            pageType: 'SRP',
            marketplace: preClassify.marketplace,
            keyword: preClassify.keyword || '',
            url: tab.url
        };
    }

    if (!detection || (!detection.isProduct && !detection.isSrp && detection.pageType !== 'SRP')) {
        // Jika berada di beranda marketplace tapi punya sesi riset tersimpan, tampilkan Keyword Terakhir (N)
        if (typeof window.KeywordResearchStore?.getRecentKeywords === 'function') {
            const recent = await window.KeywordResearchStore.getRecentKeywords(12).catch(() => []);
            if (recent.length > 0) {
                srpState.history = recent;
                srpState.status = 'completed';
                srpState.items = recent[0].items || [];
                srpState.keyword = recent[0].keyword || '';
                srpState.marketplace = recent[0].marketplace || 'shopee';
                srpState.pageUrl = recent[0].url || '';
                srpState.activeSessionId = recent[0].id;
                srpState.currentPage = 1;
                setGlobalLoading(false);
                setSidePanelContextMode('HOME');
                renderSrpSection();
                return { pageType: 'SRP_HISTORY_HOME', tab };
            }
        }
        const reason = (detection && detection.reason) ? detection.reason : 'Buka halaman produk atau pencarian di Shopee, Tokopedia, Lazada, atau Blibli.';
        throw new Error(reason);
    }

    if (detection.isSrp || detection.pageType === 'SRP') {
        setGlobalLoading(false);
        return {
            pageType: 'SRP',
            detection,
            tab
        };
    }

    setSidePanelContextMode('PDP');

    pinnedSession = {
        tabId: tab.id,
        url: tab.url || '',
        normUrl: normalizeProductUrl(tab.url || ''),
        product: null,
        analysis: null,
        isLocked: true
    };

    const marketplace = detection.marketplace || 'Shopee';
    console.log(`[SI:Pipeline] Halaman produk terdeteksi di: ${marketplace}`);

    // 2. Ekstraksi Data Produk Inti (Hard Timeout 3000ms)
    console.log('[SI:Pipeline] Step 2: Ekstraksi data produk...');
    setGlobalLoading(true, `Mengekstrak data produk dari ${marketplace}...`);
    let extraction = null;
    try {
        extraction = await sendMessage(tab.id, { action: 'EXTRACT_PRODUCT' }, 3000);
    } catch (e) {
        console.error('[SI:Pipeline] EXTRACT_PRODUCT error:', e);
        throw e;
    }
    if (isStaleRun()) return null;

    if (!extraction || !extraction.success || !extraction.product) {
        const errDetail = (extraction && extraction.error) ? extraction.error : `Gagal membaca informasi produk dari ${marketplace}.`;
        throw new Error(errDetail);
    }

    const product = extraction.product;
    console.log('[SI:Pipeline] Produk berhasil diekstrak (First Paint <500ms):', {
        title: product.title,
        price: product.price,
        rating: product.rating,
        reviewsCount: product.reviewCount
    });

    // === PROGRESSIVE FIRST PAINT: Langsung matikan spinner utama & render Hero + Skor Awal ===
    hide(els.loadingState);
    renderOriginalProduct(product, marketplace);
    show(els.quickActionsBar);
    if (product.warrantyAudit) renderWarrantyInfo(product.warrantyAudit);

    // Hitung & tampilkan skor deterministik awal seketika
    let initialDeal = null;
    try {
        const aiInit = new window.AIClient();
        initialDeal = await aiInit.evaluateUltimateDeal(product, product.similarRecommendations || [], null, null);
        if (!isStaleRun()) renderDealChecker(initialDeal);
    } catch (_) { }

    currentAnalysisData = {
        marketplace,
        product,
        reviewSummary: null,
        aiData: null,
        searchResults: [],
        evaluation: null,
        ultimateDeal: initialDeal
    };
    updateBuyerWorkspaceFromAnalysis(currentAnalysisData, tab.id);

    // =====================================================================
    // Jalur 1 (Paralel Non-Blocking): Ulasan & Varian (Hard Timeout 3200ms + AI 6000ms, maxRetries = 1)
    // =====================================================================
    show(els.reviewSummarySection);
    show(els.reviewLoadingIndicator);
    hide(els.reviewEmptyMessage);
    hide(els.reviewRisksContainer);
    hide(els.reviewProsConsGrid);

    const reviewPromise = (async () => {
        let reviews = [];
        try {
            const reviewRes = await sendMessage(tab.id, { action: 'EXTRACT_REVIEWS', multiStar: true }, 6000);
            if (isStaleRun()) return null;
            reviews = (reviewRes && Array.isArray(reviewRes.reviews)) ? reviewRes.reviews : [];
            product.reviews = reviews;
            renderVariantPainPoints(reviews, tab.id);

            if (reviews.length === 0) {
                const emptyData = {
                    status: 'NO_REVIEWS',
                    pros: [],
                    cons: [],
                    risks: [],
                    confidence: 'LOW',
                    message: 'Belum ada ulasan teks cukup yang dapat dianalisis untuk produk ini.'
                };
                renderReviewSummary(emptyData, tab.id, []);
                if (els.reviewDashboardSyncStatus) {
                    els.reviewDashboardSyncStatus.className = 'review-sync-status is-warn';
                    els.reviewDashboardSyncStatus.textContent = 'Belum ada komentar terbaca · Gulir halaman lalu klik Simpan Ulasan';
                }
                return emptyData;
            }

            // Auto-save instan ke Dashboard (review_intelligence + seller_projects) tanpa menunggu DeepSearch 30 detik
            void persistAuditReviewsToDashboard(
                { marketplace, product, reviewSummary: null, ultimateDeal: initialDeal },
                reviews
            );

            let summary = null;
            try {
                const ai = new window.AIClient();
                summary = await withTimeout(
                    ai.summarizeReviews(product.title, reviews),
                    6000,
                    'Ringkasan AI Ulasan'
                );
            } catch (aiErr) {
                console.warn('[SI:Reviews] AI summarizeReviews gagal/timeout, memakai fallback ulasan asli:', aiErr.message);
                summary = null;
            }
            if (isStaleRun()) return null;

            if (!summary || summary.status !== 'SUCCESS' || (!summary.pros?.length && !summary.cons?.length)) {
                const fallbackData = {
                    status: 'FALLBACK_RAW',
                    rawReviews: reviews,
                    pros: [],
                    cons: [],
                    risks: [],
                    confidence: reviews.length >= 5 ? 'MEDIUM' : 'LOW',
                    fallbackMessage: 'Menampilkan ulasan asli dari pembeli (mode fallback lokal):'
                };
                renderReviewSummary(fallbackData, tab.id, reviews);
                void persistAuditReviewsToDashboard(
                    { marketplace, product, reviewSummary: fallbackData, ultimateDeal: initialDeal },
                    reviews
                );
                return fallbackData;
            }

            renderReviewSummary(summary, tab.id, reviews);
            void persistAuditReviewsToDashboard(
                { marketplace, product, reviewSummary: summary, ultimateDeal: initialDeal },
                reviews
            );
            return summary;
        } catch (err) {
            console.warn('[SI:Reviews] Jalur ulasan timeout/error:', err.message);
            if (!isStaleRun() && reviews.length > 0) {
                const fallbackData = {
                    status: 'FALLBACK_RAW',
                    rawReviews: reviews,
                    pros: [],
                    cons: [],
                    risks: [],
                    confidence: reviews.length >= 5 ? 'MEDIUM' : 'LOW',
                    fallbackMessage: 'Menampilkan ulasan asli dari pembeli:'
                };
                renderReviewSummary(fallbackData, tab.id, reviews);
                void persistAuditReviewsToDashboard(
                    { marketplace, product, reviewSummary: fallbackData, ultimateDeal: initialDeal },
                    reviews
                );
                return fallbackData;
            }
            if (!isStaleRun()) {
                show(els.reviewEmptyMessage);
                if (els.reviewEmptyMessage) {
                    els.reviewEmptyMessage.textContent = 'Belum ada ulasan teks cukup yang termuat di halaman ini.';
                }
            }
            return null;
        } finally {
            hide(els.reviewLoadingIndicator);
        }
    })();

    // =====================================================================
    // Jalur 2 (Paralel Non-Blocking): Rekomendasi Native di Halaman (Hard Timeout 2500ms)
    // =====================================================================
    const nativeRecsPromise = (async () => {
        let recs = Array.isArray(product.similarRecommendations) && product.similarRecommendations.length > 0
            ? product.similarRecommendations
            : [];

        if (recs.length === 0) {
            try {
                const recRes = await sendMessage(tab.id, {
                    action: 'EXTRACT_SIMILAR_RECS',
                    product: { title: product.title, price: product.price }
                }, 2500);
                if (!isStaleRun() && recRes && Array.isArray(recRes.recommendations) && recRes.recommendations.length > 0) {
                    recs = recRes.recommendations;
                }
            } catch (_) { }
        }

        if (!isStaleRun()) {
            renderSimilarRecs(recs);
            product.similarRecommendations = recs;
        }
        return recs;
    })();

    // =====================================================================
    // Jalur 3 (Paralel Non-Blocking): DeepSearch Lintas Marketplace (Timeout 30.000 ms, 4 Tahap + Stop)
    // =====================================================================
    const crossMarketPromise = (async () => {
        const crossMarketStartedAt = Date.now();
        const remainingMs = () => Math.max(0, DEEPSEARCH_TIMEOUT_MS - (Date.now() - crossMarketStartedAt));
        const isCancelledOrStale = () => isStaleRun() || (deepSearchControl.runId === runId && deepSearchControl.cancelled);

        const initialGeneral = (typeof window.QueryBuilder?.buildGeneralQueries === 'function')
            ? window.QueryBuilder.buildGeneralQueries(product)
            : { tier1: product.title || 'produk', tier2: product.title || 'produk', tier2Variants: [] };

        startDeepSearchProgress(runId, product, `1/4 Menyaring query umum: "${initialGeneral.tier1}"...`);

        const { exaKey, magpieKey, groqKey, geminiKey } = await chrome.storage.local.get([
            'exaKey', 'magpieKey', 'groqKey', 'geminiKey'
        ]);
        if (isCancelledOrStale()) return { aiData: null, searchResults: [], evaluation: null };

        let aiData = null;
        if (groqKey || geminiKey) {
            try {
                const ai = new window.AIClient();
                aiData = await withTimeout(
                    getCachedProductUnderstanding(product, ai, { groqKey, geminiKey }),
                    Math.min(3500, remainingMs()),
                    'Pemahaman Produk AI'
                );
            } catch (e) {
                console.warn('[SI:AI] understandProduct timeout/gagal, memakai General Query Distiller:', e.message);
            }
        }
        if (isCancelledOrStale()) return { aiData: null, searchResults: [], evaluation: null };

        const generalQueries = (typeof window.QueryBuilder?.buildGeneralQueries === 'function')
            ? window.QueryBuilder.buildGeneralQueries(product, { aiData })
            : initialGeneral;
        updateDeepSearchProgress(`1/4 Menyaring query umum: "${generalQueries.tier1}"...`, 20);

        const collectedMap = new Map();
        const syncCollectedList = () => {
            const list = Array.from(collectedMap.values());
            if (deepSearchControl.runId === runId) {
                deepSearchControl.collected = list;
            }
            return list;
        };
        const getMarketKey = (cand) => {
            const raw = `${cand?.source || ''} ${cand?.marketplace || ''} ${cand?.url || ''}`.toLowerCase();
            if (raw.includes('blibli')) return 'blibli';
            if (raw.includes('lazada')) return 'lazada';
            if (raw.includes('tokopedia') || raw.includes('tokped')) return 'tokopedia';
            if (raw.includes('shopee')) return 'shopee';
            return 'other';
        };
        const countByMarket = (mKey) => {
            let count = 0;
            for (const c of collectedMap.values()) {
                if (getMarketKey(c) === mKey) count++;
            }
            return count;
        };
        const mergeCandidate = (rawItem, fallbackMarket, provenance) => {
            if (!rawItem || !rawItem.url) return;
            const norm = typeof window.CandidateNormalizer?.normalizeCandidate === 'function'
                ? window.CandidateNormalizer.normalizeCandidate(rawItem, rawItem.marketplace || rawItem.source || fallbackMarket, provenance, { allowNullPrice: true })
                : rawItem;
            if (!norm || !norm.url) return;
            const canon = typeof window.canonicalizeUrl === 'function'
                ? window.canonicalizeUrl(norm.url)
                : norm.url.split('?')[0];
            if (!canon) return;
            const existing = collectedMap.get(canon);
            if (!existing) {
                collectedMap.set(canon, { ...norm, canonicalUrl: canon });
            } else {
                const betterPrice = (existing.price && existing.price >= 100) ? existing.price : norm.price;
                collectedMap.set(canon, {
                    ...existing,
                    price: betterPrice,
                    imageUrl: existing.imageUrl || norm.imageUrl || null,
                    rating: existing.rating || norm.rating || null,
                    shopName: existing.shopName || norm.shopName || null
                });
            }
            syncCollectedList();
        };

        let searchResults = [];
        let registry = null;
        try {
            registry = new window.ProviderRegistry();
            if (exaKey) registry.registerProvider(new window.ExaProvider({ apiKey: exaKey }));
            if (typeof window.MagpieProvider === 'function' && magpieKey) {
                registry.registerProvider(new window.MagpieProvider({ apiKey: magpieKey }));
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

            if (!exaKey && !magpieKey) {
                if (els.crossMarketEmptyText) {
                    els.crossMarketEmptyText.textContent = 'Isi Exa atau Magpie API Key di ikon Pengaturan (⚙️) untuk DeepSearch otomatis lintas marketplace.';
                }
            } else {
                // Tahap 2/4: Jalur A (Exa 4 Domain + Magpie) & Jalur B (Native Tab Blibli & Lazada jika kosong)
                updateDeepSearchProgress('2/4 Menelusuri Blibli & Lazada...', 38);

                const exaBudget = Math.min(12000, remainingMs());
                if (exaBudget >= 2000 && !isCancelledOrStale()) {
                    try {
                        const discovery = await withTimeout(
                            registry.discoverCrossMarketCandidates(generalQueries.tier1, {
                                aiData,
                                rawProduct: product,
                                fingerprint: aiData,
                                useGeneralQuery: true,
                                maxShopeeHydrate: 3,
                                partitioned: true,
                                numResultsPerDomain: 8,
                                enablePassiveHtmlRescue: false,
                                enableNativeFallback: false,
                                totalBudgetMs: exaBudget
                            }),
                            exaBudget + 1000,
                            'DeepSearch Exa Lintas Marketplace'
                        );
                        const initialFound = Array.isArray(discovery?.candidates) ? discovery.candidates : [];
                        initialFound.forEach(c => mergeCandidate(c, c.marketplace || 'exa', c.provenance || 'exa-fallback'));
                    } catch (exaErr) {
                        console.warn('[SI:DeepSearch] Jalur A (Exa) terkendala:', exaErr.message);
                    }
                }

                // Jalur B: Native Tab Discovery berurutan untuk Blibli & Lazada jika 0 kandidat dari Exa (Tier 1 -> Tier 2)
                for (const nativeMarket of ['blibli', 'lazada']) {
                    if (isCancelledOrStale()) break;
                    if (countByMarket(nativeMarket) > 0) continue;
                    if (remainingMs() < 4500) break;

                    const nativeProv = registry.getProvider(`${nativeMarket}-native`);
                    if (!nativeProv) continue;
                    const label = nativeMarket === 'blibli' ? 'Blibli' : 'Lazada';
                    updateDeepSearchProgress(`2/4 Menelusuri ${label} (query: "${generalQueries.tier1}")...`, nativeMarket === 'blibli' ? 48 : 58);

                    try {
                        const t1Timeout = Math.min(7000, Math.max(2500, remainingMs() - 2000));
                        const t1Items = await withTimeout(
                            nativeProv.search(generalQueries.tier1, {
                                fingerprint: aiData,
                                aiData,
                                useGeneralQuery: true,
                                queryTier: 'tier1',
                                timeout: t1Timeout
                            }),
                            t1Timeout + 1000,
                            `Pencarian Native ${label} Tier 1`
                        );
                        if (Array.isArray(t1Items)) {
                            t1Items.forEach(c => mergeCandidate(c, nativeMarket, 'native-assisted'));
                        }
                    } catch (nativeErr) {
                        console.warn(`[SI:DeepSearch] Native ${label} Tier 1 terkendala:`, nativeErr.message);
                    }

                    // Jika hasil < 2 dan Tier 2 berbeda, coba Tier 2 Broad Fallback
                    if (!isCancelledOrStale() && countByMarket(nativeMarket) < 2 && generalQueries.tier2 && generalQueries.tier2 !== generalQueries.tier1 && remainingMs() >= 4000) {
                        updateDeepSearchProgress(`2/4 Memperluas ${label} (query: "${generalQueries.tier2}")...`, nativeMarket === 'blibli' ? 54 : 62);
                        try {
                            const t2Timeout = Math.min(6000, Math.max(2500, remainingMs() - 1500));
                            const t2Items = await withTimeout(
                                nativeProv.search(generalQueries.tier2, {
                                    fingerprint: aiData,
                                    aiData,
                                    useGeneralQuery: true,
                                    queryTier: 'tier2',
                                    timeout: t2Timeout
                                }),
                                t2Timeout + 1000,
                                `Pencarian Native ${label} Tier 2`
                            );
                            if (Array.isArray(t2Items)) {
                                t2Items.forEach(c => mergeCandidate(c, nativeMarket, 'native-assisted'));
                            }
                        } catch (t2Err) {
                            console.warn(`[SI:DeepSearch] Native ${label} Tier 2 terkendala:`, t2Err.message);
                        }
                    }
                }

                // Tahap 3/4: Menelusuri Tokopedia & hasil web (Scoped Tier 2 jika Tokopedia kosong + passive price rescue)
                if (!isCancelledOrStale() && remainingMs() >= 2500) {
                    updateDeepSearchProgress('3/4 Menelusuri Tokopedia & hasil web...', 72);
                    const exaProv = registry.getProvider('exa');
                    if (exaProv && countByMarket('tokopedia') === 0 && remainingMs() >= 3500) {
                        try {
                            const tokpedQuery = generalQueries.tier2 || generalQueries.tier1;
                            const tokpedItems = await withTimeout(
                                exaProv.search(tokpedQuery, {
                                    includeDomains: ['tokopedia.com'],
                                    numResults: 6,
                                    rawProduct: product,
                                    aiData,
                                    useGeneralQuery: true
                                }),
                                Math.min(5000, remainingMs() - 1000),
                                'DeepSearch Tokopedia Fallback'
                            );
                            if (Array.isArray(tokpedItems)) {
                                tokpedItems.forEach(c => mergeCandidate(c, 'tokopedia', 'exa-scoped-fallback'));
                            }
                        } catch (tokErr) {
                            console.warn('[SI:DeepSearch] Tokopedia web fallback terkendala:', tokErr.message);
                        }
                    }

                    // Passive HTML Metadata Price Rescue untuk kandidat tanpa harga
                    const noPriceItems = Array.from(collectedMap.values())
                        .filter(c => c.price === null || c.price === undefined)
                        .slice(0, 5);
                    if (noPriceItems.length > 0 && typeof registry._fetchPassiveMetadataPrice === 'function' && remainingMs() >= 2000) {
                        await Promise.allSettled(noPriceItems.map(async (cand) => {
                            if (isCancelledOrStale() || remainingMs() < 1200) return;
                            const rescued = await registry._fetchPassiveMetadataPrice(
                                cand,
                                product.price || 0,
                                exaProv,
                                fetch,
                                Math.min(2000, remainingMs() - 500)
                            );
                            if (rescued && rescued >= 100) {
                                cand.price = rescued;
                                cand.enrichmentSource = 'passive-html-meta';
                            }
                        }));
                        syncCollectedList();
                    }
                }

                // Tahap 4/4: Menyaring aksesoris (Gatekeeper) & menghitung selisih harga
                updateDeepSearchProgress('4/4 Menyaring aksesoris (Gatekeeper) & menghitung selisih harga...', 90);
                const rawCollected = syncCollectedList();
                const isCatMatch = window.Gatekeeper?.isCategoryMatch;
                const filtered = rawCollected.filter(c => {
                    if (typeof isCatMatch === 'function') {
                        return isCatMatch(c.title || '', aiData, product, c.price);
                    }
                    return true;
                });
                searchResults = prioritizeCandidates(filtered).slice(0, MAX_DISPLAY_CANDIDATES);
            }
        } catch (e) {
            console.warn('[SI:DeepSearch] DeepSearch lintas marketplace terkendala:', e.message);
            searchResults = prioritizeCandidates(syncCollectedList()).slice(0, MAX_DISPLAY_CANDIDATES);
            if (searchResults.length === 0 && els.crossMarketEmptyText) {
                els.crossMarketEmptyText.textContent = `Komparasi lintas marketplace terkendala (${e.message}). Gunakan tombol pencarian manual di bawah.`;
            }
        } finally {
            stopDeepSearchProgress();
        }
        if (isStaleRun()) return { aiData, searchResults, evaluation: null };

        let evaluation = null;
        if (searchResults.length > 0 && !isCancelledOrStale() && (groqKey || geminiKey) && remainingMs() >= 2000) {
            try {
                const ai = new window.AIClient();
                evaluation = await withTimeout(
                    ai.evaluateDeals(product, searchResults, aiData, { groqKey, geminiKey }),
                    Math.min(6000, remainingMs()),
                    'Evaluasi AI Komparasi'
                );
            } catch (e) {
                console.warn('[SI:AI] evaluateDeals timeout/gagal, beralih ke fallback deterministik:', e.message);
            }
        }

        if (!isStaleRun()) {
            renderCrossMarketDeals(evaluation, searchResults, product.price);
            if (searchResults.length > 0) {
                renderNativeCandidates(searchResults);
            }
        }
        return { aiData, searchResults, evaluation };
    })();

    const [reviewSettled, nativeSettled, crossMarketSettled] = await Promise.allSettled([
        reviewPromise,
        nativeRecsPromise,
        crossMarketPromise
    ]);
    if (isStaleRun()) return null;

    const reviewSummary = reviewSettled.status === 'fulfilled' ? reviewSettled.value : null;
    const nativeRecs = nativeSettled.status === 'fulfilled' ? nativeSettled.value : [];
    const dealsResult = crossMarketSettled.status === 'fulfilled'
        ? crossMarketSettled.value
        : { aiData: null, searchResults: [], evaluation: null };
    const { aiData, searchResults, evaluation } = dealsResult;

    // Pembaruan Deal Score Akhir (tanpa menyalakan ulang loader blocking)
    let ultimateDeal = initialDeal;
    try {
        const ai = new window.AIClient();
        const combinedRecs = [...(nativeRecs || []), ...(searchResults || [])];
        ultimateDeal = await ai.evaluateUltimateDeal(product, combinedRecs, reviewSummary, aiData);
        if (!isStaleRun()) renderDealChecker(ultimateDeal);
    } catch (e) {
        console.warn('[SI:DealChecker] evaluateUltimateDeal error:', e);
    }
    if (isStaleRun()) return null;

    const finalData = {
        marketplace,
        product,
        reviewSummary,
        aiData,
        searchResults,
        evaluation,
        ultimateDeal
    };
    currentAnalysisData = finalData;
    updateBuyerWorkspaceFromAnalysis(finalData, tab.id);
    return finalData;
}

/**
 * Guard 1 & 5 (v1.1.2): Single-Flight Entry Point Anti-Looping.
 * Menjamin analisis hanya berjalan 1 kali per URL produk dan selalu mematikan loading di blok finally.
 */
async function analyzeActiveProduct(force = false, explicitTab = null) {
    if (isAnalyzing && !force) {
        return { skipped: true, reason: 'ALREADY_ANALYZING' };
    }

    const tab = explicitTab || await getActiveTab();
    if (!tab || !tab.id) {
        setLoadingState(false);
        renderError('Tidak ada tab aktif.');
        return { skipped: true, reason: 'NO_ACTIVE_TAB' };
    }

    const tabUrl = normalizeProductUrl(tab.url || '');
    if (!force && tabUrl && tabUrl === lastAnalyzedUrl && currentAnalysisData && currentAnalysisData.product) {
        setLoadingState(false);
        return { skipped: true, reason: 'SAME_URL_ALREADY_RENDERED' };
    }

    const runId = ++currentRunId;
    isAnalyzing = true;
    analyzeRunCount += 1;
    currentActiveTabId = tab.id;
    lastAnalyzedUrl = tabUrl;
    lastAnalyzedNormUrl = tabUrl;
    hideOtherTabBanner();
    resetPanelState();

    const cacheKey = cacheKeyFor(tab);
    try {
        if (force) {
            try { await chrome.storage.local.remove([cacheKey]); } catch (_) { }
        } else {
            const cached = await chrome.storage.local.get([cacheKey]);
            if (runId !== currentRunId) return { skipped: true, reason: 'STALE_RUN' };
            if (cached && isCacheValidForTab(cached[cacheKey], tab)) {
                console.log('[Shopping Intelligence] Strict Cache Hit:', cacheKey);
                renderAll(cached[cacheKey], tab.id);
                setSidePanelContextMode('PDP');
                pinnedSession = {
                    tabId: tab.id,
                    url: tab.url || '',
                    normUrl: tabUrl,
                    product: cached[cacheKey]?.product || null,
                    analysis: cached[cacheKey],
                    isLocked: Boolean(cached[cacheKey]?.product)
                };
                return { skipped: false, fromCache: true, runId };
            }
        }

        const data = await analyze(tab, runId);
        if (runId !== currentRunId || !data) {
            return { skipped: true, reason: 'STALE_RUN' };
        }

        if (data.pageType === 'SRP') {
            await enterSrpMode(tab, data.detection);
            return { skipped: false, pageType: 'SRP', runId };
        }

        if (data.pageType === 'SRP_HISTORY_HOME') {
            return { skipped: false, pageType: 'SRP_HISTORY_HOME', runId };
        }

        setSidePanelContextMode('PDP');
        renderAll(data, tab.id);
        pinnedSession = {
            tabId: tab.id,
            url: tab.url || '',
            normUrl: tabUrl,
            product: data.product || null,
            analysis: data,
            isLocked: true
        };
        try {
            await chrome.storage.local.set({ [cacheKey]: data });
        } catch (_) { }

        return { skipped: false, fromCache: false, runId };
    } catch (err) {
        if (runId === currentRunId) {
            console.error('[Shopping Intelligence] analyzeActiveProduct error:', err);
            renderError(err?.message || 'Terjadi kesalahan saat menganalisis produk.', err?.isConnectionError);
        }
        return { skipped: false, error: err?.message, runId };
    } finally {
        if (runId === currentRunId) {
            isAnalyzing = false;
            setLoadingState(false); // Pastikan menyembunyikan spinner utama & seluruh skeleton loading
        }
    }
}

async function analyzeAndCache(tab) {
    return analyzeActiveProduct(true, tab);
}

async function onReanalyze() {
    if (isAnalyzing) return;
    await analyzeActiveProduct(true);
}

let lastAnalyzedNormUrl = '';

function resetPanelState({ keepSrp = false } = {}) {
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
        els.quickActionsBar,
        els.dealCheckerSection,
        els.warrantySection,
        els.crossMarketSection,
        els.similarRecsSection,
        els.bestValueSection,
        els.cheapestSection,
        els.otherResultsSection
    ].forEach(el => hide(el));

    if (!keepSrp) hide(els.srpCollectorSection);

    if (els.searchResults) els.searchResults.innerHTML = '';
    if (els.searchResultsPaginationBar) hide(els.searchResultsPaginationBar);
    if (els.otherResultsPaginationBar) hide(els.otherResultsPaginationBar);
    if (els.similarRecsList) els.similarRecsList.innerHTML = '';
    setLoadingState(true, 'Mendeteksi halaman produk...');
}

async function isEphemeralTab(tabId, tabUrl = '') {
    if (typeof chrome === 'undefined' || !chrome.storage?.session?.get) return false;
    try {
        const res = await chrome.storage.session.get(['si_ephemeral_tabs', 'si_ephemeral_pending']);
        const tabsRaw = res?.si_ephemeral_tabs;
        if (tabId != null) {
            if (Array.isArray(tabsRaw) && tabsRaw.includes(tabId)) return true;
            if (tabsRaw && !Array.isArray(tabsRaw) && Boolean(tabsRaw[String(tabId)])) return true;
        }
        const pending = res?.si_ephemeral_pending;
        if (pending && pending.url && tabUrl) {
            const stillValid = typeof pending.until === 'number'
                ? Date.now() <= pending.until
                : (Date.now() - (pending.ts || 0) < 15000);
            if (stillValid) {
                try {
                    const pHost = new URL(pending.url).hostname;
                    const tHost = new URL(tabUrl).hostname;
                    if (pHost && pHost === tHost) return true;
                } catch (_) { }
            }
        }
    } catch (_) { }
    return false;
}

function shouldKeepPinnedSessionOnTabSwitch({ newTab, pinned, isBusy, isEphemeral } = {}) {
    if (isEphemeral) {
        return { action: 'ignore', reason: 'ephemeral_tab' };
    }
    if (!newTab || !newTab.id) {
        return { action: 'ignore', reason: 'invalid_tab' };
    }
    if (pinned && pinned.tabId === newTab.id) {
        return { action: 'same_tab', reason: 'same_pinned_tab' };
    }
    if (isBusy || (pinned && (pinned.isLocked || pinned.analysis))) {
        return { action: 'show_banner', reason: 'pinned_session_active' };
    }
    return { action: 'switch', reason: 'no_pinned_session' };
}

function showOtherTabBanner(tab) {
    pendingOtherTab = tab;
    if (!els.otherTabBanner) return;
    const rawTitle = String(tab?.title || tab?.url || 'Tab baru').trim();
    if (els.otherTabLabel) {
        els.otherTabLabel.textContent = rawTitle.slice(0, 72);
    }
    show(els.otherTabBanner);
}

function hideOtherTabBanner() {
    pendingOtherTab = null;
    hide(els.otherTabBanner);
}

function isTemporaryNativeSearchUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    return /shopee\.co\.id\/search\?keyword=/i.test(rawUrl)
        || /blibli\.com\/cari\//i.test(rawUrl)
        || /lazada\.co\.id\/catalog\//i.test(rawUrl)
        || /tokopedia\.com\/search/i.test(rawUrl);
}

function scheduleDebouncedTabAnalysis(tab, delayMs = 550) {
    if (tabChangeDebounceTimer) clearTimeout(tabChangeDebounceTimer);
    tabChangeDebounceTimer = setTimeout(async () => {
        tabChangeDebounceTimer = null;
        if (!tab || !tab.id) return;
        if (await isEphemeralTab(tab.id, tab.url || '')) return;
        const normUrl = normalizeProductUrl(tab.url || '');
        if (!normUrl || normUrl === lastAnalyzedUrl) return;
        if (deepSearchControl.active && isTemporaryNativeSearchUrl(tab.url || '')) return;
        analyzeActiveProduct(false, tab);
    }, delayMs);
}

async function handleActivatedTab(tabId) {
    let tab = null;
    try {
        tab = await chrome.tabs.get(tabId);
    } catch (_) {
        return;
    }
    if (!tab) return;

    const ephemeral = await isEphemeralTab(tabId, tab.url || '');
    const decision = shouldKeepPinnedSessionOnTabSwitch({
        newTab: tab,
        pinned: pinnedSession,
        isBusy: isAnalyzing || isProcessing,
        isEphemeral: ephemeral
    });

    if (decision.action === 'ignore') {
        return;
    }
    if (decision.action === 'same_tab') {
        hideOtherTabBanner();
        return;
    }
    if (decision.action === 'show_banner') {
        showOtherTabBanner(tab);
        return;
    }

    // Guard 2: Hanya abaikan tab pencarian sementara saat DeepSearch sedang aktif; tab SRP pengguna tetap masuk Mode Riset Keyword!
    if (deepSearchControl.active && isTemporaryNativeSearchUrl(tab.url || '')) {
        return;
    }

    hideOtherTabBanner();
    scheduleDebouncedTabAnalysis(tab, 550);
}

async function handleTabOrUrlChange(tab, { force = false } = {}) {
    return analyzeActiveProduct(force, tab);
}

// === Lifecycle Init ===
async function init() {
    await loadKeys();

    if (els.reanalyzeBtn) {
        els.reanalyzeBtn.addEventListener('click', onReanalyze);
    }
    if (els.deepSearchStopBtn) {
        els.deepSearchStopBtn.addEventListener('click', onStopDeepSearchClick);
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
            searchResultsPage = 1;
            renderMarketplaceTabResults();
        });
    });

    // Listener banner switch tab (Pinned Analysis Session) & SRP Collector
    if (els.switchToActiveTabBtn) {
        els.switchToActiveTabBtn.addEventListener('click', async () => {
            const target = pendingOtherTab || (await getActiveTab());
            if (!target) return;
            pinnedSession.isLocked = false;
            pinnedSession.analysis = null;
            pinnedSession.tabId = null;
            hideOtherTabBanner();
            await handleTabOrUrlChange(target, { force: true });
        });
    }
    if (els.dismissOtherTabBtn) {
        els.dismissOtherTabBtn.addEventListener('click', hideOtherTabBanner);
    }

    initSrpControls();
    initThreePillarsControls();

    // Guard 2: Debounced listener perubahan tab & navigasi URL/SPA (hanya produk baru, anti-loop)
    if (typeof chrome !== 'undefined' && chrome.tabs) {
        if (chrome.tabs.onActivated?.addListener) {
            chrome.tabs.onActivated.addListener(async ({ tabId }) => {
                await handleActivatedTab(tabId);
            });
        }
        if (chrome.tabs.onUpdated?.addListener) {
            chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
                if (tabId !== currentActiveTabId) return;
                if (!changeInfo.url) return; // Hanya bereaksi saat URL benar-benar berubah, bukan setiap status ping
                if (await isEphemeralTab(tabId, tab?.url || '')) return;
                if (deepSearchControl.active && isTemporaryNativeSearchUrl(tab?.url || '')) return;
                const normNewUrl = normalizeProductUrl(tab?.url || '');
                if (!normNewUrl || normNewUrl === lastAnalyzedUrl) return;
                if (isAnalyzing && tabId === pinnedSession.tabId && normNewUrl === pinnedSession.normUrl) {
                    return;
                }
                // Jika sedang dalam job auto-pagination SRP di tab & keyword yang sama, jangan reset panel
                const cls = typeof window.PdpUrlClassifier?.classifyPageType === 'function'
                    ? window.PdpUrlClassifier.classifyPageType(tab?.url || '')
                    : null;
                if (cls?.pageType === 'SRP' && srpState.autoPaginate && (srpState.status === 'collecting' || srpState.status === 'paginating')
                    && cls.marketplace === srpState.marketplace
                    && cls.keyword.toLowerCase() === String(srpState.keyword || '').toLowerCase()) {
                    srpState.pageUrl = tab.url || srpState.pageUrl;
                    return;
                }
                scheduleDebouncedTabAnalysis(tab, 550);
            });
        }
    }

    const tab = await getActiveTab();
    if (!tab) {
        setLoadingState(false);
        renderError('Tidak ada tab aktif.');
        return;
    }
    await analyzeActiveProduct(false, tab);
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
 * Membuat kartu produk alternatif Compact Horizontal List (v1.1.3):
 * Kiri 64x64 px, tengah judul maks 2 baris + harga tebal + badge sumber, kanan tombol Lihat.
 */
function createCandidateCard(cand, showMarketplaceBadge = false) {
    const item = document.createElement('div');
    item.className = 'compact-product-card marketplace-candidate-card';

    const formattedPrice = (cand.price && cand.price >= 100)
        ? formatPrice(cand.price)
        : 'Cek Harga';

    const ratingBadge = (cand.rating && cand.rating > 0)
        ? `Rating ${Number(cand.rating).toFixed(1)}`
        : '';

    const rawMarket = cand.marketplace || cand.source || (cand.url ? new window.SearchClient().getMarketplace(cand.url) : 'Marketplace');
    const market = getMarketplaceBadge(rawMarket);

    const imgHtml = cand.imageUrl
        ? `<img src="${cand.imageUrl}" alt="${cand.title || 'Produk'}" class="compact-card-thumb marketplace-candidate-img" data-fallback-thumb="1" /><div class="compact-card-thumb-placeholder marketplace-candidate-img-placeholder" style="display:none;">${PRODUCT_FALLBACK_SVG}</div>`
        : `<div class="compact-card-thumb-placeholder marketplace-candidate-img-placeholder">${PRODUCT_FALLBACK_SVG}</div>`;

    const badgeHtml = `<span class="badge-marketplace ${market.cls}">${market.label}</span>`;
    const ratingHtml = ratingBadge ? `<span class="marketplace-candidate-rating">${ratingBadge}</span>` : '';
    const saveKey = registerSaveCandidate({
        ...cand,
        marketplace: rawMarket
    });

    item.innerHTML = `
        ${imgHtml}
        <div class="compact-card-body marketplace-candidate-info">
            <div class="compact-card-title marketplace-candidate-title" title="${escapeHtml(cand.title || '')}">
                ${escapeHtml(cand.title || 'Tanpa Judul')}
            </div>
            <div class="compact-card-meta-row marketplace-candidate-bottom-row">
                <span class="compact-card-price marketplace-candidate-price">${formattedPrice}</span>
                ${badgeHtml}
                ${ratingHtml}
            </div>
        </div>
        <div class="compact-card-actions">
            <a href="${escapeHtml(cand.url || '#')}" target="_blank" rel="noopener noreferrer" class="compact-card-cta marketplace-candidate-link">
                Lihat
            </a>
            <button type="button" class="compact-card-save-btn" data-save-cand-key="${escapeHtml(saveKey)}">+ Riset</button>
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
            <div class="marketplace-empty-notice font-heading" style="font-size: 0.82rem; color: #52524C; padding: 18px 12px; text-align: center; border: 1px dashed #E6E6E0; border-radius: 12px; background: #F9F9F7;">
                ${emptyMsg}
            </div>
        `;
        if (els.searchResultsPaginationBar) hide(els.searchResultsPaginationBar);
        return;
    }

    const totalPages = Math.max(1, Math.ceil(activeCandidates.length / SEARCH_RESULTS_PAGE_SIZE));
    searchResultsPage = Math.min(Math.max(1, searchResultsPage), totalPages);
    const start = (searchResultsPage - 1) * SEARCH_RESULTS_PAGE_SIZE;
    const pagedCandidates = activeCandidates.slice(start, start + SEARCH_RESULTS_PAGE_SIZE);

    const showBadge = (activeMarketplaceTab === 'all');
    pagedCandidates.forEach(cand => {
        const card = createCandidateCard(cand, showBadge);
        els.searchResults.appendChild(card);
    });

    if (els.searchResultsPaginationBar) {
        renderCompactPagination(
            els.searchResultsPaginationBar,
            activeCandidates.length,
            searchResultsPage,
            SEARCH_RESULTS_PAGE_SIZE,
            (p) => {
                searchResultsPage = p;
                renderMarketplaceTabResults();
            }
        );
    }
}

function renderNativeCandidates(candidates = []) {
    currentCandidatesList = Array.isArray(candidates) ? candidates : [];
    searchResultsPage = 1;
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
        const general = typeof window.QueryBuilder?.buildGeneralQueries === 'function'
            ? window.QueryBuilder.buildGeneralQueries(product, { aiData })
            : { tier1: product.title };

        const candidates = await provider.search(general.tier1 || product, {
            fingerprint: aiData,
            aiData,
            useGeneralQuery: true,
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
        const general = typeof window.QueryBuilder?.buildGeneralQueries === 'function'
            ? window.QueryBuilder.buildGeneralQueries(product, { aiData })
            : { tier1: product.title };

        const rawResults = await exaProvider.search(general.tier1 || product, {
            aiData: aiData,
            rawProduct: product,
            useGeneralQuery: true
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

function renderCloudAccountUi(session) {
    const loggedIn = Boolean(
        session &&
        (session.loggedIn || (session.accessToken && session.accessToken !== 'dev-local-bypass-token' && session.userId))
    );
    if (els.cloudAuthBadge) {
        els.cloudAuthBadge.textContent = loggedIn ? 'Cloud Live' : 'Mode Lokal';
        els.cloudAuthBadge.className = loggedIn ? 'status-badge ok' : 'status-badge neutral';
    }
    if (els.cloudAuthUserLabel) {
        els.cloudAuthUserLabel.textContent = loggedIn
            ? (session.fullName || session.userEmail || 'Akun Google Terhubung')
            : 'Simpan & sinkronkan seluruh riset ke akun Google';
    }
    if (els.connectGoogleBtn) {
        els.connectGoogleBtn.textContent = loggedIn ? 'Kelola Akun' : 'Hubungkan Akun Google';
    }
    if (els.cloudSyncNowBtn) {
        if (loggedIn) show(els.cloudSyncNowBtn);
        else hide(els.cloudSyncNowBtn);
    }
}

function refreshCloudAccountStatus(options = {}) {
    if (typeof chrome === 'undefined') return;
    if (chrome.runtime?.sendMessage) {
        try {
            chrome.runtime.sendMessage({ action: 'GET_AUTH_SESSION' }, (res) => {
                if (res?.ok && res?.session) {
                    renderCloudAccountUi(res.session);
                }
            });
            if (options.pullFromWebTab !== false) {
                chrome.runtime.sendMessage({ action: 'SYNC_AUTH_FROM_WEB_TAB' }, (res) => {
                    if (res?.ok && res?.session) {
                        renderCloudAccountUi(res.session);
                        if (res.session.loggedIn) {
                            show(els.webCommandCenterBar);
                            if (els.cloudSyncStatusText && res.pulled?.synced) {
                                els.cloudSyncStatusText.textContent = `Terhubung ke ${res.session.userEmail || 'akun Vercel'}.`;
                            }
                        }
                    }
                });
            }
            return;
        } catch (_) { }
    }
    if (chrome.storage?.local?.get) {
        chrome.storage.local.get(['si_supabase_auth_session_v1', 'supabaseSession'], (data) => {
            renderCloudAccountUi(data?.si_supabase_auth_session_v1 || data?.supabaseSession || null);
        });
    }
}

function isAllowedProductionWebOrigin(raw) {
    try {
        const parsed = new URL(String(raw || '').trim());
        if (parsed.protocol !== 'https:') return false;
        const host = parsed.hostname.toLowerCase();
        if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') return false;
        if (parsed.port === '3000' || parsed.port === '3001') return false;
        return true;
    } catch (_) {
        return false;
    }
}

function initWebCommandCenterSync() {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return;

    refreshCloudAccountStatus();

    const PROD_WEB_BASE_URL = 'https://shopping-intelligence-pi.vercel.app';
    let dynamicWebBaseUrl = PROD_WEB_BASE_URL;
    chrome.storage.local.get(['si_supabase_auth_session_v1', 'supabaseSession', 'activeBundleChecklist', 'si_web_app_base_url_v1'], (data) => {
        const storedBase = String(data?.si_web_app_base_url_v1 || '').trim().replace(/\/+$/, '');
        if (storedBase && isAllowedProductionWebOrigin(storedBase)) {
            dynamicWebBaseUrl = storedBase;
        } else {
            dynamicWebBaseUrl = PROD_WEB_BASE_URL;
            if (storedBase && chrome.storage?.local?.set) {
                chrome.storage.local.set({ si_web_app_base_url_v1: PROD_WEB_BASE_URL });
            }
        }
        if (els.openWebCommandCenterLink) {
            els.openWebCommandCenterLink.href = `${dynamicWebBaseUrl}/dashboard`;
        }
        if (data?.activeBundleChecklist) {
            renderBundleChecklist(data.activeBundleChecklist);
        }
        const activeSession = data?.si_supabase_auth_session_v1 || data?.supabaseSession || null;
        renderCloudAccountUi(activeSession);
        if (activeSession) {
            show(els.webCommandCenterBar);
            connectSidepanelRealtime(activeSession);
        } else {
            hide(els.webCommandCenterBar);
        }
    });

    if (els.connectGoogleBtn) {
        els.connectGoogleBtn.addEventListener('click', () => {
            const extId = chrome.runtime?.id || '';
            const safeBase = isAllowedProductionWebOrigin(dynamicWebBaseUrl) ? dynamicWebBaseUrl : PROD_WEB_BASE_URL;
            const targetUrl = `${safeBase}/login?source=extension&extId=${encodeURIComponent(extId)}`;
            if (chrome.tabs?.create) {
                chrome.tabs.create({ url: targetUrl });
            } else if (typeof window !== 'undefined') {
                window.open(targetUrl, '_blank', 'noopener');
            }
        });
    }

    if (els.cloudSyncNowBtn) {
        els.cloudSyncNowBtn.addEventListener('click', () => {
            if (!chrome.runtime?.sendMessage) return;
            els.cloudSyncNowBtn.disabled = true;
            if (els.cloudSyncStatusText) els.cloudSyncStatusText.textContent = 'Menyinkronkan...';
            chrome.runtime.sendMessage({ action: 'CLOUD_SYNC_NOW' }, (res) => {
                els.cloudSyncNowBtn.disabled = false;
                if (els.cloudSyncStatusText) {
                    if (res?.ok) {
                        els.cloudSyncStatusText.textContent = `Tersinkron (${res.counts?.projects || 0} project, ${res.counts?.keywordSessions || 0} pasar)`;
                    } else if (res?.reason === 'NOT_LOGGED_IN') {
                        els.cloudSyncStatusText.textContent = 'Belum login Google di Vercel, klik Hubungkan Akun Google.';
                    } else {
                        els.cloudSyncStatusText.textContent = 'Offline, tersimpan di antrean lokal.';
                    }
                }
                refreshCloudAccountStatus({ pullFromWebTab: false });
            });
        });
    }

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
            if (changes.si_supabase_auth_session_v1 || changes.supabaseSession) {
                const nextSess = changes.si_supabase_auth_session_v1?.newValue || changes.supabaseSession?.newValue || null;
                renderCloudAccountUi(nextSess);
                if (nextSess) {
                    show(els.webCommandCenterBar);
                    connectSidepanelRealtime(nextSess);
                } else {
                    hide(els.webCommandCenterBar);
                }
            }
            if (changes.activeBundleChecklist?.newValue) {
                renderBundleChecklist(changes.activeBundleChecklist.newValue);
            }
            // Sinkronisasi UI-only dari in-page Shadow DOM overlay ke Side Panel saat mode SRP aktif.
            // DILARANG memanggil analyzeActiveProduct() di sini (Anti-Loop Guard 2).
            const isSrpVisible = els.srpCollectorSection && !els.srpCollectorSection.classList.contains('hidden');
            if (isSrpVisible && changes.si_keyword_research_v1?.newValue) {
                const rawMap = changes.si_keyword_research_v1.newValue;
                const sessionsMap = (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) ? rawMap : {};
                srpState.history = Object.values(sessionsMap)
                    .filter((s) => s && s.id && s.keyword)
                    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
                    .slice(0, 12)
                    .map((s) => ({
                        id: s.id,
                        key: s.id,
                        keyword: s.keyword,
                        marketplace: s.marketplace,
                        url: s.url || s.pageUrl || '',
                        count: Array.isArray(s.items) ? s.items.length : 0,
                        updatedAt: s.updatedAt
                    }));
                if (srpState.activeSessionId && sessionsMap[srpState.activeSessionId]) {
                    const updatedSession = sessionsMap[srpState.activeSessionId];
                    if (Array.isArray(updatedSession.items)) {
                        srpState.items = updatedSession.items;
                    }
                    srpState.excludedIds = Array.isArray(updatedSession.excludedIds)
                        ? updatedSession.excludedIds
                        : [];
                }
                renderSrpSection();
            }
            if (isSrpVisible && changes.si_seller_keyword_research_v1?.newValue && srpState.activeSessionId) {
                const snap = changes.si_seller_keyword_research_v1.newValue[srpState.activeSessionId];
                if (snap) {
                    if (Array.isArray(snap.excludedIds)) {
                        srpState.excludedIds = snap.excludedIds;
                    }
                    if (Array.isArray(snap.exaCrossMarket)) {
                        srpState.exaCrossMarket = snap.exaCrossMarket;
                    }
                    if (snap.geminiInsight) {
                        srpState.geminiInsight = snap.geminiInsight;
                        if (els.srpGeminiStrategyBox) {
                            show(els.srpGeminiStrategyBox);
                            const recPriceLine = snap.geminiInsight.recommendedPrice > 0
                                ? ` (Rekomendasi harga masuk: ${formatSrpRupiah(snap.geminiInsight.recommendedPrice)})`
                                : '';
                            els.srpGeminiStrategyBox.innerHTML = `<strong>Strategi Masuk Pasar AI${recPriceLine}:</strong> ${escapeHtml(snap.geminiInsight.summary || '-')}`;
                        }
                    }
                    renderSrpSection();
                }
            }
        });
    }
}

// =========================================================================
// PROGRESSIVE SRP CANDIDATE COLLECTOR & KEYWORD HISTORY CHIPS (BAGIAN B)
// =========================================================================

function escapeHtml(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatSrpRupiah(num) {
    const val = Number(num);
    if (!Number.isFinite(val) || val <= 0) return '-';
    return 'Rp ' + Math.round(val).toLocaleString('id-ID');
}

function computeSrpStats(items = []) {
    const prices = items
        .map((it) => Number(it?.price))
        .filter((p) => Number.isFinite(p) && p >= 1000)
        .sort((a, b) => a - b);

    if (prices.length === 0) {
        return { count: items.length, validPriceCount: 0, min: null, median: null, max: null };
    }

    const mid = Math.floor(prices.length / 2);
    const median = prices.length % 2 === 1
        ? prices[mid]
        : Math.round((prices[mid - 1] + prices[mid]) / 2);

    return {
        count: items.length,
        validPriceCount: prices.length,
        min: prices[0],
        median,
        max: prices[prices.length - 1]
    };
}

function filterSrpCandidates(items = [], filters = {}, keyword = '') {
    if (!Array.isArray(items)) return [];
    const gk = typeof window !== 'undefined' ? window.Gatekeeper : null;
    const cleanKeywords = String(keyword || '')
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 2);

    return items.filter((item) => {
        if (!item || !item.title) return false;
        if (filters.official) {
            const label = String(item.shopName || '').toLowerCase();
            const isOff = item.isOfficial === true || label.includes('official') || label.includes('mall');
            if (!isOff) return false;
        }
        if (filters.ratingHigh) {
            if (!Number.isFinite(Number(item.rating)) || Number(item.rating) < 4.5) return false;
        }
        if (filters.gatekeeper && cleanKeywords.length > 0) {
            if (gk && typeof gk.isCategoryMatch === 'function') {
                const res = gk.isCategoryMatch(item.title, cleanKeywords[0], cleanKeywords);
                if (!res || !res.matched) return false;
            } else {
                const tLow = item.title.toLowerCase();
                if (!cleanKeywords.some((kw) => tLow.includes(kw))) return false;
            }
        }
        return true;
    });
}

function saveSrpHistoryEntry(historyList = [], entry = {}) {
    const keyword = String(entry.keyword || '').trim();
    const marketplace = String(entry.marketplace || 'unknown').toLowerCase().trim();
    if (!keyword) return Array.isArray(historyList) ? [...historyList] : [];

    const key = `${marketplace}::${keyword.toLowerCase()}`;
    const filtered = (Array.isArray(historyList) ? historyList : []).filter((h) => h && h.key !== key);
    const nextEntry = {
        key,
        keyword,
        marketplace,
        url: entry.url || '',
        count: Number(entry.count || 0),
        updatedAt: Date.now()
    };
    return [nextEntry, ...filtered].slice(0, 10);
}

function deleteSrpHistoryEntry(historyList = [], targetKey = '') {
    if (!Array.isArray(historyList)) return [];
    return historyList.filter((h) => h && h.key !== targetKey);
}

function buildSrpCsv(items = []) {
    const escapeCell = (val) => {
        const s = String(val == null ? '' : val).replace(/"/g, '""');
        return `"${s}"`;
    };
    const header = ['Judul', 'Harga', 'Marketplace', 'Rating', 'Terjual', 'Official', 'URL'];
    const rows = items.map((it) => [
        it.title || '',
        it.price || '',
        it.marketplace || '',
        it.rating || '',
        it.sold || '',
        it.isOfficial ? 'Ya' : 'Tidak',
        it.url || ''
    ].map(escapeCell).join(','));
    return [header.map(escapeCell).join(','), ...rows].join('\n');
}

async function loadSrpHistory() {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) return [];
    try {
        const stored = await chrome.storage.local.get([SRP_HISTORY_STORAGE_KEY]);
        srpState.history = Array.isArray(stored?.[SRP_HISTORY_STORAGE_KEY]) ? stored[SRP_HISTORY_STORAGE_KEY] : [];
    } catch (_) {
        srpState.history = [];
    }
    return srpState.history;
}

async function persistSrpHistory() {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.set) return;
    try {
        await chrome.storage.local.set({ [SRP_HISTORY_STORAGE_KEY]: srpState.history });
    } catch (_) { }
}

function renderSrpHistoryChips() {
    if (!els.srpHistoryWrap || !els.srpHistoryChips) return;
    const list = Array.isArray(srpState.history) ? srpState.history : [];
    if (els.srpHistoryTitle) {
        els.srpHistoryTitle.textContent = `Keyword terakhir (${list.length})`;
    }
    if (list.length === 0) {
        hide(els.srpHistoryWrap);
        els.srpHistoryChips.innerHTML = '';
        return;
    }

    show(els.srpHistoryWrap);
    const activeId = srpState.activeSessionId || (srpState.keyword ? `${(srpState.marketplace || 'shopee').toLowerCase()}::${srpState.keyword.toLowerCase()}` : '');
    const ordered = [...list].sort((a, b) => {
        const aId = a.id || a.key || '';
        const bId = b.id || b.key || '';
        if (aId === activeId && bId !== activeId) return -1;
        if (bId === activeId && aId !== activeId) return 1;
        return 0;
    });

    els.srpHistoryChips.innerHTML = ordered.map((h) => {
        const chipId = h.id || h.key || '';
        const escapedKey = escapeHtml(chipId);
        const label = escapeHtml(`${h.keyword} (${h.marketplace})`);
        const isActive = chipId && chipId === activeId;
        if (srpState.pendingDeleteKey === chipId) {
            return `
                <span class="srp-history-chip-wrap ${isActive ? 'active' : ''}" data-chip-key="${escapedKey}">
                    <span class="srp-history-confirm">Hapus?
                        <button type="button" class="srp-history-confirm-btn yes" data-action="confirm-del" data-key="${escapedKey}" aria-label="Konfirmasi hapus">✓</button>
                        <button type="button" class="srp-history-confirm-btn" data-action="cancel-del" data-key="${escapedKey}" aria-label="Batal hapus">✕</button>
                    </span>
                </span>
            `;
        }
        return `
            <span class="srp-history-chip-wrap ${isActive ? 'active' : ''}" data-chip-key="${escapedKey}">
                <button type="button" class="srp-history-chip-btn" data-action="open-history" data-id="${escapedKey}" data-url="${escapeHtml(h.url || '')}">${label}</button>
                <button type="button" class="srp-history-chip-del" data-action="ask-del" data-key="${escapedKey}" aria-label="Hapus riwayat ${escapeHtml(h.keyword)}">×</button>
            </span>
        `;
    }).join('');
}

function renderSrpSection() {
    if (!els.srpCollectorSection) return;
    show(els.srpCollectorSection);

    if (els.srpMarketBadge) {
        els.srpMarketBadge.textContent = (srpState.marketplace || 'marketplace').toUpperCase();
    }
    if (els.srpKeywordLabel) {
        els.srpKeywordLabel.textContent = srpState.keyword || 'Halaman Pencarian';
    }

    const totalCount = srpState.items.length;
    const denom = Math.max(srpState.estimatedTotal || 80, totalCount, srpState.targetCount || 40, 1);
    const pct = totalCount === 0 ? 0 : Math.min(100, Math.round((totalCount / denom) * 100));

    if (els.srpProgressCount) {
        const pageSuffix = srpState.currentPage > 1 || srpState.autoPaginate
            ? ` · Halaman ${srpState.currentPage || 1}`
            : '';
        if (srpState.status === 'completed') {
            els.srpProgressCount.textContent = `${totalCount} produk terkumpul${pageSuffix}`;
        } else if (srpState.targetCount >= 200) {
            els.srpProgressCount.textContent = `${totalCount} / 200+ produk${pageSuffix}`;
        } else {
            els.srpProgressCount.textContent = `${totalCount} / ±${srpState.estimatedTotal || 80} produk terkumpul${pageSuffix}`;
        }
    }
    if (els.srpProgressFill) {
        els.srpProgressFill.style.width = `${pct}%`;
    }
    if (els.srpProgressBar) {
        els.srpProgressBar.setAttribute('aria-valuenow', String(pct));
    }

    const statusMap = {
        idle: 'Siap mengumpulkan produk dari halaman ini',
        collecting: 'Mengumpulkan produk secara bertahap...',
        paginating: `Berpindah ke Halaman ${(srpState.currentPage || 1) + 1}...`,
        waiting: 'Menunggu pemuatan kartu produk...',
        paused: 'Koleksi dijeda sementara',
        paused_rate_limit: 'Dijeda sebentar...',
        rate_limited_paused: 'Dijeda sebentar...',
        completed: 'Koleksi tahap ini selesai',
        blocked: 'Dihentikan karena tantangan keamanan halaman',
        stopped: 'Koleksi dihentikan'
    };
    if (els.srpStatusText) {
        els.srpStatusText.textContent = srpState.notice && srpState.status === 'paginating'
            ? srpState.notice
            : (statusMap[srpState.status] || statusMap.idle);
    }

    if (els.srpNoticeBox) {
        if (srpState.notice) {
            els.srpNoticeBox.textContent = srpState.notice;
            show(els.srpNoticeBox);
        } else {
            hide(els.srpNoticeBox);
        }
    }

    const isCollecting = srpState.status === 'collecting' || srpState.status === 'waiting' || srpState.status === 'paginating';
    const isRateLimited = srpState.status === 'paused_rate_limit' || srpState.status === 'rate_limited_paused';
    const isPaused = srpState.status === 'paused' || isRateLimited;
    const hasItems = totalCount > 0;
    const maxCapReached = totalCount >= 240;

    if (els.srpStartBtn) els.srpStartBtn.classList.toggle('hidden', isCollecting || isPaused || hasItems);
    if (els.srpCollect200Btn) els.srpCollect200Btn.classList.toggle('hidden', isCollecting || isPaused || totalCount >= 200);
    if (els.srpPauseBtn) {
        els.srpPauseBtn.classList.toggle('hidden', !isCollecting && !isPaused);
        els.srpPauseBtn.textContent = isPaused ? 'Lanjutkan' : 'Jeda';
    }
    if (els.srpMoreBtn) {
        els.srpMoreBtn.classList.toggle('hidden', isCollecting || (!hasItems && srpState.status !== 'completed'));
        els.srpMoreBtn.disabled = isRateLimited || maxCapReached;
        els.srpMoreBtn.textContent = isRateLimited
            ? 'Dijeda sebentar...'
            : (maxCapReached ? 'Batas aman sesi tercapai (240)' : '+ Muat Lebih Banyak (+40)');
    }
    if (els.srpRestartBtn) els.srpRestartBtn.classList.toggle('hidden', !hasItems && !isPaused);
    if (els.srpStopBtn) els.srpStopBtn.classList.toggle('hidden', !isCollecting && !isPaused);

    const visibleItems = filterSrpCandidates(srpState.items, srpState.filters, srpState.keyword);
    const stats = computeSrpStats(visibleItems);
    const summary = typeof window.KeywordResearchStore?.computeMarketSummary === 'function'
        ? window.KeywordResearchStore.computeMarketSummary(visibleItems)
        : {
            totalProducts: stats.count,
            minPrice: stats.min,
            maxPrice: stats.max,
            medianPrice: stats.median,
            officialRatioPct: stats.count ? Math.round((visibleItems.filter(i => i.isOfficial).length / stats.count) * 100) : 0,
            avgRating: null
        };

    if (els.srpSummaryGrid) els.srpSummaryGrid.classList.toggle('hidden', srpState.minimized || !hasItems);
    if (els.srpToolbar) els.srpToolbar.classList.toggle('hidden', srpState.minimized || !hasItems);
    if (els.srpResultsList) els.srpResultsList.classList.toggle('hidden', srpState.minimized);
    if (els.srpToggleMinimizeBtn) {
        els.srpToggleMinimizeBtn.textContent = srpState.minimized ? 'Tampilkan' : 'Sembunyikan';
    }

    if (els.srpStatCount) els.srpStatCount.textContent = String(summary.totalProducts);
    if (els.srpStatMin) {
        els.srpStatMin.textContent = summary.minPrice > 0
            ? `${formatSrpRupiah(summary.minPrice)} - ${formatSrpRupiah(summary.maxPrice)}`
            : '-';
    }
    if (els.srpStatMedian) els.srpStatMedian.textContent = formatSrpRupiah(summary.medianPrice);
    if (els.srpStatMax) {
        els.srpStatMax.textContent = summary.avgRating
            ? `${summary.officialRatioPct}% · ★ ${summary.avgRating}`
            : `${summary.officialRatioPct}%`;
    }

    // Bagian 5 & 6: Market Size, Opportunity Score (0-100) & Dual Interactive Bar Charts
    if (els.srpMarketOpportunityCard && els.srpChartsCard) {
        const showAnalytics = !srpState.minimized && visibleItems.length > 0 && typeof window.KeywordResearchStore?.computeMarketOpportunity === 'function';
        els.srpMarketOpportunityCard.classList.toggle('hidden', !showAnalytics);
        els.srpChartsCard.classList.toggle('hidden', !showAnalytics);

        if (showAnalytics) {
            const opp = window.KeywordResearchStore.computeMarketOpportunity(visibleItems, srpState.excludedIds);
            if (els.srpOppScoreNum) els.srpOppScoreNum.textContent = String(opp.score);
            if (els.srpOppCategory) {
                els.srpOppCategory.textContent = opp.excludedCount > 0
                    ? `${opp.categoryLabel} · ${opp.excludedCount} dikecualikan`
                    : opp.categoryLabel;
            }
            if (els.srpOppSubCards) {
                els.srpOppSubCards.innerHTML = opp.subCards.map((sc) => `
                    <div class="srp-opp-subcard ${sc.status}">
                        <div class="srp-stat-label">${escapeHtml(sc.label)}</div>
                        <div class="srp-stat-val">${escapeHtml(sc.valueText)}</div>
                    </div>
                `).join('');
            }
            if (els.srpSummary6Grid) {
                const s6 = opp.summary6;
                els.srpSummary6Grid.innerHTML = `
                    <div class="srp-sum6-box"><div class="srp-stat-label">Produk dianalisis</div><div class="srp-stat-val">${s6.totalProducts}</div></div>
                    <div class="srp-sum6-box"><div class="srp-stat-label">Rentang harga</div><div class="srp-stat-val">${formatSrpRupiah(s6.minPrice)}–${formatSrpRupiah(s6.maxPrice)}</div></div>
                    <div class="srp-sum6-box"><div class="srp-stat-label">Market size (est.)</div><div class="srp-stat-val">~${formatSrpRupiah(s6.marketSizeEst30d)}</div></div>
                    <div class="srp-sum6-box"><div class="srp-stat-label">Rata-rata omzet/bln</div><div class="srp-stat-val">~${formatSrpRupiah(s6.avgRevenueEst30d)}</div></div>
                    <div class="srp-sum6-box"><div class="srp-stat-label">Terjual/bln (pasar)</div><div class="srp-stat-val">~${s6.monthlySoldEst.toLocaleString('id-ID')}</div></div>
                    <div class="srp-sum6-box"><div class="srp-stat-label">Umur listing</div><div class="srp-stat-val">${escapeHtml(s6.ageRangeLabel)}</div></div>
                `;
            }

            const metricKey = els.srpMetricSelect?.value || 'revenue_30d';
            const renderBars = (container, buckets) => {
                if (!container) return;
                const maxVal = Math.max(1, ...buckets.map((b) => Number(b.value) || 0));
                container.innerHTML = buckets.map((b) => {
                    const pctH = Math.max(8, Math.round(((Number(b.value) || 0) / maxVal) * 100));
                    const valLabel = metricKey === 'revenue_30d' ? formatSrpRupiah(b.value) : `${Number(b.value || 0).toLocaleString('id-ID')}`;
                    return `
                        <div class="bar-col" tabindex="0" data-tip="${escapeHtml(b.label)}: ${escapeHtml(valLabel)} (${b.count} produk)">
                            <div class="bar-track-v">
                                <div class="bar-fill" style="height: ${pctH}%;"></div>
                            </div>
                            <div class="bar-label">${escapeHtml(b.label)}</div>
                        </div>
                    `;
                }).join('');
            };
            renderBars(els.srpAgeChart, window.KeywordResearchStore.buildListingAgeBuckets(visibleItems, metricKey, srpState.excludedIds));
            renderBars(els.srpPriceChart, window.KeywordResearchStore.buildPriceRangeBuckets(visibleItems, metricKey, srpState.excludedIds, 8));
        }
    }

    if (els.srpResultsList && !srpState.minimized) {
        if (visibleItems.length === 0) {
            els.srpResultsList.innerHTML = hasItems
                ? '<div class="empty-note">Tidak ada kandidat yang cocok dengan filter aktif.</div>'
                : '';
            if (els.srpPaginationBar) hide(els.srpPaginationBar);
        } else {
            const totalSrpPages = Math.max(1, Math.ceil(visibleItems.length / SRP_UI_PAGE_SIZE));
            srpUiPage = Math.min(Math.max(1, srpUiPage), totalSrpPages);
            const srpStart = (srpUiPage - 1) * SRP_UI_PAGE_SIZE;
            const pagedSrpItems = visibleItems.slice(srpStart, srpStart + SRP_UI_PAGE_SIZE);

            els.srpResultsList.innerHTML = pagedSrpItems.map((it, idx) => {
                const priceDisplay = (it.hasPriceRange && it.priceMax > it.priceMin)
                    ? `${formatShortRupiah(it.priceMin)} - ${formatShortRupiah(it.priceMax)}`
                    : formatSrpRupiah(it.price);
                return `
                <div class="compact-product-card srp-item-row">
                    ${it.imageUrl ? `<img src="${escapeHtml(it.imageUrl)}" alt="${escapeHtml(it.title)}" class="srp-product-thumb" data-fallback-thumb="1" />` : `<div class="compact-card-thumb-placeholder">${PRODUCT_FALLBACK_SVG}</div>`}
                    <div class="compact-card-body srp-item-main">
                        <a href="${escapeHtml(it.url || '#')}" target="_blank" rel="noopener noreferrer" class="compact-card-title srp-item-title">${escapeHtml(it.title)}</a>
                        <div class="compact-card-meta-row srp-item-meta">
                            <span class="compact-card-price srp-item-price tabular-nums">${escapeHtml(priceDisplay)}</span>
                            ${it.isOfficial ? '<span class="status-badge green">Mall/Official</span>' : ''}
                            ${it.rating ? `<span class="similar-rating-tag">★ ${escapeHtml(String(it.rating))}</span>` : ''}
                        </div>
                    </div>
                    <button type="button" class="compact-card-cta" data-srp-audit-url="${escapeHtml(it.url || '')}" data-srp-basket-idx="${srpStart + idx}">Audit</button>
                </div>
            `;
            }).join('');

            if (els.srpPaginationBar) {
                renderCompactPagination(
                    els.srpPaginationBar,
                    visibleItems.length,
                    srpUiPage,
                    SRP_UI_PAGE_SIZE,
                    (p) => {
                        srpUiPage = p;
                        renderSrpSection();
                    }
                );
            }
        }
    } else if (els.srpPaginationBar) {
        hide(els.srpPaginationBar);
    }

    renderSrpHistoryChips();
}

async function sendSrpCommand(action, extra = {}) {
    const tabId = srpState.tabId || currentActiveTabId;
    if (!tabId) return null;
    const payload = {
        action,
        url: srpState.pageUrl,
        keyword: srpState.keyword,
        marketplace: srpState.marketplace,
        ...extra
    };
    const shouldInjectRetry = (resp, err) => {
        if (resp && resp.ok !== undefined) return false;
        if (!err) return true; // Tidak ada listener srp-collector di tab SPA -> perlu injeksi!
        const msg = String(err?.message || '');
        return msg.includes('Receiving end') || msg.includes('port closed') || msg.includes('TIMEOUT');
    };
    try {
        const res = await sendRawMessage(tabId, payload, 5000);
        if (!shouldInjectRetry(res, null)) {
            return res;
        }
    } catch (err) {
        if (!shouldInjectRetry(null, err)) {
            throw err;
        }
    }
    const injected = await ensureSrpCollectorInjected(tabId);
    if (injected) {
        return await sendRawMessage(tabId, payload, 5000);
    }
    return null;
}

async function persistSellerResearchData(items) {
    if (!srpState.keyword || !Array.isArray(items) || items.length === 0) return;
    if (typeof window.KeywordResearchStore?.saveSellerResearchSnapshot !== 'function') return;
    const id = window.KeywordResearchStore.buildSessionId(srpState.marketplace || 'shopee', srpState.keyword);
    const opp = window.KeywordResearchStore.computeMarketOpportunity(items, srpState.excludedIds);
    const metricKey = els.srpMetricSelect?.value || 'revenue_30d';
    const ageBuckets = window.KeywordResearchStore.buildListingAgeBuckets(items, metricKey, srpState.excludedIds);
    const priceBuckets = window.KeywordResearchStore.buildPriceRangeBuckets(items, metricKey, srpState.excludedIds, 8);
    await window.KeywordResearchStore.saveSellerResearchSnapshot({
        id,
        keyword: srpState.keyword,
        marketplace: srpState.marketplace || 'shopee',
        url: srpState.pageUrl || '',
        items,
        excludedIds: srpState.excludedIds || [],
        opportunityScore: opp,
        marketSummary: opp.summary6,
        ageBuckets,
        priceBuckets,
        exaCrossMarket: srpState.exaCrossMarket || [],
        geminiInsight: srpState.geminiInsight || null
    }).catch(() => false);
}

async function handleSrpProgress(payload) {
    if (!payload) return;
    if (srpState.tabId && payload.pageUrl && payload.marketplace) {
        srpState.marketplace = payload.marketplace;
    }
    srpState.status = payload.status || srpState.status;
    srpState.keyword = payload.keyword || srpState.keyword;
    srpState.targetCount = payload.targetCount || srpState.targetCount;
    srpState.estimatedTotal = payload.estimatedTotal || srpState.estimatedTotal;
    if (payload.currentPage) srpState.currentPage = Number(payload.currentPage) || 1;
    if (typeof payload.autoPaginate === 'boolean') srpState.autoPaginate = payload.autoPaginate;
    srpState.notice = payload.notice || payload.statusMessage || '';
    if (Array.isArray(payload.items)) {
        srpState.items = payload.items;
    }

    if ((srpState.status === 'completed' || srpState.items.length > 0) && srpState.keyword) {
        if (typeof window.KeywordResearchStore?.upsertKeywordBatch === 'function') {
            const session = await window.KeywordResearchStore.upsertKeywordBatch({
                marketplace: srpState.marketplace || 'shopee',
                keyword: srpState.keyword,
                pageUrl: srpState.pageUrl || '',
                items: srpState.items,
                excludedIds: srpState.excludedIds || [],
                replace: false
            }).catch(() => null);
            if (session) {
                srpState.activeSessionId = session.id;
                srpState.excludedIds = Array.isArray(session.excludedIds) ? session.excludedIds : [];
                srpState.history = await window.KeywordResearchStore.getRecentKeywords(12).catch(() => srpState.history);
            }
            if (srpState.status === 'completed') {
                await persistSellerResearchData(srpState.items);
            }
        } else {
            srpState.history = saveSrpHistoryEntry(srpState.history, {
                keyword: srpState.keyword,
                marketplace: srpState.marketplace,
                url: srpState.pageUrl,
                count: srpState.items.length
            });
            await persistSrpHistory();
        }
    }

    renderSrpSection();
}

async function enterSrpMode(tab, detection) {
    setLoadingState(false);
    setSidePanelContextMode('SRP');

    if (typeof window.KeywordResearchStore?.getRecentKeywords === 'function') {
        srpState.history = await window.KeywordResearchStore.getRecentKeywords(12).catch(() => []);
    } else {
        await loadSrpHistory();
    }

    const marketplace = detection?.marketplace || srpState.marketplace || 'shopee';
    const keyword = (detection?.keyword || '').trim();
    const sessionId = (keyword && typeof window.KeywordResearchStore?.buildSessionId === 'function')
        ? window.KeywordResearchStore.buildSessionId(marketplace, keyword)
        : null;

    srpState.tabId = tab.id;
    srpState.marketplace = marketplace;
    srpState.keyword = keyword;
    srpState.pageUrl = tab.url || '';
    srpState.activeSessionId = sessionId;
    srpState.exaCrossMarket = [];
    srpState.geminiInsight = null;
    hide(els.srpExaDiagBox);
    hide(els.srpGeminiStrategyBox);

    // 1. Cek apakah ada job auto-pagination aktif di si_active_srp_job_v1 (pindah Halaman 1 -> 2 -> 3 -> 4)
    let activeJob = null;
    try {
        const storedJob = await chrome.storage.local.get(['si_active_srp_job_v1']);
        const job = storedJob?.si_active_srp_job_v1;
        if (job && job.active && (Date.now() - (job.updatedAt || 0) < 180000)
            && job.marketplace === marketplace
            && (!keyword || String(job.keyword || '').toLowerCase() === keyword.toLowerCase())) {
            activeJob = job;
        }
    } catch (_) { }

    if (activeJob) {
        srpState.items = Array.isArray(activeJob.items) ? activeJob.items : [];
        srpState.currentPage = Number(activeJob.currentPage) || 2;
        srpState.targetCount = Number(activeJob.targetCount) || 200;
        srpState.autoPaginate = true;
        srpState.status = 'collecting';
        srpState.notice = `Melanjutkan koleksi di Halaman ${srpState.currentPage}...`;
        renderSrpSection();
        try {
            await sendSrpCommand('SRP_START_COLLECT', {
                reset: false,
                seedItems: srpState.items,
                targetBatch: srpState.targetCount,
                maxSessionItems: 240,
                autoPaginate: true,
                currentPage: srpState.currentPage
            });
        } catch (_) { }
        return;
    }

    // 2. Cek apakah keyword ini sudah tersimpan di KeywordResearchStore
    const existingSession = (sessionId && typeof window.KeywordResearchStore?.getKeywordSession === 'function')
        ? await window.KeywordResearchStore.getKeywordSession(sessionId).catch(() => null)
        : null;

    if (existingSession && Array.isArray(existingSession.items) && existingSession.items.length > 0) {
        srpState.items = existingSession.items;
        srpState.excludedIds = Array.isArray(existingSession.excludedIds) ? existingSession.excludedIds : [];
        srpState.status = 'completed';
        srpState.currentPage = 1;
        srpState.autoPaginate = false;
        srpState.notice = '';
        renderSrpSection();
        return;
    }

    // 3. Keyword baru -> mulai batch pertama (40 produk) secara otomatis agar langsung hidup tanpa kotak cari tambahan
    srpState.status = 'collecting';
    srpState.items = [];
    srpState.excludedIds = [];
    srpState.currentPage = 1;
    srpState.autoPaginate = false;
    srpState.targetCount = 40;
    srpState.estimatedTotal = 80;
    srpState.notice = 'Memindai halaman pencarian...';
    renderSrpSection();

    try {
        await sendSrpCommand('SRP_START_COLLECT', { targetBatch: 40, maxSessionItems: 240, autoPaginate: false });
    } catch (err) {
        srpState.status = 'idle';
        srpState.notice = 'Klik Mulai Riset Keyword atau Kumpulkan 200+ Produk untuk memulai.';
        renderSrpSection();
    }
}

function initSrpControls() {
    if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage?.addListener) {
        chrome.runtime.onMessage.addListener((msg) => {
            if (msg?.action === 'SRP_COLLECT_PROGRESS' || msg?.action === 'SRP_COLLECTION_PROGRESS') {
                handleSrpProgress(msg);
            }
        });
    }

    if (els.backToSrpBtn) {
        els.backToSrpBtn.addEventListener('click', async () => {
            if (!lastSrpContext?.url) return;
            const targetTabId = lastSrpContext.tabId || currentActiveTabId;
            try {
                if (targetTabId && chrome.tabs?.update) {
                    await chrome.tabs.update(targetTabId, { url: lastSrpContext.url });
                }
            } catch (_) { }
        });
    }

    if (els.srpStartBtn) {
        els.srpStartBtn.addEventListener('click', async () => {
            try {
                srpState.status = 'collecting';
                srpState.targetCount = 40;
                srpState.autoPaginate = false;
                srpState.currentPage = 1;
                srpState.notice = 'Memindai halaman pencarian...';
                renderSrpSection();
                const res = await sendSrpCommand('SRP_START_COLLECT', { targetBatch: 40, maxSessionItems: 240, autoPaginate: false });
                if (res?.state && !res.started) await handleSrpProgress(res.state);
            } catch (e) {
                srpState.notice = 'Gagal memulai koleksi. Muat ulang halaman pencarian dan coba lagi.';
                srpState.status = 'idle';
                renderSrpSection();
            }
        });
    }

    if (els.srpCollect200Btn) {
        els.srpCollect200Btn.addEventListener('click', async () => {
            try {
                srpState.status = 'collecting';
                srpState.targetCount = 200;
                srpState.autoPaginate = true;
                srpState.notice = 'Mengumpulkan hingga 200+ produk lintas halaman...';
                renderSrpSection();
                const res = await sendSrpCommand('SRP_START_COLLECT', {
                    reset: srpState.items.length === 0,
                    seedItems: srpState.items,
                    targetBatch: 200,
                    maxSessionItems: 240,
                    autoPaginate: true,
                    currentPage: srpState.currentPage || 1
                });
                if (res?.state && !res.started) await handleSrpProgress(res.state);
            } catch (e) {
                srpState.notice = 'Gagal memulai koleksi 200+. Muat ulang halaman pencarian lalu coba lagi.';
                srpState.status = 'idle';
                renderSrpSection();
            }
        });
    }

    if (els.srpOpenDashboardBtn) {
        els.srpOpenDashboardBtn.addEventListener('click', () => {
            try {
                chrome.runtime?.sendMessage?.({
                    action: 'OPEN_DASHBOARD_WITH_SESSION',
                    target: 'market-research',
                    sessionId: srpState.activeSessionId || ''
                });
            } catch (_) { }
        });
    }

    if (els.openWebCommandCenterLink) {
        els.openWebCommandCenterLink.addEventListener('click', (ev) => {
            if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                ev.preventDefault();
                try {
                    chrome.runtime.sendMessage({
                        action: 'OPEN_DASHBOARD_WITH_SESSION',
                        target: 'assistant',
                        sessionId: ''
                    });
                } catch (_) { }
            }
        });
    }

    if (els.srpMetricSelect) {
        els.srpMetricSelect.addEventListener('change', () => renderSrpSection());
    }

    [els.srpAgeChart, els.srpPriceChart].forEach((chartEl) => {
        if (!chartEl || !els.chartTooltip) return;
        const showTip = (e) => {
            const col = e.target.closest('.bar-col');
            if (!col) return;
            els.chartTooltip.textContent = col.getAttribute('data-tip') || '';
            show(els.chartTooltip);
        };
        chartEl.addEventListener('mouseover', showTip);
        chartEl.addEventListener('focusin', showTip);
        chartEl.addEventListener('mouseout', () => hide(els.chartTooltip));
        chartEl.addEventListener('focusout', () => hide(els.chartTooltip));
    });

    if (els.srpValidateExaGeminiBtn) {
        els.srpValidateExaGeminiBtn.addEventListener('click', async () => {
            const items = filterSrpCandidates(srpState.items, srpState.filters, srpState.keyword);
            if (!srpState.keyword || items.length === 0) return;
            els.srpValidateExaGeminiBtn.disabled = true;
            if (els.srpExaDiagBox) {
                show(els.srpExaDiagBox);
                els.srpExaDiagBox.textContent = 'Menghubungi Exa API lintas marketplace...';
            }
            try {
                const { exaKey, geminiKey } = await chrome.storage.local.get(['exaKey', 'geminiKey']);
                let exaResults = [];
                let exaMs = 0;
                let exaErrMsg = null;

                if (exaKey && typeof window.ExaProvider === 'function') {
                    const t0 = Date.now();
                    try {
                        const exaProv = new window.ExaProvider({ apiKey: exaKey });
                        exaResults = await withTimeout(
                            exaProv.search(srpState.keyword, { numResultsPerDomain: 3, useGeneralQuery: true }),
                            12000,
                            'Exa Cross-Market'
                        );
                    } catch (err) {
                        exaErrMsg = err?.message || 'Gagal menghubungi Exa API';
                    }
                    exaMs = Date.now() - t0;
                    srpState.exaCrossMarket = exaResults;

                    if (els.srpExaDiagBox) {
                        show(els.srpExaDiagBox);
                        if (exaErrMsg) {
                            els.srpExaDiagBox.innerHTML = `<strong>Diagnostik Exa API:</strong> Gagal (${exaMs} ms) - ${escapeHtml(exaErrMsg)}`;
                        } else {
                            const linksHtml = exaResults.slice(0, 4).map((r) => {
                                const mLabel = escapeHtml(r.marketplace || 'Marketplace');
                                const pLabel = r.price ? ` · ${formatSrpRupiah(r.price)}` : '';
                                return `<li><a href="${escapeHtml(r.url || '#')}" target="_blank" rel="noopener noreferrer">[${mLabel}] ${escapeHtml((r.title || 'Produk').slice(0, 58))}${pLabel}</a></li>`;
                            }).join('');
                            els.srpExaDiagBox.innerHTML = `
                                <div><strong>Diagnostik Exa API:</strong> Terhubung (${exaMs} ms) · ${exaResults.length} referensi lintas marketplace</div>
                                ${linksHtml ? `<ul class="exa-diag-links">${linksHtml}</ul>` : '<div class="srp-stat-label">Belum ada tautan lintas marketplace yang lolos filter.</div>'}
                            `;
                        }
                    }
                } else if (els.srpExaDiagBox) {
                    show(els.srpExaDiagBox);
                    els.srpExaDiagBox.textContent = 'Isi Exa API Key di ikon Pengaturan (⚙️) untuk validasi lintas marketplace nyata.';
                }

                if (typeof window.AIClient === 'function' && typeof window.KeywordResearchStore?.computeMarketOpportunity === 'function') {
                    const opp = window.KeywordResearchStore.computeMarketOpportunity(items, srpState.excludedIds);
                    const metricKey = els.srpMetricSelect?.value || 'revenue_30d';
                    const buckets = {
                        ageBuckets: window.KeywordResearchStore.buildListingAgeBuckets(items, metricKey, srpState.excludedIds),
                        priceBuckets: window.KeywordResearchStore.buildPriceRangeBuckets(items, metricKey, srpState.excludedIds, 8)
                    };
                    const ai = new window.AIClient();
                    const strategy = await withTimeout(
                        ai.analyzeMarketEntryStrategy(opp.summary6, buckets, exaResults, { geminiKey }),
                        8000,
                        'Strategi Masuk Pasar AI'
                    ).catch(() => ({
                        status: 'FALLBACK_LOCAL',
                        recommendedPrice: opp.summary6.minPrice,
                        summary: 'Masuk di sekitar median harga pasar dan fokus pada varian dengan keluhan kompetitor tinggi.'
                    }));
                    srpState.geminiInsight = strategy;
                    if (els.srpGeminiStrategyBox) {
                        show(els.srpGeminiStrategyBox);
                        const recPriceLine = strategy.recommendedPrice > 0
                            ? ` (Rekomendasi harga masuk: ${formatSrpRupiah(strategy.recommendedPrice)})`
                            : '';
                        els.srpGeminiStrategyBox.innerHTML = `<strong>Strategi Masuk Pasar AI${recPriceLine}:</strong> ${escapeHtml(strategy.summary || '-')}`;
                    }
                    await persistSellerResearchData(items);
                }
            } finally {
                els.srpValidateExaGeminiBtn.disabled = false;
            }
        });
    }

    if (els.srpPauseBtn) {
        els.srpPauseBtn.addEventListener('click', async () => {
            const isPausedNow = srpState.status === 'paused' || srpState.status === 'paused_rate_limit' || srpState.status === 'rate_limited_paused';
            const action = isPausedNow ? 'SRP_COLLECT_RESUME' : 'SRP_COLLECT_PAUSE';
            try {
                const res = await sendSrpCommand(action);
                if (res?.state) await handleSrpProgress(res.state);
            } catch (_) { }
        });
    }

    if (els.srpMoreBtn) {
        els.srpMoreBtn.addEventListener('click', async () => {
            try {
                srpState.status = 'collecting';
                srpState.autoPaginate = true;
                srpState.notice = 'Memuat +40 produk berikutnya...';
                renderSrpSection();
                const res = await sendSrpCommand('SRP_LOAD_MORE', { increment: 40, maxSessionItems: 240, autoPaginate: true });
                if (res?.state && !res.started) await handleSrpProgress(res.state);
            } catch (_) { }
        });
    }

    if (els.srpRestartBtn) {
        els.srpRestartBtn.addEventListener('click', async () => {
            try {
                if (srpState.activeSessionId && typeof window.KeywordResearchStore?.resetKeywordSession === 'function') {
                    await window.KeywordResearchStore.resetKeywordSession(srpState.activeSessionId).catch(() => null);
                }
                try { await chrome.storage.local.remove(['si_active_srp_job_v1']); } catch (_) { }
                srpState.items = [];
                srpState.excludedIds = [];
                srpState.currentPage = 1;
                srpState.autoPaginate = false;
                srpState.targetCount = 40;
                srpState.status = 'collecting';
                srpState.notice = 'Memindai ulang dari posisi atas...';
                renderSrpSection();
                const res = await sendSrpCommand('SRP_RESTART', { targetBatch: 40, maxSessionItems: 240, autoPaginate: false });
                if (res?.state && !res.started) await handleSrpProgress(res.state);
            } catch (_) { }
        });
    }

    if (els.srpStopBtn) {
        els.srpStopBtn.addEventListener('click', async () => {
            try {
                const res = await sendSrpCommand('SRP_COLLECT_STOP');
                if (res?.state) await handleSrpProgress(res.state);
            } catch (_) { }
        });
    }

    if (els.srpToggleMinimizeBtn) {
        els.srpToggleMinimizeBtn.addEventListener('click', () => {
            srpState.minimized = !srpState.minimized;
            renderSrpSection();
        });
    }

    const bindFilter = (btn, key) => {
        if (!btn) return;
        btn.addEventListener('click', () => {
            srpState.filters[key] = !srpState.filters[key];
            btn.setAttribute('aria-pressed', srpState.filters[key] ? 'true' : 'false');
            srpUiPage = 1;
            renderSrpSection();
        });
    };
    bindFilter(els.srpFilterOfficial, 'official');
    bindFilter(els.srpFilterRating, 'ratingHigh');
    bindFilter(els.srpFilterGatekeeper, 'gatekeeper');

    if (els.srpExportCsvBtn) {
        els.srpExportCsvBtn.addEventListener('click', () => {
            const items = filterSrpCandidates(srpState.items, srpState.filters, srpState.keyword);
            if (!items.length) return;
            const csv = typeof window.KeywordResearchStore?.buildMarketCsv === 'function'
                ? window.KeywordResearchStore.buildMarketCsv({
                    keyword: srpState.keyword,
                    marketplace: srpState.marketplace,
                    items,
                    excludedIds: srpState.excludedIds
                })
                : buildSrpCsv(items);
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `kandidat-${srpState.marketplace || 'marketplace'}-${Date.now()}.csv`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
    }

    if (els.srpCopyJsonBtn) {
        els.srpCopyJsonBtn.addEventListener('click', async () => {
            const items = filterSrpCandidates(srpState.items, srpState.filters, srpState.keyword);
            if (!items.length || !navigator.clipboard) return;
            try {
                await navigator.clipboard.writeText(JSON.stringify(items, null, 2));
                srpState.notice = `${items.length} kandidat disalin ke clipboard (JSON).`;
                renderSrpSection();
            } catch (_) { }
        });
    }

    if (els.srpHistoryChips) {
        els.srpHistoryChips.addEventListener('click', async (event) => {
            const btn = event.target.closest('button[data-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-action');
            const key = btn.getAttribute('data-key');

            if (action === 'ask-del' && key) {
                srpState.pendingDeleteKey = key;
                renderSrpHistoryChips();
                return;
            }
            if (action === 'cancel-del') {
                srpState.pendingDeleteKey = null;
                renderSrpHistoryChips();
                return;
            }
            if (action === 'confirm-del' && key) {
                srpState.pendingDeleteKey = null;
                if (typeof window.KeywordResearchStore?.deleteKeywordSession === 'function') {
                    await window.KeywordResearchStore.deleteKeywordSession(key).catch(() => false);
                    srpState.history = await window.KeywordResearchStore.getRecentKeywords(12).catch(() => []);
                } else {
                    srpState.history = deleteSrpHistoryEntry(srpState.history, key);
                    await persistSrpHistory();
                }
                renderSrpHistoryChips();
                return;
            }
            if (action === 'open-history') {
                const sessionId = btn.getAttribute('data-id');
                if (sessionId && typeof window.KeywordResearchStore?.getKeywordSession === 'function') {
                    const session = await window.KeywordResearchStore.getKeywordSession(sessionId).catch(() => null);
                    if (session) {
                        srpState.activeSessionId = session.id;
                        srpState.keyword = session.keyword;
                        srpState.marketplace = session.marketplace;
                        srpState.items = session.items || [];
                        srpState.excludedIds = Array.isArray(session.excludedIds) ? session.excludedIds : [];
                        srpState.status = 'completed';
                        srpState.notice = '';
                        renderSrpSection();
                        return;
                    }
                }
                const targetUrl = btn.getAttribute('data-url');
                if (targetUrl && currentActiveTabId && chrome.tabs?.update) {
                    try {
                        await chrome.tabs.update(currentActiveTabId, { url: targetUrl });
                    } catch (_) { }
                }
            }
        });
    }

    if (els.srpResultsList) {
        els.srpResultsList.addEventListener('click', async (event) => {
            const auditBtn = event.target.closest('button[data-srp-audit-url]');
            if (auditBtn) {
                const targetUrl = auditBtn.getAttribute('data-srp-audit-url');
                if (targetUrl) {
                    lastSrpContext = {
                        tabId: srpState.tabId || currentActiveTabId,
                        url: srpState.pageUrl,
                        keyword: srpState.keyword,
                        marketplace: srpState.marketplace
                    };
                    const tabId = srpState.tabId || currentActiveTabId;
                    if (tabId && chrome.tabs?.update) {
                        try {
                            await chrome.tabs.update(tabId, { url: targetUrl });
                        } catch (_) { }
                    }
                }
                return;
            }
            const btn = event.target.closest('button[data-srp-basket-idx]');
            if (!btn) return;
            const idx = parseInt(btn.getAttribute('data-srp-basket-idx'), 10);
            const items = filterSrpCandidates(srpState.items, srpState.filters, srpState.keyword);
            const chosen = items[idx];
            if (!chosen || !chosen.url) return;
            if (typeof openSidepanelProjectPicker === 'function') {
                openSidepanelProjectPicker({
                    ...chosen,
                    marketplace: chosen.marketplace || srpState.marketplace,
                    sourceKeyword: srpState.keyword || ''
                }, btn);
                return;
            }
            if (!window.ProjectBasket) return;
            await window.ProjectBasket.addItem({
                projectName: srpState.keyword || 'Riset Produk',
                url: chosen.url,
                title: chosen.title,
                marketplace: chosen.marketplace || srpState.marketplace,
                price: chosen.price,
                rating: chosen.rating,
                seller: chosen.shopName || null
            });
            btn.textContent = 'Tersimpan';
        });
    }
}

// =========================================================================
// v1.1.2 - BUYER WORKSPACE (3 SUB-TABS, SETTINGS DRAWER & BUYER COPILOT)
// =========================================================================

let latestVariantReport = null;

function renderCopilotQuickChips() {
    if (!els.copilotQuickChips) return;
    const prompts = [
        'Apakah garansinya aman?',
        'Varian mana paling banyak keluhan?'
    ];

    els.copilotQuickChips.innerHTML = '';
    prompts.forEach((q) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'copilot-chip-btn';
        btn.textContent = q;
        btn.addEventListener('click', () => {
            if (els.copilotInput) els.copilotInput.value = q;
            onCopilotAsk(q);
        });
        els.copilotQuickChips.appendChild(btn);
    });
}

function setBuyerSubTab(tabName) {
    if (typeof document === 'undefined') return;
    const valid = ['decision', 'reviews'].includes(tabName) ? tabName : 'decision';
    document.querySelectorAll('[data-buyer-tab]').forEach((btn) => {
        const active = btn.getAttribute('data-buyer-tab') === valid;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-buyer-panel]').forEach((panel) => {
        panel.classList.toggle('hidden', panel.getAttribute('data-buyer-panel') !== valid);
    });
}

function toggleSettingsDrawer(forceOpen = null) {
    if (!els.settingsDrawerOverlay) return false;
    const currentlyOpen = !els.settingsDrawerOverlay.classList.contains('hidden');
    const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !currentlyOpen;
    els.settingsDrawerOverlay.classList.toggle('hidden', !nextOpen);
    if (els.settingsDrawerToggleBtn) {
        els.settingsDrawerToggleBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    }
    return nextOpen;
}

function renderVariantPainPoints(reviews, tabId) {
    if (!window.VariantReviewAnalyzer || !els.variantReviewSection || !els.variantReviewList) return;
    const report = window.VariantReviewAnalyzer.analyzeReviewsByVariant(reviews || []);
    latestVariantReport = report;

    if (!report.variants || report.variants.length === 0) {
        hide(els.variantReviewSection);
        return;
    }

    if (els.variantReviewBadge) {
        els.variantReviewBadge.textContent = `${report.variants.length} Varian · ${report.lowStarTotal} Bintang 1-2`;
    }

    els.variantReviewList.innerHTML = '';
    report.variants.slice(0, 6).forEach((v) => {
        const card = document.createElement('div');
        card.className = 'variant-card';

        const top = document.createElement('div');
        top.className = 'variant-card-top';
        const nameEl = document.createElement('span');
        nameEl.textContent = v.variantName;
        const metaEl = document.createElement('span');
        metaEl.textContent = `Rata-rata ${v.avgRating} · ${v.lowStarCount}/${v.totalCount} bintang 1-2`;
        top.appendChild(nameEl);
        top.appendChild(metaEl);
        card.appendChild(top);

        if (v.topPainPoints && v.topPainPoints.length > 0) {
            const painRow = document.createElement('div');
            painRow.className = 'variant-pain-row';
            v.topPainPoints.forEach((p) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'variant-pain-btn';
                btn.textContent = `${p.label} (${p.count})`;
                btn.title = 'Klik untuk menuju ulasan terkait di halaman produk';
                const sample = p.sampleRefs?.[0];
                btn.addEventListener('click', () => {
                    if (!tabId || !sample) return;
                    sendMessage(tabId, {
                        action: 'SCROLL_TO_REVIEW',
                        cmtId: sample.cmtId,
                        reviewIndex: sample.index,
                        starRating: sample.starRating,
                        starBucket: sample.starBucket,
                        textSnippet: sample.textSnippet
                    }).catch(() => {});
                });
                painRow.appendChild(btn);
            });
            card.appendChild(painRow);
        }

        els.variantReviewList.appendChild(card);
    });

    show(els.variantReviewSection);
}

async function onCopilotAsk(customQuestion = null) {
    const question = String(customQuestion !== null ? customQuestion : (els.copilotInput?.value || '')).trim();
    if (!question || !els.copilotAnswerBox) return;

    show(els.copilotAnswerWrap);
    show(els.copilotAnswerBox);
    els.copilotAnswerBox.textContent = 'Menyusun jawaban berbasis data ekstraksi...';
    if (els.copilotAskBtn) els.copilotAskBtn.disabled = true;

    try {
        const ai = new window.AIClient();
        const context = {
            product: currentAnalysisData?.product || null,
            ultimateDeal: currentAnalysisData?.ultimateDeal || null,
            variantReport: latestVariantReport
        };
        const res = await withTimeout(
            ai.answerProductQuestion(question, context, 'buyer'),
            6000,
            'Copilot Tanya Produk Ini'
        );
        els.copilotAnswerBox.innerHTML = '';
        const ans = document.createElement('div');
        ans.textContent = res.answer;
        els.copilotAnswerBox.appendChild(ans);

        if (Array.isArray(res.evidenceUsed) && res.evidenceUsed.length > 0) {
            const ev = document.createElement('div');
            ev.className = 'copilot-evidence-line';
            ev.textContent = `Sumber bukti: ${res.evidenceUsed.join(', ')} (${res.provider === 'llm' ? 'AI' : 'Lokal Deterministik'})`;
            els.copilotAnswerBox.appendChild(ev);
        }
    } catch (err) {
        els.copilotAnswerBox.textContent = `Gagal memproses pertanyaan: ${err.message}`;
    } finally {
        if (els.copilotAskBtn) els.copilotAskBtn.disabled = false;
    }
}

// Registry kandidat aman CSP untuk tombol "+ Riset" di kartu alternatif & produk utama
const sidepanelCandidateSaveMap = new Map();
let sidepanelSaveSeq = 0;
let activeProjectPickerTarget = null;
let activeProjectPickerTriggerBtn = null;

function normalizeMarketplaceKey(raw, url) {
    const src = String(raw || '').toLowerCase();
    const u = String(url || '').toLowerCase();
    if (src.includes('shopee') || u.includes('shopee.co.id')) return 'shopee';
    if (src.includes('tiktok') || u.includes('tiktok.com')) return 'tiktok';
    if (src.includes('tokopedia') || u.includes('tokopedia.com')) return 'tokopedia';
    if (src.includes('lazada') || u.includes('lazada.co.id')) return 'lazada';
    if (src.includes('blibli') || u.includes('blibli.com')) return 'blibli';
    return (src.replace(/[^a-z0-9_-]/g, '') || 'shopee');
}

function makeCanonicalReviewEntityKey(entityType, urlOrTitle, marketplace) {
    const mp = normalizeMarketplaceKey(marketplace, urlOrTitle);
    const cleaned = String(urlOrTitle || '')
        .trim()
        .split('?')[0]
        .split('#')[0]
        .replace(/\/+$/, '')
        .toLowerCase();
    return `${entityType || 'product'}:${mp}:${cleaned || 'unknown'}`;
}

function normalizeSidepanelProductPayload(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const url = String(raw.url || raw.sourceUrl || '').trim();
    const title = String(raw.title || raw.name || 'Produk Tanpa Judul').trim();
    const marketplace = normalizeMarketplaceKey(raw.marketplace || raw.source, url);
    const price = Number(raw.price || 0) || 0;
    const shopName = typeof raw.seller === 'object' && raw.seller
        ? (raw.seller.name || null)
        : (raw.shopName || raw.seller || null);
    return {
        title,
        price,
        originalPrice: Number(raw.originalPrice || 0) || null,
        rating: Number(raw.rating || 0) || null,
        soldCount: Number(raw.soldCount || raw.sold || 0) || 0,
        reviewCount: Number(raw.reviewCount || 0) || 0,
        url,
        imageUrl: raw.imageUrl || raw.image || null,
        marketplace,
        shopName,
        reviews: Array.isArray(raw.reviews) ? raw.reviews.slice(0, 60) : [],
        reviewSummary: raw.reviewSummary || null
    };
}

function registerSaveCandidate(raw) {
    const payload = normalizeSidepanelProductPayload(raw);
    if (!payload) return '';
    const key = payload.url
        ? `cand_${payload.marketplace}_${payload.url.slice(-36).replace(/[^a-zA-Z0-9]/g, '')}_${++sidepanelSaveSeq}`
        : `cand_${++sidepanelSaveSeq}`;
    if (sidepanelCandidateSaveMap.size > 200) {
        const firstKey = sidepanelCandidateSaveMap.keys().next().value;
        if (firstKey) sidepanelCandidateSaveMap.delete(firstKey);
    }
    sidepanelCandidateSaveMap.set(key, payload);
    return key;
}

function buildReviewIntelligencePayloadFromAnalysis(data, rawReviews) {
    const product = data?.product;
    if (!product) return null;
    const reviewsInput = Array.isArray(rawReviews) && rawReviews.length > 0
        ? rawReviews
        : (Array.isArray(product.reviews) ? product.reviews : (Array.isArray(data?.reviewSummary?.rawReviews) ? data.reviewSummary.rawReviews : []));
    const rs = data?.reviewSummary || null;
    if (reviewsInput.length === 0 && !rs) return null;

    const mp = normalizeMarketplaceKey(data?.marketplace || product.source, product.url);
    const dist = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    const seenComments = new Set();
    const normalizedReviews = [];

    for (let i = 0; i < reviewsInput.length && normalizedReviews.length < 80; i++) {
        const r = reviewsInput[i] || {};
        const comment = String(r.comment || r.text || r.content || '').replace(/\s+/g, ' ').trim();
        if (!comment || comment.length < 2) continue;
        const dedupeKey = comment.toLowerCase().slice(0, 90);
        if (seenComments.has(dedupeKey)) continue;
        seenComments.add(dedupeKey);
        const ratingNum = Math.min(5, Math.max(1, Math.round(Number(r.rating ?? r.starRating ?? 5) || 5)));
        dist[String(ratingNum)] = (dist[String(ratingNum)] || 0) + 1;
        normalizedReviews.push({
            id: r.id || r.cmtId || `sp_rev_${i + 1}`,
            author: r.author || r.username || 'Pembeli',
            rating: ratingNum,
            starRating: ratingNum,
            variant: r.variant || null,
            text: comment,
            comment,
            createdAt: r.createdAt || r.date || null,
            source: r.source || `sidepanel-${mp}`
        });
    }

    const totalDist = dist['1'] + dist['2'] + dist['3'] + dist['4'] + dist['5'];
    const sentimentScore = totalDist > 0
        ? Math.round(((dist['4'] + dist['5']) / totalDist) * 100)
        : (typeof data?.ultimateDeal?.reviewScore === 'number' ? Math.round(data.ultimateDeal.reviewScore) : 0);

    const topComplaints = [];
    if (Array.isArray(rs?.cons)) {
        rs.cons.forEach((c) => {
            const label = typeof c === 'string' ? c : (c?.text || c?.point || c?.title || '');
            if (label && label.trim()) topComplaints.push(label.trim());
        });
    }
    if (Array.isArray(rs?.risks)) {
        rs.risks.forEach((c) => {
            const label = typeof c === 'string' ? c : (c?.text || c?.point || c?.title || '');
            if (label && label.trim()) topComplaints.push(label.trim());
        });
    }

    const topPraises = [];
    if (Array.isArray(rs?.pros)) {
        rs.pros.forEach((p) => {
            const label = typeof p === 'string' ? p : (p?.text || p?.point || p?.title || '');
            if (label && label.trim()) topPraises.push(label.trim());
        });
    }

    const execSummary = String(rs?.summary || rs?.verdict || '').trim()
        || (topPraises.length || topComplaints.length
            ? `Ringkasan ulasan pembeli: ${topPraises.slice(0, 2).join('; ')}${topComplaints.length ? `. Perhatian: ${topComplaints.slice(0, 2).join('; ')}` : ''}`
            : `Terkumpul ${normalizedReviews.length} ulasan pembeli nyata dari halaman produk ${mp}.`);

    const aiSummary = (rs || normalizedReviews.length > 0)
        ? {
            executiveSummary: execSummary,
            sentimentScore,
            topComplaints: topComplaints.slice(0, 8),
            topPraises: topPraises.slice(0, 8),
            fiveUsp: []
        }
        : undefined;

    return {
        entityType: 'product',
        entityKey: makeCanonicalReviewEntityKey('product', product.url || product.title, mp),
        entityTitle: product.title || 'Produk Marketplace',
        marketplace: mp,
        sourceUrl: product.url || null,
        imageUrl: product.imageUrl || null,
        storedImageUrl: product.storedImageUrl || null,
        reviews: normalizedReviews,
        ratingDistribution: dist,
        totalReviewsCaptured: normalizedReviews.length,
        aiSummary,
        evidenceSources: product.url ? [{ title: product.title || mp, url: product.url }] : [],
        updatedAt: new Date().toISOString()
    };
}

function sendRuntimeMessagePromise(msg) {
    return new Promise((resolve) => {
        if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
            resolve({ ok: false, error: 'Runtime ekstensi tidak tersedia' });
            return;
        }
        try {
            chrome.runtime.sendMessage(msg, (res) => {
                if (chrome.runtime?.lastError) {
                    resolve({ ok: false, error: chrome.runtime.lastError.message });
                    return;
                }
                resolve(res || { ok: false, error: 'Tidak ada respons dari service worker' });
            });
        } catch (err) {
            resolve({ ok: false, error: String(err?.message || err) });
        }
    });
}

function closeSidepanelProjectPicker() {
    if (els.projectPickerOverlay) hide(els.projectPickerOverlay);
    activeProjectPickerTarget = null;
    activeProjectPickerTriggerBtn = null;
}

async function openSidepanelProjectPicker(rawProduct, triggerBtn) {
    const payload = normalizeSidepanelProductPayload(rawProduct);
    if (!payload) return;
    activeProjectPickerTarget = payload;
    activeProjectPickerTriggerBtn = triggerBtn || null;

    if (!els.projectPickerOverlay) {
        // Fallback jika DOM modal tidak tersedia (lingkungan test minimal)
        await saveProductViaSidepanelPicker({ createNewName: 'Riset Produk' });
        return;
    }

    if (els.projectPickerProductTitle) els.projectPickerProductTitle.textContent = payload.title;
    if (els.projectPickerProductMeta) {
        const priceLabel = payload.price >= 100 ? formatPrice(payload.price) : 'Cek Harga';
        const mpBadge = getMarketplaceBadge(payload.marketplace);
        els.projectPickerProductMeta.textContent = `${mpBadge.label} · ${priceLabel}`;
    }
    if (els.projectPickerStatus) {
        els.projectPickerStatus.className = 'project-picker-status';
        els.projectPickerStatus.textContent = '';
    }
    if (els.projectPickerNewName) els.projectPickerNewName.value = '';
    if (els.projectPickerFolderList) {
        els.projectPickerFolderList.innerHTML = '<div class="project-picker-status">Memuat daftar folder project...</div>';
    }
    show(els.projectPickerOverlay);

    // Tarik daftar folder terbaru dari Cloud/Local via service worker
    let res = await sendRuntimeMessagePromise({ action: 'CLOUD_PULL_SELLER_PROJECTS' });
    if (!res?.ok || !Array.isArray(res.projects)) {
        res = await sendRuntimeMessagePromise({ action: 'GET_SELLER_PROJECTS' });
    }
    const projects = Array.isArray(res?.projects) ? res.projects : [];

    if (!els.projectPickerFolderList) return;
    if (projects.length === 0) {
        els.projectPickerFolderList.innerHTML = '<div class="project-picker-status">Belum ada folder project. Buat folder baru di bawah.</div>';
        return;
    }

    els.projectPickerFolderList.innerHTML = projects.map((p) => {
        const count = Array.isArray(p.products) ? p.products.length : 0;
        return `
            <button type="button" class="project-picker-folder-btn" data-picker-project-id="${escapeHtml(p.id)}">
                <span>${escapeHtml(p.name || 'Folder Project')}</span>
                <span class="project-picker-folder-count">${count} SKU</span>
            </button>
        `;
    }).join('');
}

async function saveProductViaSidepanelPicker({ projectId, createNewName }) {
    const product = activeProjectPickerTarget;
    if (!product) return;

    if (els.projectPickerStatus) {
        els.projectPickerStatus.className = 'project-picker-status';
        els.projectPickerStatus.textContent = 'Menyimpan produk ke Riset Produk...';
    }

    // Tetap cerminkan ke ProjectBasket lokal jika tersedia untuk kompatibilitas
    if (window.ProjectBasket && typeof window.ProjectBasket.addItem === 'function') {
        try {
            await window.ProjectBasket.addItem({
                projectName: createNewName || 'Riset Produk',
                url: product.url,
                title: product.title,
                marketplace: product.marketplace,
                price: product.price,
                rating: product.rating,
                seller: product.shopName || null
            });
        } catch (_) { }
    }

    const res = await sendRuntimeMessagePromise({
        action: 'SAVE_PRODUCT_TO_PROJECT',
        projectId: projectId || null,
        createNewName: createNewName || null,
        product
    });

    // Jika produk membawa ulasan atau ringkasan ulasan, simpan juga ke review_intelligence
    if (res?.ok && (product.reviews?.length > 0 || product.reviewSummary)) {
        const revPayload = buildReviewIntelligencePayloadFromAnalysis(
            {
                marketplace: product.marketplace,
                product,
                reviewSummary: product.reviewSummary
            },
            product.reviews
        );
        if (revPayload) {
            sendRuntimeMessagePromise({
                action: 'UPSERT_REVIEW_INTELLIGENCE',
                record: revPayload
            }).catch(() => {});
        }
    }

    if (res?.ok) {
        const folderLabel = res.project?.name || createNewName || 'Riset Produk';
        const syncLabel = res.cloudSynced
            ? 'Tersimpan & sinkron ke Cloud'
            : (res.queued ? 'Tersimpan lokal (antrean sync Cloud)' : 'Tersimpan lokal');
        if (els.projectPickerStatus) {
            els.projectPickerStatus.className = 'project-picker-status is-ok';
            els.projectPickerStatus.textContent = `Berhasil ke "${folderLabel}" · ${syncLabel}`;
        }
        if (activeProjectPickerTriggerBtn) {
            const btn = activeProjectPickerTriggerBtn;
            const prevText = btn.textContent;
            btn.classList.add('is-saved');
            btn.textContent = 'Tersimpan';
            setTimeout(() => {
                btn.classList.remove('is-saved');
                btn.textContent = prevText === 'Tersimpan' ? '+ Riset' : prevText;
            }, 2200);
        }
        setTimeout(() => closeSidepanelProjectPicker(), 700);
    } else {
        if (els.projectPickerStatus) {
            els.projectPickerStatus.className = 'project-picker-status is-err';
            els.projectPickerStatus.textContent = `Gagal menyimpan: ${res?.error || 'Kesalahan tidak dikenal'}`;
        }
    }
}

async function persistAuditReviewsToDashboard(data, rawReviews) {
    const reviewRecord = buildReviewIntelligencePayloadFromAnalysis(data, rawReviews);
    if (!reviewRecord) {
        return { ok: false, capturedCount: 0 };
    }

    const res = await sendRuntimeMessagePromise({
        action: 'SYNC_HARVESTED_PDP_REVIEWS',
        projectId: '',
        productId: reviewRecord.sourceUrl || '',
        url: reviewRecord.sourceUrl || '',
        title: reviewRecord.entityTitle,
        marketplace: reviewRecord.marketplace,
        imageUrl: reviewRecord.imageUrl || null,
        storedImageUrl: reviewRecord.storedImageUrl || null,
        entityKey: reviewRecord.entityKey,
        reviews: reviewRecord.reviews,
        ratingDistribution: reviewRecord.ratingDistribution,
        aiSummary: reviewRecord.aiSummary,
        evidenceSources: reviewRecord.evidenceSources
    });

    if (els.reviewDashboardSyncStatus) {
        if (res?.ok && (reviewRecord.reviews.length > 0 || reviewRecord.aiSummary)) {
            const count = Number(res.capturedCount) || reviewRecord.reviews.length;
            const targetLabel = res.reviewCloudSynced ? 'Dashboard & Cloud' : 'Dashboard (Lokal)';
            els.reviewDashboardSyncStatus.className = 'review-sync-status is-synced';
            els.reviewDashboardSyncStatus.textContent = count > 0
                ? `✓ ${count} ulasan tersimpan ke ${targetLabel}`
                : `✓ Ringkasan ulasan tersimpan ke ${targetLabel}`;
        } else {
            els.reviewDashboardSyncStatus.className = 'review-sync-status is-warn';
            els.reviewDashboardSyncStatus.textContent = 'Gagal menyinkronkan ulasan. Coba klik Simpan Ulasan.';
        }
    }
    return res;
}

function updateBuyerWorkspaceFromAnalysis(data, tabId) {
    if (!data) return;
    const product = data.product;
    const reviews = product?.reviews || data.reviewSummary?.rawReviews || [];
    if (reviews.length > 0) {
        renderVariantPainPoints(reviews, tabId);
    }
    if (product) {
        // Simpan ringkasan audit PDP non-PII untuk Web App Command Center (/assistant) dan sinkronkan ke Supabase Cloud
        const pdpAuditPayload = {
            marketplace: data.marketplace || product.source || 'shopee',
            product: {
                title: product.title || '',
                price: product.price || 0,
                originalPrice: product.originalPrice || null,
                rating: product.rating || null,
                reviewCount: product.reviewCount || 0,
                soldCount: product.soldCount || 0,
                url: product.url || '',
                imageUrl: product.imageUrl || null,
                seller: product.seller?.name || product.seller || null,
                badges: Array.isArray(product.badges) ? product.badges : [],
                reviews: reviews.slice(0, 40)
            },
            deal: data.ultimateDeal || null,
            reviewSummary: data.reviewSummary || null,
            warranty: product.warranty || null,
            alternatives: Array.isArray(data.searchResults) ? data.searchResults.slice(0, 8) : [],
            updatedAt: new Date().toISOString()
        };
        if (typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
            try {
                chrome.storage.local.set({
                    si_latest_pdp_audit_v1: pdpAuditPayload
                }).catch(() => {});
            } catch (_) { }
        }
        if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
            try {
                chrome.runtime.sendMessage({ action: 'CLOUD_UPSERT_PDP_AUDIT', audit: pdpAuditPayload }, () => {});
            } catch (_) { }
            // Auto-save seluruh ulasan & ringkasan AI ke review_intelligence + ikat ke seller_projects
            if (reviews.length > 0 || data.reviewSummary) {
                void persistAuditReviewsToDashboard(data, reviews);
            }
        }
    }
}

function initThreePillarsControls() {
    // Slide-Over Settings Drawer (⚙️)
    if (els.settingsDrawerToggleBtn) {
        els.settingsDrawerToggleBtn.addEventListener('click', () => toggleSettingsDrawer());
    }
    if (els.settingsDrawerCloseBtn) {
        els.settingsDrawerCloseBtn.addEventListener('click', () => toggleSettingsDrawer(false));
    }
    if (els.settingsDrawerOverlay) {
        els.settingsDrawerOverlay.addEventListener('click', (ev) => {
            if (ev.target === els.settingsDrawerOverlay) toggleSettingsDrawer(false);
        });
    }
    if (typeof document !== 'undefined') {
        document.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape' && els.settingsDrawerOverlay && !els.settingsDrawerOverlay.classList.contains('hidden')) {
                toggleSettingsDrawer(false);
            }
        });
    }

    // 3 Sub-Tabs Mode Pembeli
    if (els.buyerSubTabs) {
        els.buyerSubTabs.addEventListener('click', (ev) => {
            const btn = ev.target.closest('button[data-buyer-tab]');
            if (btn) setBuyerSubTab(btn.getAttribute('data-buyer-tab'));
        });
    }

    // Quick Action (+ Riset Produk) -> buka Project Picker & simpan via SAVE_PRODUCT_TO_PROJECT
    if (els.quickProjectBtn) {
        els.quickProjectBtn.addEventListener('click', () => {
            const product = currentAnalysisData?.product;
            if (!product || !product.url) return;
            openSidepanelProjectPicker({
                ...product,
                marketplace: currentAnalysisData?.marketplace || product.source,
                reviews: product.reviews || currentAnalysisData?.reviewSummary?.rawReviews || [],
                reviewSummary: currentAnalysisData?.reviewSummary || null
            }, els.quickProjectBtn);
        });
    }

    // Tombol manual Simpan Ulasan ke Dashboard pada tab Ulasan & Garansi
    if (els.saveReviewsToDashboardBtn) {
        els.saveReviewsToDashboardBtn.addEventListener('click', async () => {
            const btn = els.saveReviewsToDashboardBtn;
            const prevLabel = btn.textContent;
            btn.disabled = true;
            btn.textContent = 'Menyimpan...';
            try {
                let reviews = currentAnalysisData?.product?.reviews || currentAnalysisData?.reviewSummary?.rawReviews || [];
                const tab = await getActiveTab().catch(() => null);
                if (tab && tab.id) {
                    const freshRes = await sendMessage(tab.id, { action: 'EXTRACT_REVIEWS', multiStar: true, forceFresh: true }, 6000).catch(() => null);
                    if (freshRes && Array.isArray(freshRes.reviews) && freshRes.reviews.length > 0) {
                        reviews = freshRes.reviews;
                        if (currentAnalysisData?.product) {
                            currentAnalysisData.product.reviews = reviews;
                        }
                        renderVariantPainPoints(reviews, tab.id);
                    }
                }
                if (currentAnalysisData?.product && (reviews.length > 0 || currentAnalysisData.reviewSummary)) {
                    await persistAuditReviewsToDashboard(currentAnalysisData, reviews);
                } else if (els.reviewDashboardSyncStatus) {
                    els.reviewDashboardSyncStatus.className = 'review-sync-status is-warn';
                    els.reviewDashboardSyncStatus.textContent = 'Belum ada ulasan terbaca di tab aktif. Gulir ke bagian ulasan lalu coba lagi.';
                }
            } finally {
                btn.disabled = false;
                btn.textContent = prevLabel;
            }
        });
    }

    // Delegasi CSP-safe untuk tombol "+ Riset" di semua kartu alternatif lintas marketplace
    if (typeof document !== 'undefined') {
        document.addEventListener('click', (ev) => {
            const btn = ev.target && ev.target.closest ? ev.target.closest('button[data-save-cand-key]') : null;
            if (!btn) return;
            ev.preventDefault();
            ev.stopPropagation();
            const key = btn.getAttribute('data-save-cand-key') || '';
            const cand = sidepanelCandidateSaveMap.get(key);
            if (cand) {
                openSidepanelProjectPicker(cand, btn);
            }
        });
    }

    // Kontrol Modal Project Picker Side Panel
    if (els.projectPickerCloseBtn) {
        els.projectPickerCloseBtn.addEventListener('click', () => closeSidepanelProjectPicker());
    }
    if (els.projectPickerOverlay) {
        els.projectPickerOverlay.addEventListener('click', (ev) => {
            if (ev.target === els.projectPickerOverlay) closeSidepanelProjectPicker();
        });
    }
    if (els.projectPickerFolderList) {
        els.projectPickerFolderList.addEventListener('click', (ev) => {
            const folderBtn = ev.target && ev.target.closest ? ev.target.closest('button[data-picker-project-id]') : null;
            if (!folderBtn) return;
            const pid = folderBtn.getAttribute('data-picker-project-id');
            if (pid) saveProductViaSidepanelPicker({ projectId: pid });
        });
    }
    if (els.projectPickerCreateBtn) {
        els.projectPickerCreateBtn.addEventListener('click', () => {
            const name = String(els.projectPickerNewName?.value || '').trim();
            if (!name) {
                if (els.projectPickerStatus) {
                    els.projectPickerStatus.className = 'project-picker-status is-err';
                    els.projectPickerStatus.textContent = 'Masukkan nama folder project terlebih dahulu.';
                }
                return;
            }
            saveProductViaSidepanelPicker({ createNewName: name });
        });
    }
    if (els.projectPickerNewName) {
        els.projectPickerNewName.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
                ev.preventDefault();
                if (els.projectPickerCreateBtn) els.projectPickerCreateBtn.click();
            }
        });
    }
    if (typeof document !== 'undefined') {
        document.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape' && els.projectPickerOverlay && !els.projectPickerOverlay.classList.contains('hidden')) {
                closeSidepanelProjectPicker();
            }
        });
    }

    if (els.copilotCloseAnswerBtn) {
        els.copilotCloseAnswerBtn.addEventListener('click', () => hide(els.copilotAnswerWrap));
    }

    if (els.copilotAskBtn) {
        els.copilotAskBtn.addEventListener('click', () => onCopilotAsk());
    }
    if (els.copilotInput) {
        els.copilotInput.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
                ev.preventDefault();
                onCopilotAsk();
            }
        });
    }

    renderCopilotQuickChips();

    if (typeof window !== 'undefined') {
        window.__SI_DEBUG__ = {
            getRunCount: () => analyzeRunCount,
            isAnalyzing: () => isAnalyzing,
            getLastAnalyzedUrl: () => lastAnalyzedUrl,
            getCurrentRunId: () => currentRunId,
            analyzeActiveProduct
        };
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
        connectSidepanelRealtime,
        isEphemeralTab,
        shouldKeepPinnedSessionOnTabSwitch,
        computeSrpStats,
        filterSrpCandidates,
        saveSrpHistoryEntry,
        deleteSrpHistoryEntry,
        buildSrpCsv,
        setBuyerSubTab,
        toggleSettingsDrawer,
        sendTabMessageWithTimeout,
        analyzeActiveProduct,
        withTimeout,
        isSupportedMarketplaceUrl,
        renderCompactPagination,
        normalizeSidepanelProductPayload,
        buildReviewIntelligencePayloadFromAnalysis,
        persistAuditReviewsToDashboard,
        registerSaveCandidate,
        makeCanonicalReviewEntityKey,
        getAnalyzeDebugState: () => ({
            runCount: analyzeRunCount,
            isAnalyzing,
            lastAnalyzedUrl,
            currentRunId
        })
    };
}
