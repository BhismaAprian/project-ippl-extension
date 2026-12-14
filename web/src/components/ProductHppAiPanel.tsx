'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  Globe,
  Save,
  Sparkles
} from 'lucide-react';
import {
  calculateMarginAndRoas,
  computeProductCrossMarketSpread,
  evaluatePricePosition,
  formatRp,
  formatShortRp,
  MARKETPLACE_FEE_PRESETS,
  type MarginSimulationInput
} from '@/lib/market-analytics';
import { MARKETPLACE_BRANDS, MARKETPLACE_BRAND_ORDER } from '@/lib/marketplace-brand';
import { MarketplaceSearchProgress } from '@/components/MarketplaceSearchProgress';
import { FourMarketResultsGrid, type FourMarketSummaryRow } from '@/components/FourMarketResultsGrid';

export interface MarginAdvisorResult {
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

export interface ProductHppLiveMetrics {
  sellingPrice: number;
  cogs: number;
  netContribution: number;
  netMarginPct: number;
  estMonthlyProfit: number;
  breakEvenRoas: number | null;
}

interface ProductHppAiPanelProps {
  productTitle: string;
  initialMarketplace: MarginSimulationInput['marketplace'];
  initialSellingPrice: number;
  initialCogs?: number | null;
  monthlySoldEst?: number;
  initialMarketMedianPrice?: number | null;
  initialMarketMinPrice?: number | null;
  initialMarketMaxPrice?: number | null;
  medianSourceHint?: string;
  onSaveCogs?: (nextCogs: number) => void;
  onLiveMetricsChange?: (metrics: ProductHppLiveMetrics) => void;
  onCrossMarketChecked?: (
    spread: {
      checkedAt: string;
      minPrice: number;
      maxPrice: number;
      medianPrice: number;
      spreadPct: number;
      offersCount: number;
      marketplaces: string[];
    },
    result: {
      summaryNote: string;
      recommendedAction: string;
      marketplaceSummary: FourMarketSummaryRow[];
    }
  ) => void;
  onAskCopilot?: (prompt: string) => void;
}

export function ProductHppAiPanel({
  productTitle,
  initialMarketplace,
  initialSellingPrice,
  initialCogs = null,
  monthlySoldEst = 0,
  initialMarketMedianPrice = null,
  initialMarketMinPrice = null,
  initialMarketMaxPrice = null,
  medianSourceHint = '',
  onSaveCogs,
  onLiveMetricsChange,
  onCrossMarketChecked,
  onAskCopilot
}: ProductHppAiPanelProps) {
  const safeInitMp: MarginSimulationInput['marketplace'] =
    initialMarketplace === 'tokopedia' ||
    initialMarketplace === 'lazada' ||
    initialMarketplace === 'blibli' ||
    initialMarketplace === 'custom'
      ? initialMarketplace
      : 'shopee';
  const initPreset = MARKETPLACE_FEE_PRESETS[safeInitMp] || MARKETPLACE_FEE_PRESETS.shopee;
  const safePrice = Math.max(100, Math.round(initialSellingPrice || 50000));
  const safeCogs =
    initialCogs !== null && initialCogs !== undefined && initialCogs > 0
      ? Math.round(initialCogs)
      : Math.round(safePrice * 0.52);

  const [simInput, setSimInput] = useState<MarginSimulationInput>({
    marketplace: safeInitMp,
    sellingPrice: safePrice,
    cogs: safeCogs,
    adminFeePct: initPreset.adminFeePct,
    promoFeePct: initPreset.promoFeePct,
    packagingCost: 2000,
    otherCost: 1000,
    targetProfitMarginPct: 20
  });

  const [marketMedianPrice, setMarketMedianPrice] = useState<number | null>(initialMarketMedianPrice);
  const [marketMinPrice, setMarketMinPrice] = useState<number | null>(initialMarketMinPrice);
  const [marketMaxPrice, setMarketMaxPrice] = useState<number | null>(initialMarketMaxPrice);
  const [medianSourceNote, setMedianSourceNote] = useState<string>(medianSourceHint);

  const [savedNotice, setSavedNotice] = useState(false);
  const [searchingMarket, setSearchingMarket] = useState(false);
  const [marketCheckError, setMarketCheckError] = useState<string | null>(null);
  const [marketCheckResult, setMarketCheckResult] = useState<{
    summaryNote: string;
    recommendedAction: string;
    marketplaceSummary: FourMarketSummaryRow[];
  } | null>(null);

  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorError, setAdvisorError] = useState<string | null>(null);
  const [advisorResult, setAdvisorResult] = useState<MarginAdvisorResult | null>(null);

