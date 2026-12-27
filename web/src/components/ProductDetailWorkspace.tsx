'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Bot,
  Calculator,
  Check,
  Copy,
  ExternalLink,
  FolderPlus,
  Globe,
  MessageSquareText,
  Save,
  Sparkles
} from 'lucide-react';
import {
  analyzeVariantDemandAndComplaints,
  calculateMarginAndRoas,
  computeProductCrossMarketSpread,
  evaluateSellerProductVerdict,
  findRelevantMarketMedian,
  formatRp,
  formatShortRp,
  MARKETPLACE_FEE_PRESETS,
  type MarginSimulationInput
} from '@/lib/market-analytics';
import { matchProductReviewIntelligence } from '@/lib/review-intelligence-store';
import { buildCompetitorLabCopilotContext } from '@/lib/copilot-context-builder';
import type { WebSellerProject, WebSellerProjectProduct } from '@/lib/extension-bridge';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { SegmentedCapsuleMeter } from '@/components/BentoCharts';
import { AnimatedMetricNumber, EditorialReveal } from '@/components/EditorialMotion';
import { ProductHppAiPanel, type ProductHppLiveMetrics } from '@/components/ProductHppAiPanel';
import { ReviewAuditStudio } from '@/components/ReviewAuditStudio';
import { MarketplaceSearchProgress } from '@/components/MarketplaceSearchProgress';
import { FourMarketResultsGrid, type FourMarketSummaryRow } from '@/components/FourMarketResultsGrid';
import { TitleGeneratorModal } from '@/components/TitleGeneratorModal';
import { useWorkspace } from '@/components/WorkspaceContext';

export type ProductDetailSource = 'project' | 'market' | 'shop';
type DetailTab = 'hpp' | 'reviews' | 'compare';

function normalizeUrlMatch(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .split('?')[0]
    .split('#')[0]
    .replace(/\/+$/, '')
    .toLowerCase();
}

function estimateMonthlyFromTotal(soldCount?: number, listingAgeMonths?: number): number {
  const sold = Number(soldCount) || 0;
  if (sold <= 0) return 0;
  const age = Math.max(1, Number(listingAgeMonths) || 6);
  return Math.max(1, Math.round(sold / age));
}

