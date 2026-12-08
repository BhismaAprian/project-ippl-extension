/**
 * extension/manifest/marketplace-manifest/lazada.js
 * 
 * Deklarasi manifest pencarian Lazada.
 * Menggunakan string pattern (ADR-03), card selector data-qa-locator product-item, dan generic extraction.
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

const lazadaManifest = {
  id: 'lazada',
  name: 'Lazada',
  version: '1.5.0',

  searchUrlTemplate: 'https://www.lazada.co.id/catalog/?q={q}',
  anchorSelector: '[data-qa-locator="general-products"], div.xYcXp, [data-qa-locator="search-result-header"]',
  paginationNextSelector: 'ul.ant-pagination li.ant-pagination-next:not(.ant-pagination-disabled) button, ul.ant-pagination li.ant-pagination-next:not(.ant-pagination-disabled) a, li.ant-pagination-next:not(.ant-pagination-disabled) button',

  pdpPattern: createStringPattern('-i\\d+-s\\d+|/products/'),
  rejectPattern: createStringPattern('/(?:helpcenter|shop|cart|catalog|tag)/'),

  cardSelector: '[data-qa-locator="product-item"]:has(a[href*="-i"]), [data-qa-locator="product-item"]:has(a[href*="/products/"])',
  cardSelectorFallback: '[data-qa-locator="product-item"], div.Bm3ON, div._95X4G',
  sponsoredSelectors: ['[data-qa-locator*="sponsored" i]', '[class*="sponsored"]', '[data-spm*="ads"]'],

  fields: {
    link: { selector: 'a[href*="-i"], a[href*="/products/"]', attribute: 'href' },
    title: { selector: '.RfADt a[title], .RfADt a, a[title], [class*="title"], [class*="_95X4G"]', attribute: 'title', fallbackSelector: '.RfADt a, a[href*="-i"]' },
    price: { regex: 'Rp\\s*([\\d.]+)', selector: 'span.ooOxS, [class*="ooOxS"], [class*="price"]:not(del):not(._1m41m)', group: 1, parse: 'rupiah' },
    priceOrig: { selector: 'del, ._1m41m, [class*="origin-price"]', extractRegex: 'Rp\\s*([\\d.]+)' },
    discount: { regex: '(-?\\d+)%', selector: '.IcOsH, [class*="discount"]', group: 1 },
    rating: {
      selector: 'div.mdmmT, [class*="rating"], [class*="mdm"]',
      starSelector: 'div.mdmmT i._9-ogB, i._9-ogB',
      reviewCountSelector: 'span.qzqFw',
      fallbackRegex: '(\\d[.,]\\d)'
    },
    sold: { selector: 'span._1cEkb', regex: '([\\d.,]+)\\s*(rb|k|jt|m)?\\+?\\s*(?:terjual|sold)', group: 1 },
    location: { selector: 'span.oa6ri, [class*="location"], [class*="_1cESo"]' },
    shopName: { selector: '[class*="seller-name"], [class*="shop-name"]' },
    image: {
      selector: 'img[type="product"], img:not([type="thumb"])',
      attributes: ['src', 'data-src', 'data-lazy-src', 'srcset'],
      rejectPatterns: ['^data:image/', 'data:image', 'blank', 'placeholder', '1x1'],
      rejectAltPatterns: ['custom-overlay', 'flag-label', 'rating-star', 'location-icon', 'voucher-icon', 'promotion-label-icon', 'rating', 'shop badge', 'three dots', 'video sneakpeek']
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
    '#nc_1_wrapper',
    '.punish-component',
    '[class*="baxia-dialog"]',
    '[class*="challenge"]',
    'form[action*="login"]'
  ],

  userMessages: {
    opening: 'Membuka pencarian Lazada sebentar...',
    warning: 'Jangan tutup tab ini.',
    blocked: 'Lazada meminta verifikasi keamanan (anti-bot). Gunakan Exa.',
    timeout: 'Batas waktu hidrasi Lazada habis. Coba lagi atau gunakan Exa.'
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = lazadaManifest;
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
  _win.lazadaManifest = lazadaManifest;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