  useEffect(() => {
    const preset = MARKETPLACE_FEE_PRESETS[safeInitMp] || MARKETPLACE_FEE_PRESETS.shopee;
    setSimInput((prev) => ({
      ...prev,
      marketplace: safeInitMp,
      sellingPrice: safePrice,
      cogs: safeCogs,
      adminFeePct: preset.adminFeePct,
      promoFeePct: preset.promoFeePct
    }));
  }, [safeInitMp, safePrice, safeCogs]);

  useEffect(() => {
    setMarketMedianPrice(initialMarketMedianPrice);
    setMarketMinPrice(initialMarketMinPrice);
    setMarketMaxPrice(initialMarketMaxPrice);
    setMedianSourceNote(medianSourceHint);
  }, [initialMarketMedianPrice, initialMarketMinPrice, initialMarketMaxPrice, medianSourceHint]);

  const margin = useMemo(
    () => calculateMarginAndRoas(simInput, marketMedianPrice),
    [simInput, marketMedianPrice]
  );

  const priceEval = useMemo(
    () => evaluatePricePosition(simInput.sellingPrice, marketMedianPrice, marketMinPrice, marketMaxPrice),
    [simInput.sellingPrice, marketMedianPrice, marketMinPrice, marketMaxPrice]
  );

  const estMonthlyProfit = useMemo(
    () => Math.round(margin.netContribution * Math.max(0, monthlySoldEst || 0)),
    [margin.netContribution, monthlySoldEst]
  );

  useEffect(() => {
    onLiveMetricsChange?.({
      sellingPrice: simInput.sellingPrice,
      cogs: simInput.cogs,
      netContribution: margin.netContribution,
      netMarginPct: margin.netMarginPct,
      estMonthlyProfit,
      breakEvenRoas: margin.breakEvenRoas
    });
  }, [
    simInput.sellingPrice,
    simInput.cogs,
    margin.netContribution,
    margin.netMarginPct,
    margin.breakEvenRoas,
    estMonthlyProfit,
    onLiveMetricsChange
  ]);

  const costBreakdown = useMemo(() => {
    const sp = Math.max(1, simInput.sellingPrice);
    const cogsPct = Math.min(100, Math.max(0, Math.round((simInput.cogs / sp) * 100)));
    const feePct = Math.min(100, Math.max(0, Math.round((margin.totalPlatformFee / sp) * 100)));
    const packTotal = (simInput.packagingCost || 0) + (simInput.otherCost || 0);
    const packPct = Math.min(100, Math.max(0, Math.round((packTotal / sp) * 100)));
    const profitPct = Math.max(0, Math.round((margin.netContribution / sp) * 100));
    const sum = Math.max(1, cogsPct + feePct + packPct + profitPct);
    return {
      cogsPct,
      feePct,
      packPct,
      profitPct,
      packTotal,
      normCogs: (cogsPct / sum) * 100,
      normFee: (feePct / sum) * 100,
      normPack: (packPct / sum) * 100,
      normProfit: (profitPct / sum) * 100
    };
  }, [simInput, margin]);

  function handlePresetChange(mp: MarginSimulationInput['marketplace']) {
    const preset = MARKETPLACE_FEE_PRESETS[mp];
    setSimInput((prev) => ({
      ...prev,
      marketplace: mp,
      adminFeePct: preset.adminFeePct,
      promoFeePct: preset.promoFeePct
    }));
  }

