'use client';

import type { EntityComparisonVsData } from '@/lib/market-analytics';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';

interface EntityComparisonVsPanelProps {
  data: EntityComparisonVsData;
}

export function EntityComparisonVsPanel({ data }: EntityComparisonVsPanelProps) {
  const { entityA, entityB, revenueWinner, rows, mode } = data;
  const revLabel = mode === 'store' ? 'Estimasi Omzet 30 Hari' : 'Estimasi Ukuran Pasar (30 Hari)';

  return (
    <section
      aria-label={mode === 'store' ? 'Perbandingan Head-to-Head 2 Toko' : 'Perbandingan Head-to-Head 2 Kata Kunci'}
      className="ledger-card p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#161615]">
            {mode === 'store' ? 'Duel Head-to-Head 2 Toko (VS)' : 'Duel Head-to-Head 2 Kata Kunci (VS)'}
          </h2>
          <p className="text-xs text-[#52524C]">
            Perbandingan metrik adil baris per baris untuk menilai siapa lebih unggul secara performa nyata.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#F7F7F5] border border-[#E7E6E1] text-[11px] font-semibold text-[#52524C] self-start sm:self-auto">
          7 Indikator Adil
        </span>
      </div>

      {/* Duel Cards Top */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center">
        <div
          className={`rounded-[16px] border p-4 flex items-center justify-between gap-3 transition-colors ${
            revenueWinner === 'A'
              ? 'bg-[#FFF8F5] border-[#D44318]/40'
              : 'bg-[#F9F9F7] border-[#E7E6E1]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <ProductThumbnail
              storedImageUrl={entityA.storedImageUrl}
              imageUrl={entityA.imageUrl}
              title={entityA.name}
              marketplace={entityA.marketplace}
              size="md"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <MarketplaceBadge marketplace={entityA.marketplace} />
                {revenueWinner === 'A' && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FFF1EE] text-[#B8320D] border border-[#F6CBBF] text-[10px] font-semibold">
                    Omzet Lebih Tinggi
                  </span>
                )}
              </div>
              <div className="text-sm font-bold text-[#161615] truncate">{entityA.name}</div>
              {entityA.subtitle && <div className="text-[11px] text-[#52524C] truncate">{entityA.subtitle}</div>}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#52524C]">{revLabel}</div>
            <div className="text-xl font-medium display-num text-[#161615]">{entityA.revenueLabel}</div>
          </div>
        </div>

        <div className="flex items-center justify-center">
          <span className="w-10 h-10 rounded-full bg-[#161615] text-white text-xs font-bold inline-flex items-center justify-center shadow-sm">
            VS
          </span>
        </div>

        <div
          className={`rounded-[16px] border p-4 flex items-center justify-between gap-3 transition-colors ${
            revenueWinner === 'B'
              ? 'bg-[#FFF8F5] border-[#D44318]/40'
              : 'bg-[#F9F9F7] border-[#E7E6E1]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <ProductThumbnail
              storedImageUrl={entityB.storedImageUrl}
              imageUrl={entityB.imageUrl}
              title={entityB.name}
              marketplace={entityB.marketplace}
              size="md"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <MarketplaceBadge marketplace={entityB.marketplace} />
                {revenueWinner === 'B' && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FFF1EE] text-[#B8320D] border border-[#F6CBBF] text-[10px] font-semibold">
                    Omzet Lebih Tinggi
                  </span>
                )}
              </div>
              <div className="text-sm font-bold text-[#161615] truncate">{entityB.name}</div>
              {entityB.subtitle && <div className="text-[11px] text-[#52524C] truncate">{entityB.subtitle}</div>}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#52524C]">{revLabel}</div>
            <div className="text-xl font-medium display-num text-[#161615]">{entityB.revenueLabel}</div>
          </div>
        </div>
      </div>

      {/* Fair Row-by-Row Matrix Table */}
      <div className="overflow-x-auto rounded-[16px] border border-[#E7E6E1] bg-white">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-[#F7F7F5] text-[#52524C] border-b border-[#E7E6E1]">
            <tr>
              <th className="py-3 px-4 font-semibold w-[36%]">Indikator Perbandingan</th>
              <th className="py-3 px-3 font-semibold text-right w-[28%]">{entityA.name}</th>
              <th className="py-3 px-2 font-semibold text-center w-[8%]">VS</th>
              <th className="py-3 px-3 font-semibold text-left w-[28%]">{entityB.name}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E7E6E1]">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-[#FAFAF8]">
                <td className="py-3 px-4 align-top">
                  <div className="font-semibold text-[#161615]">{row.label}</div>
                  <div className="text-[11px] text-[#52524C] mt-0.5">{row.description}</div>
                </td>
                <td
                  className={`py-3 px-3 text-right align-middle tabular-nums ${
                    row.winner === 'A'
                      ? 'bg-[#FFF8F5] text-[#B8320D] font-bold'
                      : 'text-[#161615] font-medium'
                  }`}
                >
                  {row.valueA}
                </td>
                <td className="py-3 px-2 text-center align-middle text-[10px] font-semibold uppercase text-[#787871]">
                  vs
                </td>
                <td
                  className={`py-3 px-3 text-left align-middle tabular-nums ${
                    row.winner === 'B'
                      ? 'bg-[#FFF8F5] text-[#B8320D] font-bold'
                      : 'text-[#161615] font-medium'
                  }`}
                >
                  {row.valueB}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
