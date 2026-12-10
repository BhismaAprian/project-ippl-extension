'use client';

import { useEffect, useMemo, useState } from 'react';
import { History, Store, TrendingUp } from 'lucide-react';
import type { KeywordHistorySnapshot, ShopHistorySnapshot } from '@/lib/extension-bridge';
import { formatRp, formatShortRp } from '@/lib/market-analytics';
import {
  MARKETPLACE_BRANDS,
  MARKETPLACE_BRAND_ORDER,
  normalizeMarketplaceKey
} from '@/lib/marketplace-brand';
import { HistoricalTrendDiffPanel } from '@/components/HistoricalTrendDiffPanel';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { useWorkspace } from '@/components/WorkspaceContext';

export default function TrenHistorisPage() {
  const {
    sessions,
    shops,
    keywordHistory,
    shopHistory,
    captureKeywordSnapshot,
    captureShopSnapshot
  } = useWorkspace();

  const [mode, setMode] = useState<'keyword' | 'shop'>('keyword');
  const [mktFilter, setMktFilter] = useState<string>('all');
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [snapPage, setSnapPage] = useState(1);

  const entityOptions = useMemo(() => {
    if (mode === 'keyword') {
      const seen = new Set<string>();
      const list: Array<{ key: string; label: string; marketplace: string; count: number }> = [];
      for (const s of sessions) {
        const snaps =
          keywordHistory[s.id] ||
          keywordHistory[`${s.marketplace}::${s.keyword.toLowerCase()}`] ||
          [];
        seen.add(s.id);
        list.push({
          key: s.id,
          label: s.keyword,
          marketplace: s.marketplace || 'shopee',
          count: snaps.length
        });
      }
      for (const [k, snaps] of Object.entries(keywordHistory)) {
        if (seen.has(k) || !snaps?.length) continue;
        list.push({
          key: k,
          label: snaps[0]?.keyword || k,
          marketplace: snaps[0]?.marketplace || 'shopee',
          count: snaps.length
        });
      }
      return list.filter(
        (item) => mktFilter === 'all' || normalizeMarketplaceKey(item.marketplace) === mktFilter
      );
    }

    const seen = new Set<string>();
    const list: Array<{ key: string; label: string; marketplace: string; count: number }> = [];
    for (const sh of shops) {
      const snaps = shopHistory[sh.id] || [];
      seen.add(sh.id);
      list.push({
        key: sh.id,
        label: sh.shopName || sh.shopSlug,
        marketplace: sh.marketplace || 'shopee',
        count: snaps.length
      });
    }
    for (const [k, snaps] of Object.entries(shopHistory)) {
      if (seen.has(k) || !snaps?.length) continue;
      list.push({
        key: k,
        label: snaps[0]?.shopName || snaps[0]?.shopSlug || k,
        marketplace: snaps[0]?.marketplace || 'shopee',
        count: snaps.length
      });
    }
    return list.filter(
      (item) => mktFilter === 'all' || normalizeMarketplaceKey(item.marketplace) === mktFilter
    );
  }, [mode, mktFilter, sessions, shops, keywordHistory, shopHistory]);

  useEffect(() => {
    if (entityOptions.length === 0) {
      setSelectedKey('');
      return;
    }
    if (!entityOptions.some((o) => o.key === selectedKey)) {
      setSelectedKey(entityOptions[0].key);
    }
    setSnapPage(1);
  }, [entityOptions, selectedKey]);

  const activeEntity = useMemo(
    () => entityOptions.find((o) => o.key === selectedKey) || entityOptions[0] || null,
    [entityOptions, selectedKey]
  );

  const activeSnapshots = useMemo<Array<KeywordHistorySnapshot | ShopHistorySnapshot>>(() => {
    if (!activeEntity) return [];
    if (mode === 'keyword') {
      const matchedSess = sessions.find((s) => s.id === activeEntity.key);
      return (
        keywordHistory[activeEntity.key] ||
        (matchedSess
          ? keywordHistory[`${matchedSess.marketplace}::${matchedSess.keyword.toLowerCase()}`]
          : undefined) ||
        []
      );
    }
    return shopHistory[activeEntity.key] || [];
  }, [activeEntity, mode, sessions, keywordHistory, shopHistory]);

  const { pageItems: pagedSnaps, safePage: safeSnapPage } = useMemo(
    () => paginateItems<KeywordHistorySnapshot | ShopHistorySnapshot>(activeSnapshots, snapPage, 10),
    [activeSnapshots, snapPage]
  );

  const matchedSession = useMemo(
    () => (mode === 'keyword' && activeEntity ? sessions.find((s) => s.id === activeEntity.key) || null : null),
    [mode, activeEntity, sessions]
  );
  const matchedShop = useMemo(
    () => (mode === 'shop' && activeEntity ? shops.find((s) => s.id === activeEntity.key) || null : null),
    [mode, activeEntity, shops]
  );

  return (
    <div className="space-y-6">
      <section className="ledger-card p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-[28px] font-bold text-[#1A1918] tracking-tight flex items-center gap-2.5">
              <History className="w-6 h-6 text-[#D44318]" aria-hidden="true" />
              <span>Tren Historis &amp; Snapshot</span>
            </h1>
            <p className="text-sm text-[#52524C]">
              Pantau pergerakan harga median, omzet bulanan, dan rekaman snapshot dari waktu ke waktu tanpa menumpuk halaman utama.
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-full border border-[#E6E6E0] bg-[#F9F9F7] gap-1 self-start">
            <button
              type="button"
              onClick={() => setMode('keyword')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                mode === 'keyword' ? 'bg-[#1A1918] text-white' : 'text-[#52524C] hover:text-[#1A1918]'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kata Kunci ({sessions.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('shop')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                mode === 'shop' ? 'bg-[#1A1918] text-white' : 'text-[#52524C] hover:text-[#1A1918]'
              }`}
            >
              <Store className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Toko ({shops.length})</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-4 border-t border-[#E6E6E0]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMktFilter('all')}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                mktFilter === 'all'
                  ? 'bg-[#1A1918] text-white border-[#1A1918]'
                  : 'bg-white text-[#52524C] border-[#E6E6E0] hover:text-[#1A1918]'
              }`}
            >
              Semua Marketplace
            </button>
            {MARKETPLACE_BRAND_ORDER.map((k) => {
              const brand = MARKETPLACE_BRANDS[k];
              const active = mktFilter === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMktFilter(k)}
                  className="px-3 py-1 rounded-full text-xs font-semibold border transition-colors"
                  style={
                    active
                      ? { backgroundColor: brand.solidBg, color: brand.solidText, borderColor: brand.solidBg }
                      : { backgroundColor: brand.softBg, color: brand.softText, borderColor: brand.border }
                  }
                >
                  {brand.label}
                </button>
              );
            })}
          </div>

          {entityOptions.length > 0 && (
            <div className="min-w-[260px]">
              <select
                aria-label="Pilih entitas tren historis"
                value={activeEntity?.key || ''}
                onChange={(e) => setSelectedKey(e.target.value)}
                className="field-input text-xs font-semibold"
              >
                {entityOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label} ({opt.marketplace.toUpperCase()} · {opt.count} snapshot)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      {!activeEntity ? (
        <section className="ledger-card p-8 text-center space-y-2">
          <History className="w-8 h-8 mx-auto text-[#52524C]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#1A1918]">Belum ada rekaman tren untuk filter ini</p>
          <p className="text-xs text-[#52524C]">
            Kumpulkan data di Riset Pasar atau Riset Toko lalu simpan snapshot agar grafik perbandingan waktu muncul di sini.
          </p>
        </section>
      ) : (
        <>
          <HistoricalTrendDiffPanel
            mode={mode}
            title={`${activeEntity.label} (${activeEntity.marketplace.toUpperCase()})`}
            snapshots={activeSnapshots}
            onCaptureSnapshot={
              matchedSession
                ? () => captureKeywordSnapshot(matchedSession, { forceSnapshot: true })
                : matchedShop
                  ? () => captureShopSnapshot(matchedShop, { forceSnapshot: true })
                  : undefined
            }
          />

          <section className="ledger-card p-6 space-y-4">
            <h2 className="text-base font-bold text-[#1A1918]">
              Arsip Rekaman Snapshot ({activeSnapshots.length})
            </h2>
            {pagedSnaps.length === 0 ? (
              <p className="ledger-subcard p-4 text-xs text-[#52524C]">
                Belum ada titik snapshot tersimpan untuk entitas ini. Klik &quot;Rekam Snapshot Sekarang&quot; di panel atas untuk mulai mencatat perubahan.
              </p>
            ) : (
              <div className="overflow-x-auto border border-[#E6E6E0] rounded-[12px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F9F9F7] border-b border-[#E6E6E0] text-[#52524C]">
                      <th className="p-3 font-semibold">Waktu Rekam</th>
                      <th className="p-3 font-semibold">Marketplace</th>
                      <th className="p-3 font-semibold text-right">Produk Aktif</th>
                      <th className="p-3 font-semibold text-right">Harga Rata-rata / Median</th>
                      <th className="p-3 font-semibold text-right">Est. Terjual / Bln</th>
                      <th className="p-3 font-semibold text-right">Est. Omzet / Bln</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E6E0]">
                    {pagedSnaps.map((snap) => (
                      <tr key={snap.snapshotId} className="bg-white hover:bg-[#F9F9F7]">
                        <td className="p-3 font-medium text-[#1A1918] whitespace-nowrap">
                          {new Date(snap.capturedAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </td>
                        <td className="p-3">
                          <MarketplaceBadge marketplace={snap.marketplace} />
                        </td>
                        <td className="p-3 text-right tabular-nums text-[#1A1918]">
                          {'totalProducts' in snap ? snap.totalProducts : snap.totalActiveProducts}
                        </td>
                        <td className="p-3 text-right tabular-nums text-[#1A1918]">
                          {formatRp('medianPrice' in snap && snap.medianPrice ? snap.medianPrice : snap.avgPrice)}
                        </td>
                        <td className="p-3 text-right tabular-nums text-[#52524C]">
                          {snap.estMonthlySold.toLocaleString('id-ID')}
                        </td>
                        <td className="p-3 text-right font-semibold text-[#D44318] tabular-nums">
                          ~{formatShortRp(snap.estMonthlyRevenueIdr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <LedgerPagination
              totalItems={activeSnapshots.length}
              currentPage={safeSnapPage}
              pageSize={10}
              onPageChange={setSnapPage}
              itemLabel="snapshot"
            />
          </section>
        </>
      )}
    </div>
  );
}
