'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  ArrowUpRight,
  Bot,
  Calculator,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  Globe,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import {
  buildAgeRevenueBuckets,
  buildKeywordHeadToHeadComparison,
  buildMarketAiPrompt,
  buildPriceRevenueBuckets,
  computeDashboardKpis,
  computeLaypersonMarketOpportunity,
  computeMonthlySold,
  computeRevenue30d,
  estimateAgeMonths,
  exportMarketCsv16,
  formatCompactSoldCount,
  formatRp,
  formatShortRp,
  generateAgeTakeaway,
  generatePriceTakeaway,
  isLowerBoundDomSold
} from '@/lib/market-analytics';
import type { WebSrpItem } from '@/lib/extension-bridge';
import { saveCompetitorLabTarget } from '@/lib/session-store';
import { HistoricalTrendDiffPanel } from '@/components/HistoricalTrendDiffPanel';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { MarketplaceSearchProgress } from '@/components/MarketplaceSearchProgress';
import { FourMarketResultsGrid, type FourMarketSummaryRow } from '@/components/FourMarketResultsGrid';
import { EntityComparisonVsPanel } from '@/components/EntityComparisonVsPanel';
import { TitleGeneratorModal } from '@/components/TitleGeneratorModal';
import { buildMarketCopilotContext } from '@/lib/copilot-context-builder';
import { useWorkspace } from '@/components/WorkspaceContext';

type TableFilterKey = 'all' | 'trending' | 'rev_10m' | 'new_listing' | 'rating_45';

interface StrategyResult {
  provider: 'gemini' | 'groq' | 'deterministic';
  recommendedEntryPrice: number;
  sweetSpotReason: string;
  marketGap: string;
  differentiationStrategies: string[];
  riskNote: string;
  exaStatus: string;
  exaLatencyMs: number;
  exaReferences: Array<{
    title: string;
    url: string;
    marketplace: string;
    price: number | null;
  }>;
}

interface ArbitrageResult {
  provider: string;
  exaStatus: string;
  exaLatencyMs: number;
  summaryNote: string;
  recommendedAction: string;
  marketplaceSummary: FourMarketSummaryRow[];
  matches: Array<{
    title: string;
    url: string;
    marketplace: string;
    price: number | null;
  }>;
}

interface BucketFilter {
  type: 'age' | 'price';
  label: string;
  min: number;
  max: number | null;
}

