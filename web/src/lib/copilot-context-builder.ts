import type {
  StoreMirrorResponse,
  WebKeywordSession,
  WebSellerProject,
  WebSellerProjectProduct,
  WebShopResearchSnapshot,
  WebSrpItem
} from '@/lib/extension-bridge';
import {
  computeMonthlySold,
  computeRevenue30d,
  type AnalyticsBucket,
  type DashboardKpis,
  type LocalStoreMirrorMatch,
  type MarginSimulationResult,
  type ShopOutOfStockOpportunity,
  type ShopPerformanceSummary,
  type StoreParetoHealthReport
} from '@/lib/market-analytics';

export interface CopilotMemoryMeta {
  memoryKey: string;
  chipLabel: string;
  detailText: string;
}

export function buildShopCopilotContext(params: {
  shop: WebShopResearchSnapshot;
  summary: ShopPerformanceSummary;
  paretoHealth: StoreParetoHealthReport | null;
  oosOpportunities: ShopOutOfStockOpportunity[];
  mirrorPlatforms: Array<{
    marketplace: string;
    matched: boolean;
    shopName?: string | null;
    avgPrice?: number | null;
    priceDiffPct?: number | null;
  }> | LocalStoreMirrorMatch[];
  mirrorResult?: StoreMirrorResponse | null;
}): Record<string, unknown> {
  const { shop, summary, paretoHealth, oosOpportunities, mirrorPlatforms, mirrorResult } = params;
  const top15 = (shop.topProducts || []).slice(0, 15).map((p, idx) => ({
    rank: idx + 1,
    title: p.title,
    price: p.price,
    soldCount: p.soldCount ?? 0,
    monthlySoldEst: p.monthlySoldEst ?? 0,
    monthlyRevenueEst: p.monthlyRevenueEst ?? 0,
    isOutOfStock: Boolean(p.isOutOfStock)
  }));

  const oosTop = (oosOpportunities || []).slice(0, 8).map((o) => ({
    title: o.title,
    price: o.price,
    soldCount: o.soldCount,
    estLostMonthlyRevenueIdr: o.estLostMonthlyRevenueIdr,
    opportunityScore: o.opportunityScore
  }));

  return {
    entityKey: `shop::${shop.id}`,
    entityLabel: `Toko ${shop.shopName} (${shop.marketplace.toUpperCase()})`,
    entityDetail: `${top15.length} SKU teratas · Pareto · OOS · Mirroring dimuat`,
    pageType: 'shop',
    shopId: shop.id,
    shopName: shop.shopName,
    shopSlug: shop.shopSlug,
    marketplace: shop.marketplace,
    totalActiveProducts: shop.totalActiveProducts,
    reportedTotalProducts: shop.reportedTotalProducts || shop.totalActiveProducts,
    estMonthlyRevenueIdr: shop.estMonthlyRevenueIdr,
    estMonthlySold: shop.estMonthlySold,
    avgPrice: summary.avgPrice,
    avgMonthlyRevenuePerProduct: summary.avgMonthlyRevenuePerProduct,
    dominantCategory: summary.dominantCategory,
    dominantPriceBand: summary.dominantPriceBand,
    priceDistribution: (shop.priceDistribution || []).slice(0, 8),
    categoryDistribution: (shop.categoryDistribution || []).slice(0, 8),
    topProducts: top15,
    outOfStockTop: oosTop,
    paretoHealth: paretoHealth
      ? {
          paretoTop3Pct: paretoHealth.paretoTop3Pct,
          paretoFlag: paretoHealth.paretoFlag,
          healthScore: paretoHealth.healthScore,
          outOfStockCount: paretoHealth.outOfStockCount,
          outOfStockRatePct: paretoHealth.outOfStockRatePct
        }
      : null,
    mirrorSummary: {
      platforms: (mirrorPlatforms || []).map((m) => ({
        marketplace: m.marketplace,
        matched: m.matched,
        shopName: m.shopName || null,
        avgPrice: m.avgPrice || null,
        priceDiffPct: m.priceDiffPct ?? null
      })),
      catalogGaps: mirrorResult?.catalogGaps?.slice(0, 5) || []
    },
    complaintCount: shop.lowStarComplaints?.length || 0,
    lowStarComplaints: (shop.lowStarComplaints || []).slice(0, 10)
  };
}

export function buildMarketCopilotContext(params: {
  session: WebKeywordSession;
  kpis: DashboardKpis;
  ageBuckets: AnalyticsBucket[];
  priceBuckets: AnalyticsBucket[];
  sweetSpotLabel: string;
  ageTakeaway: string;
  priceTakeaway: string;
  topItems: WebSrpItem[];
  compareKeyword?: string | null;
  compareKpis?: DashboardKpis | null;
}): Record<string, unknown> {
  const {
    session,
    kpis,
    ageBuckets,
    priceBuckets,
    sweetSpotLabel,
    ageTakeaway,
    priceTakeaway,
    topItems,
    compareKeyword,
    compareKpis
  } = params;

  const top15 = (topItems || []).slice(0, 15).map((it, idx) => ({
    rank: idx + 1,
    title: it.title,
    price: it.price,
    monthlySoldEst: computeMonthlySold(it),
    monthlyRevenueEst: computeRevenue30d(it),
    shopName: it.shopName || null,
    rating: it.rating ?? null
  }));

  return {
    entityKey: `market::${session.id}`,
    entityLabel: `Keyword "${session.keyword}" (${session.marketplace.toUpperCase()})`,
    entityDetail: `${kpis.totalAnalyzed} produk · Top ${top15.length} SKU & Sweet Spot dimuat`,
    pageType: 'market',
    sessionId: session.id,
    keyword: session.keyword,
    marketplace: session.marketplace,
    kpis,
    sweetSpotLabel,
    ageTakeaway,
    priceTakeaway,
    ageBuckets: ageBuckets.map((b) => ({ label: b.label, count: b.count, sharePct: b.sharePct })),
    priceBuckets: priceBuckets.map((b) => ({ label: b.label, count: b.count, sharePct: b.sharePct })),
    topProducts: top15,
    compareKeyword: compareKeyword || null,
    compareKpis: compareKpis || null
  };
}

