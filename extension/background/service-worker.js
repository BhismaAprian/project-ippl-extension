/**
 * service-worker.js
 * 
 * Script ini berjalan di background (Service Worker MV3).
 * 1. Mengatur perilaku Chrome Side Panel agar otomatis terbuka saat icon ekstensi diklik.
 * 2. Mengelola lifecycle tab pencarian native (Brief Active Window: buka active:true, hidrasi, ekstrak, tutup tab).
 * 3. Menjamin cleanup tab saat service worker restart/wake atau jika user menutup tab manual.
 */

// Konfigurasi Chrome Side Panel agar terbuka saat action icon diklik
if (typeof chrome !== 'undefined' && chrome.sidePanel && typeof chrome.sidePanel.setPanelBehavior === 'function') {
    chrome.sidePanel
        .setPanelBehavior({ openPanelOnActionClick: true })
        .then(() => {
            console.log('[Shopping Intelligence] Side panel behavior configured: openPanelOnActionClick = true');
        })
        .catch((error) => {
            console.warn('[Shopping Intelligence] Error setting side panel behavior:', error);
        });
}

// Inisialisasi saat instalasi / pembaruan ekstensi
if (typeof chrome !== 'undefined' && chrome.runtime?.onInstalled?.addListener) {
    chrome.runtime.onInstalled.addListener((details) => {
        if (details.reason === 'install') {
            console.log('[Shopping Intelligence] Extension installed. Version: 0.2.0');
            chrome.storage.local.set({
                installedAt: new Date().toISOString(),
                version: '0.2.0'
            });
        } else if (details.reason === 'update') {
            console.log('[Shopping Intelligence] Extension updated to version 0.2.0');
            chrome.storage.local.set({
                version: '0.2.0'
            });
        }
    });
}

// =========================================================================
// Cleanup on Service Worker Wake: Tutup tab pencarian sisa jika sesi crash
// =========================================================================
async function cleanupLeftoverTabs() {
    if (typeof chrome === 'undefined' || !chrome.storage?.session) return;
    try {
        const data = await chrome.storage.session.get(['activeNativeTabs', 'si_ephemeral_tabs']);
        const combined = Array.from(new Set([
            ...(data?.activeNativeTabs || []),
            ...(data?.si_ephemeral_tabs || [])
        ]));
        if (combined.length > 0) {
            console.log('[Shopping Intelligence] Menutup tab pencarian sisa:', combined);
            for (const tid of combined) {
                try {
                    await chrome.tabs.remove(tid);
                } catch (e) { }
            }
            await chrome.storage.session.remove(['activeNativeTabs', 'si_ephemeral_tabs', 'si_ephemeral_pending']);
        }
    } catch (err) {
        console.warn('[Shopping Intelligence] Error saat cleanup session tabs:', err);
    }
}
cleanupLeftoverTabs();

async function markEphemeralUrlPending(targetUrl) {
    if (typeof chrome === 'undefined' || !chrome.storage?.session) return;
    try {
        await chrome.storage.session.set({
            si_ephemeral_pending: {
                url: String(targetUrl || ''),
                until: Date.now() + 8000
            }
        });
    } catch (_) { }
}

async function clearEphemeralUrlPending() {
    if (typeof chrome === 'undefined' || !chrome.storage?.session) return;
    try {
        await chrome.storage.session.remove(['si_ephemeral_pending']);
    } catch (_) { }
}

// Helper untuk menambah dan menghapus tabId dari session storage
async function registerActiveTab(tabId) {
    if (typeof chrome === 'undefined' || !chrome.storage?.session) return;
    try {
        const data = await chrome.storage.session.get(['activeNativeTabs', 'si_ephemeral_tabs']);
        const currentNative = Array.isArray(data?.activeNativeTabs) ? [...data.activeNativeTabs] : [];
        const currentEphemeral = Array.isArray(data?.si_ephemeral_tabs) ? [...data.si_ephemeral_tabs] : [];
        if (!currentNative.includes(tabId)) currentNative.push(tabId);
        if (!currentEphemeral.includes(tabId)) currentEphemeral.push(tabId);
        await chrome.storage.session.set({
            activeNativeTabs: currentNative,
            si_ephemeral_tabs: currentEphemeral
        });
    } catch (e) { }
}

async function unregisterActiveTab(tabId) {
    if (typeof chrome === 'undefined' || !chrome.storage?.session) return;
    try {
        const data = await chrome.storage.session.get(['activeNativeTabs', 'si_ephemeral_tabs']);
        const currentNative = (data?.activeNativeTabs || []).filter(id => id !== tabId);
        const currentEphemeral = (data?.si_ephemeral_tabs || []).filter(id => id !== tabId);
        await chrome.storage.session.set({
            activeNativeTabs: currentNative,
            si_ephemeral_tabs: currentEphemeral
        });
    } catch (e) { }
}

async function isTabRegistered(tabId) {
    if (typeof chrome === 'undefined' || !chrome.storage?.session) return false;
    try {
        const data = await chrome.storage.session.get(['activeNativeTabs', 'si_ephemeral_tabs']);
        const nativeList = data?.activeNativeTabs || [];
        const ephList = data?.si_ephemeral_tabs || [];
        return nativeList.includes(tabId) || ephList.includes(tabId);
    } catch (e) {
        return false;
    }
}

// =========================================================================
// Listener Tab Removed: Deteksi jika user menutup tab pencarian secara manual
// =========================================================================
if (typeof chrome !== 'undefined' && chrome.tabs?.onRemoved?.addListener) {
    chrome.tabs.onRemoved.addListener(async (tabId) => {
        const isOurTab = await isTabRegistered(tabId);
        if (isOurTab) {
            console.log('[Shopping Intelligence] Tab pencarian ditutup manual oleh pengguna:', tabId);
            await unregisterActiveTab(tabId);

            // Beritahu Side Panel bahwa pencarian dibatalkan oleh pengguna
            try {
                chrome.runtime.sendMessage({
                    action: 'SEARCH_ERROR',
                    marketplace: 'native',
                    success: false,
                    status: 'CANCELLED_BY_USER',
                    error: 'Tab pencarian ditutup sebelum selesai membaca hasil.'
                });
            } catch (e) { }
        }
    });
}

// =========================================================================
// Konversi defensif pola manifest string untuk ekstraksi content script.
// =========================================================================
function toRegExp(value) {
    if (value instanceof RegExp) return value;
    if (typeof value !== 'string') return null;
    let pattern = value.trim();
    if (pattern.startsWith('/') && /\/[gimsuy]*$/.test(pattern)) {
        pattern = pattern.replace(/^\//, '').replace(/\/[gimsuy]*$/, '');
    }
    try {
        return new RegExp(pattern);
    } catch (_) {
        return null;
    }
}

// =========================================================================
// Fungsi Eksekusi Pencarian Native: Brief Active Window (active: true)
// =========================================================================
async function openAndExtractSearchTab(query, manifest, options = {}) {
    const marketplace = manifest?.id || 'shopee';
    const marketLabel = manifest?.name || marketplace;
    const searchUrl = (manifest?.searchUrlTemplate || 'https://shopee.co.id/search?keyword={q}')
        .replace('{q}', encodeURIComponent(query));
    const extractTimeoutMs = Math.min(12000, Number(options?.timeout) || manifest?.hydrationCheck?.timeout || 10000);
    const serializableManifest = manifest ? JSON.parse(JSON.stringify(manifest)) : null;
    if (serializableManifest?.fields) {
        const preserveStringPatterns = (value) => {
            if (typeof value === 'string' && value.test) return String(value);
            if (Array.isArray(value)) return value.map(preserveStringPatterns);
            if (value && typeof value === 'object') {
                return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, preserveStringPatterns(child)]));
            }
            return value;
        };
        serializableManifest.fields = preserveStringPatterns(serializableManifest.fields);
    }
    if (serializableManifest?.pdpPattern && typeof serializableManifest.pdpPattern === 'object') {
        serializableManifest.pdpPattern = String(serializableManifest.pdpPattern);
    }
    if (serializableManifest?.rejectPattern && typeof serializableManifest.rejectPattern === 'object') {
        serializableManifest.rejectPattern = String(serializableManifest.rejectPattern);
    }

    let createdTab = null;
    let isCancelled = false;

    const notifyProgress = (status, message, current = null, total = null) => {
        try {
            chrome.runtime.sendMessage({
                action: 'SEARCH_PROGRESS',
                marketplace: marketplace,
                status: status,
                message: message,
                current: current,
                total: total
            });
        } catch (e) { }
    };

    try {
        notifyProgress('OPENING', `Membuka tab pencarian ${marketLabel}...`);

        // 1. Daftarkan marker pending SEBELUM tabs.create agar onActivated Side Panel tahu tab ini internal
        await markEphemeralUrlPending(searchUrl);
        createdTab = await chrome.tabs.create({
            url: searchUrl,
            active: true
        });

        await registerActiveTab(createdTab.id);
        await clearEphemeralUrlPending();

        // 2. Tunggu tab selesai memuat dokumen awal (status: complete)
        await new Promise((resolve, reject) => {
            const timeoutTimer = setTimeout(() => {
                cleanupListener();
                resolve(); // Lanjutkan meskipun listener status timeout, parser akan menunggu hidrasi
            }, 6000);

            function onUpdated(tabId, changeInfo) {
                if (tabId === createdTab.id && changeInfo.status === 'complete') {
                    cleanupListener();
                    resolve();
                }
            }

            function cleanupListener() {
                clearTimeout(timeoutTimer);
                chrome.tabs.onUpdated.removeListener(onUpdated);
            }

            chrome.tabs.onUpdated.addListener(onUpdated);
        });

        // Pastikan tab masih eksis
        try {
            await chrome.tabs.get(createdTab.id);
        } catch (e) {
            isCancelled = true;
            return {
                status: 'CANCELLED_BY_USER',
                error: 'Tab ditutup manual oleh pengguna'
            };
        }

        notifyProgress('WAITING_DOM', 'Menunggu kartu produk selesai terhidrasi...');

        // 3. Pastikan content script native-search-parser terinjeksi
        try {
            await chrome.scripting.executeScript({
                target: { tabId: createdTab.id },
                files: ['content/native-search-parser.js']
            });
        } catch (scriptErr) {
            // Jika sudah terdaftar secara deklaratif pada manifest.json, ini aman dilewati
        }

        notifyProgress('EXTRACTING', 'Membaca kartu produk dari halaman...');

        // 4. Kirim pesan ekstraksi ke content script di tab (hard timeout agar tab selalu tertutup di finally)
        const extractResult = await new Promise((resolve) => {
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    resolve({ status: 'TIMEOUT', reason: `Batas waktu ekstraksi ${marketLabel} habis (${extractTimeoutMs} ms)` });
                }
            }, extractTimeoutMs);

            chrome.tabs.sendMessage(createdTab.id, {
                action: 'EXTRACT_SEARCH_RESULTS',
                manifest: serializableManifest
            }, (response) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                const err = chrome.runtime.lastError;
                if (err) {
                    console.warn('[ServiceWorker] Gagal berkomunikasi dengan content script:', err.message);
                    return resolve({ status: 'TIMEOUT', reason: 'Content script tidak merespon' });
                }
                resolve(response || { status: 'ERROR', error: 'Tidak ada data diterima dari parser' });
            });
        });

        return extractResult;

    } catch (err) {
        console.error('[ServiceWorker] Error saat menjalankan pencarian native:', err);
        return {
            status: 'ERROR',
            error: err.message || 'Kesalahan internal service worker'
        };
    } finally {
        await clearEphemeralUrlPending();
        // 5. Cleanup Tab: SELALU tutup tab di finally block dalam kondisi apa pun
        if (createdTab && createdTab.id) {
            notifyProgress('CLOSING', 'Menutup tab pencarian...');
            await unregisterActiveTab(createdTab.id);
            try {
                await chrome.tabs.remove(createdTab.id);
                console.log('[Shopping Intelligence] Tab pencarian berhasil ditutup:', createdTab.id);
            } catch (e) { }
        }
    }
}

