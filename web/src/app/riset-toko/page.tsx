'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Calculator,
  Check,
  ExternalLink,
  Globe,
  Plus,
  Search,
  Store
} from 'lucide-react';
import {
  analyzeStoreParetoAndHealth,
  buildStoreHeadToHeadComparison,
  computeShopPerformanceSummary,
  extractOutOfStockOpportunities,
  formatRp,
  formatShortRp,
  matchLocalCrossPlatformStores
} from '@/lib/market-analytics';
import type { StoreMirrorResponse } from '@/lib/extension-bridge';
import { buildShopCopilotContext } from '@/lib/copilot-context-builder';
import { MARKETPLACE_BRANDS, normalizeMarketplaceKey } from '@/lib/marketplace-brand';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { ReviewAuditStudio } from '@/components/ReviewAuditStudio';
import { MarketplaceSearchProgress } from '@/components/MarketplaceSearchProgress';
import { FourMarketResultsGrid, type FourMarketSummaryRow } from '@/components/FourMarketResultsGrid';
import { HistoricalTrendDiffPanel } from '@/components/HistoricalTrendDiffPanel';
import { EntityComparisonVsPanel } from '@/components/EntityComparisonVsPanel';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import { AnalyticsPillBarChart, SegmentedCapsuleMeter } from '@/components/BentoCharts';
import { useWorkspace } from '@/components/WorkspaceContext';

type ShopTabKey = 'overview' | 'catalog' | 'mirror' | 'reviews' | 'trends' | 'vs';