  function handleSaveCogsClick() {
    if (!onSaveCogs) return;
    onSaveCogs(Math.max(0, Math.round(simInput.cogs)));
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2400);
  }

  async function handleCheck4Market() {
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
        throw new Error(data.error || 'Gagal menarik perbandingan harga 4 marketplace.');
      }
      const matches = Array.isArray(data.matches) ? data.matches.slice(0, 6) : [];
      const summaryPayload = {
        summaryNote: data.summaryNote || '',
        recommendedAction: data.recommendedAction || '',
        marketplaceSummary: Array.isArray(data.marketplaceSummary) ? data.marketplaceSummary : []
      };
      setMarketCheckResult(summaryPayload);

      if (data.arbitrage?.medianPrice > 0) {
        const med = Math.round(Number(data.arbitrage.medianPrice));
        const minP = data.arbitrage.lowestPrice ? Math.round(Number(data.arbitrage.lowestPrice)) : null;
        const maxP = data.arbitrage.highestPrice ? Math.round(Number(data.arbitrage.highestPrice)) : null;
        setMarketMedianPrice(med);
        setMarketMinPrice(minP);
        setMarketMaxPrice(maxP);
        setMedianSourceNote(`Exa Deep Search 4 Marketplace (${data.exaStatus})`);
      } else {
        setMedianSourceNote(`Exa: ${data.exaStatus} (belum ada harga eksplisit)`);
      }

      const spread = computeProductCrossMarketSpread(simInput.sellingPrice, matches);
      if (spread.offersCount > 0) {
        onCrossMarketChecked?.(
          {
            checkedAt: new Date().toISOString(),
            minPrice: spread.minPrice,
            maxPrice: spread.maxPrice,
            medianPrice: spread.medianPrice,
            spreadPct: spread.spreadPct,
            offersCount: spread.offersCount,
            marketplaces: spread.marketplaces
          },
          summaryPayload
        );
      }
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
        throw new Error(data.error || 'Gagal menjalankan evaluator harga & margin AI.');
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

  const healthBadgeCls =
    margin.healthStatus === 'SEHAT'
      ? 'bg-[#EBF7EE] text-[#166534] border-emerald-200'
      : margin.healthStatus === 'TIPIS'
        ? 'bg-[#FEF3C7] text-[#92400E] border-amber-200'
        : 'bg-[#FDECEC] text-[#B91C1C] border-red-200';

  return (
    <section className="ledger-card p-5 sm:p-6 space-y-5">
      {/* Header & Preset Marketplace */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E6E6E0]">
        <div>
          <h2 className="text-base font-bold text-[#1A1918] flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
            <span>Kalkulator HPP, Profit Bersih &amp; Evaluasi Harga AI</span>
          </h2>
          <p className="text-xs text-[#52524C] mt-0.5">
            Masukkan modal HPP dan biaya jualan, lalu jalankan Evaluasi AI untuk cek kewajaran harga dan batas biaya iklan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {MARKETPLACE_BRAND_ORDER.map((mp) => {
            const brand = MARKETPLACE_BRANDS[mp];
            const active = simInput.marketplace === mp;
            return (
              <button
                key={mp}
                type="button"
                onClick={() => handlePresetChange(mp)}
                aria-pressed={active}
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
            aria-pressed={simInput.marketplace === 'custom'}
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

      {/* Action Bar: Simpan HPP, Cek 4 MP, Evaluasi AI, Tanya Copilot */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 ledger-subcard p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {onSaveCogs && (
            <button
              type="button"
              onClick={handleSaveCogsClick}
              className="btn-secondary text-xs min-h-[40px] px-4"
            >
              {savedNotice ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#166534]" aria-hidden="true" />
                  <span className="text-[#166534]">HPP Tersimpan ke Project</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Simpan HPP ke Project</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleCheck4Market}
            disabled={!productTitle.trim() || searchingMarket}
            className="btn-secondary text-xs min-h-[40px] px-4"
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{searchingMarket ? 'Memindai 4 Marketplace...' : 'Cek Harga Pasar (4 Marketplace)'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAskCopilot && (
            <button
              type="button"
              onClick={() =>
                onAskCopilot(
                  `Evaluasi struktur HPP produk "${productTitle}": harga jual ${formatRp(simInput.sellingPrice)}, HPP ${formatRp(simInput.cogs)}, median pasar ${marketMedianPrice ? formatRp(marketMedianPrice) : 'belum dicek'}, potongan ${margin.totalFeePct}%, untung bersih ${formatRp(margin.netContribution)}/pcs (margin ${margin.netMarginPct}%), break-even ROAS ${margin.breakEvenRoas ?? '-'}x. Bagaimana strategi harga dan bundling terbaiknya?`
                )
              }
              className="btn-secondary text-xs min-h-[40px] px-4"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tanya Copilot HPP</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRunMarginAdvisor}
            disabled={advisorLoading}
            className="btn-primary text-xs min-h-[40px] px-4"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{advisorLoading ? 'Mengevaluasi AI...' : 'Evaluasi Harga & Margin (AI)'}</span>
          </button>
        </div>
      </div>

      <MarketplaceSearchProgress active={searchingMarket} query={productTitle} />

      {marketCheckError && (
        <div role="alert" className="p-3.5 rounded-[12px] bg-[#FDECEC] border border-red-200 text-xs text-[#B91C1C]">
          {marketCheckError}
        </div>
      )}

      {/* Main 2-Col Calculator & Visual Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Structured Inputs */}
        <div className="lg:col-span-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="detail-hpp-price" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Harga Jual (Rp)
              </label>
              <input
                id="detail-hpp-price"
                type="number"
                min={100}
                step={500}
                value={simInput.sellingPrice}
                onChange={(e) => setSimInput((p) => ({ ...p, sellingPrice: Number(e.target.value) || 0 }))}
                className="field-input tabular-nums font-semibold"
              />
            </div>

            <div>
              <label htmlFor="detail-hpp-cogs" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                HPP / Modal Produk (Rp)
              </label>
              <input
                id="detail-hpp-cogs"
                type="number"
                min={0}
                step={500}
                value={simInput.cogs}
                onChange={(e) => setSimInput((p) => ({ ...p, cogs: Number(e.target.value) || 0 }))}
                className="field-input tabular-nums font-semibold border-[#1A1918]/30"
              />
            </div>

            <div>
              <label htmlFor="detail-hpp-median" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Median Pasar Pembanding (Rp)
              </label>
              <input
                id="detail-hpp-median"
                type="number"
                min={0}
                step={500}
                value={marketMedianPrice ?? 0}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  setMarketMedianPrice(val > 0 ? val : null);
                  setMedianSourceNote('Diisi manual oleh pengguna');
                }}
                className="field-input tabular-nums"
              />
              {medianSourceNote && (
                <p className="text-[11px] text-[#787871] mt-1 leading-snug">{medianSourceNote}</p>
              )}
            </div>

            <div>
              <label htmlFor="detail-hpp-pack" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Kemasan &amp; Operasional (Rp)
              </label>
              <input
                id="detail-hpp-pack"
                type="number"
                min={0}
                step={500}
                value={simInput.packagingCost + simInput.otherCost}
                onChange={(e) =>
                  setSimInput((p) => ({ ...p, packagingCost: Number(e.target.value) || 0, otherCost: 0 }))
                }
                className="field-input tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="detail-hpp-admin" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Biaya Admin (%)
              </label>
              <input
                id="detail-hpp-admin"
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
              <label htmlFor="detail-hpp-promo" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Biaya Promo (%)
              </label>
              <input
                id="detail-hpp-promo"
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
              <label htmlFor="detail-hpp-target" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Target Margin (%)
              </label>
              <input
                id="detail-hpp-target"
                type="number"
                min={1}
                max={80}
                value={simInput.targetProfitMarginPct}
                onChange={(e) =>
                  setSimInput((p) => ({ ...p, targetProfitMarginPct: Number(e.target.value) || 0 }))
                }
                className="field-input tabular-nums"
              />
            </div>
          </div>

          {/* Stacked Cost Breakdown Bar */}
          <div className="ledger-subcard p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <strong className="text-[#1A1918]">Komposisi Harga Jual ({formatRp(simInput.sellingPrice)})</strong>
              <span className="text-[11px] text-[#52524C] tabular-nums">
                Total Potongan MP: {margin.totalFeePct}% ({formatRp(margin.totalPlatformFee)})
              </span>
            </div>

            <div className="h-3 w-full rounded-full overflow-hidden flex bg-[#EAEAE4]">
              <div
                style={{ width: `${costBreakdown.normCogs}%` }}
                className="h-full bg-[#1A1918]"
                title={`Modal HPP: ${costBreakdown.cogsPct}%`}
              />
              <div
                style={{ width: `${costBreakdown.normFee}%` }}
                className="h-full bg-[#787871]"
                title={`Potongan Marketplace: ${costBreakdown.feePct}%`}
              />
              <div
                style={{ width: `${costBreakdown.normPack}%` }}
                className="h-full bg-[#C4C4BC]"
                title={`Kemasan & Operasional: ${costBreakdown.packPct}%`}
              />
              {costBreakdown.profitPct > 0 && (
                <div
                  style={{ width: `${costBreakdown.normProfit}%` }}
                  className="h-full hatch-vermilion"
                  title={`Untung Bersih: ${costBreakdown.profitPct}%`}
                />
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums pt-1">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#1A1918] shrink-0" />
                <span className="text-[#52524C]">HPP {costBreakdown.cogsPct}%</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#787871] shrink-0" />
                <span className="text-[#52524C]">Fee MP {costBreakdown.feePct}%</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#C4C4BC] shrink-0" />
                <span className="text-[#52524C]">Kemasan {costBreakdown.packPct}%</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D44318] shrink-0" />
                <span className="font-semibold text-[#1A1918]">Laba {costBreakdown.profitPct}%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Profit Focus Card & Price Warning */}
        <div className="lg:col-span-6 rounded-[18px] bg-white border border-[#E6E6E0] border-l-[3px] border-l-[#D44318] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1A1918]">Ringkasan Keuntungan &amp; Kelayakan Harga</h3>
              <p className="text-[11px] text-[#52524C]">
                Dihitung otomatis setelah potongan admin, promo, dan biaya kemasan
              </p>
            </div>
            <span className={`px-2.5 py-1 rounded-full border text-xs font-bold ${healthBadgeCls}`}>
              {margin.healthStatus}
            </span>
          </div>

          <div className={`px-3.5 py-2.5 rounded-[12px] border text-xs font-bold flex items-center gap-2 ${priceWarnBannerCls}`}>
            {priceEval.tone === 'healthy' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{priceEval.warningLabel}</span>
          </div>

          <div className="grid grid-cols-2 gap-3 tabular-nums">
            <div className="ledger-subcard p-3.5">
              <div className="text-[11px] text-[#52524C]">Untung Bersih / Pcs</div>
              <div
                className={`text-2xl display-num mt-0.5 ${
                  margin.netContribution >= 0 ? 'text-[#1A1918]' : 'text-[#B91C1C]'
                }`}
              >
                {formatRp(margin.netContribution)}
              </div>
              <div className="text-xs font-semibold text-[#D44318]">Margin {margin.netMarginPct}%</div>
            </div>

            <div className="ledger-subcard p-3.5">
              <div className="text-[11px] text-[#52524C]">Est. Laba / Bulan</div>
              <div
                className={`text-2xl display-num mt-0.5 ${
                  estMonthlyProfit >= 0 ? 'text-[#1A1918]' : 'text-[#B91C1C]'
                }`}
              >
                {monthlySoldEst > 0 ? `~${formatShortRp(estMonthlyProfit)}` : '-'}
              </div>
              <div className="text-[11px] text-[#52524C]">
                {monthlySoldEst > 0 ? `Basis ${monthlySoldEst} pcs/bln` : 'Belum ada est. terjual'}
              </div>
            </div>

            <div className="ledger-subcard p-3.5">
              <div className="text-[11px] text-[#52524C]">Break-Even ROAS</div>
              <div className="text-xl display-num text-[#1A1918] mt-0.5">
                {margin.breakEvenRoas ? `${margin.breakEvenRoas}x` : 'Tidak layak'}
              </div>
              <div className="text-[11px] text-[#52524C]">
                Target ROAS: {margin.targetRoas ? `${margin.targetRoas}x` : '-'}
              </div>
            </div>

            <div className="ledger-subcard p-3.5">
              <div className="text-[11px] text-[#52524C]">Maks. Biaya Iklan / Order</div>
              <div className="text-xl display-num text-[#1A1918] mt-0.5">
                {formatRp(margin.maxCpaIdr)}
              </div>
              <div className="text-[11px] text-[#52524C]">Batas aman agar tidak rugi</div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E6E6E0] text-xs text-[#52524C] space-y-1">
            <div>
              <strong className="text-[#1A1918]">Posisi vs Pasar:</strong> {margin.vsMedianLabel}
            </div>
            <p className="leading-relaxed">{margin.healthNote}</p>
          </div>
        </div>
      </div>

      {/* AI Margin Advisor Output */}
      {advisorError && (
        <div role="alert" className="p-3.5 rounded-[12px] bg-[#FDECEC] border border-red-200 text-xs text-[#B91C1C]">
          {advisorError}
        </div>
      )}

      {advisorResult && (
        <div className="rounded-[16px] bg-[#F9F9F7] border border-[#E6E6E0] p-5 space-y-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E6E6E0]">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
              <strong className="text-sm text-[#1A1918]">
                Analisis Harga, Margin &amp; Strategi Bundling AI
              </strong>
              <span className="px-2 py-0.5 rounded-full bg-white border border-[#E6E6E0] text-[10px] font-semibold uppercase text-[#52524C]">
                {advisorResult.provider}
              </span>
            </div>
            <span className="px-3 py-1 rounded-full bg-white border border-[#E6E6E0] text-xs font-semibold text-[#1A1918] tabular-nums">
              Rentang Harga Optimal: {formatRp(advisorResult.optimalPriceRange.min)} -{' '}
              {formatRp(advisorResult.optimalPriceRange.max)}
            </span>
          </div>

          <p className="text-[#1A1918] leading-relaxed text-[13px]">{advisorResult.rationale}</p>

          <div className="space-y-1.5">
            <strong className="text-[#1A1918] block">Rekomendasi Strategi Bundling &amp; Varian Realistis:</strong>
            <ul className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {advisorResult.bundlingStrategies.map((strategy, idx) => (
                <li
                  key={idx}
                  className="p-3 rounded-[12px] bg-white border border-[#E6E6E0] text-[#52524C] leading-relaxed"
                >
                  <span className="inline-block text-[10px] font-bold text-[#D44318] mb-1">
                    STRATEGI {idx + 1}
                  </span>
                  <p className="text-[#1A1918]">{strategy}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Optional 4-Marketplace Grid Result when checked from HPP panel */}
      {marketCheckResult && (
        <div className="space-y-3 pt-2 border-t border-[#E6E6E0]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1A1918]">
              Perbandingan Harga Lintas 4 Marketplace
            </h3>
            <button
              type="button"
              onClick={() => setMarketCheckResult(null)}
              className="text-xs font-semibold text-[#52524C] hover:text-[#1A1918]"
            >
              Sembunyikan
            </button>
          </div>
          <FourMarketResultsGrid
            summary={marketCheckResult.marketplaceSummary}
            referencePrice={simInput.sellingPrice}
            searchQuery={productTitle}
          />
          {marketCheckResult.summaryNote && (
            <p className="text-xs text-[#52524C]">
              <strong className="text-[#1A1918]">Ringkasan Exa Deep Search:</strong>{' '}
              {marketCheckResult.summaryNote}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