// =========================================================================
// Deep Enrichment & Smart Fallback (CR-002 / ADR-09)
// Mengambil harga & rating dari PDP untuk kandidat EXACT/EQUIVALENT yang kosong
// =========================================================================

/**
 * Ekstraksi detail produk PDP menggunakan tab tersembunyi (active: false)
 * Memanfaatkan Adapter PDP marketplace terkait (Shopee, Tokopedia, Lazada, Blibli)
 * @param {object} candidate - Objek kandidat produk
 * @returns {Promise<object|null>} Data hasil ekstraksi { price, rating, seller }
 */
async function enrichSingleCandidatePdp(candidate) {
    if (!candidate || !candidate.url) return null;

    let tab = null;
    try {
        // 1. Tandai URL ephemeral sebelum buka tab tersembunyi (active: false)
        await markEphemeralUrlPending(candidate.url);
        tab = await chrome.tabs.create({
            url: candidate.url,
            active: false
        });

        if (!tab || !tab.id) return null;
        await registerActiveTab(tab.id);
        await clearEphemeralUrlPending();

        // 2. Tunggu tab selesai memuat dokumen (status: complete) dengan batas timeout 6 detik
        if (tab.status !== 'complete') {
            await new Promise((resolve) => {
                const timeoutTimer = setTimeout(() => {
                    cleanupListener();
                    resolve(); // Lanjutkan meskipun timeout tercapai
                }, 6000);

                function onUpdated(tabId, changeInfo) {
                    if (tabId === tab.id && changeInfo.status === 'complete') {
                        cleanupListener();
                        resolve();
                    }
                }

                function cleanupListener() {
                    clearTimeout(timeoutTimer);
                    if (typeof chrome !== 'undefined' && chrome.tabs?.onUpdated?.removeListener) {
                        chrome.tabs.onUpdated.removeListener(onUpdated);
                    }
                }

                if (typeof chrome !== 'undefined' && chrome.tabs?.onUpdated?.addListener) {
                    chrome.tabs.onUpdated.addListener(onUpdated);
                } else {
                    resolve();
                }
            });
        }

        // Pastikan tab masih eksis
        try {
            await chrome.tabs.get(tab.id);
        } catch (e) {
            return null;
        }

        // 3. Eksekusi script ekstraksi di tab PDP
        if (typeof chrome !== 'undefined' && chrome.scripting && typeof chrome.scripting.executeScript === 'function') {
            const results = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: () => {
                    try {
                        const currentUrl = window.location.href;

                        // 3.1 Coba gunakan Adapter PDP yang sudah terdaftar di window tab
                        const adapters = [
                            typeof window.ShopeeAdapter === 'function' ? new window.ShopeeAdapter() : null,
                            typeof window.TokopediaAdapter === 'function' ? new window.TokopediaAdapter() : null,
                            typeof window.LazadaAdapter === 'function' ? new window.LazadaAdapter() : null,
                            typeof window.BlibliAdapter === 'function' ? new window.BlibliAdapter() : null
                        ].filter(Boolean);

                        const adapter = adapters.find(a => a.matchesUrl(currentUrl));
                        if (adapter && typeof adapter.extractProduct === 'function') {
                            const prod = adapter.extractProduct();
                            if (prod && (prod.price !== null || prod.rating !== null || prod.imageUrl)) {
                                return {
                                    price: prod.price || null,
                                    rating: prod.rating || null,
                                    seller: prod.seller || null,
                                    imageUrl: prod.imageUrl || null
                                };
                            }
                        }

                        // 3.2 Fallback: Schema.org JSON-LD
                        const jsonLds = document.querySelectorAll('script[type="application/ld+json"]');
                        for (const s of jsonLds) {
                            try {
                                const data = JSON.parse(s.textContent);
                                if (data['@type'] === 'Product' || data['@type'] === 'https://schema.org/Product') {
                                    const offer = Array.isArray(data.offers) ? data.offers[0] : data.offers;
                                    let price = null;
                                    if (offer && offer.price) {
                                        const p = Math.round(parseFloat(offer.price));
                                        if (!isNaN(p) && p > 0) price = p;
                                    }
                                    let rating = null;
                                    if (data.aggregateRating && data.aggregateRating.ratingValue) {
                                        const r = parseFloat(data.aggregateRating.ratingValue);
                                        if (!isNaN(r)) rating = r;
                                    }
                                    let imageUrl = null;
                                    if (data.image) {
                                        const rawImg = Array.isArray(data.image) ? data.image[0] : (typeof data.image === 'object' ? data.image.url : data.image);
                                        if (typeof rawImg === 'string' && /^https?:\/\//i.test(rawImg)) imageUrl = rawImg;
                                    }
                                    if (price !== null || rating !== null || imageUrl !== null) {
                                        return { price, rating, seller: offer?.seller?.name || null, imageUrl };
                                    }
                                }
                            } catch (e) { }
                        }

                        // 3.3 Fallback: OpenGraph Meta
                        const ogPrice = document.querySelector('meta[property="product:price:amount"]')?.getAttribute('content');
                        const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content');
                        let p = null;
                        if (ogPrice) {
                            const parsed = Math.round(parseFloat(ogPrice));
                            if (!isNaN(parsed) && parsed > 0) p = parsed;
                        }
                        let img = null;
                        if (ogImage && /^https?:\/\//i.test(ogImage)) {
                            img = ogImage;
                        }
                        if (p !== null || img !== null) {
                            return { price: p, rating: null, seller: null, imageUrl: img };
                        }

                        return null;
                    } catch (e) {
                        return { error: e.message };
                    }
                }
            });

            if (Array.isArray(results) && results.length > 0 && results[0].result) {
                return results[0].result;
            }
        }

        return null;
    } catch (err) {
        await clearEphemeralUrlPending();
        console.warn('[ServiceWorker:DeepEnrichment] Gagal mengekstrak data PDP:', candidate.url, err.message);
        return null;
    } finally {
        await clearEphemeralUrlPending();
        // JAMINAN MUTLAK: Selalu tutup tab di finally block dalam kondisi apa pun
        if (tab && tab.id) {
            await unregisterActiveTab(tab.id);
            try {
                await chrome.tabs.remove(tab.id);
                console.log('[ServiceWorker:DeepEnrichment] Tab enrichment berhasil ditutup:', tab.id);
            } catch (e) { }
        }
    }
}

/**
 * Melakukan Deep Enrichment untuk kandidat yang memiliki harga atau gambar kosong (ADR-09, ADR-11, CR-006)
 * Membuka tab tersembunyi (active: false) secara sekuensial (maksimal 4 kandidat, 1 per marketplace)
 * @param {Array<object>} candidates 
 * @returns {Promise<Array<object>>}
 */
async function enrichMissingData(candidates) {
    if (!Array.isArray(candidates) || candidates.length === 0) {
        return candidates || [];
    }

    const getMarket = (c) => {
        const s = (c?.source || c?.marketplace || '').toLowerCase();
        if (s.includes('shopee')) return 'shopee';
        if (s.includes('tokopedia') || s.includes('tokped')) return 'tokopedia';
        if (s.includes('lazada')) return 'lazada';
        if (s.includes('blibli')) return 'blibli';
        if (c?.url) {
            const u = c.url.toLowerCase();
            if (u.includes('shopee')) return 'shopee';
            if (u.includes('tokopedia')) return 'tokopedia';
            if (u.includes('lazada')) return 'lazada';
            if (u.includes('blibli')) return 'blibli';
        }
        return 'other';
    };

    // Filter kandidat: (price === null/0 || !imageUrl) DAN matchType adalah 'EXACT', 'EQUIVALENT', atau 'SIMILAR'
    const eligibleList = [];
    for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const isDataMissing = c && (c.price === null || c.price === undefined || c.price === 0 || !c.imageUrl);
        const isMatchEligible = c && (!c.matchType || ['EXACT', 'EQUIVALENT', 'SIMILAR'].includes(c.matchType));
        const hasUrl = c && typeof c.url === 'string' && c.url.trim().length > 0;

        if (isDataMissing && isMatchEligible && hasUrl) {
            eligibleList.push({ index: i, candidate: c, market: getMarket(c) });
        }
    }

    if (eligibleList.length === 0) {
        return candidates;
    }

    // Alokasi maksimal 4 tab: prioritaskan 1 kandidat per marketplace yang datanya null (CR-006)
    const eligibleIndices = [];
    const seenMarkets = new Set();

    // Round 1: Ambil 1 kandidat per marketplace unik
    for (const item of eligibleList) {
        if (!seenMarkets.has(item.market)) {
            seenMarkets.add(item.market);
            eligibleIndices.push(item.index);
            if (eligibleIndices.length >= 4) break;
        }
    }

    // Round 2: Jika belum mencapai 4, isi dengan sisa kandidat sesuai urutan
    if (eligibleIndices.length < 4) {
        for (const item of eligibleList) {
            if (!eligibleIndices.includes(item.index)) {
                eligibleIndices.push(item.index);
                if (eligibleIndices.length >= 4) break;
            }
        }
    }

    console.log(`[ServiceWorker:DeepEnrichment] Memulai enrichment untuk ${eligibleIndices.length} kandidat secara sekuensial (maks 4 tab).`);

    // Eksekusi SECARA SEKUENSIAL (for ... of, BUKAN paralel Promise.all)
    for (const idx of eligibleIndices) {
        const candidate = candidates[idx];
        try {
            const enrichedData = await enrichSingleCandidatePdp(candidate);
            if (enrichedData && typeof enrichedData === 'object') {
                if (enrichedData.price !== null && enrichedData.price !== undefined) {
                    candidate.price = enrichedData.price;
                    candidate.enriched = true;
                    candidate.enrichmentSource = 'deep-pdp-adapter';
                }
                if (enrichedData.rating !== null && enrichedData.rating !== undefined && candidate.rating === null) {
                    candidate.rating = enrichedData.rating;
                }
                if (enrichedData.seller && !candidate.shopName) {
                    candidate.shopName = enrichedData.seller;
                }
                if (enrichedData.imageUrl && !candidate.imageUrl) {
                    candidate.imageUrl = enrichedData.imageUrl;
                    candidate.enriched = true;
                    candidate.enrichmentSource = candidate.enrichmentSource || 'deep-pdp-adapter';
                }
            }
        } catch (err) {
            console.warn(`[ServiceWorker:DeepEnrichment] Error saat enrichment kandidat [${idx}]:`, err.message);
        }
    }

    return candidates;
}


// =========================================================================
// Phase 6 (T6.7): Jembatan Sinkronisasi Web App Command Center & Assistive Cart
// - externally_connectable listener untuk token sesi Supabase
// - chrome.alarms fallback polling GET /api/bundles/pending-checkout
// - Assistive Cart Handoff (buka tab produk & daftar varian, ZERO auto-checkout)
// =========================================================================
if (typeof importScripts === 'function') {
    try {
        importScripts('../shared/supabase-cloud-client.js');
    } catch (_) { }
}

function getSupabaseCloudClient() {
    if (typeof globalThis !== 'undefined' && globalThis.SupabaseCloudClient) {
        return globalThis.SupabaseCloudClient;
    }
    if (typeof require === 'function') {
        try {
            return require('../shared/supabase-cloud-client.js');
        } catch (_) { }
    }
    return null;
}