export function MarketResearchWorkspace() {
  const router = useRouter();
  const {
    sessions,
    activeSessionId,
    activeSession,
    setActiveSessionId,
    updateSessionLocally,
    deleteSession,
    keywordHistory,
    captureKeywordSnapshot,
    openRoasModal,
    openProjectPickerModal,
    openCopilotWithPrompt,
    setActivePageContext,
    subscription,
    openUpgradeModal
  } = useWorkspace();

  const [compareId, setCompareId] = useState('');
  const [priceScaleMode, setPriceScaleMode] = useState<'standard' | 'adaptive'>('standard');
  const [tableFilter, setTableFilter] = useState<TableFilterKey>('all');
  const [bucketFilter, setBucketFilter] = useState<BucketFilter | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [tablePage, setTablePage] = useState(1);
  const [tablePageSize, setTablePageSize] = useState(10);
  const [activeTab, setActiveTab] = useState<'overview' | 'products' | 'ai_compare' | 'trends'>('overview');

  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [savedUrls, setSavedUrls] = useState<Record<string, boolean>>({});
  const [loadingStrategy, setLoadingStrategy] = useState(false);
  const [strategy, setStrategy] = useState<StrategyResult | null>(null);
  const [strategyError, setStrategyError] = useState<string | null>(null);

  const [loadingArb, setLoadingArb] = useState(false);
  const [arbResult, setArbResult] = useState<ArbitrageResult | null>(null);
  const [arbError, setArbError] = useState<string | null>(null);
  const [titleModalOpen, setTitleModalOpen] = useState(false);

  const compareSession = useMemo(
    () => (compareId ? sessions.find((s) => s.id === compareId) || null : null),
    [sessions, compareId]
  );

  const kpis = useMemo(
    () => computeDashboardKpis(activeSession?.items || [], activeSession?.excludedIds || []),
    [activeSession]
  );

  const compareKpis = useMemo(
    () =>
      compareSession
        ? computeDashboardKpis(compareSession.items || [], compareSession.excludedIds || [])
        : null,
    [compareSession]
  );

  const ageBuckets = useMemo(
    () => buildAgeRevenueBuckets(activeSession?.items || [], activeSession?.excludedIds || []),
    [activeSession]
  );
  const compareAgeBuckets = useMemo(
    () =>
      compareSession
        ? buildAgeRevenueBuckets(compareSession.items || [], compareSession.excludedIds || [])
        : null,
    [compareSession]
  );

  const priceBuckets = useMemo(
    () =>
      buildPriceRevenueBuckets(
        activeSession?.items || [],
        activeSession?.excludedIds || [],
        priceScaleMode
      ),
    [activeSession, priceScaleMode]
  );
  const comparePriceBuckets = useMemo(
    () =>
      compareSession
        ? buildPriceRevenueBuckets(
            compareSession.items || [],
            compareSession.excludedIds || [],
            priceScaleMode
          )
        : null,
    [compareSession, priceScaleMode]
  );

  const ageTakeaway = useMemo(() => generateAgeTakeaway(ageBuckets), [ageBuckets]);
  const priceTakeaway = useMemo(() => generatePriceTakeaway(priceBuckets), [priceBuckets]);
  const laypersonOpp = useMemo(
    () => computeLaypersonMarketOpportunity(activeSession?.items || [], activeSession?.excludedIds || []),
    [activeSession]
  );
  const keywordVsData = useMemo(
    () =>
      activeSession && compareSession
        ? buildKeywordHeadToHeadComparison(activeSession, compareSession)
        : null,
    [activeSession, compareSession]
  );

  const peakAgeLabel = useMemo(() => {
    const sorted = [...ageBuckets].sort((a, b) => b.revenue30d - a.revenue30d);
    return sorted[0]?.label || '';
  }, [ageBuckets]);

  const ageChartData = useMemo(
    () =>
      ageBuckets.map((b, idx) => ({
        label: b.label,
        min: b.min,
        max: b.max,
        omzetA: b.revenue30d,
        produkA: b.count,
        shareA: b.sharePct,
        omzetB: compareAgeBuckets ? compareAgeBuckets[idx]?.revenue30d || 0 : undefined
      })),
    [ageBuckets, compareAgeBuckets]
  );

  const priceChartData = useMemo(
    () =>
      priceBuckets.map((b, idx) => ({
        label: b.label,
        min: b.min,
        max: b.max,
        omzetA: b.revenue30d,
        produkA: b.count,
        shareA: b.sharePct,
        omzetB: comparePriceBuckets ? comparePriceBuckets[idx]?.revenue30d || 0 : undefined
      })),
    [priceBuckets, comparePriceBuckets]
  );

  const filteredTableItems = useMemo(() => {
    const raw = activeSession?.items || [];
    const q = searchQuery.trim().toLowerCase();
    return [...raw]
      .filter((it) => {
        if (q && !it.title.toLowerCase().includes(q) && !(it.shopName || '').toLowerCase().includes(q)) {
          return false;
        }
        const mSold = computeMonthlySold(it);
        const rev = computeRevenue30d(it);
        const age = estimateAgeMonths(it);
        if (bucketFilter) {
          if (bucketFilter.type === 'age') {
            if (age < bucketFilter.min || (bucketFilter.max !== null && age >= bucketFilter.max)) {
              return false;
            }
          } else {
            if (it.price < bucketFilter.min || (bucketFilter.max !== null && it.price >= bucketFilter.max)) {
              return false;
            }
          }
        }
        if (tableFilter === 'trending') return mSold >= 100 && age <= 6;
        if (tableFilter === 'rev_10m') return rev >= 10_000_000;
        if (tableFilter === 'new_listing') return age < 6;
        if (tableFilter === 'rating_45') return (Number(it.rating) || 0) >= 4.5;
        return true;
      })
      .sort((a, b) => computeRevenue30d(b) - computeRevenue30d(a));
  }, [activeSession, searchQuery, tableFilter, bucketFilter]);

  const excludedSet = useMemo(() => new Set(activeSession?.excludedIds || []), [activeSession]);

  useEffect(() => {
    if (!activeSession) return;
    setActivePageContext(
      buildMarketCopilotContext({
        session: activeSession,
        kpis,
        ageBuckets,
        priceBuckets,
        sweetSpotLabel: priceTakeaway.sweetSpotLabel,
        ageTakeaway,
        priceTakeaway: priceTakeaway.text,
        topItems: filteredTableItems,
        compareKeyword: compareSession?.keyword || null,
        compareKpis: compareKpis || null
      })
    );
  }, [
    activeSession,
    kpis,
    ageBuckets,
    priceBuckets,
    priceTakeaway,
    ageTakeaway,
    filteredTableItems,
    compareSession,
    compareKpis,
    setActivePageContext
  ]);

  useEffect(() => {
    setTablePage(1);
  }, [activeSession?.id, searchQuery, tableFilter, bucketFilter]);

  const { pageItems: pagedRows, safePage: safeTablePage, startIndex: tableStartIndex } = useMemo(
    () => paginateItems(filteredTableItems, tablePage, tablePageSize),
    [filteredTableItems, tablePage, tablePageSize]
  );

  function handleToggleExclude(url: string) {
    if (!activeSession) return;
    const ex = new Set(activeSession.excludedIds || []);
    if (ex.has(url)) ex.delete(url);
    else ex.add(url);
    updateSessionLocally({ ...activeSession, excludedIds: Array.from(ex) });
  }

  function handleDownloadCsv() {
    if (!activeSession) return;
    const csv = exportMarketCsv16(activeSession);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = activeSession.keyword.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    a.href = url;
    a.download = `riset-market-${slug || 'keyword'}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleCopyPrompt() {
    if (!activeSession) return;
    const promptText = buildMarketAiPrompt(activeSession);
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2400);
    } catch {
      // Abaikan bila clipboard ditolak
    }
  }

  async function handleRunMarketStrategist() {
    if (!activeSession || loadingStrategy) return;
    setLoadingStrategy(true);
    setStrategyError(null);
    try {
      const res = await fetch('/api/ai/market-strategist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyword: activeSession.keyword,
          marketplace: activeSession.marketplace,
          kpis,
          ageBuckets,
          priceBuckets,
          topProducts: filteredTableItems.slice(0, 12).map((it) => ({
            title: it.title,
            price: it.price,
            monthlyRevenueEst: computeRevenue30d(it),
            rating: it.rating,
            listingAgeMonths: estimateAgeMonths(it)
          }))
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal memuat analisis strategi pasar.');
      }
      setStrategy(data as StrategyResult);
    } catch (err) {
      setStrategyError((err as Error).message);
    } finally {
      setLoadingStrategy(false);
    }
  }

  async function handleRunArbitrage() {
    if (!activeSession || loadingArb) return;
    setLoadingArb(true);
    setArbError(null);
    try {
      const res = await fetch('/api/ai/arbitrage-finder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: activeSession.keyword,
          mode: 'seller',
          referencePrice: kpis.medianPrice || null,
          marketplace: activeSession.marketplace
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal memeriksa arbitrage lintas marketplace.');
      }
      setArbResult(data as ArbitrageResult);
    } catch (err) {
      setArbError((err as Error).message);
    } finally {
      setLoadingArb(false);
    }
  }

  function handleInspectInCompetitorLab(item: WebSrpItem) {
    saveCompetitorLabTarget({
      productTitle: item.title,
      marketplace: item.marketplace || activeSession?.marketplace || 'shopee',
      price: item.price,
      marketMedianPrice: kpis.medianPrice || null,
      keyword: activeSession?.keyword || '',
      url: item.url,
      shopName: item.shopName || null
    });
    router.push('/seller/competitor-lab');
  }

  function handleSaveToProject(item: WebSrpItem) {
    openProjectPickerModal({
      product: {
        url: item.url,
        title: item.title,
        price: item.price,
        originalPrice: item.originalPrice ?? null,
        marketplace: item.marketplace || activeSession?.marketplace || 'shopee',
        rating: item.rating ?? null,
        reviewCount: item.reviewCount ?? 0,
        soldCount: item.soldCount ?? 0,
        monthlySoldEst: computeMonthlySold(item),
        monthlyRevenueEst: computeRevenue30d(item),
        listingAgeMonths: estimateAgeMonths(item),
        shopName: item.shopName ?? null,
        location: item.location ?? null,
        imageUrl: item.imageUrl ?? null,
        storedImageUrl: item.storedImageUrl ?? null,
        sourceKeyword: activeSession?.keyword || ''
      },
      onSaved: () => {
        setSavedUrls((prev) => ({ ...prev, [item.url]: true }));
      }
    });
  }

  function handleDeleteLocalSession() {
    if (!activeSession) return;
    deleteSession(activeSession.id);
    setStrategy(null);
    setArbResult(null);
    setBucketFilter(null);
  }

  if (sessions.length === 0 || !activeSession) {
    return (
      <div className="space-y-6">
        <section className="ledger-card p-6 space-y-2">
          <h1 className="text-2xl sm:text-[28px] font-bold text-[#1A1918] tracking-tight">
            Riset Pasar &amp; Keyword Penjual
          </h1>
          <p className="text-sm text-[#52524C]">
            Analisis ukuran pasar, peluang listing baru, sweet spot harga, dan selisih 4 marketplace sebelum belanja stok.
          </p>
        </section>

        <section className="ledger-card p-8 text-center space-y-3">
          <Search className="w-8 h-8 mx-auto text-[#D44318]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#1A1918]">Belum ada sesi Riset Pasar di akun Anda</h2>
          <p className="text-xs text-[#52524C] max-w-lg mx-auto leading-relaxed">
            Buka halaman hasil pencarian di Shopee, Tokopedia, Lazada, atau Blibli dengan Chrome Extension terhubung, lalu klik{' '}
            <strong className="text-[#1A1918]">+ Muat lebih banyak (+200)</strong>. Data panen akan langsung tersinkron otomatis ke halaman ini.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => openCopilotWithPrompt('Sarankan 3 riset kata kunci produk rumah tangga dengan margin sehat untuk mulai jualan.')}
              className="btn-primary text-xs min-h-[40px]"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Minta Rekomendasi Keyword (AI)</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Keyword Controls */}
      <section className="ledger-card p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl sm:text-[28px] font-bold text-[#1A1918] tracking-tight">
                Riset Pasar &amp; Keyword Penjual
              </h1>
              {activeSession && <MarketplaceBadge marketplace={activeSession.marketplace} />}
              {activeSession?.source === 'sample' && (
                <span className="px-2.5 py-0.5 rounded-full border border-[#E6E6E0] bg-[#F9F9F7] text-[11px] font-semibold text-[#52524C]">
                  Data Contoh
                </span>
              )}
              {activeSession?.source === 'extension' && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-[11px] font-semibold text-emerald-900">
                  Live Extension
                </span>
              )}
            </div>
            <p className="text-sm text-[#52524C]">
              Analisis ukuran pasar, peluang listing baru, sweet spot harga, dan selisih 4 marketplace sebelum belanja stok.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTitleModalOpen(true)}
              disabled={!activeSession}
              className="btn-secondary text-xs min-h-[40px]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
              <span>Pengaturan Generate Judul</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={!activeSession}
              className="btn-secondary text-xs min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Unduh CSV (16 Kolom)</span>
            </button>
            <button
              type="button"
              onClick={handleCopyPrompt}
              disabled={!activeSession}
              className={`text-xs min-h-[40px] ${copiedPrompt ? 'btn-accent' : 'btn-secondary'}`}
            >
              {copiedPrompt ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{copiedPrompt ? 'Prompt Tersalin' : 'Salin Prompt AI'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                openCopilotWithPrompt(
                  `Bedah peluang masuk untuk keyword "${activeSession?.keyword || ''}" beserta kisaran harga terbaiknya.`
                )
              }
              className="btn-primary text-xs min-h-[40px]"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Konsultasi AI</span>
            </button>
          </div>
        </div>

        {!subscription.isPro && (
          <div className="ledger-subcard px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs border-[#D44318]/25 bg-[#FFF8F5]">
            <span className="text-[#52524C]">
              <strong className="text-[#1A1918]">Paket Gratis:</strong> Riset Pasar hingga {subscription.quotas.maxMarketProductsPerSession} produk per sesi. Upgrade ke Pro untuk panen 200+ produk dan analisis tanpa batas.
            </span>
            <button
              type="button"
              onClick={() => openUpgradeModal('Upgrade ke Pro untuk panen Riset Pasar hingga 200+ produk per sesi.')}
              className="font-semibold text-[#D44318] hover:underline shrink-0 text-left sm:text-right"
            >
              Upgrade ke Pro
            </button>
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-3 border-t border-[#E6E6E0]">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
            <label htmlFor="select-keyword-main" className="text-xs font-semibold text-[#52524C] shrink-0">
              Keyword Aktif:
            </label>
            <select
              id="select-keyword-main"
              value={activeSession?.id || ''}
              onChange={(e) => {
                setActiveSessionId(e.target.value);
                setStrategy(null);
                setArbResult(null);
                setBucketFilter(null);
                if (compareId === e.target.value) setCompareId('');
              }}
              className="field-input font-semibold max-w-md"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.keyword} ({s.marketplace.toUpperCase()} · {s.items.length} produk)
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
            <button
              type="button"
              onClick={handleDeleteLocalSession}
              disabled={!activeSession}
              className="btn-secondary text-xs text-red-700 min-h-[38px]"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hapus Sesi</span>
            </button>
          </div>
        </div>
      </section>

      {/* Focused 4-Tab Switcher (Anti-Fatigue) */}
      <div
        role="tablist"
        aria-label="Bagian Riset Pasar"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-white border border-[#E6E6E0]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
          className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            activeTab === 'overview' ? 'bg-[#1A1918] text-white' : 'text-[#52524C] hover:text-[#1A1918]'
          }`}
        >
          Ringkasan &amp; Grafik
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'products'}
          onClick={() => setActiveTab('products')}
          className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            activeTab === 'products' ? 'bg-[#1A1918] text-white' : 'text-[#52524C] hover:text-[#1A1918]'
          }`}
        >
          Daftar Produk ({filteredTableItems.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ai_compare'}
          onClick={() => setActiveTab('ai_compare')}
          className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            activeTab === 'ai_compare' ? 'bg-[#1A1918] text-white' : 'text-[#52524C] hover:text-[#1A1918]'
          }`}
        >
          AI &amp; Perbandingan
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'trends'}
          onClick={() => setActiveTab('trends')}
          className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            activeTab === 'trends' ? 'bg-[#1A1918] text-white' : 'text-[#52524C] hover:text-[#1A1918]'
          }`}
        >
          Tren Historis ({(
            keywordHistory[activeSession.id] ||
            keywordHistory[`${activeSession.marketplace}::${activeSession.keyword.toLowerCase()}`] ||
            []
          ).length})
        </button>
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Kartu Skor Peluang & 4 Diagnostik Ramah Awam + Compact 4-Metric Strip */}
          <section aria-label="Diagnosis Peluang Pasar Awam" className="ledger-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="w-16 h-16 rounded-2xl bg-[#FFF8F5] border border-[#D44318]/30 flex flex-col items-center justify-center shrink-0">
                  <span className="text-2xl font-normal display-num text-[#161615]">{laypersonOpp.score}</span>
                  <span className="text-[10px] text-[#787871]">/100</span>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-[#161615]">Skor Peluang Pasar</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FFF1EE] text-[#B8320D] border border-[#F6CBBF] text-[11px] font-semibold">
                      {laypersonOpp.statusText}
                    </span>
                  </div>
                  <p className="text-xs text-[#52524C]">{laypersonOpp.verdictSummary}</p>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1 shrink-0 text-[11px] font-semibold">
                {(['berat', 'strategi', 'layak', 'besar'] as const).map((z) => {
                  const labels = { berat: 'Berat', strategi: 'Strategi', layak: 'Layak', besar: 'Besar' };
                  return (
                    <span
                      key={z}
                      className={`px-2.5 py-1 rounded-[8px] text-center border ${
                        laypersonOpp.zoneKey === z
                          ? 'bg-[#161615] text-white border-[#161615]'
                          : 'bg-[#F9F9F7] text-[#52524C] border-[#E7E6E1]'
                      }`}
                    >
                      {labels[z]}
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1 border-t border-[#E6E6E0] text-xs tabular-nums">
              <div className="ledger-subcard px-3.5 py-2.5">
                <span className="text-[11px] text-[#52524C] block">Produk Dianalisis</span>
                <strong className="text-base font-semibold text-[#161615]">{kpis.totalAnalyzed} SKU</strong>
              </div>
              <div className="ledger-subcard px-3.5 py-2.5">
                <span className="text-[11px] text-[#52524C] block">Median Harga</span>
                <strong className="text-base font-semibold text-[#D44318]">{formatRp(kpis.medianPrice)}</strong>
              </div>
              <div className="ledger-subcard px-3.5 py-2.5">
                <span className="text-[11px] text-[#52524C] block">Rentang Harga</span>
                <strong className="text-sm font-semibold text-[#161615]">
                  {formatShortRp(kpis.minPrice)} - {formatShortRp(kpis.maxPrice)}
                </strong>
              </div>
              <div className="ledger-subcard px-3.5 py-2.5">
                <span className="text-[11px] text-[#52524C] block">Rating Rata-rata</span>
                <strong className="text-base font-semibold text-[#161615]">
                  {kpis.avgRating ? `${kpis.avgRating} / 5` : '-'}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {laypersonOpp.subCards.map((sc) => (
                <div key={sc.id} className="ledger-subcard p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#161615]">{sc.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded-[8px] text-[10px] font-semibold tabular-nums ${
                        sc.status === 'green'
                          ? 'bg-[#EBF7EE] text-[#166534]'
                          : sc.status === 'yellow'
                            ? 'bg-[#FEF3C7] text-[#92400E]'
                            : 'bg-[#FDECEC] text-[#B91C1C]'
                      }`}
                    >
                      {sc.score}/100
                    </span>
                  </div>
                  <div className="text-base font-semibold text-[#161615] tabular-nums">{sc.valueText}</div>
                  <div className="text-[11px] text-[#52524C]">{sc.sublabel}</div>
                  <div className="h-1.5 w-full rounded-full bg-[#EAEAE4] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        sc.status === 'green'
                          ? 'bg-[#16A34A]'
                          : sc.status === 'yellow'
                            ? 'bg-[#D97706]'
                            : 'bg-[#DC2626]'
                      }`}
                      style={{ width: `${sc.barPct}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-[#787871]">{sc.benchmarkHint}</div>
                </div>
              ))}
            </div>
          </section>

      {/* 2 Chart Cards with 45deg Hatched Signature */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="ledger-card p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1A1918]">
                Di umur listing mana omzet pasar paling banyak terkumpul?
              </h2>
              <p className="text-xs text-[#52524C] mt-0.5">
                Klik batang grafik untuk menyaring daftar produk di bawah.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#F9F9F7] border border-[#E6E6E0] text-[11px] font-semibold text-[#52524C] shrink-0">
              8 Rentang
            </span>
          </div>

          <div className="ledger-subcard p-3.5 text-xs text-[#1A1918] leading-relaxed">
            {ageTakeaway}
          </div>

          <div className="h-[250px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
              <BarChart
                data={ageChartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 8 }}
                onClick={(state) => {
                  const payload = state?.activePayload?.[0]?.payload as
                    | (typeof ageChartData)[number]
                    | undefined;
                  if (!payload) return;
                  setBucketFilter({ type: 'age', label: payload.label, min: payload.min, max: payload.max });
                  setActiveTab('products');
                }}
              >
                <defs>
                  <pattern
                    id="hatch-vermilion-age"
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
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#52524C', fontWeight: 500 }} />
                <YAxis
                  tickFormatter={(v) => formatShortRp(v).replace('Rp ', '')}
                  tick={{ fontSize: 11, fill: '#52524C' }}
                  width={54}
                />
                <Tooltip
                  formatter={(value: number, name: string) => [
                    formatRp(value),
                    name === 'omzetA' ? activeSession?.keyword || 'Utama' : compareSession?.keyword || 'Pembanding'
                  ]}
                  contentStyle={{
                    border: '1px solid #E6E6E0',
                    borderRadius: 12,
                    fontSize: 12,
                    backgroundColor: '#FFFFFF'
                  }}
                />
                {compareSession && <Legend wrapperStyle={{ fontSize: 11 }} />}
                <Bar
                  dataKey="omzetA"
                  name={activeSession?.keyword || 'Utama'}
                  radius={[6, 6, 0, 0]}
                  className="cursor-pointer"
                >
                  <LabelList
                    dataKey="omzetA"
                    position="top"
                    formatter={(v: number) => (v > 0 ? formatShortRp(v).replace('Rp ', 'Rp') : '')}
                    style={{ fontSize: 10, fill: '#1A1918', fontWeight: 600 }}
                  />
                  {ageChartData.map((entry, idx) => (
                    <Cell
                      key={`age-${idx}`}
                      fill={entry.label === peakAgeLabel ? 'url(#hatch-vermilion-age)' : '#1A1918'}
                    />
                  ))}
                </Bar>
                {compareSession && (
                  <Bar
                    dataKey="omzetB"
                    name={compareSession.keyword}
                    fill="#EAEAE4"
                    stroke="#52524C"
                    strokeWidth={1}
                    radius={[6, 6, 0, 0]}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="ledger-card p-6 space-y-4">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base font-bold text-[#1A1918]">
                Di rentang harga mana produk paling laku dan dominan?
              </h2>
              <p className="text-xs text-[#52524C] mt-0.5">
                Batang bermotif menandai Sweet Spot omzet tertinggi.
              </p>
            </div>
            <div className="inline-flex items-center p-0.5 rounded-full border border-[#E6E6E0] bg-[#F9F9F7]">
              <button
                type="button"
                onClick={() => setPriceScaleMode('standard')}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-full transition-colors ${
                  priceScaleMode === 'standard' ? 'bg-[#1A1918] text-white' : 'text-[#52524C]'
                }`}
              >
                &lt;10rb-200rb+
              </button>
              <button
                type="button"
                onClick={() => setPriceScaleMode('adaptive')}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-full transition-colors ${
                  priceScaleMode === 'adaptive' ? 'bg-[#1A1918] text-white' : 'text-[#52524C]'
                }`}
              >
                Adaptif
              </button>
            </div>
          </div>

          <div className="ledger-subcard p-3.5 text-xs text-[#1A1918] leading-relaxed">
            {priceTakeaway.text}
          </div>

          <div className="h-[250px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
              <BarChart
                data={priceChartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 8 }}
                onClick={(state) => {
                  const payload = state?.activePayload?.[0]?.payload as
                    | (typeof priceChartData)[number]
                    | undefined;
                  if (!payload) return;
                  setBucketFilter({ type: 'price', label: payload.label, min: payload.min, max: payload.max });
                  setActiveTab('products');
                }}
              >
                <defs>
                  <pattern
                    id="hatch-vermilion-price"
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
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#52524C', fontWeight: 500 }} />
                <YAxis
                  tickFormatter={(v) => formatShortRp(v).replace('Rp ', '')}
                  tick={{ fontSize: 11, fill: '#52524C' }}
                  width={54}
                />
                <Tooltip
                  formatter={(value: number, name: string) => [
                    formatRp(value),
                    name === 'omzetA' ? activeSession?.keyword || 'Utama' : compareSession?.keyword || 'Pembanding'
                  ]}
                  contentStyle={{
                    border: '1px solid #E6E6E0',
                    borderRadius: 12,
                    fontSize: 12,
                    backgroundColor: '#FFFFFF'
                  }}
                />
                {compareSession && <Legend wrapperStyle={{ fontSize: 11 }} />}
                <Bar
                  dataKey="omzetA"
                  name={activeSession?.keyword || 'Utama'}
                  radius={[6, 6, 0, 0]}
                  className="cursor-pointer"
                >
                  <LabelList
                    dataKey="omzetA"
                    position="top"
                    formatter={(v: number) => (v > 0 ? formatShortRp(v).replace('Rp ', 'Rp') : '')}
                    style={{ fontSize: 10, fill: '#1A1918', fontWeight: 600 }}
                  />
                  {priceChartData.map((entry, idx) => (
                    <Cell
                      key={`price-${idx}`}
                      fill={
                        entry.label === priceTakeaway.sweetSpotLabel
                          ? 'url(#hatch-vermilion-price)'
                          : '#1A1918'
                      }
                    />
                  ))}
                </Bar>
                {compareSession && (
                  <Bar
                    dataKey="omzetB"
                    name={compareSession.keyword}
                    fill="#EAEAE4"
                    stroke="#52524C"
                    strokeWidth={1}
                    radius={[6, 6, 0, 0]}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
        </div>
      )}

      {activeTab === 'ai_compare' && (
        <div className="space-y-6">
          <section className="ledger-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#1A1918]">Bandingkan Dengan Kata Kunci Lain (VS)</h2>
                <p className="text-xs text-[#52524C]">
                  Pilih kata kunci ke-2 untuk melihat duel head-to-head peluang pasar, omzet rata-rata, dan monopoli.
                </p>
              </div>
              <select
                id="select-keyword-compare"
                aria-label="Bandingkan Dengan Keyword Ke-2 (Opsional)"
                value={compareId}
                onChange={(e) => setCompareId(e.target.value)}
                className="field-input max-w-sm"
              >
                <option value="">-- Tidak dibandingkan --</option>
                {sessions
                  .filter((s) => s.id !== activeSession?.id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.keyword} ({s.marketplace.toUpperCase()} · {s.items.length} produk)
                    </option>
                  ))}
              </select>
            </div>
          </section>

          {keywordVsData && <EntityComparisonVsPanel data={keywordVsData} />}

          {/* AI Market Strategist + Arbitrage 4 Marketplace */}
          <section className="ledger-card p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#1A1918] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
              <span>Validasi Pasar &amp; Arbitrase 4 Marketplace (AI + Exa)</span>
            </h2>
            <p className="text-xs text-[#52524C] mt-1">
              Petakan harga masuk ideal, diferensiasi produk, serta perbandingan langsung ke Shopee, Tokopedia, Lazada, dan Blibli.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleRunMarketStrategist}
              disabled={!activeSession || loadingStrategy}
              className="btn-accent text-xs min-h-[40px]"
            >
              {loadingStrategy ? 'Menganalisis Strategi…' : 'Analisis Strategi Pasar'}
            </button>
            <button
              type="button"
              onClick={handleRunArbitrage}
              disabled={!activeSession || loadingArb}
              className="btn-primary text-xs min-h-[40px]"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{loadingArb ? 'Menyisir 4 Platform…' : 'Cek Arbitrase 4 Marketplace'}</span>
            </button>
          </div>
        </div>

        {(strategyError || arbError) && (
          <div role="alert" className="p-3.5 rounded-[12px] border border-red-200 bg-red-50 text-xs text-red-800">
            {strategyError || arbError}
          </div>
        )}

        {strategy && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-[#E6E6E0]">
            <div className="lg:col-span-7 ledger-subcard p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold text-sm text-[#1A1918]">
                  Rekomendasi Harga Masuk: {formatRp(strategy.recommendedEntryPrice)}
                </span>
                <span className="px-2.5 py-0.5 rounded-full border border-[#E6E6E0] bg-white text-[11px] font-semibold uppercase text-[#52524C]">
                  {strategy.provider}
                </span>
              </div>
              <p className="text-[#1A1918] leading-relaxed">
                <strong>Sweet Spot:</strong> {strategy.sweetSpotReason}
              </p>
              <p className="text-[#1A1918] leading-relaxed">
                <strong>Celah Pasar:</strong> {strategy.marketGap}
              </p>
              <div>
                <strong className="block mb-1 text-[#1A1918]">3 Strategi Diferensiasi Penjual:</strong>
                <ul className="list-disc pl-4 space-y-1 text-[#52524C]">
                  {strategy.differentiationStrategies.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ul>
              </div>
              <p className="rounded-[10px] bg-white border border-[#E6E6E0] p-3 text-[#52524C]">
                <strong className="text-[#1A1918]">Catatan Risiko:</strong> {strategy.riskNote}
              </p>
            </div>

            <div className="lg:col-span-5 ledger-subcard p-5 space-y-3 text-xs">
              <div className="font-bold text-[#1A1918]">
                Referensi Lintas Marketplace Exa ({strategy.exaStatus} · {strategy.exaLatencyMs} ms)
              </div>
              {strategy.exaReferences.length === 0 ? (
                <p className="text-[#52524C]">
                  Tambahkan EXA_API_KEY di server web/.env.local lalu uji pada halaman Kelola API.
                </p>
              ) : (
                <ul className="space-y-2">
                  {strategy.exaReferences.slice(0, 6).map((ref, idx) => (
                    <li key={idx} className="p-2.5 rounded-[10px] bg-white border border-[#E6E6E0]">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <MarketplaceBadge marketplace={ref.marketplace} />
                        {ref.price && <span className="font-semibold text-[#D44318] tabular-nums">{formatRp(ref.price)}</span>}
                      </div>
                      <a
                        href={ref.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[#1A1918] hover:underline line-clamp-2"
                      >
                        {ref.title}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <MarketplaceSearchProgress active={loadingArb} query={activeSession?.keyword} />

        {arbResult && (
          <div className="pt-4 border-t border-[#E6E6E0] space-y-4">
            <div className="ledger-subcard p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <strong className="text-sm text-[#1A1918]">Ringkasan Arbitrase 4 Marketplace</strong>
                <span className="text-[#52524C]">
                  Exa: {arbResult.exaStatus} · AI: {arbResult.provider}
                </span>
              </div>
              <p className="text-[#1A1918]">{arbResult.summaryNote}</p>
              <p className="text-[#52524C]">
                <strong className="text-[#1A1918]">Rekomendasi:</strong> {arbResult.recommendedAction}
              </p>
            </div>

            <FourMarketResultsGrid
              summary={arbResult.marketplaceSummary}
              referencePrice={kpis.medianPrice || null}
              searchQuery={activeSession?.keyword || ''}
            />
          </div>
        )}
      </section>
        </div>
      )}

      {activeTab === 'products' && (
      /* 200+ Products Table */
      <section className="ledger-card p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#1A1918]">
              Peringkat Seluruh Produk ({filteredTableItems.length})
            </h2>
            <p className="text-xs text-[#52524C] mt-0.5">
              Simpan kandidat ke folder Riset Produk, cek kalkulator HPP/ROAS, atau kecualikan outlier.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#52524C] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul atau toko..."
                aria-label="Cari produk pada tabel peringkat"
                className="field-input min-h-[40px] pl-9 pr-3 py-1.5 text-xs w-48"
              />
            </div>

            <select
              aria-label="Filter kriteria produk"
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value as TableFilterKey)}
              className="field-input min-h-[40px] py-1.5 text-xs w-auto"
            >
              <option value="all">Semua Produk</option>
              <option value="trending">Produk Sedang Trend</option>
              <option value="rev_10m">Omzet/bln &ge; Rp10jt</option>
              <option value="new_listing">Listing Baru (&lt; 6 bln)</option>
              <option value="rating_45">Rating &ge; 4.5</option>
            </select>
          </div>
        </div>

        {bucketFilter && (
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D44318]/10 text-[#D44318] font-semibold">
              Filter grafik aktif: {bucketFilter.type === 'age' ? 'Umur' : 'Harga'} {bucketFilter.label}
              <button
                type="button"
                onClick={() => setBucketFilter(null)}
                aria-label="Hapus filter grafik"
                className="p-0.5 rounded-full hover:bg-[#D44318]/20"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </span>
          </div>
        )}

        {(() => {
          const exactCount = filteredTableItems.filter((it) => it.soldDataSource === 'exact_json').length;
          const lowerBoundCount = filteredTableItems.filter((it) => isLowerBoundDomSold(it)).length;
          if (exactCount > 0) {
            return (
              <div className="rounded-[12px] bg-[#EBF7EE] border border-emerald-200 px-3.5 py-2 text-xs text-[#166534] flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Data Aktual 30 Hari &amp; Umur Listing:</strong> {exactCount} dari {filteredTableItems.length} produk menggunakan metrik penjualan 30 hari dan tanggal tayang aktual dari halaman marketplace.
                </span>
              </div>
            );
          }
          if (lowerBoundCount >= 3) {
            return (
              <div className="rounded-[12px] bg-[#F9F9F7] border border-[#E6E6E0] px-3.5 py-2 text-xs text-[#52524C]">
                <strong>Catatan Estimasi DOM ({lowerBoundCount} produk bertanda &gt;=):</strong> Shopee membulatkan tampilan kartu di atas 10 ribu ke teks &quot;10RB+ terjual&quot; sehingga estimasi DOM menampilkan batas bawah yang sama. Reload ekstensi terbaru lalu panen ulang di Shopee untuk menangkap angka terjual 30 hari dan umur aktual.
              </div>
            );
          }
          return null;
        })()}

        <div className="overflow-auto max-h-[640px] border border-[#E6E6E0] rounded-[14px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-[#F9F9F7] border-b border-[#E6E6E0] font-semibold text-[#52524C]">
              <tr>
                <th className="p-3">#</th>
                <th className="p-3 min-w-[230px]">Produk &amp; Toko</th>
                <th className="p-3 text-right">Harga</th>
                <th className="p-3 text-right">Terjual/Bln</th>
                <th className="p-3 text-right">Omzet/Bln (est.)</th>
                <th className="p-3 text-center">Rating / Umur</th>
                <th className="p-3 text-right min-w-[260px]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E0]">
              {pagedRows.map((it, idx) => {
                const isExcluded = excludedSet.has(it.url);
                const isSaved = Boolean(savedUrls[it.url]);
                const mSold = computeMonthlySold(it);
                const rev = computeRevenue30d(it);
                const age = estimateAgeMonths(it);
                const isExactSold = it.soldDataSource === 'exact_json';
                const isExactAge = it.ageDataSource === 'exact_ctime';
                const isLowerBound = isLowerBoundDomSold(it);
                const totalSoldNum = Math.max(0, Math.round(Number(it.soldCount) || 0));

                return (
                  <tr key={it.url} className={isExcluded ? 'bg-[#F4F4F2] opacity-60' : 'bg-white hover:bg-[#F9F9F7]'}>
                    <td className="p-3 font-semibold tabular-nums text-[#52524C]">{tableStartIndex + idx + 1}</td>
                    <td className="p-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <ProductThumbnail
                          storedImageUrl={it.storedImageUrl}
                          imageUrl={it.imageUrl}
                          title={it.title}
                          marketplace={it.marketplace}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <a
                            href={it.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[#1A1918] hover:underline line-clamp-2"
                          >
                            {it.title}
                          </a>
                          <div className="text-[11px] text-[#52524C] mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span>{it.shopName || 'Toko Marketplace'}</span>
                            {it.location && <span>· {it.location}</span>}
                            {it.isOfficial && (
                              <span className="px-1.5 py-0.5 rounded-[6px] bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-800">
                                Official/Mall
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3 text-right font-semibold text-[#1A1918] tabular-nums whitespace-nowrap">
                      {formatRp(it.price)}
                    </td>
                    <td
                      className="p-3 text-right tabular-nums whitespace-nowrap text-[#52524C]"
                      title={
                        isExactSold
                          ? `Data aktual 30 hari dari marketplace (total ${totalSoldNum.toLocaleString('id-ID')} terjual)`
                          : isLowerBound
                            ? `Batas bawah estimasi DOM karena marketplace membulatkan kartu ke ${formatCompactSoldCount(totalSoldNum, true)}. Panen ulang dengan ekstensi terbaru untuk angka 30 hari aktual.`
                            : `Estimasi bulanan dari total ${totalSoldNum.toLocaleString('id-ID')} terjual`
                      }
                    >
                      <div className={`font-semibold ${isExactSold ? 'text-[#166534]' : 'text-[#1A1918]'}`}>
                        {isExactSold
                          ? mSold.toLocaleString('id-ID')
                          : isLowerBound
                            ? `>= ${mSold.toLocaleString('id-ID')}`
                            : `~${mSold.toLocaleString('id-ID')}`}
                      </div>
                      {totalSoldNum > 0 && (
                        <div className="text-[10px] text-[#52524C]">
                          {isExactSold
                            ? `Total ${totalSoldNum.toLocaleString('id-ID')} · Aktual`
                            : isLowerBound
                              ? `Total ${formatCompactSoldCount(totalSoldNum, true)} (est. DOM)`
                              : `Total ${totalSoldNum.toLocaleString('id-ID')}`}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-right font-semibold text-[#D44318] tabular-nums whitespace-nowrap">
                      {isExactSold ? formatShortRp(rev) : isLowerBound ? `>= ${formatShortRp(rev)}` : `~${formatShortRp(rev)}`}
                    </td>
                    <td
                      className="p-3 text-center whitespace-nowrap tabular-nums text-[#52524C]"
                      title={
                        isExactAge
                          ? `Umur aktual dihitung dari tanggal tayang listing (${it.listedDate || '-'})`
                          : 'Estimasi heuristik umur listing (tanggal upload tidak tersedia di tampilan kartu DOM)'
                      }
                    >
                      <div>{it.rating ? `${it.rating} / 5` : '-'}</div>
                      <div className="text-[11px]">{isExactAge ? `${age} bln` : `~${age} bln`}</div>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <Link
                          href={`/riset-pasar/detail?source=market&sessionId=${encodeURIComponent(activeSession.id)}&itemId=${encodeURIComponent(it.url)}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#1A1918] text-white hover:bg-[#32302E] text-[11px] font-semibold whitespace-nowrap"
                        >
                          <span>Detail Produk</span>
                          <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleSaveToProject(it)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-[11px] font-semibold ${
                            isSaved
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-white border-[#E6E6E0] text-[#1A1918] hover:border-[#1A1918]'
                          }`}
                        >
                          {isSaved ? <Check className="w-3 h-3" aria-hidden="true" /> : <Plus className="w-3 h-3" aria-hidden="true" />}
                          <span>{isSaved ? 'Disimpan' : 'Riset Produk'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openRoasModal({
                              productTitle: it.title,
                              marketplace: (it.marketplace as 'shopee' | 'tokopedia' | 'lazada' | 'blibli') || 'shopee',
                              sellingPrice: it.price,
                              marketMedianPrice: kpis.medianPrice || null
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[#E6E6E0] bg-white hover:border-[#1A1918] text-[11px] font-semibold text-[#1A1918]"
                        >
                          <Calculator className="w-3 h-3" aria-hidden="true" />
                          <span>HPP</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInspectInCompetitorLab(it)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[#E6E6E0] bg-white hover:border-[#1A1918] text-[11px] font-semibold text-[#1A1918]"
                        >
                          <FlaskConical className="w-3 h-3" aria-hidden="true" />
                          <span>Bedah</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleExclude(it.url)}
                          aria-label={isExcluded ? 'Tampilkan kembali produk ini' : 'Kecualikan produk ini'}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[#E6E6E0] bg-white hover:bg-[#F9F9F7] text-[11px] font-medium text-[#52524C]"
                        >
                          {isExcluded ? <Eye className="w-3 h-3" aria-hidden="true" /> : <EyeOff className="w-3 h-3" aria-hidden="true" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <LedgerPagination
          totalItems={filteredTableItems.length}
          currentPage={safeTablePage}
          pageSize={tablePageSize}
          onPageChange={setTablePage}
          onPageSizeChange={(sz) => {
            setTablePageSize(sz);
            setTablePage(1);
          }}
          itemLabel="produk"
        />
      </section>
      )}

      {activeTab === 'trends' && (
        <HistoricalTrendDiffPanel
          mode="keyword"
          title={`${activeSession.keyword} (${activeSession.marketplace.toUpperCase()})`}
          snapshots={
            keywordHistory[activeSession.id] ||
            keywordHistory[`${activeSession.marketplace}::${activeSession.keyword.toLowerCase()}`] ||
            []
          }
          onCaptureSnapshot={() => captureKeywordSnapshot(activeSession, { forceSnapshot: true })}
        />
      )}

      <TitleGeneratorModal
        open={titleModalOpen}
        onClose={() => setTitleModalOpen(false)}
        contextLabel={activeSession?.keyword || 'Riset Pasar'}
        marketplace={activeSession?.marketplace || 'shopee'}
        seedTitles={(activeSession?.items || []).map((it) => it.title)}
        competitorPrices={(activeSession?.items || []).map((it) => it.price)}
      />
    </div>
  );
}
