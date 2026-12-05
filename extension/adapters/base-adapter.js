/**
 * extension/adapters/base-adapter.js
 * 
 * BaseAdapter — interface standar untuk semua adapter marketplace.
 * Setiap adapter marketplace (Shopee, Tokopedia, Lazada, Blibli) WAJIB extends class ini
 * dan implement method-method di bawah.
 * 
 * Tujuan: core logic tidak perlu tahu detail marketplace spesifik.
 */

(function (root) {
    'use strict';

class BaseAdapter {
    /**
     * Nama marketplace (lowercase, harus match dengan key di SUPPORTED_MARKETPLACES).
     * @returns {string}
     */
    get marketplaceName() {
        throw new Error('marketplaceName must be implemented by subclass');
    }

    /**
     * Cek apakah URL saat ini cocok dengan marketplace ini.
     * @param {string} url - URL lengkap halaman
     * @returns {boolean}
     */
    matchesUrl(url) {
        throw new Error('matchesUrl must be implemented by subclass');
    }

    /**
     * Cek apakah DOM halaman ini punya elemen penanda halaman produk.
     * @returns {boolean}
     */
    hasProductMarkers() {
        throw new Error('hasProductMarkers must be implemented by subclass');
    }

    /**
     * Kompatibilitas alias untuk typo historis
     */
    hasproductMakers() {
        return this.hasProductMarkers();
    }

    /**
     * Ekstrak data produk dari halaman.
     * @returns {object|null}
     */
    extractProduct() {
        throw new Error('extractProduct must be implemented by subclass');
    }

    /**
     * (Review Intelligence) Ekstrak daftar ulasan teks pembeli dari DOM.
     * @returns {Promise<Array<string>>}
     */
    async extractReviews() {
        return [];
    }

    /**
     * Membaca judul produk aktif yang sedang tampil di live DOM (<h1> atau document.title).
     * @returns {string}
     */
    getLiveDomTitle() {
        try {
            const h1 = typeof document !== 'undefined' ? document.querySelector('h1') : null;
            const h1Text = h1 && typeof h1.textContent === 'string' ? h1.textContent.trim() : '';
            if (h1Text && h1Text.length >= 3) return h1Text;
            const docTitle = (typeof document !== 'undefined' && typeof document.title === 'string') ? document.title.trim() : '';
            return docTitle
                .replace(/\s*[|\-–]\s*(?:Shopee Indonesia|Tokopedia|Lazada Indonesia|Lazada|Blibli\.com|Blibli).*$/i, '')
                .replace(/^Jual\s+/i, '')
                .trim();
        } catch (_) {
            return '';
        }
    }

    /**
     * Mendeteksi apakah data JSON dari <script> SSR/LD+JSON berasal dari halaman SPA sebelumnya (stale).
     * @param {string|null} jsonTitle
     * @param {string|number|null} [jsonIdOrUrl=null]
     * @returns {boolean}
     */
    isStaleSsrState(jsonTitle, jsonIdOrUrl = null) {
        const currentUrl = (typeof window !== 'undefined' && window.location && window.location.href) ? window.location.href : '';
        if (jsonIdOrUrl && currentUrl) {
            const curShopee = currentUrl.match(/-i\.(\d+)\.(\d+)/i) || currentUrl.match(/\/product\/(\d+)\/(\d+)/i);
            const refStr = String(jsonIdOrUrl);
            if (curShopee) {
                const curItemId = curShopee[2];
                const refShopee = refStr.match(/-i\.(\d+)\.(\d+)/i) || refStr.match(/\/product\/(\d+)\/(\d+)/i);
                if (refShopee && refShopee[2] !== curItemId) return true;
                if (/^\d{6,}$/.test(refStr.trim()) && refStr.trim() !== curItemId) return true;
            }
            const curLazada = currentUrl.match(/-i(\d+)/i);
            if (curLazada) {
                const refLazada = refStr.match(/-i(\d+)/i);
                if (refLazada && refLazada[1] !== curLazada[1]) return true;
            }
        }

        if (jsonTitle && typeof jsonTitle === 'string') {
            const liveTitle = this.getLiveDomTitle();
            if (liveTitle && liveTitle.length >= 4) {
                const tokenize = (s) => new Set(
                    s.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(t => t.length >= 3)
                );
                const tJson = tokenize(jsonTitle);
                const tLive = tokenize(liveTitle);
                if (tJson.size >= 2 && tLive.size >= 2) {
                    let overlap = 0;
                    for (const t of tLive) {
                        if (tJson.has(t)) overlap++;
                    }
                    if (overlap === 0) return true;
                }
            }
        }
        return false;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { BaseAdapter };
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.BaseAdapter = BaseAdapter;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
