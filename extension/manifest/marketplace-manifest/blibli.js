/**
 * extension/manifest/marketplace-manifest/blibli.js
 * 
 * Deklarasi manifest pencarian Blibli.
 * Menggunakan string pattern (ADR-03), card selector data-testid productCard, dan generic extraction.
 */

(function (root) {
  'use strict';

function createStringPattern(patternStr) {
  const s = new String(patternStr);
  s.test = function (target) {
    try {
      let cleaned = String(patternStr);
      if (cleaned.startsWith('/') && /\/[gimsuy]*$/.test(cleaned)) {
        cleaned = cleaned.replace(/^\//, '').replace(/\/[gimsuy]*$/, '');
      }
      return new RegExp(cleaned).test(target);
    } catch (e) {
      return false;
    }
  };
  return s;
}

const blibliManifest = {
  id: 'blibli',
  name: 'Blibli',
  version: '1.5.0',

  searchUrlTemplate: 'https://www.blibli.com/cari/{q}',
  anchorSelector: '.search-page__right-section.header-wrapper, #searchProductListContentDiv, [data-testid="search-result-header"]',
  paginationNextSelector: '.blu-pagination > button.blu-pagination__button:last-child:not([disabled]), button[aria-label*="Next" i]:not([disabled]), button[aria-label*="Berikutnya" i]:not([disabled])',

  pdpPattern: createStringPattern('\\/p\\/[a-z0-9-]+\\/[a-z0-9-]+'),
  rejectPattern: createStringPattern('/(?:jual|promosi|cart|backend|search)/'),

  cardSelector: '#productContentDiv a.elf-product-card[href*="/p/"], [data-testid="productCard"]:has(a[href*="/p/"])',
  cardSelectorFallback: '#productContentDiv a.elf-product-card, [data-testid="productCard"], div.product-card',
  sponsoredSelectors: ['span.els-product-label.b-ads', '.b-ads', '.store-ads'],

  fields: {
    link: { selector: 'a[href*="/p/"], a.elf-product-card[href*="/p/"]', attribute: 'href' },
    title: { selector: '.els-product__title, [data-testid="productTitle"], [class*="product__title"]', fallbackSelector: 'a[title]' },
    price: { regex: 'Rp\\s*([\\d.]+)', selector: '.els-product__fixed-price-label, .els-product__fixed-price, [data-testid="productPrice"], [class*="product__price"]', group: 1, parse: 'rupiah' },
    priceOrig: { selector: '.els-product__discount-price, [data-testid="productPriceOld"], del', extractRegex: '([\\d.]+)' },
    discount: { regex: '(-?\\d+)%', selector: '.els-product__discount-tag, [data-testid="productDiscount"]', group: 1 },
    rating: {
      selector: '.els-product__rating .blu-rating, [data-testid="productRating"], [class*="product__rating"]',
      fallbackRegex: '(\\d[.,]\\d)'
    },
    sold: { selector: '.els-product__sold', regex: '(?:terjual|dibeli|sold)\\s*([\\d.,]+(?:\\s*(?:rb|k|jt|m))?)', group: 1 },
    location: { selector: '.els-product__seller-left .els-product__seller-name:nth-of-type(2), [data-testid="productLocation"], [class*="product__location"]' },
    shopName: { selector: '.els-product__seller-left .els-product__seller-name:nth-of-type(1), [data-testid="productSeller"], [class*="product__seller"]' },
    image: {
      selector: '.blu-product-image-carousel img.image.b-active, .blu-product-image-carousel img.image, img[data-testid="productImage"], img',
      attributes: ['src', 'data-src', 'data-lazy-src', 'srcset'],
      rejectPatterns: ['^data:image/', 'data:image', 'blank', 'placeholder', '1x1'],
      rejectClassPatterns: ['els-product__usp', 'els-product__seller-badge']
    }
  },

  hydrationCheck: {
    minValidCards: 5,
    minTextLength: 30,
    timeout: 15000,
    pollingInterval: 500
  },

  activationStrategy: 'brief-active',

  blockedSelectors: [
    '.blibli-captcha',
    '[class*="sec-container"]',
    '[class*="modal-login"]',
    'form[action*="login"]'
  ],

  userMessages: {
    opening: 'Membuka pencarian Blibli sebentar...',
    warning: 'Jangan tutup tab ini.',
    blocked: 'Blibli meminta verifikasi keamanan. Gunakan Exa.',
    timeout: 'Batas waktu hidrasi Blibli habis. Coba lagi atau gunakan Exa.'
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = blibliManifest;
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
  _win.blibliManifest = blibliManifest;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
