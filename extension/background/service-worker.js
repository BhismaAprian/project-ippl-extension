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
const BACKEND_SYNC_BASE = 'http://localhost:3001/api';
const PENDING_BUNDLES_ALARM_NAME = 'si-pending-bundles-poll';
const LOCAL_WATCHLIST_ALARM_NAME = 'si-local-watchlist-check';
const LOCAL_WATCHLIST_STORAGE_KEY = 'si_local_watchlist_v1';
const LOCAL_HISTORY_STORAGE_KEY = 'si_price_history_v1';
const SELLER_RESEARCH_STORAGE_KEY = 'si_seller_keyword_research_v1';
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

async function getStoredSupabaseSession() {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return null;
    try {
        const data = await chrome.storage.local.get(['supabaseSession']);
        return data?.supabaseSession || null;
    } catch (e) {
        return null;
    }
}

async function saveSupabaseSession(session) {
    if (typeof chrome === 'undefined' || !chrome.storage?.local || !session || typeof session !== 'object') return false;
    await chrome.storage.local.set({ supabaseSession: session });
    ensurePendingBundlesAlarm();
    return true;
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
    const session = deps.session || await getStoredSupabaseSession();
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
    const session = deps.session || await getStoredSupabaseSession();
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

// Listener pesan eksternal dari Web App Command Center (externally_connectable)
if (typeof chrome !== 'undefined' && chrome.runtime?.onMessageExternal?.addListener) {
    chrome.runtime.onMessageExternal.addListener((request, sender, sendResponse) => {
        if (request?.action === 'PING_EXTENSION') {
            sendResponse({ success: true, version: chrome.runtime.getManifest?.().version || '0.3.0' });
            return false;
        }
        if (request?.action === 'SYNC_AUTH_SESSION' && request?.session?.accessToken) {
            saveSupabaseSession(request.session)
                .then((ok) => sendResponse({ success: ok }))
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
        }
    });
    ensurePendingBundlesAlarm();
    ensureLocalWatchlistAlarm();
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
                        tokopedia: '[data-testid="divSRPProductCard"]:has(a[href*="tokopedia.com"])',
                        lazada: '[data-qa-locator="product-item"]:has(a[href*="/products/"])',
                        blibli: '[data-testid="productCard"]:has(a[href*="/p/"])'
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
        PENDING_BUNDLES_ALARM_NAME,
        LOCAL_WATCHLIST_ALARM_NAME,
        extractPassivePriceFromHtml,
        ensureLocalWatchlistAlarm,
        checkLocalWatchlistPrices,
        testExaConnection,
        runExaGeminiMarketValidation
    };
}

console.log('[Shopping Intelligence] Service worker started.');