const BACKEND_SYNC_BASE = 'http://localhost:3001/api';
const WEB_DASHBOARD_BASE = 'http://localhost:3001';
const PENDING_BUNDLES_ALARM_NAME = 'si-pending-bundles-poll';
const LOCAL_WATCHLIST_ALARM_NAME = 'si-local-watchlist-check';
const CLOUD_SYNC_ALARM_NAME = 'si-cloud-sync-retry';
const LOCAL_WATCHLIST_STORAGE_KEY = 'si_local_watchlist_v1';
const LOCAL_HISTORY_STORAGE_KEY = 'si_price_history_v1';
const KEYWORD_RESEARCH_STORAGE_KEY = 'si_keyword_research_v1';
const SELLER_RESEARCH_STORAGE_KEY = 'si_seller_keyword_research_v1';
const KEYWORD_HISTORY_STORAGE_KEY = 'si_keyword_history_v1';
const LATEST_PDP_AUDIT_STORAGE_KEY = 'si_latest_pdp_audit_v1';
const SELLER_PROJECTS_STORAGE_KEY = 'si_seller_projects_v1';
const SHOP_RESEARCH_STORAGE_KEY = 'si_shop_research_v1';
const SHOP_HISTORY_STORAGE_KEY = 'si_shop_history_v1';
const PENDING_PDP_ACTION_STORAGE_KEY = 'si_pending_pdp_action_v1';
const HISTORY_MAX_SNAPSHOTS_PER_KEY = 20;
const HISTORY_MAX_TOP_ITEMS = 30;
const HISTORY_DEDUP_WINDOW_MS = 5 * 60 * 1000;
const WATCHLIST_ALERT_COOLDOWN_MS = 12 * 60 * 60 * 1000;
const DEV_LOCAL_BYPASS_TOKEN = 'dev-local-bypass-token';

/**
 * Helper parsing harga Rupiah realistis dari snippet teks Exa (v1.2.0).
 */
function extractRupiahFromSnippet(text) {
    if (!text || typeof text !== 'string') return null;
    const match = text.match(/Rp\.?\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,9})/i);
    if (!match || !match[1]) return null;
    const digits = match[1].replace(/[^\d]/g, '');
    const val = parseInt(digits, 10);
    if (!Number.isFinite(val) || val < 1000 || val > 500000000) return null;
    return val;
}

function detectMarketplaceLabel(url) {
    const u = String(url || '').toLowerCase();
    if (u.includes('shopee.co.id')) return 'Shopee';
    if (u.includes('tokopedia.com')) return 'Tokopedia';
    if (u.includes('lazada.co.id')) return 'Lazada';
    if (u.includes('blibli.com')) return 'Blibli';
    return 'Marketplace';
}

async function fetchJsonWithTimeout(fetchFn, url, init, timeoutMs = 8000) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
        const res = await fetchFn(url, { ...init, signal: controller?.signal });
        let data = null;
        try {
            data = await res.json();
        } catch (_) { }
        return { ok: Boolean(res?.ok), status: res?.status || 0, data };
    } finally {
        if (timer) clearTimeout(timer);
    }
}

/**
 * Pengujian koneksi Exa API langsung dari Service Worker (CORS-safe, MV3).
 */
async function testExaConnection(deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    const fetchFn = deps.fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    let exaKey = deps.exaKey || '';
    if (!exaKey && storage?.get) {
        try {
            const stored = await storage.get(['exaKey']);
            exaKey = String(stored?.exaKey || '').trim();
        } catch (_) { }
    }
    if (!exaKey) {
        return { ok: false, status: null, latencyMs: 0, error: 'Exa API Key kosong.' };
    }
    if (!fetchFn) {
        return { ok: false, status: null, latencyMs: 0, error: 'Fetch API tidak tersedia.' };
    }
    const t0 = Date.now();
    try {
        const res = await fetchJsonWithTimeout(fetchFn, 'https://api.exa.ai/search', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': exaKey
            },
            body: JSON.stringify({
                query: 'kasur busa',
                numResults: 1,
                type: 'auto'
            })
        }, 6000);
        const latencyMs = Date.now() - t0;
        return {
            ok: res.ok,
            status: res.status,
            latencyMs,
            error: res.ok ? null : (res.data?.error || `HTTP ${res.status}`)
        };
    } catch (err) {
        return {
            ok: false,
            status: null,
            latencyMs: Date.now() - t0,
            error: err?.name === 'AbortError' ? 'Timeout koneksi Exa API' : (err?.message || 'Gagal menghubungi Exa API')
        };
    }
}

/**
 * Validasi lintas marketplace (Exa 4 domain) + Strategi Masuk Pasar AI (Gemini / fallback lokal).
 * Dijalankan di Service Worker agar aman dari pembatasan CORS halaman Shopee (v1.2.0 / ADR-23).
 */
