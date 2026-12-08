/**
 * extension/shared/providers/lazada-native-provider.js
 * 
 * Lazada Native Search Provider (Prioritas 3, Provenance: 'native-assisted').
 * Mengimplementasikan BaseSearchProvider dan mendelegasikan eksekusi pencarian
 * ke NativeSearchProtocol berbasis Lazada Manifest.
 */

(function (root) {
    'use strict';

const BaseProviderClass = typeof require !== 'undefined'
    ? require('../base-search-provider.js').BaseSearchProvider
    : (typeof window !== 'undefined' ? window.BaseSearchProvider : (root.BaseSearchProvider || class {}));

const _protocolClass = typeof require !== 'undefined'
    ? require('../native-search-protocol.js').NativeSearchProtocol
    : (typeof window !== 'undefined' ? window.NativeSearchProtocol : null);

const _defaultLazadaManifest = typeof require !== 'undefined'
    ? require('../../manifest/marketplace-manifest/lazada.js')
    : (typeof window !== 'undefined' ? window.lazadaManifest : null);

class LazadaNativeProvider extends BaseProviderClass {
    /**
     * @param {object} [manifest=null] - Manifest Lazada opsional
     * @param {object} [options={}] - Opsi injeksi (misal: protocolInstance, messageSender)
     */
    constructor(manifest = null, options = {}) {
        super();
        this.manifest = manifest || _defaultLazadaManifest;
        this.options = options;
        this.protocolInstance = options.protocolInstance || null;
    }

    /**
     * @returns {string}
     */
    getName() {
        return 'lazada-native';
    }

    /**
     * @returns {string}
     */
    getProvenance() {
        return 'native-assisted';
    }

    /**
     * @returns {number} Prioritas 4 (Pencarian native marketplace)
     */
    getPriority() {
        return 4;
    }

    /**
     * Ketersediaan mode native visible-tab selalu aktif pada peramban Chrome
     * @returns {Promise<boolean>}
     */
    async isAvailable() {
        return true;
    }

    /**
     * Menjalankan pencarian native Lazada
     * @param {string|object} queryOrFingerprint 
     * @param {object} [options={}] 
     * @returns {Promise<Array<object>>}
     */
    async search(queryOrFingerprint, options = {}) {
        const protocol = this.protocolInstance || new _protocolClass(this.manifest, {
            ...this.options,
            ...options
        });

        return protocol.search(queryOrFingerprint, options);
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { LazadaNativeProvider };
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.LazadaNativeProvider = LazadaNativeProvider;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
