/**
 * Passive SRP Network Observer (MAIN World, run_at: document_start)
 * Mendengarkan secara pasif (read-only) respons JSON pencarian yang sudah diunduh
 * secara sah oleh halaman Shopee & Tokopedia (termasuk navigasi SPA dari beranda)
 * untuk mengekstrak metrik aktual (`sold` 30 hari, `historical_sold`, `ctime`,
 * `cmt_count`, `liked_count`, `shop_name`).
 * Patuh ADR-02 (UMD-Lite IIFE) dan ADR-08 (Non-Evasion, Zero Request Modification).
 */
(function (root) {
    'use strict';

    const MESSAGE_SOURCE = 'si-srp-network-observer';
    const READY_SOURCE = 'si-srp-collector-ready';
    const MAX_BUFFER_ITEMS = 800;

    function buildShopeeCandidate(rawObj, wrapperObj) {
        const b = (rawObj && rawObj.item_basic && typeof rawObj.item_basic === 'object')
            ? rawObj.item_basic
            : rawObj;
        if (!b || typeof b !== 'object') return null;

        const itemId = b.itemid ?? b.item_id ?? wrapperObj?.itemid ?? wrapperObj?.item_id;
        const shopId = b.shopid ?? b.shop_id ?? wrapperObj?.shopid ?? wrapperObj?.shop_id;
        if (!itemId || !shopId) return null;

        const sold30dRaw = Number(b.sold ?? b.sold_count ?? wrapperObj?.sold);
        const histSoldRaw = Number(b.historical_sold ?? b.global_sold ?? wrapperObj?.historical_sold);
        const ctimeRaw = Number(b.ctime ?? b.create_time ?? wrapperObj?.ctime);
        const reviewRaw = Number(
            b.cmt_count ??
            b.comment_count ??
            (Array.isArray(b.item_rating?.rating_count) ? b.item_rating.rating_count[0] : NaN)
        );
        const likesRaw = Number(b.liked_count);
        const ratingRaw = Number(b.item_rating?.rating_star ?? b.rating_star);

        const monthlySoldExact = Number.isFinite(sold30dRaw) && sold30dRaw >= 0 ? Math.round(sold30dRaw) : null;
        const historicalSoldExact = Number.isFinite(histSoldRaw) && histSoldRaw >= 0 ? Math.round(histSoldRaw) : null;
        const ctime = Number.isFinite(ctimeRaw) && ctimeRaw > 1400000000 ? Math.round(ctimeRaw) : null;

        // Terima objek yang minimal memiliki salah satu metrik aktual (sold, historical_sold, ctime, shop_name, atau cmt_count)
        const shopName = typeof b.shop_name === 'string' && b.shop_name.trim() ? b.shop_name.trim() : null;
        const location = typeof b.shop_location === 'string' && b.shop_location.trim() ? b.shop_location.trim() : null;
        const reviewCount = Number.isFinite(reviewRaw) && reviewRaw >= 0 ? Math.round(reviewRaw) : null;
        const likesCount = Number.isFinite(likesRaw) && likesRaw >= 0 ? Math.round(likesRaw) : null;
        const rating = Number.isFinite(ratingRaw) && ratingRaw > 0 && ratingRaw <= 5 ? Number(ratingRaw.toFixed(2)) : null;

        if (monthlySoldExact === null && historicalSoldExact === null && ctime === null && !shopName && reviewCount === null) {
            return null;
        }

        return {
            marketplace: 'shopee',
            itemKey: `${shopId}.${itemId}`,
            shopId: String(shopId),
            itemId: String(itemId),
            monthlySoldExact,
            historicalSoldExact,
            ctime,
            reviewCount,
            likesCount,
            rating,
            shopName,
            location,
            isOfficial: Boolean(b.shopee_verified || b.is_official_shop || b.show_official_shop_label)
        };
    }

    /**
     * Memindai payload JSON Shopee secara rekursif (kedalaman terbatas <= 7, maks 5000 simpul)
     * agar seluruh item pencarian/rekomendasi tetap tertangkap meski struktur nesting berubah.
     * @param {object} json - Respons JSON mentah dari Shopee.
     * @returns {Array<object>} Daftar metrik aktual terstruktur per pasangan `shopId.itemId`.
     */
    function extractShopeeItemsFromJson(json) {
        if (!json || typeof json !== 'object') return [];
        const byKey = new Map();
        let visitedNodes = 0;
        const MAX_NODES = 5000;
        const MAX_DEPTH = 7;

        const walk = (node, depth) => {
            if (!node || typeof node !== 'object' || depth > MAX_DEPTH || visitedNodes >= MAX_NODES) return;
            visitedNodes += 1;

            if (Array.isArray(node)) {
                for (let i = 0; i < node.length && visitedNodes < MAX_NODES; i++) {
                    walk(node[i], depth + 1);
                }
                return;
            }

            if ('item_basic' in node || ('itemid' in node && 'shopid' in node) || ('item_id' in node && 'shop_id' in node)) {
                const cand = buildShopeeCandidate(node, node);
                if (cand) {
                    const prev = byKey.get(cand.itemKey);
                    if (!prev) {
                        byKey.set(cand.itemKey, cand);
                    } else {
                        byKey.set(cand.itemKey, {
                            ...prev,
                            monthlySoldExact: cand.monthlySoldExact ?? prev.monthlySoldExact,
                            historicalSoldExact: cand.historicalSoldExact ?? prev.historicalSoldExact,
                            ctime: cand.ctime ?? prev.ctime,
                            reviewCount: cand.reviewCount ?? prev.reviewCount,
                            likesCount: cand.likesCount ?? prev.likesCount,
                            rating: cand.rating ?? prev.rating,
                            shopName: cand.shopName || prev.shopName,
                            location: cand.location || prev.location,
                            isOfficial: Boolean(cand.isOfficial || prev.isOfficial)
                        });
                    }
                    // Tidak perlu turun ke dalam item_basic lagi
                    return;
                }
            }

            const keys = Object.keys(node);
            for (let i = 0; i < keys.length && visitedNodes < MAX_NODES; i++) {
                const v = node[keys[i]];
                if (v && typeof v === 'object') {
                    walk(v, depth + 1);
                }
            }
        };

        walk(json, 0);
        return Array.from(byKey.values());
    }

    /**
     * Mengekstrak metrik produk dari respons GraphQL pencarian Tokopedia (`SearchProductQueryV4`).
     * @param {object|Array<object>} json - Respons JSON mentah dari GraphQL Tokopedia.
     * @returns {Array<object>} Daftar metadata terstruktur per URL kanonikal.
     */
    function extractTokopediaItemsFromJson(json) {
        const out = [];
        const batches = Array.isArray(json) ? json : [json];
        for (const batch of batches) {
            const products =
                batch?.data?.ace_search_product_v4?.data?.products ||
                batch?.data?.searchProductV5?.data?.products ||
                batch?.data?.searchProduct?.products ||
                null;
            if (!Array.isArray(products)) continue;
            for (const prod of products) {
                const rawUrl = String(prod?.url || prod?.productURL || '').trim();
                if (!rawUrl) continue;
                const cleanUrl = rawUrl.split('?')[0].replace(/\/+$/, '');
                let soldText = null;
                if (Array.isArray(prod.labelGroups)) {
                    const soldLbl = prod.labelGroups.find((g) => /terjual|sold/i.test(String(g?.title || '')));
                    if (soldLbl && soldLbl.title) soldText = String(soldLbl.title).trim();
                }
                const revNum = Number(prod.countReview);
                const ratNum = Number(prod.ratingAverage);
                out.push({
                    marketplace: 'tokopedia',
                    itemKey: cleanUrl.toLowerCase(),
                    url: cleanUrl,
                    soldText,
                    reviewCount: Number.isFinite(revNum) && revNum >= 0 ? Math.round(revNum) : null,
                    rating: Number.isFinite(ratNum) && ratNum > 0 && ratNum <= 5 ? Number(ratNum.toFixed(2)) : null,
                    shopName: prod?.shop?.name ? String(prod.shop.name).trim() : null,
                    location: (prod?.shop?.city || prod?.shop?.location) ? String(prod.shop.city || prod.shop.location).trim() : null,
                    isOfficial: Boolean(prod?.shop?.isOfficial || prod?.shop?.tier === 2)
                });
            }
        }
        return out;
    }

    function detectMarketplaceFromHost(hostname) {
        const host = String(hostname || '').toLowerCase();
        if (host.includes('shopee.co.id')) return 'shopee';
        if (host.includes('tokopedia.com')) return 'tokopedia';
        return null;
    }

    function isRelevantEndpointUrl(urlStr, marketplace) {
        const low = String(urlStr || '').toLowerCase();
        if (!low) return false;
        if (marketplace === 'shopee') {
            return (
                low.includes('/api/v') &&
                (
                    low.includes('search') ||
                    low.includes('recommend') ||
                    low.includes('rcmd') ||
                    low.includes('item') ||
                    low.includes('feed') ||
                    low.includes('page') ||
                    low.includes('shop')
                )
            );
        }
        if (marketplace === 'tokopedia') {
            return low.includes('gql.tokopedia.com') || low.includes('searchproduct');
        }
        return false;
    }

    function installPassiveBrowserObserver() {
        if (typeof window === 'undefined' || window.__SI_SRP_OBSERVER_INSTALLED__) return;
        const marketplace = detectMarketplaceFromHost(window.location?.hostname);
        if (!marketplace) return;
        window.__SI_SRP_OBSERVER_INSTALLED__ = true;

        const bufferMap = new Map();

        const emitItems = (items) => {
            if (!Array.isArray(items) || items.length === 0) return;
            for (const it of items) {
                if (!it || !it.itemKey) continue;
                if (bufferMap.size >= MAX_BUFFER_ITEMS && !bufferMap.has(it.itemKey)) {
                    const firstKey = bufferMap.keys().next().value;
                    if (firstKey) bufferMap.delete(firstKey);
                }
                const prev = bufferMap.get(it.itemKey);
                bufferMap.set(it.itemKey, prev ? { ...prev, ...it } : it);
            }
            try {
                window.postMessage(
                    {
                        source: MESSAGE_SOURCE,
                        marketplace,
                        items
                    },
                    window.location.origin
                );
            } catch (_) { /* ignore cross-origin postMessage edge cases */ }
        };

        const processJsonPayload = (parsed) => {
            if (!parsed) return;
            const extracted = marketplace === 'shopee'
                ? extractShopeeItemsFromJson(parsed)
                : extractTokopediaItemsFromJson(parsed);
            if (extracted.length > 0) emitItems(extracted);
        };

        // Replay buffer ketika srp-collector.js selesai dimuat atau meminta sinkronisasi ulang
        window.addEventListener('message', (event) => {
            if (event.source !== window || event.origin !== window.location.origin) return;
            if (event.data && event.data.source === READY_SOURCE && bufferMap.size > 0) {
                try {
                    window.postMessage(
                        {
                            source: MESSAGE_SOURCE,
                            marketplace,
                            items: Array.from(bufferMap.values())
                        },
                        window.location.origin
                    );
                } catch (_) { /* ignore */ }
            }
        });

        // 1. Passive read-only listener pada window.fetch
        if (typeof window.fetch === 'function') {
            const origFetch = window.fetch;
            window.fetch = function (...args) {
                const reqUrl = typeof args[0] === 'string'
                    ? args[0]
                    : (args[0] && typeof args[0].url === 'string' ? args[0].url : '');
                const promise = origFetch.apply(this, args);
                if (isRelevantEndpointUrl(reqUrl, marketplace)) {
                    promise
                        .then((resp) => {
                            if (!resp || !resp.ok || typeof resp.clone !== 'function') return;
                            return resp.clone().json().then(processJsonPayload).catch(() => {});
                        })
                        .catch(() => {});
                }
                return promise;
            };
        }

        // 2. Passive read-only listener pada XMLHttpRequest
        if (typeof window.XMLHttpRequest === 'function') {
            const origOpen = window.XMLHttpRequest.prototype.open;
            const origSend = window.XMLHttpRequest.prototype.send;

            window.XMLHttpRequest.prototype.open = function (method, url, ...rest) {
                this.__siReqUrl = typeof url === 'string' ? url : '';
                return origOpen.call(this, method, url, ...rest);
            };

            window.XMLHttpRequest.prototype.send = function (...args) {
                if (isRelevantEndpointUrl(this.__siReqUrl, marketplace)) {
                    this.addEventListener('load', function () {
                        try {
                            if (this.status >= 200 && this.status < 300 && typeof this.responseText === 'string' && this.responseText.length > 20) {
                                const parsed = JSON.parse(this.responseText);
                                processJsonPayload(parsed);
                            }
                        } catch (_) { /* ignore non-JSON responses */ }
                    });
                }
                return origSend.apply(this, args);
            };
        }
    }

    installPassiveBrowserObserver();

    const api = {
        MESSAGE_SOURCE,
        READY_SOURCE,
        extractShopeeItemsFromJson,
        extractTokopediaItemsFromJson,
        isRelevantEndpointUrl
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    } else {
        root.SrpNetworkObserver = api;
    }
})(typeof self !== 'undefined' ? self : this);