async function runExaGeminiMarketValidation(payload = {}, deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    const fetchFn = deps.fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    const keyword = String(payload.keyword || '').trim();
    const sessionId = String(payload.sessionId || '').trim();
    const marketSummary = payload.marketSummary || {};
    const buckets = payload.buckets || {};

    let exaKey = deps.exaKey || '';
    let geminiKey = deps.geminiKey || '';
    if ((!exaKey || !geminiKey) && storage?.get) {
        try {
            const stored = await storage.get(['exaKey', 'geminiKey']);
            if (!exaKey) exaKey = String(stored?.exaKey || '').trim();
            if (!geminiKey) geminiKey = String(stored?.geminiKey || '').trim();
        } catch (_) { }
    }

    let exaResults = [];
    let exaLatencyMs = 0;
    let exaStatus = 'Exa API Key belum diisi di Pengaturan';

    if (exaKey && keyword && fetchFn) {
        const domains = ['shopee.co.id', 'tokopedia.com', 'lazada.co.id', 'blibli.com'];
        const t0 = Date.now();
        const settled = await Promise.allSettled(domains.map((domain) =>
            fetchJsonWithTimeout(fetchFn, 'https://api.exa.ai/search', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-api-key': exaKey
                },
                body: JSON.stringify({
                    query: keyword,
                    includeDomains: [domain],
                    numResults: 3,
                    type: 'auto',
                    contents: { text: { maxCharacters: 400 } }
                })
            }, 8000)
        ));
        exaLatencyMs = Date.now() - t0;

        const seenUrls = new Set();
        let anyOk = false;
        let firstErr = null;
        for (const outcome of settled) {
            if (outcome.status === 'fulfilled' && outcome.value?.ok) {
                anyOk = true;
                const list = Array.isArray(outcome.value.data?.results) ? outcome.value.data.results : [];
                for (const r of list) {
                    const url = String(r?.url || '').trim();
                    if (!url || !/^https?:\/\//i.test(url)) continue;
                    const norm = url.split('?')[0].replace(/\/+$/, '').toLowerCase();
                    if (seenUrls.has(norm)) continue;
                    seenUrls.add(norm);
                    exaResults.push({
                        title: String(r?.title || 'Produk Marketplace').trim(),
                        url,
                        marketplace: detectMarketplaceLabel(url),
                        price: extractRupiahFromSnippet(`${r?.title || ''} ${r?.text || ''}`)
                    });
                }
            } else if (!firstErr) {
                if (outcome.status === 'fulfilled') {
                    firstErr = outcome.value?.data?.error || `HTTP ${outcome.value?.status || 0}`;
                } else {
                    firstErr = outcome.reason?.message || 'Gagal koneksi Exa';
                }
            }
        }
        exaStatus = anyOk
            ? `Terhubung (${exaResults.length} hasil)`
            : `Gagal Exa (${firstErr || 'Kesalahan jaringan'})`;
    }

    const fallbackPrice = Number(marketSummary.medianPrice || marketSummary.minPrice || 0);
    let geminiInsight = {
        status: 'FALLBACK_LOCAL',
        recommendedPrice: fallbackPrice,
        summary: 'Mode lokal: Masuk di sekitar median harga pasar dan fokus pada varian dengan keluhan kompetitor tertinggi.'
    };

    if (geminiKey && fetchFn) {
        const prompt = `Anda adalah analis strategi pasar e-commerce Indonesia. Berikan ringkasan strategi masuk pasar singkat (maksimal 3 kalimat Bahasa Indonesia faktual tanpa kata promosi berlebihan) berdasarkan data berikut:
Kata kunci: ${keyword}
Ringkasan Pasar: ${JSON.stringify(marketSummary)}
Distribusi Umur & Harga: ${JSON.stringify(buckets)}
Referensi Lintas Marketplace Exa (${exaResults.length} item): ${JSON.stringify(exaResults.slice(0, 6))}
Kembalikan HANYA JSON valid: { "recommendedPrice": number, "summary": "string" }`;

        const tryGeminiModel = async (modelName) => {
            return fetchJsonWithTimeout(
                fetchFn,
                `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-goog-api-key': geminiKey
                    },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: prompt }] }],
                        generationConfig: {
                            temperature: 0.2,
                            responseMimeType: 'application/json'
                        }
                    })
                },
                8000
            );
        };

        try {
            let gRes = await tryGeminiModel('gemini-2.5-flash');
            if (gRes.status === 404) {
                gRes = await tryGeminiModel('gemini-3.5-flash-lite');
            }
            if (gRes.ok) {
                const rawText = gRes.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
                const cleaned = String(rawText).replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
                const parsed = JSON.parse(cleaned);
                if (parsed && typeof parsed.summary === 'string' && parsed.summary.trim()) {
                    geminiInsight = {
                        status: 'SUCCESS',
                        recommendedPrice: Number(parsed.recommendedPrice) > 0 ? Math.round(Number(parsed.recommendedPrice)) : fallbackPrice,
                        summary: parsed.summary.trim()
                    };
                }
            }
        } catch (err) {
            console.warn('[ServiceWorker:ExaGemini] Gemini gagal, menggunakan fallback lokal:', err?.message);
        }
    }

    if (storage?.get && storage?.set && sessionId) {
        try {
            const current = await storage.get([SELLER_RESEARCH_STORAGE_KEY]);
            const map = (current?.[SELLER_RESEARCH_STORAGE_KEY] && typeof current[SELLER_RESEARCH_STORAGE_KEY] === 'object')
                ? { ...current[SELLER_RESEARCH_STORAGE_KEY] }
                : {};
            const prev = map[sessionId] || {
                id: sessionId,
                keyword,
                marketplace: payload.marketplace || 'shopee',
                items: Array.isArray(payload.items) ? payload.items : [],
                excludedIds: Array.isArray(payload.excludedIds) ? payload.excludedIds : []
            };
            map[sessionId] = {
                ...prev,
                marketSummary: Object.keys(marketSummary).length ? marketSummary : (prev.marketSummary || {}),
                ageBuckets: buckets.ageBuckets || prev.ageBuckets || [],
                priceBuckets: buckets.priceBuckets || prev.priceBuckets || [],
                exaCrossMarket: exaResults,
                geminiInsight,
                updatedAt: new Date().toISOString()
            };
            await storage.set({ [SELLER_RESEARCH_STORAGE_KEY]: map });
            const cloud = getSupabaseCloudClient();
            if (cloud && typeof cloud.upsertKeywordSession === 'function') {
                void cloud.upsertKeywordSession(map[sessionId], { storage, fetchFn: deps.fetchFn });
            }
        } catch (_) { }
    }

    return {
        ok: true,
        exaStatus,
        exaLatencyMs,
        exaResults,
        geminiInsight
    };
}

/**
 * Ekstraksi harga pasif dari metadata HTML publik (JSON-LD / OpenGraph) tanpa mutasi/bypass (ADR-08).
 */
function extractPassivePriceFromHtml(html) {
    if (!html || typeof html !== 'string') return null;
    const patterns = [
        /"lowPrice"\s*:\s*"?(\d{4,12}(?:\.\d+)?)"?/i,
        /"price"\s*:\s*"?(\d{4,12}(?:\.\d+)?)"?/i,
        /property=["']product:price:amount["'][^>]*content=["'](\d+(?:\.\d+)?)["']/i,
        /content=["'](\d+(?:\.\d+)?)["'][^>]*property=["']product:price:amount["']/i
    ];
    for (const pat of patterns) {
        const m = html.match(pat);
        if (m && m[1]) {
            let val = Math.round(parseFloat(m[1]));
            if (!Number.isFinite(val) || val <= 0) continue;
            if (val > 100000000) val = Math.round(val / 100000);
            if (val >= 100) return val;
        }
    }
    return null;
}

function ensureLocalWatchlistAlarm() {
    if (typeof chrome !== 'undefined' && chrome.alarms && typeof chrome.alarms.create === 'function') {
        try {
            chrome.alarms.create(LOCAL_WATCHLIST_ALARM_NAME, { periodInMinutes: 60 });
        } catch (_) { }
    }
}

/**
 * T5.4: Pemeriksaan harga Watchlist lokal secara sopan (maks 3 item/siklus, passive HTTPS, ADR-08)
 * dan memicu chrome.notifications saat latestPrice <= targetPrice.
 */
async function checkLocalWatchlistPrices(deps = {}) {
    const chromeObj = typeof chrome !== 'undefined' ? chrome : null;
    const storage = deps.storage || chromeObj?.storage?.local;
    const fetchFn = deps.fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    const notificationsApi = deps.notifications || chromeObj?.notifications;
    const nowMs = typeof deps.nowMs === 'number' ? deps.nowMs : Date.now();
    const maxPerCycle = typeof deps.maxPerCycle === 'number' ? deps.maxPerCycle : 3;

    if (!storage || !fetchFn) {
        return { checked: 0, alertsTriggered: 0, blocked: false, updatedItems: [] };
    }

    const stored = await storage.get([LOCAL_WATCHLIST_STORAGE_KEY, LOCAL_HISTORY_STORAGE_KEY]);
    const list = Array.isArray(stored?.[LOCAL_WATCHLIST_STORAGE_KEY]) ? [...stored[LOCAL_WATCHLIST_STORAGE_KEY]] : [];
    const historyMap = (stored?.[LOCAL_HISTORY_STORAGE_KEY] && typeof stored[LOCAL_HISTORY_STORAGE_KEY] === 'object')
        ? { ...stored[LOCAL_HISTORY_STORAGE_KEY] }
        : {};

    const activeIndices = [];
    for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].alertEnabled !== false && /^https:\/\//i.test(String(list[i].url || ''))) {
            activeIndices.push(i);
            if (activeIndices.length >= maxPerCycle) break;
        }
    }

    if (activeIndices.length === 0) {
        return { checked: 0, alertsTriggered: 0, blocked: false, updatedItems: list };
    }

    let checked = 0;
    let alertsTriggered = 0;
    let blocked = false;
    const nowIso = new Date(nowMs).toISOString();

    for (const idx of activeIndices) {
        const item = { ...list[idx] };
        try {
            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), 3000) : null;
            const res = await fetchFn(item.url, {
                method: 'GET',
                headers: { 'Accept': 'text/html' },
                signal: controller?.signal
            });
            if (timer) clearTimeout(timer);

            if (!res) continue;
            if (res.status === 403 || res.status === 429) {
                blocked = true;
                break; // ADR-08: hentikan seketika saat proteksi / rate-limit
            }
            if (!res.ok) continue;

            const html = await res.text();
            checked += 1;
            item.lastCheckedAt = nowIso;

            const latestPrice = extractPassivePriceFromHtml(html);
            if (latestPrice !== null) {
                item.currentPrice = latestPrice;

                // Catat juga titik harga baru ke si_price_history_v1
                const canon = String(item.canonicalUrl || item.url).split('?')[0].replace(/\/+$/, '').toLowerCase();
                const hist = historyMap[canon] || {
                    url: canon,
                    title: item.title,
                    marketplace: item.marketplace || 'unknown',
                    points: [],
                    updatedAt: nowIso
                };
                const pts = Array.isArray(hist.points) ? [...hist.points] : [];
                pts.push({ price: latestPrice, originalPrice: null, discountPct: 0, observedAt: nowIso });
                historyMap[canon] = { ...hist, points: pts.slice(-60), updatedAt: nowIso };

                const lastNotifMs = item.lastNotifiedAt ? Date.parse(item.lastNotifiedAt) : 0;
                const cooldownPassed = !lastNotifMs || (nowMs - lastNotifMs) >= WATCHLIST_ALERT_COOLDOWN_MS;
                if (latestPrice <= Number(item.targetPrice) && cooldownPassed) {
                    item.lastNotifiedAt = nowIso;
                    alertsTriggered += 1;
                    if (notificationsApi && typeof notificationsApi.create === 'function') {
                        try {
                            notificationsApi.create(`si-price-drop-${item.id}-${nowMs}`, {
                                type: 'basic',
                                iconUrl: 'icons/icon128.png',
                                title: 'Target Harga Tercapai — Shopping Intelligence',
                                message: `${item.title.slice(0, 70)} kini Rp ${latestPrice.toLocaleString('id-ID')} (target Rp ${Number(item.targetPrice).toLocaleString('id-ID')}).`
                            });
                        } catch (_) { }
                    }
                }
            }
            list[idx] = item;
        } catch (_) {
            item.lastCheckedAt = nowIso;
            list[idx] = item;
        }
    }

    await storage.set({
        [LOCAL_WATCHLIST_STORAGE_KEY]: list,
        [LOCAL_HISTORY_STORAGE_KEY]: historyMap
    });

    return { checked, alertsTriggered, blocked, updatedItems: list };
}

function isLocalBackendUrl(url) {
    return /^http:\/\/(localhost|127\.0\.0\.1):(?:3000|3001)(\/|$)/i.test(String(url || ''));
}

async function getStoredSupabaseSession(deps = {}) {
    const cloud = getSupabaseCloudClient();
    if (cloud && typeof cloud.getAuthSession === 'function') {
        const s = await cloud.getAuthSession(deps);
        if (s) return s;
    }
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get) return null;
    try {
        const data = await storage.get(['supabaseSession', 'si_supabase_auth_session_v1']);
        return data?.si_supabase_auth_session_v1 || data?.supabaseSession || null;
    } catch (e) {
        return null;
    }
}

async function saveSupabaseSession(session, deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage || !session || typeof session !== 'object') return false;
    const cloud = getSupabaseCloudClient();
    let saved = null;
    if (cloud && typeof cloud.saveAuthSession === 'function') {
        saved = await cloud.saveAuthSession(session, { storage });
    } else {
        await storage.set({ supabaseSession: session });
        saved = session;
    }
    ensurePendingBundlesAlarm();
    ensureCloudSyncAlarm();
    // Guardrail #1: langsung unggah panen lokal nyata & tarik data akun begitu sesi Google diterima
    if (
        cloud &&
        typeof cloud.syncAllExtensionData === 'function' &&
        saved?.accessToken &&
        saved.accessToken !== DEV_LOCAL_BYPASS_TOKEN &&
        saved.userId
    ) {
        void cloud.syncAllExtensionData({ storage, fetchFn: deps.fetchFn }).catch(() => {});
    }
    return true;
}

async function clearSupabaseSession(deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage) return false;
    try {
        const cloud = getSupabaseCloudClient();
        if (cloud && typeof cloud.clearAuthSession === 'function') {
            await cloud.clearAuthSession({ storage });
        } else {
            await storage.remove(['supabaseSession', 'si_supabase_auth_session_v1']);
        }
        if (typeof chrome !== 'undefined' && chrome.alarms && typeof chrome.alarms.clear === 'function') {
            await chrome.alarms.clear(PENDING_BUNDLES_ALARM_NAME).catch(() => {});
            await chrome.alarms.clear(CLOUD_SYNC_ALARM_NAME).catch(() => {});
        }
        return true;
    } catch (_) {
        return false;
    }
}

function ensureCloudSyncAlarm() {
    if (typeof chrome !== 'undefined' && chrome.alarms && typeof chrome.alarms.create === 'function') {
        try {
            chrome.alarms.create(CLOUD_SYNC_ALARM_NAME, { periodInMinutes: 2 });
        } catch (e) { }
    }
}

function ensurePendingBundlesAlarm() {
    if (typeof chrome !== 'undefined' && chrome.alarms && typeof chrome.alarms.create === 'function') {
        try {
            chrome.alarms.create(PENDING_BUNDLES_ALARM_NAME, { periodInMinutes: 1 });
        } catch (e) { }
    }
}

/**
 * Menangani sinyal bundle READY_FOR_CHECKOUT secara asistif:
 * membuka tab produk anggota bundle secara teratur dan mengirim daftar
 * periksa varian ke Side Panel tanpa melakukan checkout otomatis.
 */
async function handleReadyForCheckoutBundle(bundle, deps = {}) {
    if (!bundle || !bundle.id || bundle.status !== 'READY_FOR_CHECKOUT') {
        return { handled: false, reason: 'INVALID_OR_NOT_READY' };
    }

    const chromeObj = typeof chrome !== 'undefined' ? chrome : null;
    const storage = deps.storage || chromeObj?.storage?.local;
    const tabsApi = deps.tabs || chromeObj?.tabs;
    const runtimeApi = deps.runtime || chromeObj?.runtime;

    let processedIds = [];
    if (storage) {
        try {
            const existing = await storage.get(['processedCheckoutBundles']);
            processedIds = Array.isArray(existing?.processedCheckoutBundles)
                ? existing.processedCheckoutBundles
                : [];
        } catch (e) { }
    }

    if (processedIds.includes(bundle.id)) {
        return { handled: false, reason: 'ALREADY_PROCESSED' };
    }

    const items = Array.isArray(bundle.items) ? bundle.items : [];
    const openedTabIds = [];

    for (const item of items) {
        const targetUrl = item?.product_url || item?.url;
        if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) continue;
        if (tabsApi && typeof tabsApi.create === 'function') {
            try {
                const tab = await tabsApi.create({ url: targetUrl, active: false });
                if (tab?.id) openedTabIds.push(tab.id);
            } catch (e) { }
        }
    }

    const updatedProcessed = [...processedIds.slice(-19), bundle.id];
    if (storage) {
        try {
            await storage.set({
                processedCheckoutBundles: updatedProcessed,
                activeBundleChecklist: bundle
            });
        } catch (e) { }
    }

    if (runtimeApi && typeof runtimeApi.sendMessage === 'function') {
        try {
            runtimeApi.sendMessage({
                action: 'BUNDLE_CHECKLIST_READY',
                bundle
            });
        } catch (e) { }
    }

    return {
        handled: true,
        bundleId: bundle.id,
        openedTabIds
    };
}

/**
 * Fallback polling ringan via chrome.alarms untuk menangkap bundle READY_FOR_CHECKOUT
 * meskipun Service Worker sempat sleep/restart.
 */
async function pollPendingCheckoutBundles(deps = {}) {
    const session = deps.session !== undefined ? deps.session : await getStoredSupabaseSession({ storage: deps.storage });
    const fetchFn = deps.fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    const baseUrl = deps.backendBaseUrl || BACKEND_SYNC_BASE;
    const token = session?.accessToken || (isLocalBackendUrl(baseUrl) ? DEV_LOCAL_BYPASS_TOKEN : null);

    if (!token || !fetchFn) {
        return { checked: false, handledCount: 0 };
    }

    try {
        const res = await fetchFn(`${baseUrl}/bundles/pending-checkout`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Accept': 'application/json'
            }
        });
        if (!res || !res.ok) {
            return { checked: true, handledCount: 0 };
        }
        const data = await res.json();
        const bundles = Array.isArray(data?.bundles) ? data.bundles : [];
        let handledCount = 0;

        for (const bundle of bundles) {
            const outcome = await handleReadyForCheckoutBundle(bundle, deps);
            if (outcome.handled) handledCount++;
        }

        return { checked: true, handledCount, totalFound: bundles.length };
    } catch (err) {
        return { checked: false, error: err.message, handledCount: 0 };
    }
}

/**
 * Mengirim produk dari Chrome Extension ke Backend Sync API & Watchlist.
 * Jika sesi OAuth belum tersimpan dan target backend lokal menggunakan dev bypass token (T6.8).
 */
async function syncProductToWatchlist(payload = {}, deps = {}) {
    const session = deps.session !== undefined ? deps.session : await getStoredSupabaseSession({ storage: deps.storage });
    const fetchFn = deps.fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    const baseUrl = deps.backendBaseUrl || BACKEND_SYNC_BASE;
    const allowLocalFallback = payload.allowLocalDevBypass !== false && isLocalBackendUrl(baseUrl);
    const token = session?.accessToken || (allowLocalFallback ? DEV_LOCAL_BYPASS_TOKEN : null);

    if (!token) {
        return {
            success: false,
            needsAuth: true,
            error: 'Masuk terlebih dahulu di Web Command Center untuk menyinkronkan Watchlist.'
        };
    }
    if (!fetchFn) {
        return { success: false, error: 'Fetch API tidak tersedia.' };
    }

    const product = payload.product || {};
    const targetPrice = Number(payload.targetPrice) || Math.max(100, Math.round((Number(product.price) || 1000) * 0.9));

    // Jika sesi Supabase nyata terhubung (memiliki userId, bukan mock legacy / backendBaseUrl eksplisit), tulis langsung ke PostgREST Supabase
    const cloud = getSupabaseCloudClient();
    const shouldUseDirectSupabase = Boolean(
        cloud &&
        !deps.backendBaseUrl &&
        session?.accessToken &&
        session.accessToken !== DEV_LOCAL_BYPASS_TOKEN &&
        (session.userId || deps.useSupabaseDirect === true)
    );
    if (shouldUseDirectSupabase) {
        try {
            const directRes = await cloud.syncWatchlistItem(
                { product, targetPrice },
                { storage: deps.storage, fetchFn, session }
            );
            return {
                success: Boolean(directRes?.ok),
                needsAuth: Boolean(directRes?.needsAuth),
                product: directRes?.product || null,
                watchlist: directRes?.watchlist || null,
                error: directRes?.error || null,
                via: 'supabase_direct'
            };
        } catch (err) {
            return { success: false, error: err?.message || 'Gagal sinkronisasi Watchlist ke Supabase.' };
        }
    }

    try {
        const syncRes = await fetchFn(`${baseUrl}/sync/product`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                marketplace: product.source || product.marketplace || 'shopee',
                external_item_id: product.itemId || null,
                url: product.url,
                title: product.title,
                image_url: product.imageUrl || null,
                price: product.price
            })
        });
        const syncData = await syncRes.json();
        if (!syncRes.ok || !syncData?.success || !syncData?.product?.id) {
            return { success: false, error: syncData?.error || 'Gagal menyinkronkan produk ke backend.' };
        }

        const wlRes = await fetchFn(`${baseUrl}/watchlist`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                product_id: syncData.product.id,
                target_price: targetPrice,
                alert_enabled: true
            })
        });
        const wlData = await wlRes.json();
        if (!wlRes.ok || !wlData?.success) {
            return { success: false, error: wlData?.error || 'Gagal menyimpan produk ke Watchlist.' };
        }

        return {
            success: true,
            product: syncData.product,
            watchlist: wlData.watchlist
        };
    } catch (err) {
        return { success: false, error: err.message };
    }
}

/**
 * Menggabungkan sesi riset keyword dari si_keyword_research_v1 & si_seller_keyword_research_v1
 * untuk dikonsumsi oleh Web App Command Center (v1.3.0 / FR-38).
 */
async function getKeywordSessionsForWeb(options = {}, deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get) {
        return { success: true, sessions: [], latest: null };
    }
    try {
        const raw = await storage.get([KEYWORD_RESEARCH_STORAGE_KEY, SELLER_RESEARCH_STORAGE_KEY]);
        const baseMap = (raw?.[KEYWORD_RESEARCH_STORAGE_KEY] && typeof raw[KEYWORD_RESEARCH_STORAGE_KEY] === 'object')
            ? raw[KEYWORD_RESEARCH_STORAGE_KEY]
            : {};
        const sellerMap = (raw?.[SELLER_RESEARCH_STORAGE_KEY] && typeof raw[SELLER_RESEARCH_STORAGE_KEY] === 'object')
            ? raw[SELLER_RESEARCH_STORAGE_KEY]
            : {};

        const ids = Array.from(new Set([...Object.keys(baseMap), ...Object.keys(sellerMap)]));
        const sessions = ids
            .map((id) => {
                const base = baseMap[id] || {};
                const seller = sellerMap[id] || {};
                const items = (Array.isArray(seller.items) && seller.items.length > 0)
                    ? seller.items
                    : (Array.isArray(base.items) ? base.items : []);
                const excludedIds = Array.isArray(base.excludedIds)
                    ? base.excludedIds
                    : (Array.isArray(seller.excludedIds) ? seller.excludedIds : []);
                return {
                    id,
                    keyword: seller.keyword || base.keyword || 'pencarian',
                    marketplace: seller.marketplace || base.marketplace || 'shopee',
                    url: seller.url || base.url || '',
                    updatedAt: seller.updatedAt || base.updatedAt || new Date().toISOString(),
                    items,
                    excludedIds,
                    summary: base.summary || null,
                    opportunityScore: seller.opportunityScore || null,
                    marketSummary: seller.marketSummary || null,
                    ageBuckets: Array.isArray(seller.ageBuckets) ? seller.ageBuckets : [],
                    priceBuckets: Array.isArray(seller.priceBuckets) ? seller.priceBuckets : [],
                    exaCrossMarket: Array.isArray(seller.exaCrossMarket) ? seller.exaCrossMarket : [],
                    geminiInsight: seller.geminiInsight || null
                };
            })
            .filter((s) => s.keyword && s.items.length > 0)
            .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

        const requestedId = options?.sessionId ? String(options.sessionId) : '';
        const latest = requestedId
            ? (sessions.find((s) => s.id === requestedId) || sessions[0] || null)
            : (sessions[0] || null);

        return { success: true, sessions, latest };
    } catch (err) {
        return { success: false, sessions: [], latest: null, error: err?.message || 'Gagal membaca sesi riset' };
    }
}

async function getLatestPdpAuditForWeb(deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get) return { success: true, audit: null };
    try {
        const raw = await storage.get([LATEST_PDP_AUDIT_STORAGE_KEY]);
        return { success: true, audit: raw?.[LATEST_PDP_AUDIT_STORAGE_KEY] || null };
    } catch (err) {
        return { success: false, audit: null, error: err?.message || 'Gagal membaca audit PDP' };
    }
}

function parseSoldCountSw(val) {
    if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, Math.round(val));
    const s = String(val || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!s) return 0;
    const m = s.match(/(?:terjual|dibeli|sold)?\s*[:.]?\s*([\d.,]+)\s*(rb|k|jt|m)?\+?/i);
    if (!m || !m[1]) return 0;
    const unit = (m[2] || '').toLowerCase();
    let cleaned = String(m[1]).trim();
    if (unit) {
        if (cleaned.includes(',') && cleaned.includes('.')) cleaned = cleaned.replace(/,/g, '');
        else if (cleaned.includes(',')) cleaned = cleaned.replace(',', '.');
        else if (/^\d+\.\d{3}$/.test(cleaned)) cleaned = cleaned.replace(/\./g, '');
        const num = parseFloat(cleaned);
        if (!Number.isFinite(num) || num < 0) return 0;
        let mult = 1;
        if (unit === 'rb' || unit === 'k') mult = 1000;
        else if (unit === 'jt' || unit === 'm') mult = 1000000;
        return Math.max(0, Math.round(num * mult));
    }
    const digits = cleaned.replace(/[^\d]/g, '');
    const v = digits ? parseInt(digits, 10) : 0;
    return Number.isFinite(v) && v > 0 ? v : 0;
}

function normalizeSellerProjectProduct(raw, sourceKeyword = '', nowIso = new Date().toISOString()) {
    if (!raw || !raw.url) return null;
    let cleanUrl = String(raw.url).trim();
    try {
        const u = new URL(cleanUrl);
        cleanUrl = u.origin + u.pathname;
    } catch (_) {
        cleanUrl = cleanUrl.split('?')[0];
    }
    const price = Math.round(Number(raw.price) || 0);
    if (price < 100) return null;
    const soldCount = parseSoldCountSw(raw.soldCount ?? raw.sold);
    const ageMonths = Number(raw.listingAgeMonths) > 0 ? Number(Number(raw.listingAgeMonths).toFixed(1)) : (soldCount < 50 ? 2 : soldCount < 300 ? 5 : 11);
    const monthlySoldEst = Number(raw.monthlySoldEst) > 0 ? Math.round(Number(raw.monthlySoldEst)) : (soldCount > 0 ? Math.max(1, Math.round(soldCount / Math.max(1, ageMonths))) : 0);
    const monthlyRevenueEst = Number(raw.monthlyRevenueEst) > 0 ? Math.round(Number(raw.monthlyRevenueEst)) : price * monthlySoldEst;
    const orig = Number(raw.originalPrice);
    const ratingNum = Number(raw.rating);

    const rawPos = Array.isArray(raw.positiveReviews)
        ? raw.positiveReviews
        : (Array.isArray(raw.reviews) ? raw.reviews.filter((r) => Number(r?.starRating ?? r?.rating ?? 0) >= 4) : []);
    const positiveReviews = rawPos
        .filter((r) => r && (r.text || r.comment))
        .slice(0, 20)
        .map((r) => ({
            text: String(r.text || r.comment).trim().slice(0, 260),
            starRating: Number(r.starRating ?? r.rating) || 5,
            variant: (r.variant || r.variantName) ? String(r.variant || r.variantName).trim() : null
        }));

    return {
        id: cleanUrl,
        url: cleanUrl,
        marketplace: String(raw.marketplace || raw.source || (cleanUrl.includes('tokopedia') ? 'tokopedia' : cleanUrl.includes('lazada') ? 'lazada' : cleanUrl.includes('blibli') ? 'blibli' : 'shopee')).toLowerCase(),
        title: String(raw.title || 'Produk Kompetitor').trim(),
        price,
        originalPrice: Number.isFinite(orig) && orig > price ? Math.round(orig) : null,
        rating: Number.isFinite(ratingNum) && ratingNum > 0 && ratingNum <= 5 ? parseFloat(ratingNum.toFixed(1)) : null,
        reviewCount: Math.max(0, Math.round(Number(raw.reviewCount) || 0)),
        soldCount,
        monthlySoldEst,
        monthlyRevenueEst,
        listingAgeMonths: ageMonths,
        shopName: (raw.shopName || raw.seller) ? String(raw.shopName || raw.seller).trim() : null,
        location: raw.location ? String(raw.location).trim() : null,
        imageUrl: raw.imageUrl ? String(raw.imageUrl).trim() : null,
        sourceKeyword: String(raw.sourceKeyword || sourceKeyword || '').trim(),
        isOfficial: Boolean(raw.isOfficial),
        cogsEstimate: Number(raw.cogsEstimate) > 0 ? Math.round(Number(raw.cogsEstimate)) : null,
        notes: raw.notes ? String(raw.notes).trim() : '',
        lowStarReviews: Array.isArray(raw.lowStarReviews) ? raw.lowStarReviews.slice(0, 15) : [],
        positiveReviews,
        crossMarketSpread: raw.crossMarketSpread || null,
        addedAt: raw.addedAt || nowIso
    };
}

async function getSellerProjectsForWeb(deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get) return { success: true, activeProjectId: null, projects: [] };
    try {
        const raw = await storage.get([SELLER_PROJECTS_STORAGE_KEY]);
        const data = raw?.[SELLER_PROJECTS_STORAGE_KEY];
        const projects = (data && Array.isArray(data.projects)) ? data.projects : [];
        return {
            success: true,
            activeProjectId: data?.activeProjectId || projects[0]?.id || null,
            projects
        };
    } catch (err) {
        return { success: false, activeProjectId: null, projects: [], error: err?.message || 'Gagal membaca project penjual' };
    }
}

async function saveProductToProject(payload = {}, deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get || !storage?.set) {
        return { success: false, error: 'Storage tidak tersedia' };
    }
    const nowIso = new Date(deps.nowMs || Date.now()).toISOString();
    const normProduct = normalizeSellerProjectProduct(payload.product, payload.sourceKeyword || '', nowIso);
    if (!normProduct) {
        return { success: false, error: 'Data produk tidak valid untuk disimpan ke project' };
    }

    const current = await getSellerProjectsForWeb({ storage });
    let projects = [...(current.projects || [])];
    const requestedId = payload.projectId && payload.projectId !== '__new__' ? String(payload.projectId) : '';
    let target = requestedId ? projects.find((p) => p.id === requestedId) : null;

    if (!target) {
        const folderName = String(payload.projectName || 'Riset Utama').replace(/\s+/g, ' ').trim() || 'Riset Utama';
        target = projects.find((p) => p.name.toLowerCase() === folderName.toLowerCase()) || null;
        if (!target) {
            const baseSlug = folderName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'riset_utama';
            const id = projects.some((p) => p.id === `proj_${baseSlug}`)
                ? `proj_${baseSlug}_${Date.now().toString(36).slice(-4)}`
                : `proj_${baseSlug}`;
            target = {
                id,
                name: folderName,
                description: '',
                products: [],
                aiAnalysis: null,
                createdAt: nowIso,
                updatedAt: nowIso
            };
            projects = [target, ...projects].slice(0, 20);
        }
    }

    const nextProducts = [...(target.products || [])];
    const idx = nextProducts.findIndex((p) => p.url === normProduct.url || p.id === normProduct.id);
    if (idx >= 0) {
        nextProducts[idx] = {
            ...nextProducts[idx],
            ...normProduct,
            notes: normProduct.notes || nextProducts[idx].notes || '',
            cogsEstimate: normProduct.cogsEstimate ?? nextProducts[idx].cogsEstimate ?? null,
            isOfficial: normProduct.isOfficial || Boolean(nextProducts[idx].isOfficial),
            lowStarReviews: normProduct.lowStarReviews.length > 0 ? normProduct.lowStarReviews : (nextProducts[idx].lowStarReviews || []),
            positiveReviews: normProduct.positiveReviews.length > 0 ? normProduct.positiveReviews : (nextProducts[idx].positiveReviews || []),
            crossMarketSpread: normProduct.crossMarketSpread || nextProducts[idx].crossMarketSpread || null,
            addedAt: nextProducts[idx].addedAt || nowIso
        };
    } else {
        nextProducts.unshift(normProduct);
    }

    const updatedTarget = {
        ...target,
        products: nextProducts.slice(0, 100),
        updatedAt: nowIso
    };
    projects = projects.map((p) => (p.id === updatedTarget.id ? updatedTarget : p));
    await storage.set({
        [SELLER_PROJECTS_STORAGE_KEY]: {
            activeProjectId: updatedTarget.id,
            projects
        }
    });

    const cloud = getSupabaseCloudClient();
    if (cloud && typeof cloud.upsertSellerProject === 'function') {
        void cloud.upsertSellerProject(updatedTarget, { storage, fetchFn: deps.fetchFn });
    }

    return {
        success: true,
        activeProjectId: updatedTarget.id,
        project: updatedTarget,
        projects,
        product: normProduct
    };
}

async function upsertSellerProjectsFromWeb(payload = {}, deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.set) return { success: false, error: 'Storage tidak tersedia' };
    const incoming = Array.isArray(payload.projects) ? payload.projects.slice(0, 20) : [];
    const activeProjectId = payload.activeProjectId && incoming.some((p) => p.id === payload.activeProjectId)
        ? payload.activeProjectId
        : (incoming[0]?.id || null);
    await storage.set({
        [SELLER_PROJECTS_STORAGE_KEY]: {
            activeProjectId,
            projects: incoming
        }
    });
    const cloud = getSupabaseCloudClient();
    if (cloud && typeof cloud.upsertSellerProject === 'function') {
        for (const p of incoming) {
            if (p && p.source !== 'sample') {
                void cloud.upsertSellerProject(p, { storage, fetchFn: deps.fetchFn });
            }
        }
    }
    return { success: true, activeProjectId, projects: incoming };
}

function buildShopHistoryEntry(snapshot, options = {}) {
    const products = Array.isArray(snapshot.topProducts) ? snapshot.topProducts : [];
    const capturedMs = options.capturedAt ? Date.parse(options.capturedAt) : (Number(options.nowMs) || Date.now());
    const capturedAt = options.capturedAt && Number.isFinite(capturedMs)
        ? new Date(capturedMs).toISOString()
        : new Date(Number.isFinite(capturedMs) ? capturedMs : Date.now()).toISOString();
    const avgPrice = products.length > 0
        ? Math.round(products.reduce((s, p) => s + (Number(p?.price) || 0), 0) / products.length)
        : 0;
    const topItems = [...products]
        .sort((a, b) => (Number(b?.monthlyRevenueEst) || 0) - (Number(a?.monthlyRevenueEst) || 0) || parseSoldCountSw(b?.soldCount ?? b?.sold) - parseSoldCountSw(a?.soldCount ?? a?.sold))
        .slice(0, HISTORY_MAX_TOP_ITEMS)
        .map((p, idx) => ({
            itemKey: String(p?.url || p?.id || `${snapshot.id}:${idx}`),
            rank: idx + 1,
            title: String(p?.title || 'Produk').slice(0, 140),
            price: Number(p?.price) || 0,
            sold: parseSoldCountSw(p?.soldCount ?? p?.sold),
            rating: p?.rating ?? null,
            productUrl: p?.url || ''
        }));
    const slugId = String(snapshot.id || 'shop').replace(/[^a-z0-9]+/g, '_');
    return {
        snapshotId: String(options.snapshotId || `sh_${slugId}_${Date.parse(capturedAt)}_${Math.random().toString(36).slice(2, 6)}`),
        shopKey: String(snapshot.id),
        marketplace: String(snapshot.marketplace || 'shopee').toLowerCase(),
        shopSlug: String(snapshot.shopSlug || 'toko'),
        shopName: String(snapshot.shopName || snapshot.shopSlug || 'Toko'),
        capturedAt,
        totalActiveProducts: Number(snapshot.totalActiveProducts) || products.length,
        estMonthlySold: Number(snapshot.estMonthlySold) || 0,
        estMonthlyRevenueIdr: Number(snapshot.estMonthlyRevenueIdr) || 0,
        avgPrice,
        topItems
    };
}

function mergeHistoryLists(existing = [], incoming = []) {
    const byId = new Map();
    for (const item of [...existing, ...incoming]) {
        if (!item || !item.snapshotId) continue;
        byId.set(item.snapshotId, item);
    }
    return Array.from(byId.values())
        .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')))
        .slice(0, HISTORY_MAX_SNAPSHOTS_PER_KEY);
}

async function getKeywordHistoryForWeb(deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get) return { success: true, history: {} };
    try {
        const raw = await storage.get([KEYWORD_HISTORY_STORAGE_KEY]);
        const map = (raw?.[KEYWORD_HISTORY_STORAGE_KEY] && typeof raw[KEYWORD_HISTORY_STORAGE_KEY] === 'object' && !Array.isArray(raw[KEYWORD_HISTORY_STORAGE_KEY]))
            ? raw[KEYWORD_HISTORY_STORAGE_KEY]
            : {};
        return { success: true, history: map };
    } catch (err) {
        return { success: false, history: {}, error: err?.message || 'Gagal membaca histori keyword' };
    }
}

async function upsertKeywordHistoryFromWeb(payload = {}, deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get || !storage?.set) return { success: false, history: {}, error: 'Storage tidak tersedia' };
    const incoming = (payload.history && typeof payload.history === 'object' && !Array.isArray(payload.history)) ? payload.history : {};
    const currRes = await getKeywordHistoryForWeb({ storage });
    const merged = { ...(currRes.history || {}) };
    for (const [k, list] of Object.entries(incoming)) {
        if (!Array.isArray(list)) continue;
        merged[k] = mergeHistoryLists(merged[k] || [], list);
    }
    await storage.set({ [KEYWORD_HISTORY_STORAGE_KEY]: merged });
    return { success: true, history: merged };
}

async function getShopHistoryForWeb(deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get) return { success: true, history: {} };
    try {
        const raw = await storage.get([SHOP_HISTORY_STORAGE_KEY]);
        const map = (raw?.[SHOP_HISTORY_STORAGE_KEY] && typeof raw[SHOP_HISTORY_STORAGE_KEY] === 'object' && !Array.isArray(raw[SHOP_HISTORY_STORAGE_KEY]))
            ? raw[SHOP_HISTORY_STORAGE_KEY]
            : {};
        return { success: true, history: map };
    } catch (err) {
        return { success: false, history: {}, error: err?.message || 'Gagal membaca histori toko' };
    }
}

async function upsertShopHistoryFromWeb(payload = {}, deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get || !storage?.set) return { success: false, history: {}, error: 'Storage tidak tersedia' };
    const incoming = (payload.history && typeof payload.history === 'object' && !Array.isArray(payload.history)) ? payload.history : {};
    const currRes = await getShopHistoryForWeb({ storage });
    const merged = { ...(currRes.history || {}) };
    for (const [k, list] of Object.entries(incoming)) {
        if (!Array.isArray(list)) continue;
        merged[k] = mergeHistoryLists(merged[k] || [], list);
    }
    await storage.set({ [SHOP_HISTORY_STORAGE_KEY]: merged });
    return { success: true, history: merged };
}

async function saveShopResearchSnapshot(payload = {}, deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get || !storage?.set) return { success: false, error: 'Storage tidak tersedia' };
    const snapshot = payload.snapshot || payload;
    if (!snapshot || !snapshot.id) {
        return { success: false, error: 'Snapshot toko tidak valid' };
    }
    const nowIso = new Date(deps.nowMs || Date.now()).toISOString();
    const raw = await storage.get([SHOP_RESEARCH_STORAGE_KEY]);
    const map = (raw?.[SHOP_RESEARCH_STORAGE_KEY] && typeof raw[SHOP_RESEARCH_STORAGE_KEY] === 'object' && !Array.isArray(raw[SHOP_RESEARCH_STORAGE_KEY]))
        ? { ...raw[SHOP_RESEARCH_STORAGE_KEY] }
        : {};
    const saved = { ...snapshot, updatedAt: nowIso };
    map[saved.id] = saved;

    const sorted = Object.values(map)
        .filter((s) => s && s.id)
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
        .slice(0, 20);
    const trimmed = {};
    for (const s of sorted) trimmed[s.id] = s;

    await storage.set({ [SHOP_RESEARCH_STORAGE_KEY]: trimmed });

    try {
        const histRes = await getShopHistoryForWeb({ storage });
        const histMap = { ...(histRes.history || {}) };
        const list = Array.isArray(histMap[saved.id]) ? [...histMap[saved.id]] : [];
        list.sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')));
        const entry = buildShopHistoryEntry(saved, {
            nowMs: deps.nowMs,
            capturedAt: payload.capturedAt || deps.capturedAt
        });
        const force = Boolean(payload.forceSnapshot || deps.forceSnapshot || payload.capturedAt || deps.capturedAt);
        const newMs = Date.parse(entry.capturedAt) || Date.now();
        if (!force && list.length > 0 && Math.abs(newMs - (Date.parse(list[0].capturedAt) || 0)) < HISTORY_DEDUP_WINDOW_MS) {
            list[0] = { ...entry, snapshotId: list[0].snapshotId || entry.snapshotId };
            histMap[saved.id] = list.slice(0, HISTORY_MAX_SNAPSHOTS_PER_KEY);
        } else {
            histMap[saved.id] = mergeHistoryLists(list, [entry]);
        }
        await storage.set({ [SHOP_HISTORY_STORAGE_KEY]: histMap });
        const cloud = getSupabaseCloudClient();
        if (cloud && typeof cloud.upsertHistorySnapshot === 'function') {
            const latestHist = histMap[saved.id]?.[0];
            if (latestHist) {
                void cloud.upsertHistorySnapshot('shop', saved.id, latestHist, { storage, fetchFn: deps.fetchFn });
            }
        }
    } catch (_) { }

    const cloud = getSupabaseCloudClient();
    if (cloud && typeof cloud.upsertShopSnapshot === 'function') {
        void cloud.upsertShopSnapshot(saved, { storage, fetchFn: deps.fetchFn });
    }

    return { success: true, snapshot: saved, shops: sorted };
}

async function getShopResearchForWeb(deps = {}) {
    const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (!storage?.get) return { success: true, shops: [], latest: null };
    try {
        const raw = await storage.get([SHOP_RESEARCH_STORAGE_KEY]);
        const map = (raw?.[SHOP_RESEARCH_STORAGE_KEY] && typeof raw[SHOP_RESEARCH_STORAGE_KEY] === 'object' && !Array.isArray(raw[SHOP_RESEARCH_STORAGE_KEY]))
            ? raw[SHOP_RESEARCH_STORAGE_KEY]
            : {};
        const shops = Object.values(map)
            .filter((s) => s && s.id)
            .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
        return { success: true, shops, latest: shops[0] || null };
    } catch (err) {
        return { success: false, shops: [], latest: null, error: err?.message || 'Gagal membaca riset toko' };
    }
}

async function openDashboardWithSession(payload = {}, deps = {}) {
    const tabsApi = deps.tabs || (typeof chrome !== 'undefined' ? chrome.tabs : null);
    const runtimeId = deps.runtimeId || (typeof chrome !== 'undefined' ? chrome.runtime?.id : '') || '';
    const baseUrl = String(payload.baseUrl || WEB_DASHBOARD_BASE).replace(/\/+$/, '');
    const routeMap = {
        'market-research': '/seller/market-research',
        'riset-pasar': '/riset-pasar',
        'riset-produk': '/riset-produk',
        'riset-toko': '/riset-toko',
        'insight-ai': '/insight-ai',
        'settings-api': '/settings/api',
        'competitor-lab': '/seller/competitor-lab',
        'assistant': '/assistant',
        'dashboard': '/'
    };
    const targetPath = routeMap[payload.target] || '/seller/market-research';

    const params = new URLSearchParams();
    params.set('source', 'extension');
    if (runtimeId) params.set('extId', runtimeId);
    if (payload.sessionId) params.set('session', String(payload.sessionId));
    if (payload.projectId) params.set('project', String(payload.projectId));
    if (payload.shopId) params.set('shop', String(payload.shopId));

    const targetUrl = `${baseUrl}${targetPath}?${params.toString()}`;
    if (tabsApi && typeof tabsApi.create === 'function') {
        const tab = await tabsApi.create({ url: targetUrl, active: true });
        return { ok: true, url: targetUrl, tabId: tab?.id || null };
    }
    return { ok: false, url: targetUrl, error: 'Tabs API tidak tersedia.' };
}

// Listener pesan eksternal dari Web App Command Center (externally_connectable)
if (typeof chrome !== 'undefined' && chrome.runtime?.onMessageExternal?.addListener) {
    chrome.runtime.onMessageExternal.addListener((request, sender, sendResponse) => {
        if (request?.action === 'PING_EXTENSION') {
            sendResponse({
                success: true,
                version: chrome.runtime.getManifest?.().version || '1.3.0',
                extensionId: chrome.runtime?.id || ''
            });
            return false;
        }
        if (request?.action === 'CLEAR_AUTH_SESSION' || (request?.action === 'SYNC_AUTH_SESSION' && request?.clear === true)) {
            clearSupabaseSession()
                .then((ok) => sendResponse({ success: ok, cleared: true }))
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true;
        }
        if (request?.action === 'SYNC_AUTH_SESSION' && request?.session?.accessToken) {
            saveSupabaseSession(request.session)
                .then((ok) => sendResponse({ success: ok }))
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true;
        }
        if (request?.action === 'GET_LATEST_KEYWORD_SESSION') {
            getKeywordSessionsForWeb({ sessionId: request.sessionId })
                .then((res) => sendResponse({ success: res.success, session: res.latest, error: res.error }))
                .catch((err) => sendResponse({ success: false, session: null, error: err.message }));
            return true;
        }
        if (request?.action === 'GET_ALL_KEYWORD_SESSIONS') {
            getKeywordSessionsForWeb({})
                .then((res) => sendResponse({ success: res.success, sessions: res.sessions, latest: res.latest, error: res.error }))
                .catch((err) => sendResponse({ success: false, sessions: [], error: err.message }));
            return true;
        }
        if (request?.action === 'GET_LATEST_PDP_AUDIT') {
            getLatestPdpAuditForWeb()
                .then(sendResponse)
                .catch((err) => sendResponse({ success: false, audit: null, error: err.message }));
            return true;
        }
        if (request?.action === 'GET_SELLER_PROJECTS') {
            getSellerProjectsForWeb()
                .then(sendResponse)
                .catch((err) => sendResponse({ success: false, projects: [], error: err.message }));
            return true;
        }
        if (request?.action === 'UPSERT_SELLER_PROJECTS') {
            upsertSellerProjectsFromWeb(request)
                .then(sendResponse)
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true;
        }
        if (request?.action === 'GET_ALL_SHOP_RESEARCH') {
            getShopResearchForWeb()
                .then(sendResponse)
                .catch((err) => sendResponse({ success: false, shops: [], error: err.message }));
            return true;
        }
        if (request?.action === 'GET_KEYWORD_HISTORY') {
            getKeywordHistoryForWeb()
                .then(sendResponse)
                .catch((err) => sendResponse({ success: false, history: {}, error: err.message }));
            return true;
        }
        if (request?.action === 'UPSERT_KEYWORD_HISTORY') {
            upsertKeywordHistoryFromWeb(request)
                .then(sendResponse)
                .catch((err) => sendResponse({ success: false, history: {}, error: err.message }));
            return true;
        }
        if (request?.action === 'GET_SHOP_HISTORY') {
            getShopHistoryForWeb()
                .then(sendResponse)
                .catch((err) => sendResponse({ success: false, history: {}, error: err.message }));
            return true;
        }
        if (request?.action === 'UPSERT_SHOP_HISTORY') {
            upsertShopHistoryFromWeb(request)
                .then(sendResponse)
                .catch((err) => sendResponse({ success: false, history: {}, error: err.message }));
            return true;
        }
        if (request?.action === 'PREPARE_ASSISTIVE_CART' && request?.bundle) {
            const bundleWithStatus = { ...request.bundle, status: 'READY_FOR_CHECKOUT' };
            handleReadyForCheckoutBundle(bundleWithStatus)
                .then((outcome) => sendResponse({ success: Boolean(outcome?.handled), ...outcome }))
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true;
        }
        sendResponse({ success: false, error: 'UNSUPPORTED_EXTERNAL_ACTION' });
        return false;
    });
}

// Alarm listener untuk ketahanan ephemeral Service Worker MV3
if (typeof chrome !== 'undefined' && chrome.alarms?.onAlarm?.addListener) {
    chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm?.name === PENDING_BUNDLES_ALARM_NAME) {
            pollPendingCheckoutBundles();
        } else if (alarm?.name === LOCAL_WATCHLIST_ALARM_NAME) {
            checkLocalWatchlistPrices();
        } else if (alarm?.name === CLOUD_SYNC_ALARM_NAME) {
            const cloud = getSupabaseCloudClient();
            if (cloud && typeof cloud.flushSyncQueue === 'function') {
                void cloud.flushSyncQueue();
            }
        }
    });
    ensurePendingBundlesAlarm();
    ensureLocalWatchlistAlarm();
    ensureCloudSyncAlarm();
}

// =========================================================================
// Listener Message: START_NATIVE_SEARCH, ENRICH_MISSING_DATA, & CANCEL
// =========================================================================
if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage?.addListener) {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'SYNC_PRODUCT_TO_WATCHLIST') {
            syncProductToWatchlist(request)
                .then(sendResponse)
                .catch(err => sendResponse({ success: false, error: err.message }));
            return true;
        }

        if (request.action === 'PROCESS_READY_BUNDLE') {
            handleReadyForCheckoutBundle(request.bundle)
                .then(sendResponse)
                .catch(err => sendResponse({ handled: false, error: err.message }));
            return true;
        }

        if (request.action === 'POLL_PENDING_BUNDLES') {
            pollPendingCheckoutBundles()
                .then(sendResponse)
                .catch(err => sendResponse({ checked: false, error: err.message }));
            return true;
        }

        if (request.action === 'CHECK_LOCAL_WATCHLIST_NOW') {
            ensureLocalWatchlistAlarm();
            checkLocalWatchlistPrices()
                .then((res) => sendResponse({ success: true, ...res }))
                .catch(err => sendResponse({ success: false, error: err.message }));
            return true;
        }

        if (request.action === 'REFRESH_SHOPEE_PRODUCT') {
            (async () => {
                try {
                    if (!chrome.tabs?.query) {
                        sendResponse({ success: false, error: 'Tabs API unavailable' });
                        return;
                    }
                    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
                    if (!activeTab || !String(activeTab.url || '').includes('shopee.co.id')) {
                        sendResponse({ success: false, error: 'Tidak ada tab Shopee aktif.' });
                        return;
                    }
                    const extracted = await chrome.tabs.sendMessage(activeTab.id, { action: 'EXTRACT_PRODUCT' });
                    sendResponse({ success: Boolean(extracted?.success), product: extracted?.data || null });
                } catch (err) {
                    sendResponse({ success: false, error: err.message });
                }
            })();
            return true;
        }

        if (request.action === 'START_NATIVE_SEARCH') {
            const query = request.query;
            const manifest = request.manifest;
            const marketplace = (manifest?.id || request.marketplace || request.manifestId || 'shopee').toLowerCase();
            (async () => {
                let searchManifest = manifest || {
                    id: marketplace,
                    name: marketplace,
                    searchUrlTemplate: {
                        shopee: 'https://shopee.co.id/search?keyword={q}',
                        tokopedia: 'https://www.tokopedia.com/search?st=product&q={q}',
                        lazada: 'https://www.lazada.co.id/catalog/?q={q}',
                        blibli: 'https://www.blibli.com/cari/{q}'
                    }[marketplace],
                    pdpPattern: ({
                        shopee: '-i\\.\\d+\\.\\d+',
                        tokopedia: 'tokopedia\\.com\\/[^\\/]+\\/[^\\/]+|\\/[a-z0-9-]+\\/[a-z0-9-]+-[a-z0-9]+',
                        lazada: 'lazada\\.co\\.id\\/products\\/',
                        blibli: 'blibli\\.com\\/p\\/[a-z0-9-]+\\/[a-z0-9-]+'
                    })[marketplace],
                    rejectPattern: ({
                        shopee: '\\/(?:find_similar_products)\\/',
                        tokopedia: '\\/(?:discovery|promo|hot|p|pulsa|keuangan|etalase|cart|search|find|help)\\/',
                        lazada: '\\/(?:catalog|products-search|tag|shop)\\/',
                        blibli: '\\/(?:jual|promosi|cart|backend|search)\\/'
                    })[marketplace],
                    cardSelector: ({
                        shopee: '[data-sqe="item"]:has(a[href*="-i."])',
                        tokopedia: '[data-testid="divSRPContentProducts"] a[data-theme="default"][href], [data-testid="divSRPProductCard"]:has(a[href*="tokopedia.com"])',
                        lazada: '[data-qa-locator="product-item"]:has(a[href*="-i"]), [data-qa-locator="product-item"]:has(a[href*="/products/"])',
                        blibli: '#productContentDiv a.elf-product-card[href*="/p/"], [data-testid="productCard"]:has(a[href*="/p/"])'
                    })[marketplace],
                    fields: {
                        title: ['[data-testid="spnSRPProdName"]', 'h3', 'a[title]'],
                        price: ['[data-testid="spnSRPProdPrice"]', '[class*="price"]'],
                        image: ['img']
                    }
                };
                if (!manifest) {
                    const manifestFile = `manifest/marketplace-manifest/${marketplace}.js`;
                    try {
                        const [{ result }] = await chrome.scripting.executeScript({
                            target: { tabId: (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id },
                            files: [manifestFile]
                        });
                        searchManifest = result || searchManifest;
                    } catch (_) { }
                }
                // Semua marketplace mengikuti jalur NativeSearchProtocol (Brief Active Window).
                try {
                    const result = await openAndExtractSearchTab(query, searchManifest, request.options || {});
                    if (result.status === 'OK') {
                        sendResponse({
                            status: 'OK',
                            success: true,
                            marketplace: marketplace,
                            candidates: result.candidates || []
                        });
                    } else {
                        sendResponse({
                            status: result.status,
                            success: false,
                            marketplace: marketplace,
                            error: result.reason || result.error || 'Pencarian gagal',
                            candidates: []
                        });
                    }
                } catch (err) {
                    sendResponse({
                        status: 'ERROR',
                        success: false,
                        marketplace: marketplace,
                        error: err.message
                    });
                }
            })();

            return true; // Asynchronous sendResponse
        }

        if (request.action === 'ENRICH_MISSING_DATA' || request.action === 'ENRICH_CANDIDATES') {
            enrichMissingData(request.candidates)
                .then(enriched => {
                    sendResponse({
                        status: 'OK',
                        success: true,
                        candidates: enriched
                    });
                })
                .catch(err => {
                    sendResponse({
                        status: 'ERROR',
                        success: false,
                        error: err.message,
                        candidates: request.candidates
                    });
                });

            return true;
        }

        if (request.action === 'OPEN_DASHBOARD_WITH_SESSION') {
            openDashboardWithSession(request)
                .then(sendResponse)
                .catch(err => sendResponse({ ok: false, error: err.message }));
            return true;
        }

        if (request.action === 'OPEN_SIDE_PANEL') {
            (async () => {
                try {
                    const tabId = request.tabId || sender?.tab?.id;
                    if (chrome.sidePanel && typeof chrome.sidePanel.open === 'function' && tabId) {
                        await chrome.sidePanel.open({ tabId });
                        sendResponse({ ok: true, opened: true });
                        return;
                    }
                    sendResponse({ ok: false, error: 'Side Panel API tidak tersedia untuk tab ini.' });
                } catch (err) {
                    sendResponse({ ok: false, error: err?.message || 'Gagal membuka Side Panel' });
                }
            })();
            return true;
        }

        if (request.action === 'TEST_EXA_CONNECTION') {
            testExaConnection()
                .then(sendResponse)
                .catch(err => sendResponse({ ok: false, status: null, latencyMs: 0, error: err.message }));
            return true;
        }

        if (request.action === 'RUN_EXA_GEMINI_MARKET_VALIDATION') {
            runExaGeminiMarketValidation(request)
                .then(sendResponse)
                .catch(err => sendResponse({ ok: false, error: err.message }));
            return true;
        }

        if (request.action === 'SAVE_PRODUCT_TO_PROJECT') {
            saveProductToProject(request)
                .then(sendResponse)
                .catch(err => sendResponse({ success: false, error: err.message }));
            return true;
        }

        if (request.action === 'GET_SELLER_PROJECTS') {
            getSellerProjectsForWeb()
                .then(sendResponse)
                .catch(err => sendResponse({ success: false, projects: [], error: err.message }));
            return true;
        }

        if (request.action === 'SAVE_SHOP_RESEARCH') {
            saveShopResearchSnapshot(request)
                .then(sendResponse)
                .catch(err => sendResponse({ success: false, error: err.message }));
            return true;
        }

        if (request.action === 'GET_KEYWORD_HISTORY') {
            getKeywordHistoryForWeb()
                .then(sendResponse)
                .catch(err => sendResponse({ success: false, history: {}, error: err.message }));
            return true;
        }

        if (request.action === 'UPSERT_KEYWORD_HISTORY') {
            upsertKeywordHistoryFromWeb(request)
                .then(sendResponse)
                .catch(err => sendResponse({ success: false, history: {}, error: err.message }));
            return true;
        }

        if (request.action === 'GET_SHOP_HISTORY') {
            getShopHistoryForWeb()
                .then(sendResponse)
                .catch(err => sendResponse({ success: false, history: {}, error: err.message }));
            return true;
        }

        if (request.action === 'GET_AUTH_SESSION') {
            getStoredSupabaseSession()
                .then((sess) => {
                    const loggedIn = Boolean(sess?.accessToken && sess.accessToken !== DEV_LOCAL_BYPASS_TOKEN && sess.userId);
                    sendResponse({
                        ok: true,
                        session: loggedIn
                            ? {
                                loggedIn: true,
                                userId: sess.userId,
                                userEmail: sess.userEmail || '',
                                fullName: sess.fullName || null,
                                avatarUrl: sess.avatarUrl || null,
                                expiresAt: sess.expiresAt || null
                            }
                            : { loggedIn: false }
                    });
                })
                .catch((err) => sendResponse({ ok: false, error: err.message }));
            return true;
        }

        if (request.action === 'CLOUD_SYNC_NOW') {
            (async () => {
                const cloud = getSupabaseCloudClient();
                if (!cloud) return sendResponse({ ok: false, error: 'CLOUD_CLIENT_UNAVAILABLE' });
                const res = await cloud.syncAllExtensionData();
                sendResponse(res);
            })().catch((err) => sendResponse({ ok: false, error: err.message }));
            return true;
        }

        if (request.action === 'CLOUD_UPSERT_KEYWORD_SESSION' && request.session) {
            (async () => {
                const cloud = getSupabaseCloudClient();
                if (!cloud) return sendResponse({ ok: false });
                const res = await cloud.upsertKeywordSession(request.session);
                sendResponse(res);
            })().catch((err) => sendResponse({ ok: false, error: err.message }));
            return true;
        }

        if (request.action === 'CLOUD_UPSERT_SELLER_PROJECT' && request.project) {
            (async () => {
                const cloud = getSupabaseCloudClient();
                if (!cloud) return sendResponse({ ok: false });
                const res = await cloud.upsertSellerProject(request.project);
                sendResponse(res);
            })().catch((err) => sendResponse({ ok: false, error: err.message }));
            return true;
        }

        if (request.action === 'CLOUD_PULL_SELLER_PROJECTS') {
            (async () => {
                const cloud = getSupabaseCloudClient();
                const localRes = await getSellerProjectsForWeb();
                if (!cloud) return sendResponse(localRes);
                const cloudRes = await cloud.pullSellerProjects();
                if (!cloudRes.ok) return sendResponse(localRes);
                const byId = new Map();
                for (const p of [...(localRes.projects || []), ...(cloudRes.projects || [])]) {
                    if (!p || !p.id || p.source === 'sample') continue;
                    const prev = byId.get(p.id);
                    if (!prev || String(p.updatedAt || '') >= String(prev.updatedAt || '')) {
                        byId.set(p.id, p);
                    }
                }
                const merged = Array.from(byId.values()).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
                const storage = typeof chrome !== 'undefined' ? chrome.storage?.local : null;
                if (storage?.set && merged.length > 0) {
                    await storage.set({
                        [SELLER_PROJECTS_STORAGE_KEY]: {
                            activeProjectId: localRes.activeProjectId || merged[0].id,
                            projects: merged
                        }
                    });
                }
                sendResponse({
                    success: true,
                    activeProjectId: localRes.activeProjectId || merged[0]?.id || null,
                    projects: merged.length > 0 ? merged : (localRes.projects || [])
                });
            })().catch((err) => sendResponse({ success: false, projects: [], error: err.message }));
            return true;
        }

        if (request.action === 'CLOUD_UPSERT_HISTORY' && request.snapshot && request.entityKey) {
            (async () => {
                const cloud = getSupabaseCloudClient();
                if (!cloud) return sendResponse({ ok: false });
                const res = await cloud.upsertHistorySnapshot(request.kind || 'keyword', request.entityKey, request.snapshot);
                sendResponse(res);
            })().catch((err) => sendResponse({ ok: false, error: err.message }));
            return true;
        }

        if (request.action === 'CLOUD_UPSERT_PDP_AUDIT' && request.audit) {
            (async () => {
                const storage = typeof chrome !== 'undefined' ? chrome.storage?.local : null;
                if (storage?.set) {
                    await storage.set({ [LATEST_PDP_AUDIT_STORAGE_KEY]: request.audit }).catch(() => {});
                }
                const cloud = getSupabaseCloudClient();
                if (!cloud) return sendResponse({ ok: false });
                const res = await cloud.upsertPdpAudit(request.audit);
                sendResponse(res);
            })().catch((err) => sendResponse({ ok: false, error: err.message }));
            return true;
        }

        if (request.action === 'UPSERT_SHOP_HISTORY') {
            upsertShopHistoryFromWeb(request)
                .then(sendResponse)
                .catch(err => sendResponse({ success: false, history: {}, error: err.message }));
            return true;
        }

        if (request.action === 'TRIGGER_PDP_DEEP_COMPARE') {
            (async () => {
                try {
                    const tabId = request.tabId || sender?.tab?.id;
                    if (typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
                        await chrome.storage.local.set({
                            [PENDING_PDP_ACTION_STORAGE_KEY]: {
                                mode: request.mode || 'deep-compare',
                                product: request.product || null,
                                tabId: tabId || null,
                                createdAt: Date.now()
                            }
                        });
                    }
                    if (typeof chrome !== 'undefined' && chrome.sidePanel && typeof chrome.sidePanel.open === 'function' && tabId) {
                        await chrome.sidePanel.open({ tabId });
                        sendResponse({ ok: true, opened: 'sidepanel' });
                        return;
                    }
                    const dash = await openDashboardWithSession({ target: 'assistant' });
                    sendResponse({ ok: dash.ok, opened: 'dashboard', url: dash.url });
                } catch (err) {
                    sendResponse({ ok: false, error: err?.message || 'Gagal membuka pembanding 4 marketplace' });
                }
            })();
            return true;
        }

        if (request.action === 'CANCEL_NATIVE_SEARCH') {
            console.log('[Shopping Intelligence] CANCEL_NATIVE_SEARCH diterima.');
            cleanupLeftoverTabs().then(() => {
                sendResponse({ success: true, cancelled: true });
            });
            return true;
        }
    });
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        enrichMissingData,
        enrichSingleCandidatePdp,
        openAndExtractSearchTab,
        cleanupLeftoverTabs,
        registerActiveTab,
        unregisterActiveTab,
        markEphemeralUrlPending,
        clearEphemeralUrlPending,

        handleReadyForCheckoutBundle,
        pollPendingCheckoutBundles,
        syncProductToWatchlist,
        ensurePendingBundlesAlarm,
        saveSupabaseSession,
        clearSupabaseSession,
        getStoredSupabaseSession,
        ensureCloudSyncAlarm,
        CLOUD_SYNC_ALARM_NAME,
        PENDING_BUNDLES_ALARM_NAME,
        LOCAL_WATCHLIST_ALARM_NAME,
        extractPassivePriceFromHtml,
        ensureLocalWatchlistAlarm,
        checkLocalWatchlistPrices,
        testExaConnection,
        runExaGeminiMarketValidation,
        getKeywordSessionsForWeb,
        getLatestPdpAuditForWeb,
        getSellerProjectsForWeb,
        saveProductToProject,
        upsertSellerProjectsFromWeb,
        saveShopResearchSnapshot,
        getShopResearchForWeb,
        getKeywordHistoryForWeb,
        upsertKeywordHistoryFromWeb,
        getShopHistoryForWeb,
        upsertShopHistoryFromWeb,
        openDashboardWithSession
    };
}

console.log('[Shopping Intelligence] Service worker started.');
