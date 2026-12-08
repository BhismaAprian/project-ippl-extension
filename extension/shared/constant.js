/**
 * Konstanta yang dipakai bersama di seluruh extension.
 * Kalau nanti ada perubahan (misal tambah marketplace baru),
 * ubah disini aja.
 */

(function (root) {
    'use strict';

const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.APP_NAME = 'Shopping Intelligence';
    _win.APP_VERSION = '1.9.0';

    _win.MESSAGES = {
        NOT_PRODUCT_PAGE: 'Halaman ini bukan halaman produk MARKETPLACE',
        UNSUPPORTED_MARKETPLACE: 'Marketplace ini belum didukung.',
        DETECTING: 'Memeriksa Halaman',
        READY: 'Siap Menganalisis Produk!',
        ERROR: 'Terjadi Kesalahan, Coba Lagi.'
    };

    _win.SUPPORTED_MARKETPLACES = [
        'shopee',
        'tokopedia',
        'lazada',
        'blibli'
    ];

    // Pola URL yang menandakan halaman produk
    _win.URL_PATTERNS = {
        shopee: /-i\.\d+\.\d+/,
        tokopedia: /\/[a-z0-9-]+\/[a-z0-9-]+-[a-z0-9]+/,
        lazada: /\/products\/.*-i\d+/i,
        blibli: /\/p\/[a-z0-9-]+/
    };
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
