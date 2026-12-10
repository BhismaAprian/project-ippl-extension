'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Calculator,
  CheckCircle2,
  FlaskConical,
  Globe,
  Search,
  Sparkles
} from 'lucide-react';
import {
  calculateMarginAndRoas,
  evaluatePricePosition,
  findRelevantMarketMedian,
  formatRp,
  MARKETPLACE_FEE_PRESETS,
  type MarginSimulationInput
} from '@/lib/market-analytics';
import { MARKETPLACE_BRANDS, MARKETPLACE_BRAND_ORDER } from '@/lib/marketplace-brand';
import { buildCompetitorLabCopilotContext } from '@/lib/copilot-context-builder';
import {
  loadCompetitorLabTarget,
  type CompetitorLabTarget
} from '@/lib/session-store';
import { MarketplaceSearchProgress } from '@/components/MarketplaceSearchProgress';
import { FourMarketResultsGrid, type FourMarketSummaryRow } from '@/components/FourMarketResultsGrid';
import { ReviewAuditStudio } from '@/components/ReviewAuditStudio';
import { useWorkspace } from '@/components/WorkspaceContext';

interface MarginAdvisorResult {
  provider: string;
  priceStatus: 'OVERPRICED' | 'UNDERPRICED' | 'COMPETITIVE' | 'NO_MARKET_DATA';
  diffPct: number;
  warningLabel: string;
  tone: 'danger' | 'warning' | 'healthy' | 'neutral';
  optimalPriceRange: { min: number; max: number };
  maxAdSpendPerUnit: number;
  rationale: string;
  bundlingStrategies: string[];
}

