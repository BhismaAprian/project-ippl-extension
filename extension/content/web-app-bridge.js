/**
 * extension/content/web-app-bridge.js
 *
 * Lightweight two-way bridge antara Web App produksi Shopping Intelligence
 * (https://shopping-intelligence-pi.vercel.app) dan Chrome Extension MV3
 * (baik Local Unpacked maupun Chrome Web Store) tanpa bergantung pada
 * kecocokan Extension ID statis.
 *
 * Kepatuhan: UMD-Lite IIFE (ADR-02), Origin Pinning ketat (ADR-08), 0 localhost.
 */
(function initShoppingIntelligenceWebBridge() {
    'use strict';

    const ALLOWED_ORIGIN = 'https://shopping-intelligence-pi.vercel.app';
    if (typeof window === 'undefined' || window.location?.origin !== ALLOWED_ORIGIN) {
        return;
    }

    function getExtensionMeta() {
        const extId = (typeof chrome !== 'undefined' && chrome.runtime?.id) ? chrome.runtime.id : '';
        let version = '1.12.0';
        try {
            if (typeof chrome !== 'undefined' && typeof chrome.runtime?.getManifest === 'function') {
                version = chrome.runtime.getManifest()?.version || version;
            }
        } catch (_) { }
        return { extensionId: extId, version };
    }

    function announceReady() {
        const meta = getExtensionMeta();
        if (!meta.extensionId) return;
        try {
            window.postMessage(
                {
                    source: 'si-ext-bridge',
                    type: 'SI_EXT_READY',
                    extensionId: meta.extensionId,
                    version: meta.version
                },
                ALLOWED_ORIGIN
            );
        } catch (_) { }
    }

    if (window.__SI_WEB_BRIDGE_LOADED__) {
        announceReady();
        return;
    }
    window.__SI_WEB_BRIDGE_LOADED__ = true;

    const ALLOWED_ACTIONS = new Set([
        'PING_EXTENSION',
        'SYNC_AUTH_SESSION',
        'CLEAR_AUTH_SESSION',
        'GET_LATEST_KEYWORD_SESSION',
        'GET_ALL_KEYWORD_SESSIONS',
        'GET_LATEST_PDP_AUDIT',
        'GET_SELLER_PROJECTS',
        'UPSERT_SELLER_PROJECTS',
        'GET_ALL_SHOP_RESEARCH',
        'GET_KEYWORD_HISTORY',
        'UPSERT_KEYWORD_HISTORY',
        'GET_SHOP_HISTORY',
        'UPSERT_SHOP_HISTORY',
        'GET_REVIEW_INTELLIGENCE',
        'UPSERT_REVIEW_INTELLIGENCE',
        'ENQUEUE_PROJECT_REVIEWS',
        'GET_REVIEW_QUEUE_STATUS',
        'CANCEL_REVIEW_QUEUE',
        'ENRICH_PROJECT_PRODUCT_SILENT',
        'OPEN_PDP_AND_HARVEST_REVIEWS',
        'GET_PENDING_PDP_HARVEST_STATUS',
        'SYNC_HARVESTED_PDP_REVIEWS',
        'FOCUS_OR_OPEN_DASHBOARD_RISET_PRODUK',
        'PREPARE_ASSISTIVE_CART'
    ]);

    const pendingAuthPullWaiters = [];

    function resolveAuthPullWaiters(payload) {
        while (pendingAuthPullWaiters.length > 0) {
            const waiter = pendingAuthPullWaiters.shift();
            try {
                waiter(payload);
            } catch (_) { }
        }
    }

    window.addEventListener('message', (event) => {
        if (event.source !== window || event.origin !== ALLOWED_ORIGIN) return;
        const data = event.data;
        if (!data || data.source !== 'si-web-app') return;

        if (data.type === 'SI_WEB_PING_BRIDGE') {
            announceReady();
            return;
        }

        if (data.type === 'SI_WEB_AUTH_SYNC_DONE') {
            resolveAuthPullWaiters({
                synced: Boolean(data.synced),
                loggedIn: Boolean(data.loggedIn),
                userId: data.userId || null
            });
            return;
        }

        if (data.type === 'SI_WEB_REQUEST') {
            const requestId = String(data.requestId || '');
            const payload = data.payload;
            if (!requestId || !payload || typeof payload !== 'object') return;

            const action = String(payload.action || '');
            if (!ALLOWED_ACTIONS.has(action)) {
                window.postMessage(
                    {
                        source: 'si-ext-bridge',
                        type: 'SI_EXT_RESPONSE',
                        requestId,
                        ok: false,
                        reason: 'UNSUPPORTED_BRIDGE_ACTION'
                    },
                    ALLOWED_ORIGIN
                );
                return;
            }

            if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
                window.postMessage(
                    {
                        source: 'si-ext-bridge',
                        type: 'SI_EXT_RESPONSE',
                        requestId,
                        ok: false,
                        reason: 'CHROME_RUNTIME_UNAVAILABLE'
                    },
                    ALLOWED_ORIGIN
                );
                return;
            }

            try {
                chrome.runtime.sendMessage(
                    {
                        __siWebBridge: true,
                        webOrigin: ALLOWED_ORIGIN,
                        payload
                    },
                    (response) => {
                        const runtimeErr = chrome.runtime?.lastError;
                        if (runtimeErr) {
                            window.postMessage(
                                {
                                    source: 'si-ext-bridge',
                                    type: 'SI_EXT_RESPONSE',
                                    requestId,
                                    ok: false,
                                    reason: runtimeErr.message || 'BRIDGE_SEND_FAILED'
                                },
                                ALLOWED_ORIGIN
                            );
                            return;
                        }
                        window.postMessage(
                            {
                                source: 'si-ext-bridge',
                                type: 'SI_EXT_RESPONSE',
                                requestId,
                                ok: true,
                                data: response
                            },
                            ALLOWED_ORIGIN
                        );
                    }
                );
            } catch (err) {
                window.postMessage(
                    {
                        source: 'si-ext-bridge',
                        type: 'SI_EXT_RESPONSE',
                        requestId,
                        ok: false,
                        reason: (err && err.message) ? err.message : 'BRIDGE_EXCEPTION'
                    },
                    ALLOWED_ORIGIN
                );
            }
        }
    });

    if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage?.addListener) {
        chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
            if (msg?.action === 'PULL_WEB_AUTH_SESSION') {
                const meta = getExtensionMeta();
                let settled = false;
                const timer = setTimeout(() => {
                    if (settled) return;
                    settled = true;
                    sendResponse({ ok: true, synced: false, timedOut: true, extensionId: meta.extensionId });
                }, 2500);

                pendingAuthPullWaiters.push((ack) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    sendResponse({
                        ok: true,
                        synced: Boolean(ack?.synced),
                        loggedIn: Boolean(ack?.loggedIn),
                        userId: ack?.userId || null,
                        extensionId: meta.extensionId
                    });
                });

                try {
                    window.postMessage(
                        {
                            source: 'si-ext-bridge',
                            type: 'SI_EXT_REQUEST_AUTH_SYNC',
                            extensionId: meta.extensionId
                        },
                        ALLOWED_ORIGIN
                    );
                } catch (err) {
                    if (!settled) {
                        settled = true;
                        clearTimeout(timer);
                        sendResponse({ ok: false, error: (err && err.message) || 'POST_MESSAGE_FAILED' });
                    }
                }
                return true;
            }
            return false;
        });
    }

    announceReady();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', announceReady, { once: true });
    }
})();