function ProductDetailContent({ defaultSource = 'project' }: { defaultSource?: ProductDetailSource }) {
  const searchParams = useSearchParams();
  const sourceParam = (searchParams.get('source') || defaultSource).toLowerCase();
  const effectiveSource: ProductDetailSource =
    sourceParam === 'market' || sourceParam === 'shop' || sourceParam === 'project'
      ? sourceParam
      : defaultSource;

  const projectParam = searchParams.get('project') || searchParams.get('projectId') || '';
  const sessionParam = searchParams.get('sessionId') || searchParams.get('session') || '';
  const shopParam = searchParams.get('shopId') || searchParams.get('shop') || '';
  const productParam =
    searchParams.get('product') ||
    searchParams.get('productId') ||
    searchParams.get('itemId') ||
    searchParams.get('item') ||
    '';
  const tabParam = searchParams.get('tab') || '';

  const {
    projects,
    sessions,
    shops,
    reviewIntelligenceMap,
    updateProductInProject,
    openProjectPickerModal,
    harvestSingleProductReviews,
    openProductMarketplaceToHarvest,
    openCopilotWithPrompt,
    setActivePageContext
  } = useWorkspace();

  const initialTab: DetailTab =
    tabParam === 'reviews' || tabParam === 'compare' ? tabParam : 'hpp';
  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab);

  useEffect(() => {
    if (tabParam === 'reviews' || tabParam === 'compare' || tabParam === 'hpp') {
      setActiveTab(tabParam);
    }
  }, [tabParam]);

  const resolved = useMemo<{
    product: WebSellerProjectProduct | null;
    linkedProject: WebSellerProject | null;
    siblingProducts: Array<{ title: string; price: number; isOfficial?: boolean }>;
    backHref: string;
    backLabel: string;
    breadcrumbGroup: string;
    isOutOfStock?: boolean;
  }>(() => {
    const cleanTarget = normalizeUrlMatch(productParam);

    const findLinkedInProjects = (
      targetUrlOrId: string,
      preferredProjectId?: string
    ): { proj: WebSellerProject | null; prod: WebSellerProjectProduct | null } => {
      const clean = normalizeUrlMatch(targetUrlOrId);
      const matchFn = (p: WebSellerProjectProduct) =>
        p.id === targetUrlOrId ||
        p.url === targetUrlOrId ||
        (clean && (normalizeUrlMatch(p.id) === clean || normalizeUrlMatch(p.url) === clean));

      if (preferredProjectId) {
        const exp = projects.find((pr) => pr.id === preferredProjectId);
        if (exp) {
          const hit = exp.products.find(matchFn);
          if (hit) return { proj: exp, prod: hit };
        }
      }
      for (const pr of projects) {
        const hit = pr.products.find(matchFn);
        if (hit) return { proj: pr, prod: hit };
      }
      return { proj: null, prod: null };
    };

    if (effectiveSource === 'market') {
      const candidateSessions = sessionParam
        ? [
            ...sessions.filter((s) => s.id === sessionParam),
            ...sessions.filter((s) => s.id !== sessionParam)
          ]
        : sessions;

      for (const sess of candidateSessions) {
        const item = (sess.items || []).find(
          (it) =>
            it.url === productParam ||
            it.title === productParam ||
            (cleanTarget &&
              (normalizeUrlMatch(it.url) === cleanTarget ||
                normalizeUrlMatch(it.title) === cleanTarget))
        );
        if (item) {
          const linked = findLinkedInProjects(item.url);
          const monthlySold =
            Number(item.monthlySoldEst) ||
            estimateMonthlyFromTotal(item.soldCount, item.listingAgeMonths);
          const price = Number(item.price) || 0;
          const monthlyRev =
            Number(item.monthlyRevenueEst) || (monthlySold > 0 && price > 0 ? monthlySold * price : 0);

          const adapted: WebSellerProjectProduct = {
            ...(linked.prod || {}),
            id: linked.prod?.id || item.url,
            url: item.url,
            marketplace: item.marketplace || sess.marketplace || 'shopee',
            title: item.title,
            price,
            originalPrice: item.originalPrice ?? linked.prod?.originalPrice ?? null,
            rating: item.rating ?? linked.prod?.rating ?? null,
            reviewCount: item.reviewCount ?? linked.prod?.reviewCount ?? 0,
            soldCount: item.soldCount ?? linked.prod?.soldCount ?? 0,
            monthlySoldEst: monthlySold,
            monthlyRevenueEst: monthlyRev,
            listingAgeMonths: item.listingAgeMonths ?? linked.prod?.listingAgeMonths ?? 6,
            shopName: item.shopName || linked.prod?.shopName || null,
            location: item.location || linked.prod?.location || null,
            imageUrl: item.imageUrl || linked.prod?.imageUrl || null,
            storedImageUrl: item.storedImageUrl || linked.prod?.storedImageUrl || null,
            sourceKeyword: sess.keyword || linked.prod?.sourceKeyword || '',
            isOfficial: Boolean(item.isOfficial ?? linked.prod?.isOfficial),
            addedAt: linked.prod?.addedAt || sess.updatedAt || new Date().toISOString()
          };

          return {
            product: adapted,
            linkedProject: linked.proj,
            siblingProducts: (sess.items || []).map((it) => ({
              title: it.title,
              price: Number(it.price) || 0,
              isOfficial: Boolean(it.isOfficial)
            })),
            backHref: '/riset-pasar',
            backLabel: 'Kembali ke Riset Pasar',
            breadcrumbGroup: sess.keyword || 'Riset Pasar'
          };
        }
      }

      return {
        product: null,
        linkedProject: null,
        siblingProducts: [],
        backHref: '/riset-pasar',
        backLabel: 'Kembali ke Riset Pasar',
        breadcrumbGroup: 'Riset Pasar'
      };
    }

    if (effectiveSource === 'shop') {
      const candidateShops = shopParam
        ? [...shops.filter((sh) => sh.id === shopParam), ...shops.filter((sh) => sh.id !== shopParam)]
        : shops;

      for (const sh of candidateShops) {
        const item = (sh.topProducts || []).find(
          (tp) =>
            tp.id === productParam ||
            tp.url === productParam ||
            tp.title === productParam ||
            (cleanTarget &&
              (normalizeUrlMatch(tp.id) === cleanTarget ||
                normalizeUrlMatch(tp.url) === cleanTarget ||
                normalizeUrlMatch(tp.title) === cleanTarget))
        );
        if (item) {
          const linked = findLinkedInProjects(item.url || item.id);
          const monthlySold =
            Number(item.monthlySoldEst) ||
            estimateMonthlyFromTotal(item.soldCount, item.listingAgeMonths);
          const price = Number(item.price) || 0;
          const monthlyRev =
            Number(item.monthlyRevenueEst) || (monthlySold > 0 && price > 0 ? monthlySold * price : 0);

          const adapted: WebSellerProjectProduct = {
            ...(linked.prod || {}),
            id: linked.prod?.id || item.id || item.url,
            url: item.url,
            marketplace: item.marketplace || sh.marketplace || 'shopee',
            title: item.title,
            price,
            originalPrice: item.originalPrice ?? linked.prod?.originalPrice ?? null,
            rating: item.rating ?? sh.rating ?? linked.prod?.rating ?? null,
            reviewCount: item.reviewCount ?? linked.prod?.reviewCount ?? 0,
            soldCount: item.soldCount ?? linked.prod?.soldCount ?? 0,
            monthlySoldEst: monthlySold,
            monthlyRevenueEst: monthlyRev,
            listingAgeMonths: item.listingAgeMonths ?? linked.prod?.listingAgeMonths ?? 6,
            shopName: item.shopName || sh.shopName || linked.prod?.shopName || null,
            location: item.location || sh.location || linked.prod?.location || null,
            imageUrl: item.imageUrl || linked.prod?.imageUrl || null,
            storedImageUrl: item.storedImageUrl || linked.prod?.storedImageUrl || null,
            sourceKeyword: linked.prod?.sourceKeyword || `Toko ${sh.shopName}`,
            isOfficial: Boolean(
              linked.prod?.isOfficial || /mall|official/i.test(String(sh.badge || ''))
            ),
            addedAt: linked.prod?.addedAt || item.addedAt || sh.updatedAt || new Date().toISOString()
          };

          return {
            product: adapted,
            linkedProject: linked.proj,
            siblingProducts: (sh.topProducts || []).map((tp) => ({
              title: tp.title,
              price: Number(tp.price) || 0,
              isOfficial: /mall|official/i.test(String(sh.badge || ''))
            })),
            backHref: '/riset-toko',
            backLabel: 'Kembali ke Riset Toko',
            breadcrumbGroup: sh.shopName || 'Riset Toko',
            isOutOfStock: Boolean(item.isOutOfStock)
          };
        }
      }

      return {
        product: null,
        linkedProject: null,
        siblingProducts: [],
        backHref: '/riset-toko',
        backLabel: 'Kembali ke Riset Toko',
        breadcrumbGroup: 'Riset Toko'
      };
    }

    // Default: source === 'project'
    const linked = findLinkedInProjects(productParam, projectParam);
    return {
      product: linked.prod,
      linkedProject: linked.proj,
      siblingProducts: (linked.proj?.products || []).map((p) => ({
        title: p.title,
        price: Number(p.price) || 0,
        isOfficial: Boolean(p.isOfficial)
      })),
      backHref: '/riset-produk',
      backLabel: 'Kembali ke Riset Produk',
      breadcrumbGroup: linked.proj?.name || 'Riset Produk'
    };
  }, [effectiveSource, projects, sessions, shops, projectParam, sessionParam, shopParam, productParam]);

  const matchedProduct = resolved.product;
  const matchedProject = resolved.linkedProject;

  const [notesDraft, setNotesDraft] = useState('');
  const [notesSaved, setNotesSaved] = useState(false);
  const [localCogsOverride, setLocalCogsOverride] = useState<number | null>(null);
  const [localSpreadOverride, setLocalSpreadOverride] =
    useState<WebSellerProjectProduct['crossMarketSpread']>(null);
  const [titleModalOpen, setTitleModalOpen] = useState(false);
  const [liveMetrics, setLiveMetrics] = useState<ProductHppLiveMetrics | null>(null);

  const [searching4Mp, setSearching4Mp] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [compareData, setCompareData] = useState<{
    summaryNote: string;
    recommendedAction: string;
    marketplaceSummary: FourMarketSummaryRow[];
  } | null>(null);

  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [generatedDraft, setGeneratedDraft] = useState<{
    provider: string;
    suggestedSeoTitle: string;
    sellingPoints: string[];
    packagingAndSpecAdvice: string[];
  } | null>(null);
  const [copiedDraft, setCopiedDraft] = useState(false);

  useEffect(() => {
    setNotesDraft(matchedProduct?.notes || '');
    setLocalCogsOverride(matchedProduct?.cogsEstimate ?? null);
    setLocalSpreadOverride(matchedProduct?.crossMarketSpread ?? null);
  }, [matchedProduct?.id, matchedProduct?.notes, matchedProduct?.cogsEstimate, matchedProduct?.crossMarketSpread]);

  const effectiveSpread = localSpreadOverride || matchedProduct?.crossMarketSpread || null;
  const effectiveCogs = localCogsOverride ?? matchedProduct?.cogsEstimate ?? null;

  const verdictRes = useMemo(() => {
    if (!matchedProduct) return null;
    const siblings =
      resolved.siblingProducts.length > 0
        ? resolved.siblingProducts
        : [{ title: matchedProduct.title, price: matchedProduct.price, isOfficial: matchedProduct.isOfficial }];
    const prices = siblings.map((p) => Number(p.price) || 0).filter((p) => p > 0);
    const marketMinPrice = prices.length > 0 ? Math.min(...prices) : null;
    const officialCount = siblings.filter((p) => p.isOfficial).length;
    const marketOfficialSharePct = siblings.length > 0 ? (officialCount / siblings.length) * 100 : 0;
    return evaluateSellerProductVerdict(
      { ...matchedProduct, cogsEstimate: effectiveCogs },
      {
        marketOfficialSharePct,
        marketMinPrice
      }
    );
  }, [matchedProduct, resolved.siblingProducts, effectiveCogs]);

  const reviewBundle = useMemo(() => {
    if (!matchedProduct) return null;
    return matchProductReviewIntelligence(matchedProduct, reviewIntelligenceMap);
  }, [matchedProduct, reviewIntelligenceMap]);

  const variantSignals = useMemo(() => {
    if (!reviewBundle || reviewBundle.reviews.length === 0) return null;
    const pos = reviewBundle.reviews
      .filter((r) => (r.rating || 5) >= 4)
      .map((r) => ({ text: r.comment, starRating: r.rating, variant: r.variant || null }));
    const low = reviewBundle.reviews
      .filter((r) => (r.rating || 5) <= 2)
      .map((r) => ({ text: r.comment, starRating: r.rating, variant: r.variant || null }));
    return analyzeVariantDemandAndComplaints(pos, low);
  }, [reviewBundle]);

  const medianResolution = useMemo(() => {
    if (!matchedProduct) {
      return { median: null, min: null, max: null, hint: '' };
    }
    if (effectiveSpread && effectiveSpread.medianPrice > 0) {
      return {
        median: effectiveSpread.medianPrice,
        min: effectiveSpread.minPrice || null,
        max: effectiveSpread.maxPrice || null,
        hint: `Dari cek 4 marketplace (${effectiveSpread.offersCount} penawaran)`
      };
    }
    const matched = findRelevantMarketMedian(
      matchedProduct.title,
      matchedProduct.price,
      sessions,
      shops
    );
    if (matched.medianPrice && matched.medianPrice > 0) {
      return {
        median: matched.medianPrice,
        min: null,
        max: null,
        hint: `Dicocokkan dari ${matched.matchedSource} (${matched.sampleCount} SKU)`
      };
    }
    const siblingPrices = resolved.siblingProducts
      .map((p) => Number(p.price) || 0)
      .filter((p) => p > 0);
    if (siblingPrices.length >= 2) {
      const avg = Math.round(siblingPrices.reduce((a, b) => a + b, 0) / siblingPrices.length);
      const ratioOk =
        matchedProduct.price <= 0 ||
        (avg >= matchedProduct.price * 0.25 && avg <= matchedProduct.price * 4);
      if (ratioOk) {
        return {
          median: avg,
          min: Math.min(...siblingPrices),
          max: Math.max(...siblingPrices),
          hint: `Rata-rata "${resolved.breadcrumbGroup}" (${siblingPrices.length} SKU)`
        };
      }
    }
    return {
      median: null,
      min: null,
      max: null,
      hint: 'Klik "Cek Harga Pasar (4 Marketplace)" untuk mengisi acuan harga pesaing.'
    };
  }, [matchedProduct, effectiveSpread, sessions, shops, resolved.siblingProducts, resolved.breadcrumbGroup]);

  const handleLiveMetricsChange = useCallback((m: ProductHppLiveMetrics) => {
    setLiveMetrics(m);
  }, []);

  useEffect(() => {
    if (!matchedProduct || !verdictRes) return;
    const mpKey: MarginSimulationInput['marketplace'] =
      matchedProduct.marketplace === 'tokopedia' ||
      matchedProduct.marketplace === 'lazada' ||
      matchedProduct.marketplace === 'blibli'
        ? matchedProduct.marketplace
        : 'shopee';
    const preset = MARKETPLACE_FEE_PRESETS[mpKey] || MARKETPLACE_FEE_PRESETS.shopee;
    const fullMargin = calculateMarginAndRoas(
      {
        marketplace: mpKey,
        sellingPrice: liveMetrics?.sellingPrice ?? matchedProduct.price,
        cogs: liveMetrics?.cogs ?? effectiveCogs ?? verdictRes.unitEconomics.hpp,
        adminFeePct: preset.adminFeePct,
        promoFeePct: preset.promoFeePct,
        packagingCost: 2000,
        otherCost: 1000,
        targetProfitMarginPct: 20
      },
      medianResolution.median
    );
    setActivePageContext(
      buildCompetitorLabCopilotContext({
        productTitle: matchedProduct.title,
        marketplace: matchedProduct.marketplace,
        sellingPrice: liveMetrics?.sellingPrice ?? matchedProduct.price,
        marketMedianPrice: medianResolution.median,
        margin: fullMargin,
        complaintTotal: reviewBundle?.complaintCount || 0,
        variantSummary: (variantSignals?.variants || []).slice(0, 5).map((v) => ({
          variantName: v.variant,
          lowStarCount: v.complaintSignals,
          totalCount: v.demandSignals + v.complaintSignals
        }))
      })
    );
  }, [
    matchedProduct,
    verdictRes,
    liveMetrics,
    effectiveCogs,
    medianResolution.median,
    reviewBundle?.complaintCount,
    variantSignals,
    setActivePageContext
  ]);

  const handleSaveCogs = useCallback(
    (nextCogs: number) => {
      setLocalCogsOverride(nextCogs);
      if (matchedProject && matchedProduct) {
        updateProductInProject(matchedProject.id, matchedProduct.id, { cogsEstimate: nextCogs });
      }
    },
    [matchedProject, matchedProduct, updateProductInProject]
  );

  const handleCrossMarketChecked = useCallback(
    (
      spread: NonNullable<WebSellerProjectProduct['crossMarketSpread']>,
      result: {
        summaryNote: string;
        recommendedAction: string;
        marketplaceSummary: FourMarketSummaryRow[];
      }
    ) => {
      setCompareData(result);
      if (spread) {
        setLocalSpreadOverride(spread);
        if (matchedProject && matchedProduct) {
          updateProductInProject(matchedProject.id, matchedProduct.id, { crossMarketSpread: spread });
        }
      }
    },
    [matchedProject, matchedProduct, updateProductInProject]
  );

  function handleSaveNotes() {
    if (!matchedProject || !matchedProduct) return;
    updateProductInProject(matchedProject.id, matchedProduct.id, { notes: notesDraft.trim() });
    setNotesSaved(true);
    window.setTimeout(() => setNotesSaved(false), 2200);
  }

  function handleOpenSaveToProjectModal() {
    if (!matchedProduct) return;
    openProjectPickerModal({
      product: {
        url: matchedProduct.url,
        title: matchedProduct.title,
        price: matchedProduct.price,
        originalPrice: matchedProduct.originalPrice ?? null,
        marketplace: matchedProduct.marketplace,
        rating: matchedProduct.rating ?? null,
        reviewCount: matchedProduct.reviewCount || 0,
        soldCount: matchedProduct.soldCount || 0,
        monthlySoldEst: matchedProduct.monthlySoldEst || 0,
        monthlyRevenueEst: matchedProduct.monthlyRevenueEst || 0,
        listingAgeMonths: matchedProduct.listingAgeMonths || 6,
        shopName: matchedProduct.shopName || null,
        location: matchedProduct.location || null,
        imageUrl: matchedProduct.imageUrl || null,
        storedImageUrl: matchedProduct.storedImageUrl || null,
        sourceKeyword: matchedProduct.sourceKeyword || resolved.breadcrumbGroup,
        isOfficial: Boolean(matchedProduct.isOfficial),
        cogsEstimate: effectiveCogs
      }
    });
  }

  async function handleOpenMarketplaceReviewHarvest() {
    if (!matchedProduct) return;
    if (matchedProject) {
      await openProductMarketplaceToHarvest(matchedProject.id, matchedProduct);
      return;
    }
    const baseUrl = String(matchedProduct.url || '').split('#')[0];
    if (!baseUrl) return;
    const hashParams = new URLSearchParams({
      si_harvest_review: '1',
      productId: matchedProduct.id || baseUrl
    });
    window.open(`${baseUrl}#${hashParams.toString()}`, '_blank', 'noopener,noreferrer');
  }

  async function handleRunCompare4Mp() {
    if (!matchedProduct || searching4Mp) return;
    setSearching4Mp(true);
    setCompareError(null);
    try {
      const res = await fetch('/api/ai/arbitrage-finder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: matchedProduct.title,
          mode: 'seller',
          referencePrice: liveMetrics?.sellingPrice ?? matchedProduct.price,
          targetCogs: liveMetrics?.cogs ?? effectiveCogs ?? null,
          marketplace: matchedProduct.marketplace
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal memindai 4 marketplace.');
      }
      const matches = Array.isArray(data.matches) ? data.matches.slice(0, 6) : [];
      const spread = computeProductCrossMarketSpread(matchedProduct.price, matches);
      if (spread.offersCount > 0) {
        const nextSpread = {
          checkedAt: new Date().toISOString(),
          minPrice: spread.minPrice,
          maxPrice: spread.maxPrice,
          medianPrice: spread.medianPrice,
          spreadPct: spread.spreadPct,
          offersCount: spread.offersCount,
          marketplaces: spread.marketplaces
        };
        setLocalSpreadOverride(nextSpread);
        if (matchedProject) {
          updateProductInProject(matchedProject.id, matchedProduct.id, {
            crossMarketSpread: nextSpread
          });
        }
      }
      setCompareData({
        summaryNote: data.summaryNote || '',
        recommendedAction: data.recommendedAction || '',
        marketplaceSummary: Array.isArray(data.marketplaceSummary) ? data.marketplaceSummary : []
      });
    } catch (err) {
      setCompareError((err as Error).message);
    } finally {
      setSearching4Mp(false);
    }
  }

  async function handleGenerateSeoAndUsp() {
    if (!matchedProduct || generatingDraft) return;
    setGeneratingDraft(true);
    setDraftError(null);
    try {
      const allRevs = reviewBundle?.reviews || [];
      if (allRevs.length === 0 && matchedProject) {
        await harvestSingleProductReviews(matchedProject.id, matchedProduct);
      }
      const res = await fetch('/api/ai/review-auditor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productTitle: matchedProduct.title,
          entityType: 'product',
          entityKey: reviewBundle?.entityKey,
          sourceUrl: matchedProduct.url,
          storedImageUrl: matchedProduct.storedImageUrl || matchedProduct.imageUrl || null,
          persistToDb: true,
          autoFetchReviews: allRevs.length === 0,
          marketplace: matchedProduct.marketplace,
          price: liveMetrics?.sellingPrice ?? matchedProduct.price,
          marketMedianPrice: medianResolution.median || matchedProduct.price,
          reviews: allRevs.map((r) => ({
            text: r.comment,
            starRating: r.rating || 2,
            variant: r.variant || null
          }))
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal membuat draf judul SEO & 5 USP.');
      }
      setGeneratedDraft({
        provider: data.provider || 'deterministic',
        suggestedSeoTitle: data.suggestedSeoTitle || matchedProduct.title,
        sellingPoints: Array.isArray(data.sellingPoints) ? data.sellingPoints : [],
        packagingAndSpecAdvice: Array.isArray(data.packagingAndSpecAdvice)
          ? data.packagingAndSpecAdvice
          : []
      });
    } catch (err) {
      setDraftError((err as Error).message);
    } finally {
      setGeneratingDraft(false);
    }
  }

  async function handleCopyDraft() {
    if (!generatedDraft) return;
    const text = [
      `Judul SEO: ${generatedDraft.suggestedSeoTitle}`,
      '',
      '5 Poin Keunggulan (USP):',
      ...generatedDraft.sellingPoints.map((s, i) => `${i + 1}. ${s}`),
      '',
      'Saran Kemasan & QC:',
      ...generatedDraft.packagingAndSpecAdvice.map((s) => `- ${s}`)
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDraft(true);
      window.setTimeout(() => setCopiedDraft(false), 2200);
    } catch {
      // Abaikan clipboard error
    }
  }

  if (!matchedProduct || !verdictRes || !reviewBundle) {
    return (
      <section className="ledger-card p-8 text-center space-y-3">
        <h1 className="text-lg font-bold text-[#1A1918]">Produk Tidak Ditemukan</h1>
        <p className="text-xs text-[#52524C] max-w-md mx-auto leading-relaxed">
          Data produk yang Anda pilih belum tersedia pada sesi aktif atau tautan belum lengkap. Kembali ke halaman sumber untuk memilih SKU yang tersedia.
        </p>
        <div className="pt-2">
          <Link href={resolved.backHref} className="btn-primary text-xs min-h-[40px] px-5">
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{resolved.backLabel}</span>
          </Link>
        </div>
      </section>
    );
  }

  const verdictBadgeCls =
    verdictRes.verdict === 'GO'
      ? 'bg-[#EBF7EE] text-[#166534] border-emerald-200'
      : verdictRes.verdict === 'CAUTION'
        ? 'bg-[#FEF3C7] text-[#92400E] border-amber-200'
        : 'bg-[#FDECEC] text-[#B91C1C] border-red-200';
  const meterTone =
    verdictRes.verdict === 'GO'
      ? 'emerald'
      : verdictRes.verdict === 'CAUTION'
        ? 'amber'
        : 'danger';

  const safeMp: MarginSimulationInput['marketplace'] =
    matchedProduct.marketplace === 'tokopedia' ||
    matchedProduct.marketplace === 'lazada' ||
    matchedProduct.marketplace === 'blibli'
      ? matchedProduct.marketplace
      : 'shopee';

  const displayedNetProfit = liveMetrics?.netContribution ?? verdictRes.unitEconomics.netProfitIdr;
  const displayedNetMargin = liveMetrics?.netMarginPct ?? verdictRes.unitEconomics.netMarginPct;
  const displayedMonthlyProfit =
    liveMetrics?.estMonthlyProfit ?? verdictRes.unitEconomics.estMonthlyProfitIdr;
  const topComplaintsPreview = reviewBundle.reviews.filter((r) => (r.rating || 5) <= 2).slice(0, 2);

  return (
    <div className="space-y-5">
      {/* Breadcrumb & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#52524C] flex-wrap min-w-0">
          <Link
            href={resolved.backHref}
            className="inline-flex items-center gap-1.5 font-semibold text-[#1A1918] hover:text-[#D44318]"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{resolved.backLabel}</span>
          </Link>
          <span>/</span>
          <span className="font-medium text-[#52524C] truncate max-w-[180px]">{resolved.breadcrumbGroup}</span>
          <span>/</span>
          <span className="font-semibold text-[#1A1918] truncate max-w-[220px]">Detail Produk</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(effectiveSource === 'market' || effectiveSource === 'shop' || !matchedProject) && (
            <button
              type="button"
              onClick={handleOpenSaveToProjectModal}
              className="btn-accent text-xs min-h-[38px] px-4"
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{matchedProject ? 'Simpan ke Folder Lain' : '+ Simpan ke Riset Produk'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleOpenMarketplaceReviewHarvest()}
            className={`inline-flex items-center gap-1.5 rounded-full border text-xs font-semibold min-h-[38px] px-3.5 transition-colors ${
              reviewBundle.totalCount > 0 || matchedProduct.reviewHarvestStatus === 'harvested'
                ? 'bg-white text-[#1A1918] border-[#E6E6E0] hover:border-[#1A1918]'
                : 'bg-[#FFF8F5] text-[#1A1918] border-[#D44318]/50 hover:border-[#D44318]'
            }`}
          >
            <MessageSquareText className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
            <span>
              {reviewBundle.totalCount > 0 || matchedProduct.reviewHarvestStatus === 'harvested'
                ? 'Perbarui Ulasan di Marketplace'
                : 'Ke Marketplace & Ambil Ulasan'}
            </span>
            <ExternalLink className="w-3 h-3 opacity-75" aria-hidden="true" />
          </button>
          <a
            href={matchedProduct.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary text-xs min-h-[38px] px-3.5"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Buka di Marketplace</span>
          </a>
          <button
            type="button"
            onClick={() => setTitleModalOpen(true)}
            className="btn-secondary text-xs min-h-[38px] px-3.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
            <span>Generate Judul SEO</span>
          </button>
          <button
            type="button"
            onClick={() =>
              openCopilotWithPrompt(
                `Bedah produk "${matchedProduct.title}" (${matchedProduct.marketplace.toUpperCase()}) dengan harga ${formatRp(matchedProduct.price)}, estimasi terjual ${matchedProduct.monthlySoldEst || 0} pcs/bln, margin bersih ${displayedNetMargin}%, dan ${reviewBundle.complaintCount} keluhan bintang 1-2. Apa peluang diferensiasi terkuatnya?`
              )
            }
            className="btn-primary text-xs min-h-[38px] px-4"
          >
            <Bot className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tanya AI Produk Ini</span>
          </button>
        </div>
      </div>

      {/* Hero Product Overview Card */}
      <EditorialReveal>
        <section className="ledger-card p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-8 flex items-start gap-4 min-w-0">
              <ProductThumbnail
                storedImageUrl={matchedProduct.storedImageUrl || reviewBundle.record?.storedImageUrl}
                imageUrl={matchedProduct.imageUrl}
                title={matchedProduct.title}
                marketplace={matchedProduct.marketplace}
                size="lg"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <MarketplaceBadge marketplace={matchedProduct.marketplace} />
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold tabular-nums ${verdictBadgeCls}`}
                  >
                    Verdict: {verdictRes.verdict} · Skor {verdictRes.score}/100
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold tabular-nums ${
                      matchedProduct.reviewHarvestStatus === 'blocked' && reviewBundle.totalCount === 0
                        ? 'bg-[#FDECEC] text-[#B91C1C] border-red-200'
                        : reviewBundle.totalCount > 0 ||
                            matchedProduct.reviewHarvestStatus === 'harvested' ||
                            matchedProduct.reviewHarvestStatus === 'enriched_exa' ||
                            matchedProduct.reviewHarvestStatus === 'exa_enriched'
                          ? 'bg-[#EBF7EE] text-[#166534] border-emerald-200'
                          : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0]'
                    }`}
                  >
                    {matchedProduct.reviewHarvestStatus === 'blocked' && reviewBundle.totalCount === 0
                      ? 'Ulasan: Diblokir CAPTCHA'
                      : reviewBundle.totalCount > 0
                        ? `Ulasan: Siap (${reviewBundle.totalCount} ulasan)`
                        : 'Ulasan: Belum dipanen'}
                  </span>
                  {resolved.isOutOfStock && (
                    <span className="px-2 py-0.5 rounded-full bg-[#FFF8F5] border border-[#D44318]/40 text-[10px] font-bold text-[#D44318]">
                      Stok Habis (Peluang Sniper)
                    </span>
                  )}
                  {matchedProduct.isOfficial && (
                    <span className="px-2 py-0.5 rounded-full bg-[#F9F9F7] border border-[#E6E6E0] text-[10px] font-semibold text-[#1A1918]">
                      Official / Mall
                    </span>
                  )}
                  {matchedProject && effectiveSource !== 'project' && (
                    <span className="px-2 py-0.5 rounded-full bg-[#EBF7EE] border border-emerald-200 text-[10px] font-semibold text-[#166534]">
                      Tersimpan di: {matchedProject.name}
                    </span>
                  )}
                </div>

                <h1 className="text-xl sm:text-2xl font-bold text-[#1A1918] tracking-tight leading-snug">
                  {matchedProduct.title}
                </h1>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#52524C]">
                  <span>
                    Toko: <strong className="text-[#1A1918]">{matchedProduct.shopName || 'Marketplace Seller'}</strong>
                  </span>
                  {matchedProduct.location && <span>· {matchedProduct.location}</span>}
                  {matchedProduct.sourceKeyword && <span>· Sumber: {matchedProduct.sourceKeyword}</span>}
                  {matchedProduct.listingAgeMonths ? (
                    <span className="tabular-nums">· Umur listing ~{matchedProduct.listingAgeMonths} bln</span>
                  ) : null}
                  {matchedProduct.rating ? (
                    <span className="tabular-nums">· Rating {matchedProduct.rating.toFixed(1)}</span>
                  ) : null}
                </div>

                <div className="max-w-md pt-1">
                  <SegmentedCapsuleMeter
                    percent={verdictRes.score}
                    segments={16}
                    tone={meterTone}
                    rightLabel={`Kelayakan ${verdictRes.score}/100`}
                  />
                </div>
              </div>
            </div>

            {/* Editable Supplier Notes (or Save Prompt for unsaved Market/Shop SKU) */}
            <div className="lg:col-span-4 ledger-subcard p-3.5 space-y-2">
              {matchedProject ? (
                <>
                  <label htmlFor="detail-supplier-notes" className="block text-xs font-semibold text-[#1A1918]">
                    Catatan Pemasok &amp; Strategi Produk
                  </label>
                  <textarea
                    id="detail-supplier-notes"
                    rows={3}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Catat nama supplier, MOQ, bahan yang perlu ditingkatkan, atau rencana bundling..."
                    className="field-input py-2 text-xs bg-white resize-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#787871]">
                      Tersinkron ke folder {matchedProject.name}
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveNotes}
                      className="btn-secondary text-[11px] px-3 py-1 min-h-[32px]"
                    >
                      {notesSaved ? (
                        <>
                          <Check className="w-3 h-3 text-[#166534]" aria-hidden="true" />
                          <span className="text-[#166534]">Tersimpan</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-3 h-3" aria-hidden="true" />
                          <span>Simpan Catatan</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-[#1A1918]">
                    Simpan SKU ke Folder Riset Produk
                  </div>
                  <p className="text-[11px] text-[#52524C] leading-relaxed">
                    Anda sedang membedah produk dari {effectiveSource === 'market' ? 'Riset Pasar' : 'Riset Toko'}. Simpan ke folder Riset Produk agar HPP modal, catatan pemasok, dan audit ulasan tersimpan permanen.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenSaveToProjectModal}
                    className="btn-primary w-full text-xs min-h-[38px]"
                  >
                    <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>+ Simpan ke Riset Produk</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 4 Animated KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-[#E6E6E0]">
            <div className="ledger-subcard p-4 space-y-1">
              <div className="text-[11px] font-semibold text-[#52524C]">Harga Jual Acuan</div>
              <div className="text-2xl display-num text-[#1A1918]">
                <AnimatedMetricNumber value={matchedProduct.price || 0} format="rp" />
              </div>
              <div className="text-[11px] text-[#787871]">
                {medianResolution.median
                  ? `Median pasar: ${formatRp(medianResolution.median)}`
                  : 'Harga listing saat dipanen'}
              </div>
            </div>

            <div className="ledger-subcard p-4 space-y-1">
              <div className="text-[11px] font-semibold text-[#52524C]">Estimasi Omzet / Bulan</div>
              <div className="text-2xl display-num text-[#1A1918]">
                ~{formatShortRp(matchedProduct.monthlyRevenueEst || 0)}
              </div>
              <div className="text-[11px] text-[#787871] tabular-nums">
                Est. {matchedProduct.monthlySoldEst || 0} pcs terjual / bulan
              </div>
            </div>

            <div className="rounded-[12px] bg-white border border-[#E6E6E0] border-l-[3px] border-l-[#D44318] p-4 space-y-1">
              <div className="text-[11px] font-semibold text-[#52524C]">Estimasi Laba Bersih / Bulan</div>
              <div
                className={`text-2xl display-num ${
                  displayedMonthlyProfit >= 0 ? 'text-[#1A1918]' : 'text-[#B91C1C]'
                }`}
              >
                {matchedProduct.monthlySoldEst ? `~${formatShortRp(displayedMonthlyProfit)}` : formatRp(displayedNetProfit)}
              </div>
              <div className="text-[11px] text-[#D44318] font-semibold tabular-nums">
                {formatRp(displayedNetProfit)}/pcs · Margin {displayedNetMargin}%
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('reviews')}
              className="ledger-subcard p-4 space-y-1 text-left hover:border-[#1A1918] transition-colors"
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[#52524C]">
                <span>Catatan Keluhan &amp; Ulasan</span>
                <MessageSquareText className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
              </div>
              <div className="text-2xl display-num text-[#1A1918]">
                <AnimatedMetricNumber
                  value={reviewBundle.complaintCount}
                  format="int"
                  suffix=" Keluhan"
                />
              </div>
              <div className="text-[11px] text-[#D44318] font-semibold tabular-nums">
                {reviewBundle.totalCount} total ulasan · Buka Ulasan -&gt;
              </div>
            </button>
          </div>
        </section>
      </EditorialReveal>

      {/* Focused 3-Tab Switcher */}
      <div
        role="tablist"
        aria-label="Navigasi Detail Produk"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-white border border-[#E7E6E1]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'hpp'}
          onClick={() => setActiveTab('hpp')}
          className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            activeTab === 'hpp'
              ? 'bg-[#161615] text-white'
              : 'text-[#52524C] hover:text-[#161615]'
          }`}
        >
          <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
          <span>HPP, Profit &amp; Evaluasi AI</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reviews'}
          onClick={() => setActiveTab('reviews')}
          className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            activeTab === 'reviews'
              ? 'bg-[#161615] text-white'
              : 'text-[#52524C] hover:text-[#161615]'
          }`}
        >
          <MessageSquareText className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ulasan Nyata &amp; Audit AI ({reviewBundle.totalCount})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'compare'}
          onClick={() => setActiveTab('compare')}
          className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            activeTab === 'compare'
              ? 'bg-[#161615] text-white'
              : 'text-[#52524C] hover:text-[#161615]'
          }`}
        >
          <Globe className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Banding 4 Marketplace &amp; Judul SEO</span>
        </button>
      </div>

      {/* Tab 1: HPP, Profit & Evaluasi AI */}
      {activeTab === 'hpp' && (
        <div className="space-y-5">
          <ProductHppAiPanel
            productTitle={matchedProduct.title}
            initialMarketplace={safeMp}
            initialSellingPrice={matchedProduct.price}
            initialCogs={effectiveCogs}
            monthlySoldEst={matchedProduct.monthlySoldEst || 0}
            initialMarketMedianPrice={medianResolution.median}
            initialMarketMinPrice={medianResolution.min}
            initialMarketMaxPrice={medianResolution.max}
            medianSourceHint={medianResolution.hint}
            onSaveCogs={handleSaveCogs}
            onLiveMetricsChange={handleLiveMetricsChange}
            onCrossMarketChecked={handleCrossMarketChecked}
            onAskCopilot={(prompt) => openCopilotWithPrompt(prompt)}
          />

          <section className="ledger-card p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#1A1918]">
                  Cuplikan Keluhan Nyata Pembeli ({reviewBundle.complaintCount} keluhan dari {reviewBundle.totalCount} ulasan)
                </h2>
                <p className="text-xs text-[#52524C]">
                  Gunakan kelemahan produk kompetitor di bawah ini sebagai nilai tambah agar harga jual Anda lebih bernilai.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('reviews')}
                className="btn-secondary text-xs min-h-[36px] shrink-0"
              >
                <MessageSquareText className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
                <span>Buka Semua Ulasan &amp; Audit AI</span>
              </button>
            </div>

            {topComplaintsPreview.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {topComplaintsPreview.map((rev, idx) => (
                  <article key={idx} className="ledger-subcard p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[#FDECEC] text-[#B91C1C] text-[10px] font-bold">
                        Bintang {rev.rating || 2}
                      </span>
                      {rev.variant && (
                        <span className="text-[10px] text-[#52524C]">Varian: {rev.variant}</span>
                      )}
                    </div>
                    <p className="text-[#1A1918] leading-relaxed line-clamp-3">{rev.comment}</p>
                  </article>
                ))}
              </div>
            ) : (
              <div className="ledger-subcard p-4 text-xs text-[#52524C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span>
                  Belum ada catatan keluhan bintang 1-2 tersimpan untuk produk ini. Pindai ulasan nyata melalui Exa + AI atau buka halaman produk via Chrome Extension.
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('reviews')}
                  className="btn-primary text-xs min-h-[36px] shrink-0"
                >
                  Pindai Ulasan di Tab Ulasan
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 2: Ulasan Nyata & Audit AI */}
      {activeTab === 'reviews' && (
        <div className="space-y-5">
          {variantSignals && variantSignals.variants.length > 0 && (
            <section className="ledger-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#1A1918]">
                    Sinyal Sentimen per Varian Produk
                  </h2>
                  <p className="text-xs text-[#52524C]">
                    Varian mana yang paling disukai pembeli vs varian yang sering memicu keluhan ({variantSignals.totalPositive} positif · {variantSignals.totalComplaints} keluhan)
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {variantSignals.variants.slice(0, 6).map((v) => (
                  <div
                    key={v.variant}
                    className="ledger-subcard p-3 flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-[#1A1918] truncate" title={v.variant}>
                      {v.variant}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${
                        v.sentimentRatioPct >= 70
                          ? 'bg-[#EBF7EE] text-[#166534]'
                          : v.sentimentRatioPct >= 40
                            ? 'bg-[#FEF3C7] text-[#92400E]'
                            : 'bg-[#FDECEC] text-[#B91C1C]'
                      }`}
                    >
                      {v.sentimentRatioPct}% Positif
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <ReviewAuditStudio
            entityType="product"
            entityKey={reviewBundle.entityKey}
            entityTitle={matchedProduct.title}
            marketplace={matchedProduct.marketplace}
            sourceUrl={matchedProduct.url}
            imageUrl={matchedProduct.imageUrl}
            storedImageUrl={matchedProduct.storedImageUrl || reviewBundle.record?.storedImageUrl}
            sellingPrice={liveMetrics?.sellingPrice ?? matchedProduct.price}
            marketMedianPrice={medianResolution.median}
            hideArchiveSelector
            seedReviews={reviewBundle.reviews.map((r) => ({
              comment: r.comment,
              author: r.author,
              rating: r.rating,
              variant: r.variant,
              productTitle: matchedProduct.title
            }))}
          />
        </div>
      )}

      {/* Tab 3: Banding 4 Marketplace & Judul SEO */}
      {activeTab === 'compare' && (
        <div className="space-y-5">
          <section className="ledger-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#1A1918]">
                  Perbandingan Harga Lintas 4 Marketplace
                </h2>
                <p className="text-xs text-[#52524C] mt-0.5">
                  Pantau selisih harga produk serupa di Shopee, Tokopedia, Lazada, dan Blibli secara serentak via Exa Deep Search.
                </p>
              </div>
              <button
                type="button"
                disabled={searching4Mp}
                onClick={handleRunCompare4Mp}
                className="btn-primary text-xs min-h-[40px] px-4 shrink-0"
              >
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{searching4Mp ? 'Menyisir 4 Marketplace...' : 'Pindai 4 Marketplace (Exa)'}</span>
              </button>
            </div>

            {effectiveSpread && (
              <div className="ledger-subcard p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                <div>
                  <span className="text-[#52524C] block">Harga Terendah</span>
                  <strong className="text-sm text-[#1A1918]">
                    {formatRp(effectiveSpread.minPrice)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#52524C] block">Median 4 MP</span>
                  <strong className="text-sm text-[#1A1918]">
                    {formatRp(effectiveSpread.medianPrice)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#52524C] block">Harga Tertinggi</span>
                  <strong className="text-sm text-[#1A1918]">
                    {formatRp(effectiveSpread.maxPrice)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#52524C] block">Spread Harga</span>
                  <strong className="text-sm text-[#D44318]">
                    {effectiveSpread.spreadPct}% ({effectiveSpread.offersCount} toko)
                  </strong>
                </div>
              </div>
            )}

            <MarketplaceSearchProgress active={searching4Mp} query={matchedProduct.title} />

            {compareError && (
              <div role="alert" className="p-3.5 rounded-[12px] bg-[#FDECEC] border border-red-200 text-xs text-[#B91C1C]">
                {compareError}
              </div>
            )}

            {compareData && (
              <div className="space-y-3">
                <FourMarketResultsGrid
                  summary={compareData.marketplaceSummary}
                  referencePrice={liveMetrics?.sellingPrice ?? matchedProduct.price}
                  searchQuery={matchedProduct.title}
                />
                <p className="text-xs text-[#1A1918]">{compareData.summaryNote}</p>
                {compareData.recommendedAction && (
                  <p className="text-xs text-[#52524C]">{compareData.recommendedAction}</p>
                )}
              </div>
            )}
          </section>

          <section className="ledger-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#1A1918]">
                  Optimasi Judul SEO, 5 Poin Keunggulan (USP) &amp; Kemasan
                </h2>
                <p className="text-xs text-[#52524C] mt-0.5">
                  Susun judul marketplace 95-255 karakter dari kata kunci kompetitor atau buat 5 USP penutup keluhan otomatis dengan AI.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setTitleModalOpen(true)}
                  className="btn-secondary text-xs min-h-[40px] px-4"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
                  <span>Pengaturan Generate Judul</span>
                </button>
                <button
                  type="button"
                  disabled={generatingDraft}
                  onClick={handleGenerateSeoAndUsp}
                  className="btn-primary text-xs min-h-[40px] px-4"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{generatingDraft ? 'Menyusun Draf AI...' : 'Buat Draf SEO & 5 USP (AI)'}</span>
                </button>
              </div>
            </div>

            {draftError && (
              <div role="alert" className="p-3.5 rounded-[12px] bg-[#FDECEC] border border-red-200 text-xs text-[#B91C1C]">
                {draftError}
              </div>
            )}

            {generatedDraft && (
              <div className="space-y-4 text-xs">
                <div className="ledger-subcard p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-semibold text-[#52524C] block">
                      Judul SEO Disarankan ({generatedDraft.provider})
                    </span>
                    <strong className="text-sm text-[#1A1918] mt-0.5 block">
                      {generatedDraft.suggestedSeoTitle}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyDraft}
                    className="btn-secondary text-xs min-h-[36px] shrink-0"
                  >
                    {copiedDraft ? (
                      <Check className="w-3.5 h-3.5 text-[#166534]" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedDraft ? 'Tersalin' : 'Salin Draf'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="ledger-subcard p-4 space-y-2">
                    <strong className="block text-[#1A1918]">5 Poin Keunggulan (USP) Penutup Keluhan:</strong>
                    <ol className="list-decimal pl-4 space-y-1.5 text-[#52524C]">
                      {generatedDraft.sellingPoints.map((sp, i) => (
                        <li key={i}>{sp}</li>
                      ))}
                    </ol>
                  </div>
                  <div className="ledger-subcard p-4 space-y-2">
                    <strong className="block text-[#1A1918]">Saran Kemasan &amp; Kontrol Kualitas:</strong>
                    <ul className="list-disc pl-4 space-y-1.5 text-[#52524C]">
                      {generatedDraft.packagingAndSpecAdvice.map((ad, i) => (
                        <li key={i}>{ad}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <TitleGeneratorModal
        open={titleModalOpen}
        onClose={() => setTitleModalOpen(false)}
        contextLabel={matchedProduct.title}
        marketplace={matchedProduct.marketplace}
        initialTitle={matchedProduct.title}
        seedTitles={[matchedProduct.title, ...resolved.siblingProducts.map((p) => p.title)]}
        competitorPrices={resolved.siblingProducts.map((p) => p.price)}
      />
    </div>
  );
}

export function ProductDetailWorkspace({ defaultSource = 'project' }: { defaultSource?: ProductDetailSource }) {
  return (
    <Suspense
      fallback={
        <div className="ledger-card p-8 text-center text-xs text-[#52524C]">
          Memuat halaman Detail Produk...
        </div>
      }
    >
      <ProductDetailContent defaultSource={defaultSource} />
    </Suspense>
  );
}
