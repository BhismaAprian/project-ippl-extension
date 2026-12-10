import React from 'react';
import { MARKETPLACE_BRANDS, normalizeMarketplaceKey } from '@/lib/marketplace-brand';

export function MarketplaceBadge({
  marketplace,
  variant = 'solid'
}: {
  marketplace: string;
  variant?: 'solid' | 'soft';
}) {
  const key = normalizeMarketplaceKey(marketplace);
  const brand = MARKETPLACE_BRANDS[key];

  return (
    <span
      className="inline-flex items-center px-2.5 py-0.5 rounded-[8px] text-[11px] font-semibold tracking-wide border"
      style={
        variant === 'soft'
          ? {
              backgroundColor: brand.softBg,
              color: brand.softText,
              borderColor: brand.border
            }
          : {
              backgroundColor: brand.solidBg,
              color: brand.solidText,
              borderColor: brand.solidBg
            }
      }
    >
      {brand.label}
    </span>
  );
}