export default function RisetTokoPage() {
  const {
    shops,
    activeShopId,
    activeShop,
    setActiveShopId,
    shopHistory,
    reviewIntelligenceMap,
    captureShopSnapshot,
    updateShopComplaints,
    openRoasModal,
    openProjectPickerModal,
    openCopilotWithPrompt,
    setActivePageContext,
    subscription,
    openUpgradeModal
  } = useWorkspace();

  const [savedUrls, setSavedUrls] = useState<Record<string, boolean>>({});
  const [includeOutOfStock, setIncludeOutOfStock] = useState(false);
  const [catalogMode, setCatalogMode] = useState<'all' | 'oos'>('all');
  const [mirrorLoading, setMirrorLoading] = useState(false);
  const [mirrorError, setMirrorError] = useState<string | null>(null);
  const [mirrorResult, setMirrorResult] = useState<StoreMirrorResponse | null>(null);
  const [activeShopTab, setActiveShopTab] = useState<ShopTabKey>('overview');
  const [vsShopAId, setVsShopAId] = useState<string>('');
  const [vsShopBId, setVsShopBId] = useState<string>('');
  const [oosPage, setOosPage] = useState(1);
  const [prodPage, setProdPage] = useState(1);
  const [prodPageSize, setProdPageSize] = useState(10);
  const [oosArbState, setOosArbState] = useState<
    Record<
      string,
      {
        loading?: boolean;
        text?: string;
        error?: string;
        summary?: FourMarketSummaryRow[];
        refPrice?: number;
        query?: string;
      }
    >
  >({});

  const summary = useMemo(
    () => (activeShop ? computeShopPerformanceSummary(activeShop) : null),
    [activeShop]
  );

  const paretoHealth = useMemo(
    () => (activeShop ? analyzeStoreParetoAndHealth(activeShop) : null),
    [activeShop]
  );

  const oosOpportunities = useMemo(
    () => (activeShop ? extractOutOfStockOpportunities(activeShop, 30) : []),
    [activeShop]
  );

  const localMirrorMatches = useMemo(
    () => (activeShop ? matchLocalCrossPlatformStores(activeShop, shops) : []),
    [activeShop, shops]
  );

  const oosTotalCount = useMemo(
    () => (activeShop?.topProducts || []).filter((p) => Boolean(p.isOutOfStock)).length,
    [activeShop]
  );

  const displayedTopProducts = useMemo(() => {
    if (!activeShop) return [];
    const list = activeShop.topProducts || [];
    if (includeOutOfStock) return list;
    const activeOnly = list.filter((p) => !p.isOutOfStock);
    return activeOnly.length > 0 ? activeOnly : list;
  }, [activeShop, includeOutOfStock]);

  useEffect(() => {
    setMirrorResult(null);
    setMirrorError(null);
    setOosArbState({});
    setOosPage(1);
    setProdPage(1);
  }, [activeShop?.id, includeOutOfStock]);

  const resolvedVsShopA = useMemo(
    () => shops.find((s) => s.id === vsShopAId) || activeShop || shops[0] || null,
    [shops, vsShopAId, activeShop]
  );

  const resolvedVsShopB = useMemo(() => {
    const picked = shops.find((s) => s.id === vsShopBId);
    if (picked && picked.id !== resolvedVsShopA?.id) return picked;
    return shops.find((s) => s.id !== resolvedVsShopA?.id) || null;
  }, [shops, vsShopBId, resolvedVsShopA?.id]);

  const activeShopReviewCount = useMemo(() => {
    if (!activeShop) return 0;
    const k = `shop:${String(activeShop.marketplace || 'shopee').toLowerCase()}:${String(activeShop.id || activeShop.shopSlug).toLowerCase()}`;
    const rec = reviewIntelligenceMap[k];
    return Math.max(
      rec?.totalReviewsCaptured || rec?.reviews?.length || 0,
      activeShop.lowStarComplaints?.length || 0
    );
  }, [activeShop, reviewIntelligenceMap]);

  const storeVsData = useMemo(() => {
    if (!resolvedVsShopA || !resolvedVsShopB) return null;
    const revCounts: Record<string, number> = {};
    for (const s of [resolvedVsShopA, resolvedVsShopB]) {
      const k = `shop:${String(s.marketplace || 'shopee').toLowerCase()}:${String(s.id || s.shopSlug).toLowerCase()}`;
      const rec = reviewIntelligenceMap[k];
      if (rec) revCounts[s.id] = rec.totalReviewsCaptured || rec.reviews?.length || 0;
    }
    return buildStoreHeadToHeadComparison(resolvedVsShopA, resolvedVsShopB, revCounts);
  }, [resolvedVsShopA, resolvedVsShopB, reviewIntelligenceMap]);

  const { pageItems: pagedOos, safePage: safeOosPage } = useMemo(
    () => paginateItems(oosOpportunities, oosPage, 10),
    [oosOpportunities, oosPage]
  );

  const { pageItems: pagedTopProducts, safePage: safeProdPage } = useMemo(
    () => paginateItems(displayedTopProducts, prodPage, prodPageSize),
    [displayedTopProducts, prodPage, prodPageSize]
  );

  const priceDistBars = useMemo(
    () =>
      (activeShop?.priceDistribution || []).map((band) => ({
        key: band.label,
        label: band.label,
        value: band.revenue30d,
        formatted: formatShortRp(band.revenue30d)
      })),
    [activeShop?.priceDistribution]
  );

  useEffect(() => {
    if (!activeShop || !summary) return;
    setActivePageContext(
      buildShopCopilotContext({
        shop: activeShop,
        summary,
        paretoHealth,
        oosOpportunities,
        mirrorPlatforms: mirrorResult?.platforms || localMirrorMatches,
        mirrorResult
      })
    );
  }, [
    activeShop,
    summary,
    paretoHealth,
    oosOpportunities,
    localMirrorMatches,
    mirrorResult,
    setActivePageContext
  ]);

  async function handleRunStoreMirror() {
    if (!activeShop || !summary) return;
    setMirrorLoading(true);
    setMirrorError(null);
    try {
      const resp = await fetch('/api/ai/store-mirror', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopName: activeShop.shopName,
          shopSlug: activeShop.shopSlug,
          sourceMarketplace: activeShop.marketplace,
          shopAvgPrice: summary.avgPrice,
          topProducts: activeShop.topProducts.slice(0, 10),
          localMatches: localMirrorMatches
        })
      });
      const json = (await resp.json()) as StoreMirrorResponse & { error?: string };
      if (!resp.ok || !json.ok) {
        setMirrorError(json.error || 'Gagal memindai cermin toko lintas marketplace.');
      } else {
        setMirrorResult(json);
      }
    } catch (err) {
      setMirrorError(err instanceof Error ? err.message : 'Koneksi gagal ke server.');
    } finally {
      setMirrorLoading(false);
    }
  }

  async function handleCheckOosArbitrage(opp: (typeof oosOpportunities)[number]) {
    setOosArbState((prev) => ({ ...prev, [opp.id]: { loading: true } }));
    try {
      const resp = await fetch('/api/ai/arbitrage-finder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: opp.title,
          mode: 'seller',
          referencePrice: opp.price,
          marketplace: opp.marketplace
        })
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        arbitrage?: { lowestPrice?: number; highestPrice?: number; spreadPct?: number };
        marketplaceSummary?: FourMarketSummaryRow[];
        summaryNote?: string;
      };
      if (!resp.ok || !json.ok) {
        setOosArbState((prev) => ({
          ...prev,
          [opp.id]: { loading: false, error: json.error || 'Gagal cek harga.' }
        }));
      } else {
        const low = json.arbitrage?.lowestPrice ? formatRp(json.arbitrage.lowestPrice) : '-';
        const spread = json.arbitrage?.spreadPct ?? 0;
        setOosArbState((prev) => ({
          ...prev,
          [opp.id]: {
            loading: false,
            text: `Harga termurah lintas 4 marketplace: ${low} (Spread ${spread}%). ${json.summaryNote || ''}`,
            summary: Array.isArray(json.marketplaceSummary) ? json.marketplaceSummary : [],
            refPrice: opp.price,
            query: opp.title
          }
        }));
      }
    } catch (err) {
      setOosArbState((prev) => ({
        ...prev,
        [opp.id]: {
          loading: false,
          error: err instanceof Error ? err.message : 'Koneksi gagal.'
        }
      }));
    }
  }

  return (
    <div className="space-y-5">
      {/* Compact Top Command Header + Inline 4-Metric Strip */}
      <section className="ledger-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-[26px] sm:text-[30px] font-medium text-[#161615] tracking-[-0.03em]">
                {activeShop ? activeShop.shopName : 'Riset Toko Kompetitor'}
              </h1>
              {activeShop && <MarketplaceBadge marketplace={activeShop.marketplace} />}
              {activeShop?.badge && (
                <span className="px-2.5 py-0.5 rounded-[8px] bg-[#F7F7F5] border border-[#E7E6E1] text-[11px] font-semibold text-[#52524C]">
                  {activeShop.badge}
                </span>
              )}
              {activeShop?.location && (
                <span className="text-xs text-[#52524C]">· {activeShop.location}</span>
              )}
            </div>
            <p className="text-xs text-[#52524C]">
              Analisis omzet toko, ketergantungan Pareto, produk habis stok, dan celah ekspansi 4 marketplace dalam satu tampilan ringkas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {shops.length > 0 && (
              <select
                id="select-shop-main"
                aria-label="Pilih Snapshot Toko"
                value={activeShop?.id || ''}
                onChange={(e) => setActiveShopId(e.target.value)}
                className="field-input min-h-[40px] py-1.5 text-xs font-semibold w-auto max-w-[260px]"
              >
                {shops.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.shopName} ({sh.marketplace.toUpperCase()} · {sh.totalActiveProducts} SKU)
                  </option>
                ))}
              </select>
            )}
            {activeShop?.shopUrl && (
              <a
                href={activeShop.shopUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary text-xs min-h-[40px]"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Toko Asli</span>
              </a>
            )}
            <button
              type="button"
              disabled={!activeShop}
              onClick={() =>
                openCopilotWithPrompt(
                  `Bedah strategi toko "${activeShop?.shopName || ''}" dan sebutkan 3 celah produk yang bisa saya masuki untuk bersaing sehat.`
                )
              }
              className="btn-primary text-xs min-h-[40px]"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Analisis Celah (AI)</span>
            </button>
          </div>
        </div>

        {activeShop && summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-[#E7E6E1]">
            <div className="ledger-subcard px-4 py-3">
              <div className="text-[11px] font-medium text-[#52524C]">Estimasi Omzet / Bln</div>
              <div className="text-xl font-normal text-[#161615] tabular-nums mt-0.5">
                ~{formatShortRp(activeShop.estMonthlyRevenueIdr)}
              </div>
              <div className="text-[11px] text-[#787871] tabular-nums">
                ~{activeShop.estMonthlySold.toLocaleString('id-ID')} terjual/bln
              </div>
            </div>

            <div className="ledger-subcard px-4 py-3">
              <div className="text-[11px] font-medium text-[#52524C]">Produk &amp; Rating</div>
              <div className="text-xl font-normal text-[#161615] tabular-nums mt-0.5">
                {activeShop.totalActiveProducts} SKU
              </div>
              <div className="text-[11px] text-[#787871] tabular-nums">
                Rating {activeShop.rating ? `${activeShop.rating}/5` : '-'}
                {activeShop.reportedTotalReviews
                  ? ` (${activeShop.reportedTotalReviews.toLocaleString('id-ID')} penilaian)`
                  : ''} · Habis {oosTotalCount}
              </div>
            </div>

            <div className="ledger-subcard px-4 py-3">
              <div className="text-[11px] font-medium text-[#52524C]">Rata-rata Omzet / SKU</div>
              <div className="text-xl font-normal text-[#E8531D] tabular-nums mt-0.5">
                ~{formatShortRp(summary.avgMonthlyRevenuePerProduct)}
              </div>
              <div className="text-[11px] text-[#787871] tabular-nums">
                Harga rata-rata {formatRp(summary.avgPrice)}
              </div>
            </div>

            <div className="ledger-subcard px-4 py-3">
              <div className="text-[11px] font-medium text-[#52524C]">Pita Harga &amp; Kategori</div>
              <div className="text-base font-semibold text-[#161615] truncate mt-0.5">
                {summary.dominantPriceBand}
              </div>
              <div className="text-[11px] text-[#787871] truncate">{summary.dominantCategory}</div>
            </div>
          </div>
        )}
      </section>

      {activeShop && summary ? (
        <>
          {/* 5 Focused Zero-Scroll Pill Tabs */}
          <div
            role="tablist"
            aria-label="Bagian Riset Toko"
            className="inline-flex flex-wrap items-center gap-1 p-1.5 rounded-full bg-white border border-[#E7E6E1]"
          >
            {(
              [
                { id: 'overview', label: 'Ringkasan & Grafik' },
                {
                  id: 'catalog',
                  label: `Katalog & Stok Habis (${displayedTopProducts.length})`
                },
                { id: 'mirror', label: 'Cermin 4 Marketplace' },
                { id: 'reviews', label: `Ulasan Toko (${activeShopReviewCount})` },
                { id: 'trends', label: `Tren Historis (${(shopHistory[activeShop.id] || []).length})` },
                { id: 'vs', label: 'Bandingkan 2 Toko (VS)' }
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeShopTab === tab.id}
                onClick={() => setActiveShopTab(tab.id)}
                className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  activeShopTab === tab.id
                    ? 'bg-[#161615] text-white'
                    : 'text-[#52524C] hover:text-[#161615]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeShopTab === 'overview' && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left 8 Cols: Price Distribution Pill Chart + Category Share */}
              <div className="lg:col-span-8 space-y-5">
                <AnalyticsPillBarChart
                  title="Konsentrasi Omzet per Pita Harga"
                  subtitle="Menunjukkan rentang harga yang paling banyak menyumbang pendapatan toko"
                  highlightValue={summary.dominantPriceBand}
                  highlightCaption={`Kategori terkuat: ${summary.dominantCategory} dengan rata-rata harga ${formatRp(summary.avgPrice)}`}
                  bars={priceDistBars}
                  emptyMessage="Belum ada sebaran pita harga pada snapshot toko ini."
                />

                <div className="ledger-card p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#161615]">
                      Komposisi Kategori Produk
                    </h2>
                    <span className="text-xs text-[#52524C] tabular-nums">
                      {activeShop.categoryDistribution.length} klaster
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeShop.categoryDistribution.slice(0, 6).map((cat) => (
                      <div key={cat.category} className="ledger-subcard p-3.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2 font-semibold text-[#161615]">
                          <span className="truncate">{cat.category}</span>
                          <span className="text-[#52524C] tabular-nums shrink-0">
                            {cat.count} SKU
                          </span>
                        </div>
                        <SegmentedCapsuleMeter
                          percent={cat.sharePct}
                          segments={12}
                          tone="vermilion"
                          rightLabel={`${cat.sharePct}%`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right 4 Cols: Carbon Pareto Health Card */}
              <div className="lg:col-span-4 space-y-4">
                {paretoHealth && (
                  <div className="carbon-focus-card p-5 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-white">
                          Audit Pareto 80/20
                        </h2>
                        <p className="text-xs text-white/70 mt-0.5">
                          Ketergantungan pada 3 produk terlaris &amp; stok habis
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-[8px] text-[10px] font-semibold shrink-0 ${
                          paretoHealth.paretoFlag === 'HIGH_DEPENDENCY'
                            ? 'bg-[#E8531D] text-white'
                            : 'bg-white/15 text-white'
                        }`}
                      >
                        {paretoHealth.paretoFlag === 'HIGH_DEPENDENCY' ? 'TERPUSAT' : 'SEIMBANG'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-[14px] bg-white/[0.07] p-3">
                        <div className="text-[11px] text-white/65">Health Score</div>
                        <div className="text-2xl font-normal text-white tabular-nums mt-0.5">
                          {paretoHealth.healthScore}/100
                        </div>
                      </div>
                      <div className="rounded-[14px] bg-white/[0.07] p-3">
                        <div className="text-[11px] text-white/65">Porsi Top-3 SKU</div>
                        <div className="text-2xl font-normal text-[#F26B3A] tabular-nums mt-0.5">
                          {paretoHealth.paretoTop3Pct}%
                        </div>
                      </div>
                    </div>

                    <div className="text-xs text-white/75 flex items-center justify-between tabular-nums pt-1 border-t border-white/10">
                      <span>SKU Stok Habis</span>
                      <strong className="text-white">
                        {paretoHealth.outOfStockCount} ({paretoHealth.outOfStockRatePct}%)
                      </strong>
                    </div>

                    <ul className="space-y-2 text-xs text-white/80">
                      {paretoHealth.recommendedActions.map((act, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-[#E8531D] mt-0.5 shrink-0" aria-hidden="true" />
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveShopTab('catalog');
                        if (oosOpportunities.length > 0) setCatalogMode('oos');
                      }}
                      className="w-full min-h-[40px] rounded-full bg-[#E8531D] hover:bg-[#D44318] text-white text-xs font-semibold transition-colors"
                    >
                      Lihat Katalog &amp; Peluang Stok Habis ({oosOpportunities.length})
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {activeShopTab === 'catalog' && (
            <section className="ledger-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#F7F7F5] border border-[#E7E6E1] self-start">
                  <button
                    type="button"
                    onClick={() => setCatalogMode('all')}
                    className={`min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                      catalogMode === 'all' ? 'bg-[#161615] text-white' : 'text-[#52524C]'
                    }`}
                  >
                    Produk Terlaris ({displayedTopProducts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCatalogMode('oos')}
                    className={`min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                      catalogMode === 'oos' ? 'bg-[#E8531D] text-white' : 'text-[#52524C]'
                    }`}
                  >
                    Stok Habis · OOS Sniper ({oosOpportunities.length})
                  </button>
                </div>

                {catalogMode === 'all' && oosTotalCount > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#52524C] select-none">
                    <input
                      type="checkbox"
                      checked={includeOutOfStock}
                      onChange={(e) => setIncludeOutOfStock(e.target.checked)}
                      className="rounded border-[#E7E6E1]"
                    />
                    <span>Sertakan produk habis ({oosTotalCount})</span>
                  </label>
                )}
              </div>

              {catalogMode === 'oos' ? (
                <div aria-label="Out-of-Stock Opportunity Sniper" className="space-y-4">
                  {oosOpportunities.length === 0 ? (
                    <p className="ledger-subcard p-5 text-xs text-[#52524C]">
                      Belum terdeteksi SKU stok habis bervolume tinggi (&ge;30 pcs) pada snapshot toko ini. Gulir hingga bagian Produk Habis di halaman toko marketplace saat panen.
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {pagedOos.map((opp) => {
                          const arb = oosArbState[opp.id];
                          const saved = Boolean(savedUrls[opp.url]);
                          return (
                            <div key={opp.id} className="ledger-subcard p-4 space-y-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <a
                                  href={opp.url || activeShop.shopUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-sm font-semibold text-[#161615] hover:underline line-clamp-2"
                                >
                                  {opp.title}
                                </a>
                                <span className="px-2 py-0.5 rounded-[8px] bg-white border border-[#E7E6E1] text-[#E8531D] text-[10px] font-semibold shrink-0 tabular-nums">
                                  Skor {opp.opportunityScore}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-3 text-xs text-[#52524C] tabular-nums">
                                <span>
                                  Harga: <strong className="text-[#161615]">{formatRp(opp.price)}</strong>
                                </span>
                                <span>Terjual: {opp.soldCount.toLocaleString('id-ID')}</span>
                                <span>
                                  Potensi: <strong className="text-[#E8531D]">~{formatShortRp(opp.estLostMonthlyRevenueIdr)}/bln</strong>
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <Link
                                  href={`/riset-toko/detail?source=shop&shopId=${encodeURIComponent(activeShop.id)}&itemId=${encodeURIComponent(opp.id || opp.url)}`}
                                  className="btn-primary text-[11px] px-3 py-1.5 min-h-[34px]"
                                >
                                  <span>Detail Produk</span>
                                  <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                                </Link>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openProjectPickerModal({
                                      product: {
                                        url: opp.url,
                                        title: opp.title,
                                        price: opp.price,
                                        marketplace: opp.marketplace,
                                        soldCount: opp.soldCount,
                                        monthlySoldEst: opp.monthlySoldEst,
                                        monthlyRevenueEst: opp.estLostMonthlyRevenueIdr,
                                        shopName: activeShop.shopName
                                      },
                                      onSaved: () => setSavedUrls((prev) => ({ ...prev, [opp.url]: true }))
                                    })
                                  }
                                  className={`btn-secondary text-[11px] px-3 py-1.5 min-h-[34px] ${
                                    saved ? 'bg-[#EBF7EE] border-emerald-200 text-[#166534]' : ''
                                  }`}
                                >
                                  {saved ? <Check className="w-3 h-3" aria-hidden="true" /> : <Plus className="w-3 h-3" aria-hidden="true" />}
                                  <span>{saved ? 'Disimpan' : 'Riset Produk'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(arb?.loading)}
                                  onClick={() => handleCheckOosArbitrage(opp)}
                                  className="btn-secondary text-[11px] px-3 py-1.5 min-h-[34px]"
                                >
                                  <Search className="w-3 h-3" aria-hidden="true" />
                                  <span>{arb?.loading ? 'Menyisir...' : 'Cek Harga 4 MP'}</span>
                                </button>
                              </div>
                              <MarketplaceSearchProgress active={Boolean(arb?.loading)} query={opp.title} />
                              {arb?.error && <p className="text-[11px] text-red-700">{arb.error}</p>}
                              {arb?.text && (
                                <div className="pt-2 space-y-2">
                                  <p className="text-[11px] text-[#161615] bg-white border border-[#E7E6E1] rounded-[12px] p-2.5">
                                    {arb.text}
                                  </p>
                                  {arb.summary && arb.summary.length > 0 && (
                                    <FourMarketResultsGrid
                                      summary={arb.summary}
                                      referencePrice={arb.refPrice ?? null}
                                      searchQuery={arb.query || opp.title}
                                    />
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <LedgerPagination
                        totalItems={oosOpportunities.length}
                        currentPage={safeOosPage}
                        pageSize={10}
                        onPageChange={setOosPage}
                        itemLabel="produk habis stok"
                      />
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {pagedTopProducts.map((prod) => {
                      const saved = Boolean(savedUrls[prod.url]);
                      return (
                        <div
                          key={prod.id}
                          className="ledger-subcard p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <ProductThumbnail
                              storedImageUrl={prod.storedImageUrl}
                              imageUrl={prod.imageUrl}
                              title={prod.title}
                              marketplace={prod.marketplace}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2">
                                <a
                                  href={prod.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-xs sm:text-sm text-[#161615] hover:underline line-clamp-2"
                                >
                                  {prod.title}
                                </a>
                                {prod.isOutOfStock && (
                                  <span className="px-2 py-0.5 rounded-[8px] bg-[#FDECEC] text-[#B91C1C] text-[10px] font-semibold shrink-0">
                                    HABIS
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-3 text-xs text-[#52524C] tabular-nums">
                                <span>
                                  <strong className="text-[#161615]">{formatRp(prod.price)}</strong>
                                </span>
                                <span>~{prod.monthlySoldEst || 0}/bln</span>
                                <span className="text-[#E8531D] font-semibold">
                                  ~{formatShortRp(prod.monthlyRevenueEst || 0)}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E7E6E1]">
                            <Link
                              href={`/riset-toko/detail?source=shop&shopId=${encodeURIComponent(activeShop.id)}&itemId=${encodeURIComponent(prod.id || prod.url)}`}
                              className="btn-primary text-[11px] px-3 py-1.5 min-h-[34px]"
                            >
                              <span>Detail Produk</span>
                              <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                            </Link>
                            <button
                              type="button"
                              onClick={() =>
                                openProjectPickerModal({
                                  product: {
                                    url: prod.url,
                                    title: prod.title,
                                    price: prod.price,
                                    marketplace: prod.marketplace,
                                    rating: prod.rating ?? null,
                                    reviewCount: prod.reviewCount ?? 0,
                                    soldCount: prod.soldCount ?? 0,
                                    monthlySoldEst: prod.monthlySoldEst ?? 0,
                                    monthlyRevenueEst: prod.monthlyRevenueEst ?? 0,
                                    imageUrl: prod.imageUrl ?? null,
                                    storedImageUrl: prod.storedImageUrl ?? null,
                                    shopName: activeShop.shopName
                                  },
                                  onSaved: () => setSavedUrls((prev) => ({ ...prev, [prod.url]: true }))
                                })
                              }
                              className={`btn-secondary text-[11px] px-3 py-1.5 min-h-[34px] ${
                                saved ? 'bg-[#EBF7EE] border-emerald-200 text-[#166534]' : ''
                              }`}
                            >
                              {saved ? <Check className="w-3 h-3" aria-hidden="true" /> : <Plus className="w-3 h-3" aria-hidden="true" />}
                              <span>{saved ? 'Tersimpan' : 'Riset Produk'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openRoasModal({
                                  productTitle: prod.title,
                                  marketplace: (prod.marketplace as 'shopee' | 'tokopedia' | 'lazada' | 'blibli') || 'shopee',
                                  sellingPrice: prod.price,
                                  marketMedianPrice: summary.avgPrice
                                })
                              }
                              className="btn-secondary text-[11px] px-3 py-1.5 min-h-[34px]"
                            >
                              <Calculator className="w-3 h-3" aria-hidden="true" />
                              <span>HPP</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <LedgerPagination
                    totalItems={displayedTopProducts.length}
                    currentPage={safeProdPage}
                    pageSize={prodPageSize}
                    onPageChange={setProdPage}
                    onPageSizeChange={(sz) => {
                      setProdPageSize(sz);
                      setProdPage(1);
                    }}
                    itemLabel="produk toko"
                  />
                </>
              )}
            </section>
          )}

          {activeShopTab === 'mirror' && (
            <section className="ledger-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#161615]">
                    Cross-Platform Store Mirroring (4 Marketplace)
                  </h2>
                  <p className="text-xs text-[#52524C] mt-0.5">
                    Deteksi toko resmi milik brand ini di marketplace lain, selisih harga, dan celah SKU lintas kanal.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={mirrorLoading}
                  onClick={handleRunStoreMirror}
                  className="btn-primary text-xs min-h-[38px] shrink-0"
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{mirrorLoading ? 'Memindai...' : 'Pindai Mirror 4 Marketplace'}</span>
                </button>
              </div>

              <MarketplaceSearchProgress active={mirrorLoading} query={activeShop.shopName} />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(mirrorResult?.platforms || localMirrorMatches).map((plat) => {
                  const mktBrand = MARKETPLACE_BRANDS[normalizeMarketplaceKey(plat.marketplace)];
                  return (
                    <div
                      key={plat.marketplace}
                      className="ledger-subcard p-4 space-y-2"
                      style={{ borderColor: plat.matched ? mktBrand.border : '#E7E6E1' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <MarketplaceBadge marketplace={plat.marketplace} />
                        <span className="text-[11px] font-semibold text-[#52524C] tabular-nums">
                          {plat.matched ? `Terdeteksi (${plat.confidence})` : 'Terbuka'}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-[#161615] truncate">
                        {plat.shopName || `Belum ada toko di ${mktBrand.label}`}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#52524C] tabular-nums">
                        <span>Rata-rata: {plat.avgPrice ? formatRp(plat.avgPrice) : '-'}</span>
                        {typeof plat.priceDiffPct === 'number' && plat.marketplace !== activeShop.marketplace && (
                          <span className="font-semibold text-[#161615]">
                            {plat.priceDiffPct > 0 ? `+${plat.priceDiffPct}%` : `${plat.priceDiffPct}%`}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {mirrorError && (
                <div role="alert" className="p-3 rounded-[12px] bg-[#FDECEC] border border-red-200 text-xs text-[#B91C1C]">
                  {mirrorError}
                </div>
              )}

              {mirrorResult && (
                <div className="ledger-subcard p-4 space-y-3">
                  <p className="text-xs text-[#161615] font-medium">{mirrorResult.summary}</p>
                  {mirrorResult.catalogGaps.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#52524C]">
                        Celah Katalog Lintas Marketplace ({mirrorResult.catalogGaps.length})
                      </div>
                      <ul className="space-y-1 text-xs text-[#161615]">
                        {mirrorResult.catalogGaps.map((gap, idx) => (
                          <li key={idx} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E6E1] pt-1.5">
                            <span className="font-medium truncate max-w-[360px]">{gap.title}</span>
                            <span className="text-[11px] text-[#52524C] tabular-nums">
                              Ada di {gap.availableOn} · Belum di {gap.missingOn} ({gap.estPrice ? formatRp(gap.estPrice) : '-'})
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {activeShopTab === 'reviews' && (
            <ReviewAuditStudio
              entityType="shop"
              entityKey={`shop:${String(activeShop.marketplace || 'shopee').toLowerCase()}:${String(activeShop.id || activeShop.shopSlug).toLowerCase()}`}
              entityTitle={activeShop.shopName}
              marketplace={activeShop.marketplace}
              sourceUrl={activeShop.shopUrl}
              storedImageUrl={activeShop.storedImageUrl}
              imageUrl={activeShop.topProducts[0]?.imageUrl || null}
              sellingPrice={summary.avgPrice}
              seedReviews={activeShop.lowStarComplaints}
              sampleProducts={activeShop.topProducts.slice(0, 3).map((p) => p.title)}
              onRecordSaved={(rec) => {
                updateShopComplaints(
                  activeShop.id,
                  rec.reviews
                    .filter((r) => (r.rating || 5) <= 2)
                    .map((r) => ({
                      text: r.comment,
                      starRating: r.rating,
                      variant: r.variant || null,
                      productTitle: rec.entityTitle
                    }))
                );
              }}
            />
          )}

          {activeShopTab === 'trends' && (
            <HistoricalTrendDiffPanel
              mode="shop"
              title={`${activeShop.shopName} (${activeShop.marketplace.toUpperCase()})`}
              snapshots={shopHistory[activeShop.id] || []}
              onCaptureSnapshot={() => captureShopSnapshot(activeShop, { forceSnapshot: true })}
            />
          )}

          {activeShopTab === 'vs' && (
            <div className="space-y-4">
              {!subscription.isPro && (
                <div className="ledger-subcard p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[#D44318]/30 bg-[#FFF8F5]">
                  <div className="text-xs">
                    <div className="font-bold text-[#1A1918]">Fitur Pro: Perbandingan Head-to-Head 2 Toko (VS)</div>
                    <p className="text-[#52524C] mt-0.5">
                      Anda sedang melihat pratinjau Paket Gratis. Upgrade ke Pro untuk perbandingan tanpa batas dan sinkronisasi cloud penuh.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openUpgradeModal('Bandingkan 2 Toko (VS) penuh tersedia pada Paket Pro.')}
                    className="btn-primary text-xs min-h-[38px] shrink-0"
                  >
                    Upgrade ke Pro
                  </button>
                </div>
              )}
              {shops.length < 2 || !storeVsData ? (
                <section className="ledger-card p-6 text-center space-y-2">
                  <Store className="w-7 h-7 mx-auto text-[#52524C]" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-[#161615]">Butuh Minimal 2 Snapshot Toko</h2>
                  <p className="text-xs text-[#52524C] max-w-md mx-auto">
                    Buka 1 toko kompetitor lagi di Shopee, Tokopedia, Lazada, atau Blibli memakai ekstensi untuk membandingkan performa keduanya secara head-to-head.
                  </p>
                </section>
              ) : (
                <>
                  <section className="ledger-card p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="select-vs-shop-a" className="block text-[11px] font-semibold text-[#52524C] mb-1">
                        Pilih Toko A
                      </label>
                      <select
                        id="select-vs-shop-a"
                        value={resolvedVsShopA?.id || ''}
                        onChange={(e) => setVsShopAId(e.target.value)}
                        className="field-input text-xs font-semibold"
                      >
                        {shops.map((sh) => (
                          <option key={sh.id} value={sh.id}>
                            {sh.shopName} ({sh.marketplace.toUpperCase()} · {sh.totalActiveProducts} SKU)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="select-vs-shop-b" className="block text-[11px] font-semibold text-[#52524C] mb-1">
                        Pilih Toko B (Lawan Duel)
                      </label>
                      <select
                        id="select-vs-shop-b"
                        value={resolvedVsShopB?.id || ''}
                        onChange={(e) => setVsShopBId(e.target.value)}
                        className="field-input text-xs font-semibold"
                      >
                        {shops
                          .filter((sh) => sh.id !== resolvedVsShopA?.id)
                          .map((sh) => (
                            <option key={sh.id} value={sh.id}>
                              {sh.shopName} ({sh.marketplace.toUpperCase()} · {sh.totalActiveProducts} SKU)
                            </option>
                          ))}
                      </select>
                    </div>
                  </section>
                  <EntityComparisonVsPanel data={storeVsData} />
                </>
              )}
            </div>
          )}
        </>
      ) : (
        <section className="ledger-card p-8 text-center space-y-2">
          <Store className="w-8 h-8 mx-auto text-[#52524C]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#161615]">Belum ada snapshot toko</p>
          <p className="text-xs text-[#52524C]">
            Buka halaman profil toko di Shopee, Tokopedia, Lazada, atau Blibli dengan ekstensi aktif untuk mengumpulkan metrik kompetitor.
          </p>
        </section>
      )}
    </div>
  );
}
