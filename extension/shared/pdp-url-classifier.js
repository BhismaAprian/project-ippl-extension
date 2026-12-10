/**
 * extension/shared/pdp-url-classifier.js
 * 
 * Klasifikasi deterministik URL Product Detail Page (PDP) vs halaman sampah
 * (pencarian, etalase, toko 1-segmen, kategori, cart).
 * Murni URL parsing tanpa dependensi scraping DOM atau jaringan.
 */

(function (root) {
    'use strict';

const TOKOPEDIA_BLOCKED_FIRST_SEGMENTS = new Set([
    'discovery', 'cart', 'search', 'find', 'help', 'promo', 'hot', 'p',
    'pulsa', 'keuangan', 'mitra', 'user', 'events', 'play', 'login',
    'register', 'bantuan', 'reksadana', 'tokopedia-seru'
]);

const SHOPEE_RESERVED_SEGMENTS = new Set([
    'search', 'cart', 'buyer', 'user', 'checkout', 'flash_sale', 'mall', 'm',
    'daily_discover', 'product', 'find_similar_products', 'notifications',
    'verify', 'events', 'seller', 'help', 'blog', 'promo', 'digital-product', 'web'
]);

/**
 * Normalisasi hostname: menghapus subdomain 'www.' dan mengabaikan huruf kapital.
 * Menjamin kesetaraan domain, misal: www.lazada.co.id == lazada.co.id.
 * @param {string} hostname 
 * @returns {string}
 */
function normalizeHostname(hostname) {
    if (!hostname) return '';
    const lower = hostname.toLowerCase();
    return lower.startsWith('www.') ? lower.slice(4) : lower;
}

/**
 * Mengidentifikasi marketplace berdasarkan hostname URL
 * @param {string} hostname 
 * @returns {'shopee' | 'tokopedia' | 'lazada' | 'blibli' | 'unknown'}
 */
function detectMarketplaceFromHost(hostname) {
    const host = normalizeHostname(hostname);
    if (host.includes('shopee.co.id')) return 'shopee';
    if (host.includes('shop.tiktok.com') || host.includes('shop-id.tokopedia.com') || host.includes('tiktok.com')) return 'tiktok_shop';
    if (host.includes('tokopedia.com')) return 'tokopedia';
    if (host.includes('lazada.co.id')) return 'lazada';
    if (host.includes('blibli.com')) return 'blibli';
    return 'unknown';
}

/**
 * Mengklasifikasikan apakah suatu URL adalah PDP valid beserta alasannya.
 * 
 * @param {string} url - URL yang akan diklasifikasikan
 * @returns {{ isPdp: boolean, marketplace: string, reason: string }}
 */
function classifyUrl(url) {
    if (!url || typeof url !== 'string' || !url.trim()) {
        return { isPdp: false, marketplace: 'unknown', reason: 'URL kosong atau tidak valid' };
    }

    let parsed;
    try {
        parsed = new URL(url.trim());
    } catch (e) {
        return { isPdp: false, marketplace: 'unknown', reason: 'Format URL tidak valid (malformed)' };
    }

    const marketplace = detectMarketplaceFromHost(parsed.hostname);
    const pathname = parsed.pathname.toLowerCase();
    const search = parsed.search.toLowerCase();

    // 1. Filter Sampah Global (Pencarian, Etalase, Keranjang, Tag, Katalog)
    const hasSearchQuery = parsed.searchParams.has('q')
        || parsed.searchParams.has('keyword')
        || parsed.searchParams.has('searchterm');

    if (hasSearchQuery) {
        return { isPdp: false, marketplace, reason: 'URL mengandung parameter pencarian (?q=/?keyword=)' };
    }

    const pathSegments = pathname.split('/').filter(Boolean);
    const junkSegments = new Set(['find', 'search', 'etalase', 'cart', 'catalog', 'tag', 'jual', 'promosi']);

    // Periksa apakah URL merupakan halaman kategori/pencarian sampah
    if (pathSegments.some(seg => junkSegments.has(seg))) {
        const isLegitPdp = (marketplace === 'tokopedia' && pathSegments.length >= 2 && !junkSegments.has(pathSegments[0]) && pathSegments[1] !== 'etalase')
            || (marketplace === 'tiktok_shop' && (pathname.includes('/pdp/') || pathname.includes('/view/product/') || pathname.includes('/product/')))
            || (marketplace === 'lazada' && pathSegments[0] === 'products')
            || (marketplace === 'blibli' && pathSegments[0] === 'p')
            || (marketplace === 'shopee' && (/-i\.\d+\.\d+/i.test(pathname) || /\/product\/\d+\/\d+/i.test(pathname)));

        if (!isLegitPdp) {
            return { isPdp: false, marketplace, reason: 'URL mengarah ke halaman non-PDP / pencarian / kategori' };
        }
    }

    // 2. Aturan Spesifik Marketplace
    switch (marketplace) {
        case 'shopee': {
            // Shopee PDP resmi wajib mengandung pola -i.{shopId}.{itemId} atau /product/{shopId}/{itemId}
            const hasShopeePdpPattern = /-i\.\d+\.\d+/i.test(pathname) || /\/product\/\d+\/\d+/i.test(pathname);
            if (!hasShopeePdpPattern) {
                return { isPdp: false, marketplace, reason: 'Bukan pola PDP Shopee (-i.{shop}.{item} atau /product/{shop}/{item})' };
            }

            // Larang halaman profil toko atau halaman akun
            if (pathname.startsWith('/shop/') || pathname.startsWith('/buyer/') || pathname.startsWith('/user/')) {
                return { isPdp: false, marketplace, reason: 'URL profil toko atau pembeli Shopee' };
            }

            return { isPdp: true, marketplace, reason: 'PDP Shopee valid' };
        }

        case 'tokopedia': {
            const segments = pathname.split('/').filter(Boolean);

            // Tokopedia PDP membutuhkan minimal 2 segmen: /{toko}/{slug-produk}
            if (segments.length < 2) {
                return { isPdp: false, marketplace, reason: 'URL profil toko Tokopedia (hanya 1 segmen)' };
            }

            const firstSegment = segments[0];
            if (TOKOPEDIA_BLOCKED_FIRST_SEGMENTS.has(firstSegment) || junkSegments.has(firstSegment)) {
                return { isPdp: false, marketplace, reason: `Segmen pertama '${firstSegment}' adalah halaman sistem/kategori Tokopedia` };
            }

            const TOKOPEDIA_SHOP_SUBTABS = new Set(['etalase', 'product', 'review', 'info', 'feed', 'home']);
            if (TOKOPEDIA_SHOP_SUBTABS.has(segments[1])) {
                return { isPdp: false, marketplace, reason: `URL sub-tab toko Tokopedia (/${segments[1]})` };
            }

            return { isPdp: true, marketplace, reason: 'PDP Tokopedia valid' };
        }

        case 'lazada': {
            // Lazada PDP resmi mengandung pola -i{itemId}-s{skuId}, -i{itemId}, atau berada di dalam /products/
            const hasLazadaPdpPattern = /-i\d+/i.test(pathname) || pathname.startsWith('/products/');
            if (!hasLazadaPdpPattern) {
                return { isPdp: false, marketplace, reason: 'Bukan pola PDP Lazada (/products/ atau -i...)' };
            }

            if (pathname.startsWith('/shop/') || pathname.startsWith('/helpcenter/')) {
                return { isPdp: false, marketplace, reason: 'URL profil toko atau pusat bantuan Lazada' };
            }

            return { isPdp: true, marketplace, reason: 'PDP Lazada valid' };
        }

        case 'blibli': {
            // Blibli PDP resmi selalu menggunakan jalur /p/{slug}/{code}
            const segments = pathname.split('/').filter(Boolean);
            const isBlibliPdp = segments[0] === 'p' && segments.length >= 2;
            if (!isBlibliPdp) {
                return { isPdp: false, marketplace, reason: 'Bukan pola PDP Blibli (/p/{slug}/{code})' };
            }

            return { isPdp: true, marketplace, reason: 'PDP Blibli valid' };
        }

        case 'tiktok_shop': {
            const hasPdpPath =
                pathname.includes('/pdp/') ||
                pathname.includes('/view/product/') ||
                /^\/product\/\d+/i.test(pathname) ||
                /^\/shop\/pdp\//i.test(pathname);
            if (!hasPdpPath) {
                return { isPdp: false, marketplace, reason: 'Bukan pola PDP TikTok Shop / Shop|Tokopedia' };
            }
            if (pathname.startsWith('/shop/id/') && !pathname.includes('/pdp/') && !pathname.includes('/product/')) {
                return { isPdp: false, marketplace, reason: 'Halaman storefront toko TikTok Shop' };
            }
            return { isPdp: true, marketplace, reason: 'PDP TikTok Shop valid' };
        }

        default:
            return { isPdp: false, marketplace: 'unknown', reason: 'Marketplace tidak dikenali' };
    }
}

/**
 * Helper ringkas untuk memastikan URL adalah produk PDP
 * @param {string} url 
 * @param {string} [expectedMarketplace] - Opsi filter nama marketplace spesifik
 * @returns {boolean}
 */
function isProductUrl(url, expectedMarketplace) {
    const classification = classifyUrl(url);
    if (!classification.isPdp) {
        return false;
    }

    if (expectedMarketplace) {
        return classification.marketplace.toLowerCase() === expectedMarketplace.trim().toLowerCase();
    }

    return true;
}

function classifyPageType(url) {
    if (!url || typeof url !== 'string' || !url.trim()) {
        return { pageType: 'OTHER', marketplace: 'unknown', keyword: '', reason: 'URL kosong' };
    }

    let parsed;
    try {
        parsed = new URL(url.trim());
    } catch (_) {
        return { pageType: 'OTHER', marketplace: 'unknown', keyword: '', reason: 'URL malformed' };
    }

    const pdpCheck = classifyUrl(url);
    if (pdpCheck.isPdp) {
        return {
            pageType: 'PDP',
            marketplace: pdpCheck.marketplace,
            keyword: '',
            reason: pdpCheck.reason
        };
    }

    const marketplace = detectMarketplaceFromHost(parsed.hostname);
    const pathname = parsed.pathname.toLowerCase();

    if (marketplace === 'shopee' && pathname.startsWith('/search')) {
        const kw = (parsed.searchParams.get('keyword') || parsed.searchParams.get('q') || '').trim();
        return { pageType: 'SRP', marketplace: 'shopee', keyword: kw, reason: 'Halaman pencarian Shopee (SRP)' };
    }

    if (marketplace === 'tokopedia' && (pathname.startsWith('/search') || pathname.startsWith('/find/'))) {
        let kw = (parsed.searchParams.get('q') || '').trim();
        if (!kw && pathname.startsWith('/find/')) {
            kw = decodeURIComponent(pathname.replace('/find/', '').replace(/[-_]+/g, ' ')).trim();
        }
        return { pageType: 'SRP', marketplace: 'tokopedia', keyword: kw, reason: 'Halaman pencarian Tokopedia (SRP)' };
    }

    if (marketplace === 'lazada' && (pathname.startsWith('/catalog') || pathname.startsWith('/tag/'))) {
        let kw = (parsed.searchParams.get('q') || '').trim();
        if (!kw && pathname.startsWith('/tag/')) {
            kw = decodeURIComponent(pathname.replace('/tag/', '').replace(/[-_/]+/g, ' ')).trim();
        }
        return { pageType: 'SRP', marketplace: 'lazada', keyword: kw, reason: 'Halaman pencarian Lazada (SRP)' };
    }

    if (marketplace === 'blibli' && pathname.startsWith('/cari/')) {
        const rawSlug = pathname.replace('/cari/', '').split('/')[0] || '';
        const kw = decodeURIComponent(rawSlug).replace(/[-_+]+/g, ' ').trim();
        return { pageType: 'SRP', marketplace: 'blibli', keyword: kw, reason: 'Halaman pencarian Blibli (SRP)' };
    }

    if (marketplace === 'tiktok_shop' && (pathname.includes('/search') || parsed.searchParams.has('keyword') || parsed.searchParams.has('q'))) {
        const kw = (parsed.searchParams.get('q') || parsed.searchParams.get('keyword') || '').trim();
        if (kw || pathname.includes('/shop')) {
            return { pageType: 'SRP', marketplace: 'tiktok_shop', keyword: kw, reason: 'Halaman pencarian TikTok Shop (SRP)' };
        }
    }

    const segments = parsed.pathname.split('/').filter(Boolean);
    const firstLower = (segments[0] || '').toLowerCase();

    if (marketplace === 'shopee' && segments.length >= 1) {
        if (firstLower === 'shop' && segments[1]) {
            return {
                pageType: 'SHOP',
                marketplace: 'shopee',
                shopSlug: segments[1],
                keyword: '',
                reason: 'Halaman toko Shopee'
            };
        }
        if (
            segments.length === 1 &&
            !SHOPEE_RESERVED_SEGMENTS.has(firstLower) &&
            !/-i\.\d+\.\d+/i.test(pathname) &&
            !/\.(?:html?|php|jsp)$/i.test(firstLower)
        ) {
            return {
                pageType: 'SHOP',
                marketplace: 'shopee',
                shopSlug: segments[0],
                keyword: '',
                reason: 'Halaman toko Shopee'
            };
        }
    }

    if (marketplace === 'tokopedia' && segments.length >= 1) {
        const secondLower = (segments[1] || '').toLowerCase();
        const isReservedFirst = TOKOPEDIA_BLOCKED_FIRST_SEGMENTS.has(firstLower) || firstLower === 'etalase' || firstLower === 'tag' || firstLower === 'catalog' || firstLower === 'jual' || firstLower === 'promosi';
        if (!isReservedFirst && !/\.(?:html?|php|jsp)$/i.test(firstLower)) {
            if (segments.length === 1) {
                return {
                    pageType: 'SHOP',
                    marketplace: 'tokopedia',
                    shopSlug: segments[0],
                    keyword: '',
                    reason: 'Halaman toko Tokopedia'
                };
            }
            const TOKOPEDIA_SHOP_SUBTABS = new Set(['etalase', 'product', 'review', 'info', 'feed', 'home']);
            if (TOKOPEDIA_SHOP_SUBTABS.has(secondLower)) {
                return {
                    pageType: 'SHOP',
                    marketplace: 'tokopedia',
                    shopSlug: segments[0],
                    keyword: '',
                    reason: 'Halaman etalase/produk toko Tokopedia'
                };
            }
        }
    }

    if (marketplace === 'lazada' && firstLower === 'shop' && segments[1]) {
        return {
            pageType: 'SHOP',
            marketplace: 'lazada',
            shopSlug: segments[1],
            keyword: '',
            reason: 'Halaman toko Lazada'
        };
    }

    if (marketplace === 'blibli' && (firstLower === 'merchant' || firstLower === 'brand') && segments[1]) {
        return {
            pageType: 'SHOP',
            marketplace: 'blibli',
            shopSlug: segments[1],
            keyword: '',
            reason: 'Halaman toko Blibli'
        };
    }

    if (marketplace === 'tiktok_shop') {
        const shopMarkers = new Set(['shop', 'seller', 'merchant', 'store']);
        if (segments.length >= 2 && shopMarkers.has(firstLower)) {
            const slugCandidate = segments[1] === 'id' && segments[2] ? segments[2] : segments[1];
            if (slugCandidate && slugCandidate !== 'pdp' && slugCandidate !== 'search') {
                return {
                    pageType: 'SHOP',
                    marketplace: 'tiktok_shop',
                    shopSlug: slugCandidate,
                    keyword: '',
                    reason: 'Halaman toko TikTok Shop / Shop|Tokopedia'
                };
            }
        }
        if (parsed.hostname.includes('shop-id.tokopedia.com') && segments.length >= 1 && segments[0] !== 'pdp') {
            return {
                pageType: 'SHOP',
                marketplace: 'tiktok_shop',
                shopSlug: segments[0],
                keyword: '',
                reason: 'Halaman toko Shop|Tokopedia'
            };
        }
    }

    return { pageType: 'OTHER', marketplace, keyword: '', reason: pdpCheck.reason || 'Bukan halaman PDP maupun SRP' };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        classifyUrl,
        classifyPageType,
        isProductUrl,
        normalizeHostname,
        detectMarketplaceFromHost
    };
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.PdpUrlClassifier = {
        classifyUrl,
        classifyPageType,
        isProductUrl,
        normalizeHostname,
        detectMarketplaceFromHost
    };
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
