'use client';

import { ExternalLink, Plus } from 'lucide-react';
import { formatRp } from '@/lib/market-analytics';
import { MARKETPLACE_BRANDS, normalizeMarketplaceKey } from '@/lib/marketplace-brand';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { useWorkspace } from '@/components/WorkspaceContext';

export interface FourMarketSummaryRow {
  key?: string;
  marketplace: string;
  count: number;
  minPrice: number | null;
  medianPrice?: number | null;
  topUrl: string | null;
  topTitle?: string | null;
  topImageUrl?: string | null;
  shopName?: string | null;
  diffFromRefIdr?: number | null;
  diffFromRefPct?: number | null;
}

export function FourMarketResultsGrid({
  summary,
  referencePrice,
  searchQuery
}: {
  summary: FourMarketSummaryRow[];
  referencePrice?: number | null;
  searchQuery?: string;
}) {
  const { openProjectPickerModal } = useWorkspace();

  if (!summary || summary.length === 0) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {summary.map((row) => {
        const brandKey = normalizeMarketplaceKey(row.key || row.marketplace);
        const brand = MARKETPLACE_BRANDS[brandKey];
        const ref = referencePrice && referencePrice > 0 ? referencePrice : null;
        const diffIdr =
          typeof row.diffFromRefIdr === 'number'
            ? row.diffFromRefIdr
            : ref && row.minPrice
              ? row.minPrice - ref
              : null;
        const diffPct =
          typeof row.diffFromRefPct === 'number'
            ? row.diffFromRefPct
            : ref && row.minPrice
              ? Math.round(((row.minPrice - ref) / ref) * 100)
              : null;

        return (
          <div
            key={brand.key}
            className="rounded-[14px] bg-white border p-4 flex flex-col justify-between gap-3"
            style={{
              borderColor: brand.border,
              borderTopWidth: '3px',
              borderTopColor: brand.solidBg
            }}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <MarketplaceBadge marketplace={brand.key} />
                <span className="text-[11px] font-medium text-[#52524C] tabular-nums">
                  {row.count} penawaran
                </span>
              </div>

              <div>
                <div className="text-[11px] text-[#52524C]">Harga Terendah Ditemukan</div>
                <div className="text-lg font-bold text-[#1A1918] tabular-nums mt-0.5">
                  {row.minPrice ? formatRp(row.minPrice) : 'Cek listing langsung'}
                </div>
                {typeof diffIdr === 'number' && typeof diffPct === 'number' && (
                  <p
                    className={`text-[11px] font-semibold tabular-nums mt-0.5 ${
                      diffIdr < 0
                        ? 'text-[#166534]'
                        : diffIdr > 0
                          ? 'text-[#B91C1C]'
                          : 'text-[#52524C]'
                    }`}
                  >
                    {diffIdr < 0
                      ? `Hemat ${formatRp(Math.abs(diffIdr))} (${diffPct}%)`
                      : diffIdr > 0
                        ? `+${formatRp(diffIdr)} (+${diffPct}%)`
                        : 'Sama dengan acuan'}
                  </p>
                )}
              </div>

              {row.topTitle && (
                <div className="flex items-start gap-2.5 pt-1">
                  <ProductThumbnail
                    imageUrl={row.topImageUrl}
                    title={row.topTitle}
                    marketplace={brand.key}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-[#52524C] line-clamp-2 leading-snug">
                      {row.topTitle}
                    </p>
                    {row.shopName && (
                      <p className="text-[11px] text-[#787871] truncate mt-0.5">Toko: {row.shopName}</p>
                    )}
                  </div>
                </div>
              )}
              {!row.topTitle && row.shopName && (
                <p className="text-[11px] text-[#787871] truncate">Toko: {row.shopName}</p>
              )}
            </div>

            <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[#E6E6E0]">
              {row.topUrl ? (
                <a
                  href={row.topUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold hover:underline"
                  style={{ color: brand.softText }}
                >
                  <span>Buka</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              ) : (
                <span className="text-[11px] text-[#787871]">Belum ada tautan</span>
              )}

              {row.topUrl && (
                <button
                  type="button"
                  onClick={() =>
                    openProjectPickerModal({
                      product: {
                        url: row.topUrl as string,
                        title: row.topTitle || `${searchQuery || 'Produk'} (${brand.label})`,
                        price: row.minPrice || 0,
                        marketplace: brand.key,
                        imageUrl: row.topImageUrl || null,
                        shopName: row.shopName || null,
                        sourceKeyword: searchQuery || ''
                      }
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#E6E6E0] bg-[#F9F9F7] hover:border-[#1A1918] text-[11px] font-semibold text-[#1A1918]"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span>Riset Produk</span>
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
