'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { AlertTriangle, Bot, Calculator, Check, ExternalLink, Globe, Plus, Search, Store } from 'lucide-react';
import {
  analyzeStoreParetoAndHealth,
  computeShopPerformanceSummary,
  extractOutOfStockOpportunities,
  formatRp,
  formatShortRp,
  matchLocalCrossPlatformStores
} from '@/lib/market-analytics';
import type { StoreMirrorResponse } from '@/lib/extension-bridge';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { HistoricalTrendDiffPanel } from '@/components/HistoricalTrendDiffPanel';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import { useWorkspace } from '@/components/WorkspaceContext';

export default function RisetTokoPage() {
  const {
    shops,
    activeShopId,
    activeShop,
    setActiveShopId,
    shopHistory,
    captureShopSnapshot,
    projects,
    activeProjectId,
    addProductToProject,
    openRoasModal,
    openCopilotWithPrompt,
    setActivePageContext
  } = useWorkspace();

  const [savedUrls, setSavedUrls] = useState<Record<string, boolean>>({});
  const [includeOutOfStock, setIncludeOutOfStock] = useState(false);
  const [mirrorLoading, setMirrorLoading] = useState(false);
  const [mirrorError, setMirrorError] = useState<string | null>(null);
  const [mirrorResult, setMirrorResult] = useState<StoreMirrorResponse | null>(null);
  const [oosPage, setOosPage] = useState(1);
  const [prodPage, setProdPage] = useState(1);
  const [prodPageSize, setProdPageSize] = useState(10);
  const [complaintPage, setComplaintPage] = useState(1);
  const [oosArbState, setOosArbState] = useState<
    Record<string, { loading?: boolean; text?: string; error?: string }>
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
    setComplaintPage(1);
  }, [activeShop?.id, includeOutOfStock]);

  const { pageItems: pagedOos, safePage: safeOosPage } = useMemo(
    () => paginateItems(oosOpportunities, oosPage, 10),
    [oosOpportunities, oosPage]
  );

  const { pageItems: pagedTopProducts, safePage: safeProdPage } = useMemo(
    () => paginateItems(displayedTopProducts, prodPage, prodPageSize),
    [displayedTopProducts, prodPage, prodPageSize]
  );

  const complaintsList = activeShop?.lowStarComplaints || [];
  const { pageItems: pagedComplaints, safePage: safeComplaintPage } = useMemo(
    () => paginateItems(complaintsList, complaintPage, 10),
    [complaintsList, complaintPage]
  );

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
            text: `Harga termurah lintas 4 marketplace: ${low} (Spread ${spread}%). ${json.summaryNote || ''}`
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

  useEffect(() => {
    if (!activeShop || !summary) return;
    setActivePageContext({
      pageType: 'shop',
      shopName: activeShop.shopName,
      marketplace: activeShop.marketplace,
      totalActiveProducts: activeShop.totalActiveProducts,
      estMonthlyRevenueIdr: activeShop.estMonthlyRevenueIdr,
      dominantCategory: summary.dominantCategory,
      complaintCount: summary.complaintCount
    });
  }, [activeShop, summary, setActivePageContext]);

  const priceDistData = activeShop?.priceDistribution || [];
  const peakPriceLabel = useMemo(() => {
    const sorted = [...priceDistData].sort((a, b) => (b.revenue30d || 0) - (a.revenue30d || 0));
    return sorted[0]?.label || '';
  }, [priceDistData]);

  return (
    <div className="space-y-6">
      {/* Header & Selector */}
      <section className="ledger-card p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl sm:text-[28px] font-bold text-[#1A1918] tracking-tight">
                Riset Toko Kompetitor
              </h1>
              {activeShop && <MarketplaceBadge marketplace={activeShop.marketplace} />}
              {activeShop?.badge && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#F9F9F7] border border-[#E6E6E0] text-[11px] font-semibold text-[#52524C]">
                  {activeShop.badge}
                </span>
              )}
            </div>
            <p className="text-sm text-[#52524C]">
              Evaluasi omzet estimasi toko pesaing, rentang harga penyumbang omzet, produk terlaris, dan keluhan pembeli mereka.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeShop?.shopUrl && (
              <a
                href={activeShop.shopUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary text-xs min-h-[40px]"
              >
                <span>Buka Toko Asli</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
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
              <span>Analisis Celah Toko (AI)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-4 border-t border-[#E6E6E0] items-end">
          <div className="md:col-span-7">
            <label htmlFor="select-shop-main" className="block text-xs font-semibold text-[#52524C] mb-1.5">
              Pilih Snapshot Toko Tersimpan ({shops.length})
            </label>
            <select
              id="select-shop-main"
              value={activeShop?.id || ''}
              onChange={(e) => setActiveShopId(e.target.value)}
              className="field-input font-semibold"
            >
              {shops.map((sh) => (
                <option key={sh.id} value={sh.id}>
                  {sh.shopName} ({sh.marketplace.toUpperCase()} · {sh.totalActiveProducts} produk)
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-5 text-xs text-[#52524C]">
            <p>
              Untuk menarik snapshot toko baru: buka halaman toko di Shopee, Tokopedia, Lazada, atau Blibli, lalu klik tombol{' '}
              <strong className="text-[#1A1918]">Analisa Toko Ini &amp; Kirim ke Dashboard</strong>.
            </p>
          </div>
        </div>
      </section>

      {activeShop && summary ? (
        <>
          {/* KPI Grid (Clean Light Editorial Bento) */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="ledger-highlight-card p-5 space-y-1.5">
              <span className="text-xs text-[#52524C] font-semibold">Estimasi Omzet Toko (30 Hari)</span>
              <div className="text-2xl sm:text-[32px] leading-none display-num text-[#1A1918]">
                ~{formatShortRp(activeShop.estMonthlyRevenueIdr)}
              </div>
              <p className="text-xs text-[#52524C]">
                Perkiraan pemasukan toko (~{activeShop.estMonthlySold.toLocaleString('id-ID')} pcs/bln)
              </p>
            </div>

            <div className="ledger-card p-5 space-y-1.5">
              <span className="text-xs text-[#52524C] font-medium">Produk Aktif &amp; Rating</span>
              <div className="text-2xl sm:text-[30px] leading-none display-num text-[#1A1918]">
                {activeShop.totalActiveProducts}
              </div>
              <p className="text-xs text-[#52524C] tabular-nums">
                {activeShop.topProducts.length} dari {activeShop.reportedTotalProducts || activeShop.totalActiveProducts} Produk dianalisis · Rating {activeShop.rating ? `${activeShop.rating}/5` : '-'}
              </p>
            </div>

            <div className="ledger-card p-5 space-y-1.5">
              <span className="text-xs text-[#52524C] font-medium">Rata-rata Omzet / Produk</span>
              <div className="text-2xl sm:text-[30px] leading-none display-num text-[#D44318]">
                ~{formatShortRp(summary.avgMonthlyRevenuePerProduct)}
              </div>
              <p className="text-xs text-[#52524C]">
                Harga rata-rata SKU: {formatRp(summary.avgPrice)}
              </p>
            </div>

            <div className="ledger-card p-5 space-y-1.5">
              <span className="text-xs text-[#52524C] font-medium">Pita Harga &amp; Kategori Inti</span>
              <div className="text-xl font-bold text-[#1A1918] truncate">
                {summary.dominantPriceBand}
              </div>
              <p className="text-xs text-[#52524C] truncate">
                Kategori utama: {summary.dominantCategory}
              </p>
            </div>
          </section>

          {/* Charts: Price Distribution + Category Distribution */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 ledger-card p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#1A1918]">
                  Di rentang harga mana penjualan toko ini terkonsentrasi?
                </h2>
                <p className="text-xs text-[#52524C] mt-0.5">
                  Pita harga bermotif menyumbang estimasi omzet bulanan tertinggi di etalase kompetitor.
                </p>
              </div>
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={priceDistData} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                    <defs>
                      <pattern
                        id="hatch-vermilion-shop"
                        patternUnits="userSpaceOnUse"
                        width="8"
                        height="8"
                        patternTransform="rotate(45)"
                      >
                        <rect width="4" height="8" fill="#E85324" />
                        <rect x="4" width="4" height="8" fill="#D44318" />
                      </pattern>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#52524C' }} />
                    <YAxis
                      tickFormatter={(v) => formatShortRp(v).replace('Rp ', '')}
                      tick={{ fontSize: 11, fill: '#52524C' }}
                      width={54}
                    />
                    <Tooltip
                      formatter={(val: number) => [formatRp(val), 'Estimasi Omzet/Bln']}
                      contentStyle={{ border: '1px solid #E6E6E0', borderRadius: 12, fontSize: 12 }}
                    />
                    <Bar dataKey="revenue30d" radius={[6, 6, 0, 0]}>
                      {priceDistData.map((entry, idx) => (
                        <Cell
                          key={`shop-band-${idx}`}
                          fill={entry.label === peakPriceLabel ? 'url(#hatch-vermilion-shop)' : '#1A1918'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 ledger-card p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#1A1918]">
                  Komposisi Kategori Produk Teratas
                </h2>
                <p className="text-xs text-[#52524C] mt-0.5">
                  Proporsi SKU per klaster kata kunci judul di toko ini.
                </p>
              </div>
              <div className="space-y-3">
                {activeShop.categoryDistribution.map((cat) => (
                  <div key={cat.category} className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between font-semibold text-[#1A1918]">
                      <span>{cat.category}</span>
                      <span className="tabular-nums text-[#52524C]">
                        {cat.count} SKU ({cat.sharePct}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full overflow-hidden hatch-neutral border border-[#E6E6E0]">
                      <div
                        className="h-full rounded-full hatch-vermilion"
                        style={{ width: `${Math.min(100, Math.max(6, cat.sharePct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Pareto 80/20 Health Score + Cross-Platform Store Mirroring */}
          {paretoHealth && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div
                className={`lg:col-span-5 ledger-card p-6 space-y-4 ${
                  paretoHealth.paretoFlag === 'HIGH_DEPENDENCY' ? 'border-[#D44318]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#1A1918]">
                      Audit Pareto 80/20 &amp; Kesehatan Katalog
                    </h2>
                    <p className="text-xs text-[#52524C] mt-0.5">
                      Mengukur ketergantungan omzet terhadap 3 SKU terlaris dan tingkat kebocoran stok habis.
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 tabular-nums ${
                      paretoHealth.paretoFlag === 'HIGH_DEPENDENCY'
                        ? 'bg-[#FFF3EF] text-[#D44318] border border-[#D44318]/40'
                        : 'bg-[#F4F4F2] text-[#1A1918] border border-[#E6E6E0]'
                    }`}
                  >
                    {paretoHealth.paretoFlag === 'HIGH_DEPENDENCY' ? 'HIGH DEPENDENCY' : 'BALANCED'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="ledger-subcard p-3.5">
                    <div className="text-[11px] text-[#52524C]">Health Score</div>
                    <div className="text-2xl display-num text-[#1A1918] mt-0.5">
                      {paretoHealth.healthScore}/100
                    </div>
                  </div>
                  <div className="ledger-subcard p-3.5">
                    <div className="text-[11px] text-[#52524C]">Porsi Omzet Top-3 SKU</div>
                    <div
                      className={`text-2xl display-num mt-0.5 ${
                        paretoHealth.paretoFlag === 'HIGH_DEPENDENCY' ? 'text-[#D44318]' : 'text-[#1A1918]'
                      }`}
                    >
                      {paretoHealth.paretoTop3Pct}%
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] text-[#52524C] tabular-nums">
                    <span>Konsentrasi Top-3 SKU</span>
                    <span>
                      Stok habis: {paretoHealth.outOfStockCount} ({paretoHealth.outOfStockRatePct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full overflow-hidden hatch-neutral border border-[#E6E6E0]">
                    <div
                      className={`h-full rounded-full ${
                        paretoHealth.paretoFlag === 'HIGH_DEPENDENCY' ? 'bg-[#D44318]' : 'bg-[#1A1918]'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(8, paretoHealth.paretoTop3Pct))}%` }}
                    />
                  </div>
                </div>

                <ul className="space-y-1.5 text-xs text-[#1A1918]">
                  {paretoHealth.recommendedActions.map((act, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                          paretoHealth.paretoFlag === 'HIGH_DEPENDENCY' ? 'text-[#D44318]' : 'text-[#52524C]'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-7 ledger-card p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#1A1918]">
                      Cross-Platform Store Mirroring (4 Marketplace)
                    </h2>
                    <p className="text-xs text-[#52524C] mt-0.5">
                      Deteksi toko resmi milik brand ini di marketplace lain, selisih harga, serta celah SKU yang belum dijual lintas kanal.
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(mirrorResult?.platforms || localMirrorMatches).map((plat) => (
                    <div key={plat.marketplace} className="ledger-subcard p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <MarketplaceBadge marketplace={plat.marketplace} />
                        <span
                          className={`text-[11px] font-semibold tabular-nums ${
                            plat.matched ? 'text-[#1A1918]' : 'text-[#52524C]'
                          }`}
                        >
                          {plat.matched ? `Terdeteksi (${plat.confidence})` : 'Belum Terdeteksi'}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-[#1A1918] truncate">
                        {plat.shopName || `Ekspansi ke ${plat.marketplace.toUpperCase()} masih terbuka`}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#52524C] tabular-nums">
                        <span>
                          Harga rata-rata: {plat.avgPrice ? formatRp(plat.avgPrice) : '-'}
                        </span>
                        {typeof plat.priceDiffPct === 'number' && plat.marketplace !== activeShop.marketplace && (
                          <span className={plat.priceDiffPct > 0 ? 'text-[#D44318] font-semibold' : 'font-semibold'}>
                            {plat.priceDiffPct > 0 ? `+${plat.priceDiffPct}%` : `${plat.priceDiffPct}%`}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {mirrorError && (
                  <p className="text-xs text-[#D44318] font-medium">{mirrorError}</p>
                )}

                {mirrorResult && (
                  <div className="ledger-subcard p-4 space-y-2.5">
                    <p className="text-xs text-[#1A1918] leading-relaxed">
                      <strong>Ringkasan ({mirrorResult.provider}):</strong> {mirrorResult.summary}
                    </p>
                    {mirrorResult.catalogGaps.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-[#52524C] uppercase tracking-wider">
                          Celah Katalog Multi-Marketplace ({mirrorResult.catalogGaps.length})
                        </div>
                        <ul className="space-y-1 text-xs text-[#1A1918]">
                          {mirrorResult.catalogGaps.map((gap, idx) => (
                            <li key={idx} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E6E0] pt-1.5">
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
              </div>
            </section>
          )}

          {/* Out-of-Stock Opportunity Sniper */}
          <section className="ledger-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#1A1918]">
                  Produk Kompetitor yang Sedang Habis Stok ({oosOpportunities.length})
                </h2>
                <p className="text-xs text-[#52524C] mt-0.5">
                  Lihat produk kompetitor yang sedang habis stok agar Anda bisa mengisi kekosongan pasar.
                </p>
              </div>
            </div>

            {oosOpportunities.length === 0 ? (
              <p className="ledger-subcard p-4 text-xs text-[#52524C]">
                Belum terdeteksi SKU stok habis dengan volume terjual tinggi (&ge;30 pcs) pada snapshot toko ini. Saat memanen halaman toko Shopee/Tokopedia, gulir hingga bagian &quot;Produk Habis&quot; untuk menangkap peluang kekosongan stok.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {pagedOos.map((opp) => {
                  const arb = oosArbState[opp.id];
                  const saved = Boolean(savedUrls[opp.url]);
                  return (
                    <div key={opp.id} className="ledger-subcard p-4 space-y-2.5 border-[#D44318]/30">
                      <div className="flex items-start justify-between gap-2">
                        <a
                          href={opp.url || activeShop.shopUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-semibold text-[#1A1918] hover:underline line-clamp-2"
                        >
                          {opp.title}
                        </a>
                        <span className="px-2 py-0.5 rounded-full bg-[#FFF3EF] text-[#D44318] border border-[#D44318]/40 text-[10px] font-semibold shrink-0 tabular-nums">
                          Skor {opp.opportunityScore}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs text-[#52524C] tabular-nums">
                        <span>
                          Harga Terakhir: <strong className="text-[#1A1918]">{formatRp(opp.price)}</strong>
                        </span>
                        <span>Terjual: {opp.soldCount.toLocaleString('id-ID')} pcs</span>
                        <span>
                          Potensi Omzet Kosong:{' '}
                          <strong className="text-[#D44318]">~{formatShortRp(opp.estLostMonthlyRevenueIdr)}/bln</strong>
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const pid = activeProjectId || projects[0]?.id || 'proj_riset_utama';
                            addProductToProject(pid, {
                              url: opp.url,
                              title: opp.title,
                              price: opp.price,
                              marketplace: opp.marketplace,
                              soldCount: opp.soldCount,
                              monthlySoldEst: opp.monthlySoldEst,
                              monthlyRevenueEst: opp.estLostMonthlyRevenueIdr,
                              shopName: activeShop.shopName
                            });
                            setSavedUrls((prev) => ({ ...prev, [opp.url]: true }));
                          }}
                          className={`btn-secondary text-[11px] px-3 py-1.5 min-h-[34px] ${
                            saved ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : ''
                          }`}
                        >
                          {saved ? <Check className="w-3 h-3" aria-hidden="true" /> : <Plus className="w-3 h-3" aria-hidden="true" />}
                          <span>{saved ? 'Tersimpan' : '+ Simpan ke Riset Produk'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(arb?.loading)}
                          onClick={() => handleCheckOosArbitrage(opp)}
                          className="btn-primary text-[11px] px-3 py-1.5 min-h-[34px]"
                        >
                          <Search className="w-3 h-3" aria-hidden="true" />
                          <span>{arb?.loading ? 'Mencari...' : 'Cek Harga 4 Marketplace'}</span>
                        </button>
                      </div>
                      {arb?.text && <p className="text-[11px] text-[#1A1918]">{arb.text}</p>}
                      {arb?.error && <p className="text-[11px] text-[#D44318]">{arb.error}</p>}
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
          </section>

          {/* Top Products & Low Star Complaints */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 ledger-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#1A1918]">
                  Produk Terlaris Toko ({displayedTopProducts.length})
                </h2>
                {oosTotalCount > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#52524C] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeOutOfStock}
                      onChange={(e) => setIncludeOutOfStock(e.target.checked)}
                      className="rounded border-[#E6E6E0]"
                    />
                    <span>Sertakan produk habis ({oosTotalCount})</span>
                  </label>
                )}
              </div>
              <div className="space-y-2.5">
                {pagedTopProducts.map((prod) => {
                  const saved = Boolean(savedUrls[prod.url]);
                  return (
                    <div
                      key={prod.id}
                      className="ledger-subcard p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <a
                            href={prod.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-sm text-[#1A1918] hover:underline line-clamp-2"
                          >
                            {prod.title}
                          </a>
                          {prod.isOutOfStock && (
                            <span className="px-2 py-0.5 rounded-full bg-[#FFF3EF] text-[#D44318] border border-[#D44318]/40 text-[10px] font-semibold shrink-0">
                              HABIS
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-3 text-xs text-[#52524C] tabular-nums">
                          <span>
                            Harga: <strong className="text-[#1A1918]">{formatRp(prod.price)}</strong>
                          </span>
                          <span>Terjual/Bln: ~{prod.monthlySoldEst || 0}</span>
                          <span>
                            Omzet/Bln: <strong className="text-[#D44318]">~{formatShortRp(prod.monthlyRevenueEst || 0)}</strong>
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const pid = activeProjectId || projects[0]?.id || 'proj_riset_utama';
                            addProductToProject(pid, {
                              url: prod.url,
                              title: prod.title,
                              price: prod.price,
                              marketplace: prod.marketplace,
                              rating: prod.rating ?? null,
                              reviewCount: prod.reviewCount ?? 0,
                              soldCount: prod.soldCount ?? 0,
                              monthlySoldEst: prod.monthlySoldEst ?? 0,
                              monthlyRevenueEst: prod.monthlyRevenueEst ?? 0,
                              shopName: activeShop.shopName
                            });
                            setSavedUrls((prev) => ({ ...prev, [prod.url]: true }));
                          }}
                          className={`btn-secondary text-[11px] px-3 py-1.5 min-h-[36px] ${
                            saved ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : ''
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
                          className="btn-primary text-[11px] px-3 py-1.5 min-h-[36px]"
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
            </div>

            <div className="lg:col-span-4 ledger-card p-6 space-y-4">
              <h2 className="text-base font-bold text-[#1A1918]">
                Audit Keluhan Bintang 1-2 ({activeShop.lowStarComplaints.length})
              </h2>
              {activeShop.lowStarComplaints.length === 0 ? (
                <p className="ledger-subcard p-4 text-xs text-[#52524C]">
                  Belum ada catatan keluhan bintang rendah pada snapshot toko ini. Gunakan tab Bedah Kompetitor untuk menganalisa ulasan mentah produk tertentu.
                </p>
              ) : (
                <>
                  <ul className="space-y-2.5 text-xs">
                    {pagedComplaints.map((c, idx) => (
                      <li key={idx} className="ledger-subcard p-3.5 space-y-1">
                        <div className="flex items-center justify-between font-semibold text-[#D44318]">
                          <span>Bintang {c.starRating || 1}</span>
                          {c.variant && <span className="text-[#52524C]">Varian: {c.variant}</span>}
                        </div>
                        <p className="text-[#1A1918] leading-relaxed">{c.text}</p>
                        {c.productTitle && (
                          <p className="text-[11px] text-[#52524C] truncate">{c.productTitle}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                  <LedgerPagination
                    totalItems={complaintsList.length}
                    currentPage={safeComplaintPage}
                    pageSize={10}
                    onPageChange={setComplaintPage}
                    itemLabel="keluhan"
                  />
                </>
              )}
            </div>
          </section>

          <HistoricalTrendDiffPanel
            mode="shop"
            title={`${activeShop.shopName} (${activeShop.marketplace.toUpperCase()})`}
            snapshots={shopHistory[activeShop.id] || []}
            onCaptureSnapshot={() => captureShopSnapshot(activeShop, { forceSnapshot: true })}
          />
        </>
      ) : (
        <section className="ledger-card p-8 text-center space-y-2">
          <Store className="w-8 h-8 mx-auto text-[#52524C]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#1A1918]">Belum ada snapshot toko</p>
          <p className="text-xs text-[#52524C]">
            Buka halaman profil toko di Shopee, Tokopedia, Lazada, atau Blibli dengan ekstensi aktif untuk mengumpulkan metrik kompetitor.
          </p>
        </section>
      )}
    </div>
  );
}