export default function CompetitorLabPage() {
  const { sessions, shops, projects, reviewIntelligenceMap, setActivePageContext, openCopilotWithPrompt } = useWorkspace();

  const [target, setTarget] = useState<CompetitorLabTarget | null>(null);
  const [productTitle, setProductTitle] = useState('');
  const [marketMedianPrice, setMarketMedianPrice] = useState<number | null>(null);
  const [marketMinPrice, setMarketMinPrice] = useState<number | null>(null);
  const [marketMaxPrice, setMarketMaxPrice] = useState<number | null>(null);
  const [medianSourceNote, setMedianSourceNote] = useState<string>('');
  const [seedProductReviews, setSeedProductReviews] = useState<
    Array<{ text: string; rating?: number; starRating?: number; variant?: string | null }>
  >([]);

  const [searchingMarket, setSearchingMarket] = useState(false);
  const [marketCheckResult, setMarketCheckResult] = useState<{
    summaryNote: string;
    recommendedAction: string;
    marketplaceSummary: FourMarketSummaryRow[];
  } | null>(null);
  const [marketCheckError, setMarketCheckError] = useState<string | null>(null);

  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorResult, setAdvisorResult] = useState<MarginAdvisorResult | null>(null);
  const [advisorError, setAdvisorError] = useState<string | null>(null);
  const [activeLabTab, setActiveLabTab] = useState<'calculator' | 'reviews'>('calculator');

  const [simInput, setSimInput] = useState<MarginSimulationInput>({
    marketplace: 'shopee',
    sellingPrice: 50000,
    cogs: 25000,
    adminFeePct: 8.0,
    promoFeePct: 4.0,
    packagingCost: 2000,
    otherCost: 1000,
    targetProfitMarginPct: 20
  });

  useEffect(() => {
    const saved = loadCompetitorLabTarget();
    if (saved) {
      setTarget(saved);
      setProductTitle(saved.productTitle);
      const refPrice = saved.price || saved.marketMedianPrice || 50000;
      setSimInput((prev) => ({
        ...prev,
        marketplace:
          saved.marketplace === 'tokopedia' ||
          saved.marketplace === 'lazada' ||
          saved.marketplace === 'blibli'
            ? saved.marketplace
            : 'shopee',
        sellingPrice: refPrice,
        cogs: Math.round(refPrice * 0.5)
      }));

      // Validasi agar median dari sesi lama tidak salah kategori
      const matched = findRelevantMarketMedian(saved.productTitle, refPrice, sessions, shops);
      if (saved.marketMedianPrice && saved.marketMedianPrice > 0) {
        const ratioOk =
          refPrice <= 0 ||
          (saved.marketMedianPrice >= refPrice * 0.25 && saved.marketMedianPrice <= refPrice * 4);
        if (ratioOk) {
          setMarketMedianPrice(saved.marketMedianPrice);
          setMedianSourceNote('Dari konteks produk terpilih');
        } else if (matched.medianPrice) {
          setMarketMedianPrice(matched.medianPrice);
          setMedianSourceNote(`Dicocokkan dari ${matched.matchedSource} (${matched.sampleCount} SKU)`);
        } else {
          setMarketMedianPrice(null);
          setMedianSourceNote('Kategori produk berbeda dari sesi lain. Klik Cek Harga Pasar 4 Marketplace.');
        }
      } else if (matched.medianPrice) {
        setMarketMedianPrice(matched.medianPrice);
        setMedianSourceNote(`Dicocokkan dari ${matched.matchedSource} (${matched.sampleCount} SKU)`);
      }

      if (Array.isArray(saved.reviews) && saved.reviews.length > 0) {
        setSeedProductReviews(saved.reviews);
      }
      return;
    }

    // Jika belum ada target eksplisit, gunakan produk nyata pertama dari project user (jika ada)
    const firstProjProd = projects[0]?.products?.[0];
    if (firstProjProd) {
      setProductTitle(firstProjProd.title);
      const refPrice = firstProjProd.price || 50000;
      setSimInput((prev) => ({
        ...prev,
        sellingPrice: refPrice,
        cogs: firstProjProd.cogsEstimate || Math.round(refPrice * 0.5)
      }));
      const matched = findRelevantMarketMedian(firstProjProd.title, refPrice, sessions, shops);
      if (matched.medianPrice) {
        setMarketMedianPrice(matched.medianPrice);
        setMedianSourceNote(`Dicocokkan dari ${matched.matchedSource} (${matched.sampleCount} SKU)`);
      }
      if (Array.isArray(firstProjProd.lowStarReviews) && firstProjProd.lowStarReviews.length > 0) {
        setSeedProductReviews(firstProjProd.lowStarReviews);
      }
    }
  }, [projects, sessions, shops]);

  const matchedReviewRecord = useMemo(() => {
    const cleanTargetUrl = (target?.url || '').split('?')[0].toLowerCase();
    const cleanTitle = productTitle.trim().toLowerCase();
    return (
      Object.values(reviewIntelligenceMap).find((rec) => {
        if (cleanTargetUrl && rec.sourceUrl && rec.sourceUrl.split('?')[0].toLowerCase() === cleanTargetUrl) {
          return true;
        }
        return Boolean(cleanTitle && rec.entityTitle.toLowerCase() === cleanTitle);
      }) || null
    );
  }, [reviewIntelligenceMap, target?.url, productTitle]);

  const margin = useMemo(
    () => calculateMarginAndRoas(simInput, marketMedianPrice),
    [simInput, marketMedianPrice]
  );

  const priceEval = useMemo(
    () =>
      evaluatePricePosition(
        simInput.sellingPrice,
        marketMedianPrice,
        marketMinPrice,
        marketMaxPrice
      ),
    [simInput.sellingPrice, marketMedianPrice, marketMinPrice, marketMaxPrice]
  );

  useEffect(() => {
    setActivePageContext(
      buildCompetitorLabCopilotContext({
        productTitle: productTitle || 'Produk Belum Dipilih',
        marketplace: simInput.marketplace,
        sellingPrice: simInput.sellingPrice,
        marketMedianPrice,
        margin,
        complaintTotal: matchedReviewRecord
          ? (matchedReviewRecord.ratingDistribution['1'] || 0) + (matchedReviewRecord.ratingDistribution['2'] || 0)
          : seedProductReviews.length,
        variantSummary: []
      })
    );
  }, [
    productTitle,
    simInput.marketplace,
    simInput.sellingPrice,
    marketMedianPrice,
    margin,
    matchedReviewRecord,
    seedProductReviews.length,
    setActivePageContext
  ]);

  function handlePresetChange(mp: MarginSimulationInput['marketplace']) {
    const preset = MARKETPLACE_FEE_PRESETS[mp];
    setSimInput((prev) => ({
      ...prev,
      marketplace: mp,
      adminFeePct: preset.adminFeePct,
      promoFeePct: preset.promoFeePct
    }));
  }

  async function handleCheck4MarketForProduct() {
    const q = productTitle.trim();
    if (!q || searchingMarket) return;
    setSearchingMarket(true);
    setMarketCheckError(null);
    try {
      const res = await fetch('/api/ai/arbitrage-finder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          mode: 'seller',
          referencePrice: simInput.sellingPrice,
          targetCogs: simInput.cogs,
          marketplace: simInput.marketplace
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal menarik harga pasar 4 marketplace.');
      }
      if (data.arbitrage?.medianPrice > 0) {
        setMarketMedianPrice(Math.round(Number(data.arbitrage.medianPrice)));
        setMarketMinPrice(data.arbitrage.lowestPrice ? Math.round(Number(data.arbitrage.lowestPrice)) : null);
        setMarketMaxPrice(data.arbitrage.highestPrice ? Math.round(Number(data.arbitrage.highestPrice)) : null);
        setMedianSourceNote(`Exa Deep Search 4 Marketplace (${data.exaStatus})`);
      } else {
        setMedianSourceNote(`Exa: ${data.exaStatus} (belum ada harga eksplisit di indeks)`);
      }
      setMarketCheckResult({
        summaryNote: data.summaryNote || '',
        recommendedAction: data.recommendedAction || '',
        marketplaceSummary: Array.isArray(data.marketplaceSummary) ? data.marketplaceSummary : []
      });
    } catch (err) {
      setMarketCheckError((err as Error).message);
    } finally {
      setSearchingMarket(false);
    }
  }

  async function handleRunMarginAdvisor() {
    if (advisorLoading) return;
    setAdvisorLoading(true);
    setAdvisorError(null);
    try {
      const res = await fetch('/api/ai/margin-advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productTitle: productTitle.trim(),
          marketplace: simInput.marketplace,
          sellingPrice: simInput.sellingPrice,
          cogs: simInput.cogs,
          adminFeePct: simInput.adminFeePct,
          promoFeePct: simInput.promoFeePct,
          packagingCost: simInput.packagingCost,
          otherCost: simInput.otherCost,
          targetProfitMarginPct: simInput.targetProfitMarginPct,
          marketMedianPrice,
          marketMinPrice,
          marketMaxPrice
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal menjalankan evaluator harga AI.');
      }
      setAdvisorResult(data as MarginAdvisorResult);
    } catch (err) {
      setAdvisorError((err as Error).message);
    } finally {
      setAdvisorLoading(false);
    }
  }

  const priceWarnBannerCls =
    priceEval.tone === 'danger'
      ? 'bg-[#FDECEC] text-[#B91C1C] border-red-200'
      : priceEval.tone === 'warning'
        ? 'bg-[#FEF3C7] text-[#92400E] border-amber-200'
        : priceEval.tone === 'healthy'
          ? 'bg-[#EBF7EE] text-[#166534] border-emerald-200'
          : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0]';

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="ledger-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-[#D44318]" aria-hidden="true" />
            <h1 className="text-2xl sm:text-[28px] font-bold text-[#1A1918] tracking-tight">
              Kalkulator HPP Cerdas &amp; Peta Keluhan Nyata
            </h1>
          </div>
          <p className="text-sm text-[#52524C]">
            Cek posisi harga jual terhadap 4 marketplace (Overpriced vs Kompetitif), hitung untung bersih/ROAS, dan bedah keluhan nyata pembeli.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            openCopilotWithPrompt(
              `Dengan harga jual ${formatRp(simInput.sellingPrice)}, HPP ${formatRp(simInput.cogs)}, median pasar ${marketMedianPrice ? formatRp(marketMedianPrice) : 'belum dicek'}, dan margin bersih ${margin.netMarginPct}%, apakah struktur harga produk "${productTitle || 'ini'}" sehat?`
            )
          }
          className="btn-secondary text-xs min-h-[40px] shrink-0"
        >
          <Bot className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Tanya Copilot HPP</span>
        </button>
      </section>

      {/* Focused 2-Tab Switcher (Anti-Fatigue) */}
      <div
        role="tablist"
        aria-label="Bagian Kalkulator HPP & Ulasan"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-white border border-[#E7E6E1]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeLabTab === 'calculator'}
          onClick={() => setActiveLabTab('calculator')}
          className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            activeLabTab === 'calculator'
              ? 'bg-[#161615] text-white'
              : 'text-[#52524C] hover:text-[#161615]'
          }`}
        >
          Kalkulator HPP &amp; Harga AI
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeLabTab === 'reviews'}
          onClick={() => setActiveLabTab('reviews')}
          className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            activeLabTab === 'reviews'
              ? 'bg-[#161615] text-white'
              : 'text-[#52524C] hover:text-[#161615]'
          }`}
        >
          Pusat Ulasan &amp; SEO
        </button>
      </div>

      {/* Panel 1: Simulator Margin Bersih & Peringatan Harga AI */}
      {activeLabTab === 'calculator' ? (
      <section className="ledger-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E6E6E0]">
          <div>
            <h2 className="text-base font-bold text-[#1A1918] flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
              <span>Simulator HPP, Margin Bersih &amp; Peringatan Harga Pasar</span>
            </h2>
            <p className="text-xs text-[#52524C] mt-0.5">
              Pilih marketplace tujuan lalu cocokkan harga jual terhadap penawaran nyata 4 marketplace.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MARKETPLACE_BRAND_ORDER.map((mp) => {
              const brand = MARKETPLACE_BRANDS[mp];
              const active = simInput.marketplace === mp;
              return (
                <button
                  key={mp}
                  type="button"
                  onClick={() => handlePresetChange(mp)}
                  className="px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors"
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
            <button
              type="button"
              onClick={() => handlePresetChange('custom')}
              className={`px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors ${
                simInput.marketplace === 'custom'
                  ? 'bg-[#1A1918] text-white border-[#1A1918]'
                  : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0]'
              }`}
            >
              Custom
            </button>
          </div>
        </div>

        {/* Nama Produk + Tombol Cek 4 Marketplace + Evaluasi AI */}
        <div className="ledger-subcard p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label htmlFor="lab-prod-title-main" className="block text-xs font-semibold text-[#52524C] mb-1.5">
              Nama Produk yang Dihitung
            </label>
            <input
              id="lab-prod-title-main"
              type="text"
              value={productTitle}
              onChange={(e) => setProductTitle(e.target.value)}
              placeholder="Ketik nama produk, mis. Hijab Voal Segiempat 115x115"
              className="field-input font-semibold bg-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCheck4MarketForProduct}
              disabled={!productTitle.trim() || searchingMarket}
              className="btn-secondary text-xs min-h-[42px]"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{searchingMarket ? 'Memindai 4 MP…' : 'Cek Harga Pasar Produk Ini (4 Marketplace)'}</span>
            </button>
            <button
              type="button"
              onClick={handleRunMarginAdvisor}
              disabled={advisorLoading}
              className="btn-primary text-xs min-h-[42px]"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{advisorLoading ? 'Mengevaluasi AI…' : 'Evaluasi Harga & Margin (AI)'}</span>
            </button>
          </div>
        </div>

        <MarketplaceSearchProgress active={searchingMarket} query={productTitle} />

        {marketCheckError && (
          <div role="alert" className="p-3 rounded-[10px] bg-[#FDECEC] text-[#B91C1C] text-xs font-medium">
            {marketCheckError}
          </div>
        )}

        {marketCheckResult && (
          <div className="space-y-3">
            <FourMarketResultsGrid
              summary={marketCheckResult.marketplaceSummary}
              referencePrice={simInput.sellingPrice}
              searchQuery={productTitle}
            />
            <p className="text-xs text-[#52524C]">
              <strong className="text-[#1A1918]">Ringkasan Exa Deep Search:</strong> {marketCheckResult.summaryNote}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3.5 content-start">
            <div>
              <label htmlFor="sim-price" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Harga Jual (Rp)
              </label>
              <input
                id="sim-price"
                type="number"
                min={0}
                value={simInput.sellingPrice}
                onChange={(e) => setSimInput((p) => ({ ...p, sellingPrice: Number(e.target.value) || 0 }))}
                className="field-input tabular-nums font-semibold"
              />
            </div>
            <div>
              <label htmlFor="sim-cogs" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                HPP / Modal (Rp)
              </label>
              <input
                id="sim-cogs"
                type="number"
                min={0}
                value={simInput.cogs}
                onChange={(e) => setSimInput((p) => ({ ...p, cogs: Number(e.target.value) || 0 }))}
                className="field-input tabular-nums font-semibold"
              />
            </div>
            <div>
              <label htmlFor="sim-median" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Median Pasar (Rp)
              </label>
              <input
                id="sim-median"
                type="number"
                min={0}
                value={marketMedianPrice ?? 0}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  setMarketMedianPrice(val > 0 ? val : null);
                  setMedianSourceNote('Diisi manual oleh pengguna');
                }}
                className="field-input tabular-nums"
              />
              {medianSourceNote && (
                <p className="text-[10px] text-[#52524C] mt-1 leading-snug">{medianSourceNote}</p>
              )}
            </div>
            <div>
              <label htmlFor="sim-admin" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Biaya Admin (%)
              </label>
              <input
                id="sim-admin"
                type="number"
                step="0.5"
                min={0}
                max={50}
                value={simInput.adminFeePct}
                onChange={(e) => setSimInput((p) => ({ ...p, adminFeePct: Number(e.target.value) || 0 }))}
                className="field-input tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sim-promo" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Biaya Promo (%)
              </label>
              <input
                id="sim-promo"
                type="number"
                step="0.5"
                min={0}
                max={50}
                value={simInput.promoFeePct}
                onChange={(e) => setSimInput((p) => ({ ...p, promoFeePct: Number(e.target.value) || 0 }))}
                className="field-input tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sim-pack" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Kemasan &amp; Lainnya (Rp)
              </label>
              <input
                id="sim-pack"
                type="number"
                min={0}
                value={simInput.packagingCost + simInput.otherCost}
                onChange={(e) =>
                  setSimInput((p) => ({ ...p, packagingCost: Number(e.target.value) || 0, otherCost: 0 }))
                }
                className="field-input tabular-nums"
              />
            </div>
          </div>

          {/* Clean Light Bento Simulation Result Card + Price Warning Badge */}
          <div className="lg:col-span-5 ledger-highlight-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-[#1A1918] block">Hasil Hitung Keuntungan Produk</span>
                <span className="text-[11px] text-[#52524C]">Perkiraan untung bersih per 1 barang terjual</span>
              </div>
              <span className="px-2.5 py-1 rounded-[8px] bg-[#F9F9F7] border border-[#E6E6E0] text-[#1A1918] font-bold text-xs">
                {margin.healthStatus}
              </span>
            </div>

            {/* Lencana Peringatan Harga Tegas */}
            <div className={`px-3.5 py-2.5 rounded-[10px] border text-xs font-bold flex items-center gap-2 ${priceWarnBannerCls}`}>
              {priceEval.tone === 'healthy' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{priceEval.warningLabel}</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="ledger-subcard p-3">
                <div className="text-[11px] text-[#52524C]">Untung Bersih / Pcs</div>
                <div className="text-xl display-num text-[#1A1918] mt-0.5">
                  {formatRp(margin.netContribution)}
                </div>
                <div className="text-xs font-semibold text-[#D44318] tabular-nums">
                  Margin {margin.netMarginPct}%
                </div>
              </div>
              <div className="ledger-subcard p-3">
                <div className="text-[11px] text-[#52524C]">Minimal Hasil Iklan (ROAS)</div>
                <div className="text-xl display-num text-[#1A1918] mt-0.5">
                  {margin.breakEvenRoas ? `${margin.breakEvenRoas}x` : '-'}
                </div>
                <div className="text-[11px] text-[#52524C] tabular-nums">
                  Batas biaya iklan: {formatRp(margin.maxCpaIdr)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#52524C] tabular-nums">
                <span>Porsi Margin Bersih terhadap Harga Jual</span>
                <span className="font-semibold text-[#1A1918]">{Math.max(0, margin.netMarginPct)}%</span>
              </div>
              <div className="h-2.5 w-full rounded-[6px] overflow-hidden hatch-neutral border border-[#E6E6E0]/70">
                <div
                  className="h-full hatch-vermilion rounded-[5px]"
                  style={{ width: `${Math.max(4, Math.min(100, margin.netMarginPct))}%` }}
                />
              </div>
            </div>

            <div className="text-xs text-[#52524C] space-y-1 pt-1 border-t border-[#E6E6E0]">
              <div>
                <strong className="text-[#1A1918]">Potongan Marketplace ({margin.totalFeePct}%):</strong>{' '}
                {formatRp(margin.totalPlatformFee)}
              </div>
              <div>
                <strong className="text-[#1A1918]">Dibanding Harga Pasar:</strong> {margin.vsMedianLabel}
              </div>
              <p className="pt-1 text-[#52524C]">{margin.healthNote}</p>
            </div>
          </div>
        </div>

        {advisorError && (
          <div role="alert" className="p-3.5 rounded-[12px] bg-[#FDECEC] border border-red-200 text-xs text-[#B91C1C]">
            {advisorError}
          </div>
        )}

        {advisorResult && (
          <div className="ledger-subcard p-5 space-y-3 border border-[#E6E6E0] text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
                <strong className="text-sm text-[#1A1918]">
                  Rekomendasi Harga &amp; Margin AI ({advisorResult.provider})
                </strong>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#E6E6E0] text-[11px] font-semibold text-[#1A1918] tabular-nums">
                Harga Optimal: {formatRp(advisorResult.optimalPriceRange.min)} - {formatRp(advisorResult.optimalPriceRange.max)}
              </span>
            </div>
            <p className="text-[#1A1918] leading-relaxed">{advisorResult.rationale}</p>
            <div>
              <strong className="text-[#1A1918] block mb-1">Strategi Bundling &amp; Varian Realistis:</strong>
              <ul className="list-disc pl-4 space-y-1 text-[#52524C]">
                {advisorResult.bundlingStrategies.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
      ) : (
      /* Panel 2: Pusat Ulasan Nyata & Strategi Listing (Database + AI) */
      <ReviewAuditStudio
        entityType="product"
        entityKey={matchedReviewRecord?.entityKey}
        entityTitle={productTitle || 'Produk Belum Dipilih'}
        marketplace={target?.marketplace || simInput.marketplace}
        sourceUrl={target?.url || null}
        storedImageUrl={matchedReviewRecord?.storedImageUrl || null}
        sellingPrice={simInput.sellingPrice}
        marketMedianPrice={marketMedianPrice}
        seedReviews={seedProductReviews}
      />
      )}
    </div>
  );
}
