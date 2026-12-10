export type CoreMarketplaceBrandKey = 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
export type MarketplaceBrandKey = CoreMarketplaceBrandKey | 'tiktok_shop';

export interface MarketplaceBrandToken {
  key: MarketplaceBrandKey;
  label: string;
  domain: string;
  solidBg: string;
  solidText: string;
  softBg: string;
  softText: string;
  border: string;
}

export const MARKETPLACE_BRAND_ORDER: CoreMarketplaceBrandKey[] = [
  'shopee',
  'tokopedia',
  'lazada',
  'blibli'
];

export const MARKETPLACE_BRANDS: Record<MarketplaceBrandKey, MarketplaceBrandToken> = {
  shopee: {
    key: 'shopee',
    label: 'Shopee',
    domain: 'shopee.co.id',
    solidBg: '#EE4D2D',
    solidText: '#FFFFFF',
    softBg: '#FFF1EE',
    softText: '#C9381B',
    border: '#FBCBC1'
  },
  tokopedia: {
    key: 'tokopedia',
    label: 'Tokopedia',
    domain: 'tokopedia.com',
    solidBg: '#00AA5B',
    solidText: '#FFFFFF',
    softBg: '#EBF7EE',
    softText: '#166534',
    border: '#BBF7D0'
  },
  lazada: {
    key: 'lazada',
    label: 'Lazada',
    domain: 'lazada.co.id',
    solidBg: '#0F146D',
    solidText: '#FFFFFF',
    softBg: '#EEF0FA',
    softText: '#0F146D',
    border: '#C7CEF0'
  },
  blibli: {
    key: 'blibli',
    label: 'Blibli',
    domain: 'blibli.com',
    solidBg: '#0086CA',
    solidText: '#FFFFFF',
    softBg: '#EAF5FC',
    softText: '#00689E',
    border: '#BAE0F5'
  },
  tiktok_shop: {
    key: 'tiktok_shop',
    label: 'TikTok Shop',
    domain: 'shop.tiktok.com',
    solidBg: '#111111',
    solidText: '#FFFFFF',
    softBg: '#FFF1F3',
    softText: '#FE2C55',
    border: '#FBCFE8'
  }
};

export function normalizeMarketplaceKey(nameOrUrl: string): MarketplaceBrandKey {
  const low = String(nameOrUrl || '').toLowerCase();
  if (low.includes('tiktok') || low.includes('shop-id.tokopedia')) return 'tiktok_shop';
  if (low.includes('tokopedia')) return 'tokopedia';
  if (low.includes('lazada')) return 'lazada';
  if (low.includes('blibli')) return 'blibli';
  return 'shopee';
}

export function getMarketplaceBrand(nameOrUrl: string): MarketplaceBrandToken {
  return MARKETPLACE_BRANDS[normalizeMarketplaceKey(nameOrUrl)];
}