export function buildProjectCopilotContext(params: {
  project: WebSellerProject;
  products: WebSellerProjectProduct[];
  avgMonthlyRevenue: number;
  avgPrice: number;
}): Record<string, unknown> {
  const { project, products, avgMonthlyRevenue, avgPrice } = params;
  const top15 = (products || []).slice(0, 15).map((p, idx) => ({
    rank: idx + 1,
    title: p.title,
    marketplace: p.marketplace,
    price: p.price,
    cogsEstimate: p.cogsEstimate ?? null,
    monthlySoldEst: p.monthlySoldEst ?? 0,
    monthlyRevenueEst: p.monthlyRevenueEst ?? 0,
    complaintsCount: p.lowStarReviews?.length || 0
  }));

  return {
    entityKey: `project::${project.id}`,
    entityLabel: `Project "${project.name}"`,
    entityDetail: `${products.length} produk tersimpan · Rata-rata ${avgPrice ? `Rp ${avgPrice.toLocaleString('id-ID')}` : '-'}`,
    pageType: 'project',
    projectId: project.id,
    projectName: project.name,
    productCount: products.length,
    avgMonthlyRevenue,
    avgPrice,
    topProducts: top15
  };
}

export function buildCompetitorLabCopilotContext(params: {
  productTitle: string;
  marketplace: string;
  sellingPrice: number;
  marketMedianPrice: number | null;
  margin: MarginSimulationResult;
  complaintTotal: number;
  variantSummary?: Array<{ variantName: string; lowStarCount: number; totalCount: number }>;
}): Record<string, unknown> {
  const slug =
    String(params.productTitle || 'hpp')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .slice(0, 40) || 'hpp';

  return {
    entityKey: `lab::${slug}`,
    entityLabel: `Kalkulator HPP: ${params.productTitle || 'Produk Aktif'}`,
    entityDetail: `Margin ${params.margin.netMarginPct}% · Status ${params.margin.healthStatus}`,
    pageType: 'competitor_lab',
    productTitle: params.productTitle,
    marketplace: params.marketplace,
    sellingPrice: params.sellingPrice,
    marketMedianPrice: params.marketMedianPrice,
    margin: params.margin,
    complaintTotal: params.complaintTotal,
    variantSummary: params.variantSummary || []
  };
}

export function resolveCopilotMemoryKey(ctx: Record<string, unknown> | null | undefined): CopilotMemoryMeta {
  if (!ctx || typeof ctx !== 'object') {
    return {
      memoryKey: 'global',
      chipLabel: 'Ringkasan Command Center',
      detailText: 'Konteks umum dashboard aktif'
    };
  }

  const explicitKey = typeof ctx.entityKey === 'string' && ctx.entityKey.trim() ? ctx.entityKey.trim() : '';
  const explicitLabel =
    typeof ctx.entityLabel === 'string' && ctx.entityLabel.trim() ? ctx.entityLabel.trim() : '';
  const explicitDetail =
    typeof ctx.entityDetail === 'string' && ctx.entityDetail.trim() ? ctx.entityDetail.trim() : '';

  if (explicitKey && explicitLabel) {
    return {
      memoryKey: explicitKey,
      chipLabel: explicitLabel,
      detailText: explicitDetail || 'Data halaman aktif dimuat ke Copilot'
    };
  }

  const pageType = String(ctx.pageType || 'dashboard');
  if (pageType === 'shop' && ctx.shopName) {
    const id = String(ctx.shopId || ctx.shopName);
    return {
      memoryKey: `shop::${id}`,
      chipLabel: `Toko ${String(ctx.shopName)}`,
      detailText: explicitDetail || 'Konteks toko aktif dimuat'
    };
  }
  if (pageType === 'market' && ctx.keyword) {
    const id = String(ctx.sessionId || ctx.keyword);
    return {
      memoryKey: `market::${id}`,
      chipLabel: `Keyword "${String(ctx.keyword)}"`,
      detailText: explicitDetail || 'Dataset riset pasar dimuat'
    };
  }
  if (pageType === 'project' && ctx.projectName) {
    const id = String(ctx.projectId || ctx.projectName);
    return {
      memoryKey: `project::${id}`,
      chipLabel: `Project "${String(ctx.projectName)}"`,
      detailText: explicitDetail || 'Shortlist SKU project dimuat'
    };
  }
  if (pageType === 'pdp_buyer' && ctx.productTitle) {
    return {
      memoryKey: `buyer::${String(ctx.productTitle).slice(0, 48)}`,
      chipLabel: `Cek Produk: ${String(ctx.productTitle)}`,
      detailText: 'Audit kelayakan & garansi produk aktif'
    };
  }

  return {
    memoryKey: `page::${pageType}`,
    chipLabel:
      String(ctx.projectName || '') ||
      String(ctx.keyword || '') ||
      String(ctx.shopName || '') ||
      String(ctx.productTitle || '') ||
      'Ringkasan Command Center',
    detailText: explicitDetail || 'Siap menjawab berbasis data halaman aktif'
  };
}
