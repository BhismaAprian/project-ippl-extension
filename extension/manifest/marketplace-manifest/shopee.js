/**
 * extension/manifest/marketplace-manifest/shopee.js
 * 
 * Deklarasi manifest pencarian Shopee berdasarkan temuan empiris di Chrome.
 * Menggunakan string pattern (ADR-03), Tailwind CSS structure, aria-label, regex innerText, dan hybrid extraction.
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

const shopeeManifest = {
  id: 'shopee',
  name: 'Shopee',
  version: '1.4.0',

  searchUrlTemplate: 'https://shopee.co.id/search?keyword={q}',

  pdpPattern: createStringPattern('-i\\.\\d+\\.\\d+'),
  rejectPattern: createStringPattern('/find_similar_products/'),

  anchorSelector: 'fieldset.shopee-sort-bar, .shopee-sort-bar',
  paginationNextSelector: 'nav.shopee-page-controller a.shopee-icon-button--right[aria-disabled="false"], a.shopee-mini-page-controller__next-btn[aria-disabled="false"]',
  cardSelector: '[data-sqe="item"]:has(a[href*="-i."])',
  cardSelectorFallback: 'li.shopee-search-item-result__item, [data-sqe="item"]', // tanpa :has, difilter manual

  fields: {
    link: { selector: 'a[href*="-i."]', attribute: 'href' },
    title: { fromAriaLabel: '^Product card:\\s*', fallbackSelector: '[class*="line-clamp"]' },
    price: { regex: 'Rp\\s*([\\d.]+)', group: 1, parse: 'rupiah' },
    priceOrig: { selector: '[class*="line-through"]', extractRegex: 'Rp\\s*([\\d.]+)' },
    discount: { regex: '(-\\d+)%', group: 1 },
    rating: {
      afterSelector: 'img[alt="rating-star"]',
      fallbackRegex: '\\n(\\d\\.\\d)\\n'
    },
    sold: { regex: '(\\d+)\\s*terjual', group: 1 },
    location: { selector: 'span[aria-label^="location-"], [class*="text-shopee-black54"]' },
    shopName: null, // SELALU null untuk Shopee search
    image: {
      selector: 'img',
      attributes: ['src', 'data-src', 'data-lazy-src', 'srcset'],
      rejectPatterns: ['data:image', 'blank', 'placeholder', '1x1'],
      rejectAltPatterns: ['custom-overlay', 'flag-label', 'rating-star', 'location-icon', 'voucher-icon', 'promotion-label-icon']
    }
  },

  hydrationCheck: {
    minValidCards: 5,
    minTextLength: 50,
    timeout: 15000,
    pollingInterval: 500
  },

  activationStrategy: 'brief-active', // WAJIB, bukan 'no-discard'

  blockedSelectors: [
    '.shopee-captcha',
    '.geetest_holder',
    '[class*="verify-wrap"]',
    '[class*="login-container"]',
    '[class*="modal-login"]',
    'form[action*="login"]'
  ],

  userMessages: {
    opening: 'Membuka pencarian Shopee sebentar...',
    warning: 'Jangan tutup tab ini.',
    blocked: 'Shopee meminta verifikasi. Buka manual atau gunakan Exa.',
    timeout: 'Pencarian terlalu lama. Coba lagi atau gunakan Exa.'
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = shopeeManifest;
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
  _win.shopeeManifest = shopeeManifest;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
