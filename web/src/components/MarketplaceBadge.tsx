import React from 'react';

const MARKETPLACE_STYLES: Record<string, { label: string; bg: string; text: string }> = {
  shopee: { label: 'Shopee', bg: 'bg-[#EE4D2D]', text: 'text-white' },
  tokopedia: { label: 'Tokopedia', bg: 'bg-[#00AA5B]', text: 'text-white' },
  lazada: { label: 'Lazada', bg: 'bg-[#0F146D]', text: 'text-white' },
  blibli: { label: 'Blibli', bg: 'bg-[#0086CA]', text: 'text-white' }
};

export function MarketplaceBadge({ marketplace }: { marketplace: string }) {
  const key = (marketplace || 'tokopedia').toLowerCase();
  const cfg = MARKETPLACE_STYLES[key] || {
    label: marketplace || 'Marketplace',
    bg: 'bg-slate-700',
    text: 'text-white'
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md border-2 border-black text-xs font-heading font-bold uppercase tracking-wide ${cfg.bg} ${cfg.text}`}
    >
      {cfg.label}
    </span>
  );
}
