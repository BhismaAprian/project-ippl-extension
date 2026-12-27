'use client';

import { useEffect, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { MARKETPLACE_BRANDS, MARKETPLACE_BRAND_ORDER } from '@/lib/marketplace-brand';

const STAGES = [
  'Tahap 1/3: Menyusun kueri produk...',
  'Tahap 2/3: Memindai Shopee, Tokopedia, Lazada & Blibli via Exa Deep Search...',
  'Tahap 3/3: Menghitung perbandingan harga & peluang...'
];

/**
 * Indikator progres pencarian paralel 4 marketplace (Shopee, Tokopedia, Lazada, Blibli)
 * saat Exa Deep Search sedang berjalan.
 * @param props.active - Bernilai `true` selama permintaan pencarian sedang diproses.
 * @param props.query - Kata kunci produk yang sedang dipindai (opsional).
 * @returns Kartu progres bertahap 3 fase atau `null` bila tidak aktif.
 */
export function MarketplaceSearchProgress({
  active,
  query
}: {
  active: boolean;
  query?: string;
}) {
  const [stageIdx, setStageIdx] = useState(0);

  useEffect(() => {
    if (!active) {
      setStageIdx(0);
      return;
    }
    setStageIdx(0);
    const t1 = window.setTimeout(() => setStageIdx(1), 650);
    const t2 = window.setTimeout(() => setStageIdx(2), 2600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [active, query]);

  if (!active) return null;

  const pct = stageIdx === 0 ? 28 : stageIdx === 1 ? 68 : 92;

  return (
    <div
      role="status"
      aria-live="polite"
      className="ledger-subcard p-4 space-y-3 border border-[#E6E6E0]"
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#1A1918]">
          <Loader2 className="w-4 h-4 text-[#D44318] animate-spin shrink-0" aria-hidden="true" />
          <span>{STAGES[stageIdx]}</span>
        </div>
        {query && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-[#E6E6E0] text-[11px] font-medium text-[#52524C] max-w-[260px] truncate">
            <Search className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{query}</span>
          </span>
        )}
      </div>

      <div className="h-2 w-full rounded-full overflow-hidden hatch-neutral border border-[#E6E6E0]/70">
        <div
          className="h-full hatch-vermilion rounded-full transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {MARKETPLACE_BRAND_ORDER.map((key) => {
          const brand = MARKETPLACE_BRANDS[key];
          return (
            <div
              key={key}
              className="rounded-[12px] bg-white border p-3 space-y-2 animate-pulse"
              style={{ borderColor: brand.border }}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-[6px] text-[10px] font-semibold"
                  style={{ backgroundColor: brand.softBg, color: brand.softText }}
                >
                  {brand.label}
                </span>
                <span className="w-8 h-3 rounded bg-[#EFEFEA]" />
              </div>
              <div className="h-4 w-20 rounded bg-[#EFEFEA]" />
              <div className="h-3 w-24 rounded bg-[#F4F4F2]" />
            </div>
          );
        })}
      </div>
    </div>
  );
}
