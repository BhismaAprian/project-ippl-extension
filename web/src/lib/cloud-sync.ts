import type {
  KeywordHistorySnapshot,
  ShopHistorySnapshot,
  WebKeywordSession,
  WebPdpAuditSnapshot,
  WebSellerProject,
  WebShopResearchSnapshot
} from '@/lib/extension-bridge';
import {
  computeRatingDistribution,
  loadLocalReviewIntelligence,
  mergeReviewIntelligenceRecords,
  normalizeReviewItems,
  type RatingDistribution,
  type ReviewAiSummary,
  type ReviewIntelligenceEvidenceSource,
  type ReviewIntelligenceRecord
} from '@/lib/review-intelligence-store';
import type { SupabaseClient } from '@supabase/supabase-js';

export function isSampleKeywordSession(s?: { id?: string; source?: string } | null): boolean {
  return Boolean(!s || !s.id || s.source === 'sample');
}

export function isSampleSellerProject(p?: { id?: string; source?: string } | null): boolean {
  return Boolean(!p || !p.id || p.source === 'sample');
}

export function isSampleShopSnapshot(sh?: { id?: string; source?: string } | null): boolean {
  return Boolean(!sh || !sh.id || sh.source === 'sample');
}

export function isSampleHistorySnapshot(snap?: { snapshotId?: string } | null): boolean {
  if (!snap || !snap.snapshotId) return true;
  return /^(kw|sh)_sample_/i.test(String(snap.snapshotId));
}

export interface TimestampMergeResult<T> {
  merged: T[];
  toUpload: T[];
}

export function mergeByUpdatedAt<T extends { id: string; updatedAt?: string }>(
  localReal: T[],
  cloudItems: T[]
): TimestampMergeResult<T> {
  const cloudById = new Map<string, T>();
  for (const c of cloudItems || []) {
    if (c && c.id) cloudById.set(c.id, c);
  }

  const localById = new Map<string, T>();
  for (const l of localReal || []) {
    if (l && l.id) localById.set(l.id, l);
  }

  const mergedMap = new Map<string, T>();
  const toUpload: T[] = [];

  for (const item of Array.from(cloudById.values())) {
    mergedMap.set(item.id, item);
  }

  for (const localItem of Array.from(localById.values())) {
    const cloudItem = cloudById.get(localItem.id);
    if (!cloudItem) {
      mergedMap.set(localItem.id, localItem);
      toUpload.push(localItem);
      continue;
    }
    const localMs = Date.parse(localItem.updatedAt || '') || 0;
    const cloudMs = Date.parse(cloudItem.updatedAt || '') || 0;
    if (localMs > cloudMs) {
      mergedMap.set(localItem.id, localItem);
      toUpload.push(localItem);
    } else {
      mergedMap.set(localItem.id, cloudItem);
    }
  }

  const merged = Array.from(mergedMap.values()).sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  );
  return { merged, toUpload };
}

export function mergeHistoryByCapturedAt<T extends { snapshotId: string; capturedAt: string }>(
  localRealMap: Record<string, T[]>,
  cloudMap: Record<string, T[]>,
  maxPerKey = 20
): { merged: Record<string, T[]>; toUpload: Array<{ entityKey: string; snapshot: T }> } {
  const allKeys = new Set<string>([
    ...Object.keys(cloudMap || {}),
    ...Object.keys(localRealMap || {})
  ]);

  const merged: Record<string, T[]> = {};
  const toUpload: Array<{ entityKey: string; snapshot: T }> = [];

  for (const key of Array.from(allKeys)) {
    const cloudList = Array.isArray(cloudMap?.[key]) ? cloudMap[key] : [];
    const localList = Array.isArray(localRealMap?.[key])
      ? localRealMap[key].filter((s) => !isSampleHistorySnapshot(s))
      : [];

    const cloudIds = new Set<string>();
    const byId = new Map<string, T>();

    for (const c of cloudList) {
      if (!c || !c.snapshotId || isSampleHistorySnapshot(c)) continue;
      cloudIds.add(c.snapshotId);
      byId.set(c.snapshotId, c);
    }

    for (const l of localList) {
      if (!l || !l.snapshotId || isSampleHistorySnapshot(l)) continue;
      if (!cloudIds.has(l.snapshotId)) {
        toUpload.push({ entityKey: key, snapshot: l });
      }
      if (!byId.has(l.snapshotId)) {
        byId.set(l.snapshotId, l);
      }
    }

    const sorted = Array.from(byId.values())
      .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')))
      .slice(0, maxPerKey);

    if (sorted.length > 0) {
      merged[key] = sorted;
    }
  }

  return { merged, toUpload };
}

export function filterSyncableWorkspaceState(state: {
  sessions?: WebKeywordSession[];
  projects?: WebSellerProject[];
  shops?: WebShopResearchSnapshot[];
  keywordHistory?: Record<string, KeywordHistorySnapshot[]>;
  shopHistory?: Record<string, ShopHistorySnapshot[]>;
}) {
  const realSessions = (state.sessions || []).filter((s) => !isSampleKeywordSession(s));
  const realProjects = (state.projects || []).filter((p) => !isSampleSellerProject(p));
  const realShops = (state.shops || []).filter((sh) => !isSampleShopSnapshot(sh));

  const realKeywordHistory: Record<string, KeywordHistorySnapshot[]> = {};
  for (const [k, list] of Object.entries(state.keywordHistory || {})) {
    const filtered = (list || []).filter((snap) => !isSampleHistorySnapshot(snap));
    if (filtered.length > 0) realKeywordHistory[k] = filtered;
  }

  const realShopHistory: Record<string, ShopHistorySnapshot[]> = {};
  for (const [k, list] of Object.entries(state.shopHistory || {})) {
    const filtered = (list || []).filter((snap) => !isSampleHistorySnapshot(snap));
    if (filtered.length > 0) realShopHistory[k] = filtered;
  }

  return {
    sessions: realSessions,
    projects: realProjects,
    shops: realShops,
    keywordHistory: realKeywordHistory,
    shopHistory: realShopHistory
  };
}

export const stripSampleItemsFromState = filterSyncableWorkspaceState;

export async function pullLatestPdpAuditFromCloud(
  supabase: SupabaseClient | null,
  userId: string
): Promise<WebPdpAuditSnapshot | null> {
  if (!supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('pdp_audit_snapshots')
      .select('canonical_url, marketplace, product_title, price, original_price, stored_image_url, product_json, deal_json, review_summary_json, warranty_json, alternatives_json, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(1);
    if (error || !Array.isArray(data) || data.length === 0) return null;
    const row = data[0] as Record<string, unknown>;
    const prodObj = (row.product_json || {}) as Record<string, unknown>;
    return {
      marketplace: String(row.marketplace || 'shopee'),
      source: 'cloud',
      product: {
        ...(prodObj as WebPdpAuditSnapshot['product']),
        title: String(row.product_title || prodObj.title || ''),
        price: Number(row.price) || Number(prodObj.price) || 0,
        originalPrice:
          typeof row.original_price === 'number'
            ? row.original_price
            : (prodObj.originalPrice as number | null) ?? null,
        storedImageUrl: row.stored_image_url
          ? String(row.stored_image_url)
          : (prodObj.storedImageUrl as string | null) ?? null,
        url: String(row.canonical_url || prodObj.url || '')
      },
      deal: (row.deal_json as WebPdpAuditSnapshot['deal']) || null,
      reviewSummary: (row.review_summary_json as WebPdpAuditSnapshot['reviewSummary']) || null,
      warranty: (row.warranty_json as WebPdpAuditSnapshot['warranty']) || null,
      alternatives: Array.isArray(row.alternatives_json)
        ? (row.alternatives_json as WebPdpAuditSnapshot['alternatives'])
        : [],
      updatedAt: String(row.updated_at || new Date().toISOString())
    };
  } catch {
    return null;
  }
}

function toKeywordRow(userId: string, session: WebKeywordSession) {
  const firstImg =
    session.items?.find((it) => it.storedImageUrl || it.imageUrl)?.storedImageUrl ||
    session.items?.find((it) => it.imageUrl)?.imageUrl ||
    null;
  return {
    user_id: userId,
    session_key: session.id,
    keyword: session.keyword,
    marketplace: session.marketplace || 'shopee',
    source_url: session.url || null,
    stored_image_url: firstImg,
    opportunity_score: Math.round(Number(session.opportunityScore?.score) || 0),
    summary_json: {
      categoryLabel: session.opportunityScore?.categoryLabel || ''
    },
    items_json: Array.isArray(session.items) ? session.items.slice(0, 400) : [],
    excluded_ids: Array.isArray(session.excludedIds) ? session.excludedIds : [],
    ai_strategy_json: session.geminiInsight || null,
    updated_at: session.updatedAt || new Date().toISOString()
  };
}

function toSellerProjectRow(userId: string, project: WebSellerProject) {
  const coverImg =
    project.storedImageUrl ||
    project.products?.find((p) => p.storedImageUrl || p.imageUrl)?.storedImageUrl ||
    project.products?.find((p) => p.imageUrl)?.imageUrl ||
    null;
  return {
    user_id: userId,
    project_id: project.id,
    name: project.name,
    stored_image_url: coverImg,
    products_json: Array.isArray(project.products) ? project.products.slice(0, 250) : [],
    updated_at: project.updatedAt || new Date().toISOString()
  };
}

function toShopRow(userId: string, shop: WebShopResearchSnapshot) {
  const shopImg =
    shop.storedImageUrl ||
    shop.topProducts?.find((p) => p.storedImageUrl || p.imageUrl)?.storedImageUrl ||
    shop.topProducts?.find((p) => p.imageUrl)?.imageUrl ||
    null;
  return {
    user_id: userId,
    shop_id: shop.id,
    shop_slug: shop.shopSlug,
    shop_name: shop.shopName,
    marketplace: shop.marketplace || 'shopee',
    stored_image_url: shopImg,
    reported_total_products: shop.reportedTotalProducts ?? null,
    out_of_stock_count: Number(shop.outOfStockCount) || 0,
    pareto_top3_pct: typeof shop.paretoTop3Pct === 'number' ? shop.paretoTop3Pct : null,
    health_score: typeof shop.healthScore === 'number' ? Math.round(shop.healthScore) : null,
    health_status: shop.paretoFlag || null,
    summary_json: {
      shopUrl: shop.shopUrl,
      location: shop.location ?? null,
      badge: shop.badge ?? null,
      rating: shop.rating ?? null,
      reportedTotalReviews: shop.reportedTotalReviews ?? null,
      followerCount: shop.followerCount ?? null,
      reportedTotalSold: shop.reportedTotalSold ?? null,
      numericShopId: shop.numericShopId ?? null,
      reviewTabUrl: shop.reviewTabUrl ?? null,
      totalActiveProducts: shop.totalActiveProducts,
      catalogComplete: Boolean(shop.catalogComplete),
      lastHarvestedPage: shop.lastHarvestedPage ?? 1,
      includeOutOfStock: Boolean(shop.includeOutOfStock),
      estMonthlySold: shop.estMonthlySold,
      estMonthlyRevenueIdr: shop.estMonthlyRevenueIdr,
      priceDistribution: shop.priceDistribution || [],
      categoryDistribution: shop.categoryDistribution || [],
      lowStarComplaints: shop.lowStarComplaints || []
    },
    top_products_json: Array.isArray(shop.topProducts) ? shop.topProducts.slice(0, 250) : [],
    updated_at: shop.updatedAt || new Date().toISOString()
  };
}

interface MarketHistoryRow {
  user_id: string;
  history_kind: 'keyword' | 'shop';
  entity_key: string;
  snapshot_id: string;
  marketplace: string;
  captured_at: string;
  summary_json: Record<string, unknown>;
  top_items_json: unknown[];
}

function toHistoryRow(
  userId: string,
  kind: 'keyword' | 'shop',
  entityKey: string,
  snapshot: KeywordHistorySnapshot | ShopHistorySnapshot
): MarketHistoryRow {
  if (kind === 'keyword') {
    const kw = snapshot as KeywordHistorySnapshot;
    return {
      user_id: userId,
      history_kind: 'keyword',
      entity_key: entityKey,
      snapshot_id: kw.snapshotId,
      marketplace: kw.marketplace || 'shopee',
      captured_at: kw.capturedAt,
      summary_json: {
        keyword: kw.keyword,
        totalProducts: kw.totalProducts,
        medianPrice: kw.medianPrice,
        avgPrice: kw.avgPrice,
        estMonthlySold: kw.estMonthlySold,
        estMonthlyRevenueIdr: kw.estMonthlyRevenueIdr,
        officialSharePct: kw.officialSharePct
      },
      top_items_json: Array.isArray(kw.topItems) ? kw.topItems.slice(0, 30) : []
    };
  }
  const sh = snapshot as ShopHistorySnapshot;
  return {
    user_id: userId,
    history_kind: 'shop',
    entity_key: entityKey,
    snapshot_id: sh.snapshotId,
    marketplace: sh.marketplace || 'shopee',
    captured_at: sh.capturedAt,
    summary_json: {
      shopSlug: sh.shopSlug,
      shopName: sh.shopName,
      totalActiveProducts: sh.totalActiveProducts,
      estMonthlySold: sh.estMonthlySold,
      estMonthlyRevenueIdr: sh.estMonthlyRevenueIdr,
      avgPrice: sh.avgPrice
    },
    top_items_json: Array.isArray(sh.topItems) ? sh.topItems.slice(0, 30) : []
  };
}

export async function upsertKeywordSessionToCloud(
  supabase: SupabaseClient | null,
  userId: string,
  session: WebKeywordSession
): Promise<boolean> {
  if (!supabase || !userId || isSampleKeywordSession(session)) return false;
  try {
    const { error } = await supabase
      .from('keyword_sessions')
      .upsert(toKeywordRow(userId, session), { onConflict: 'user_id,session_key' });
    return !error;
  } catch {
    return false;
  }
}

export async function upsertSellerProjectToCloud(
  supabase: SupabaseClient | null,
  userId: string,
  project: WebSellerProject
): Promise<boolean> {
  if (!supabase || !userId || isSampleSellerProject(project)) return false;
  try {
    const { error } = await supabase
      .from('seller_projects')
      .upsert(toSellerProjectRow(userId, project), { onConflict: 'user_id,project_id' });
    return !error;
  } catch {
    return false;
  }
}

export async function upsertShopSnapshotToCloud(
  supabase: SupabaseClient | null,
  userId: string,
  shop: WebShopResearchSnapshot
): Promise<boolean> {
  if (!supabase || !userId || isSampleShopSnapshot(shop)) return false;
  try {
    const { error } = await supabase
      .from('shop_research_snapshots')
      .upsert(toShopRow(userId, shop), { onConflict: 'user_id,shop_id' });
    return !error;
  } catch {
    return false;
  }
}

export async function upsertHistorySnapshotToCloud(
  supabase: SupabaseClient | null,
  userId: string,
  kind: 'keyword' | 'shop',
  entityKey: string,
  snapshot: KeywordHistorySnapshot | ShopHistorySnapshot
): Promise<boolean> {
  if (!supabase || !userId || !entityKey || isSampleHistorySnapshot(snapshot)) return false;
  try {
    const { error } = await supabase
      .from('market_history_snapshots')
      .upsert(toHistoryRow(userId, kind, entityKey, snapshot), {
        onConflict: 'user_id,history_kind,entity_key,snapshot_id'
      });
    return !error;
  } catch {
    return false;
  }
}

export async function upsertReviewIntelligenceToCloud(
  supabase: SupabaseClient | null,
  userId: string,
  record: ReviewIntelligenceRecord
): Promise<boolean> {
  if (!supabase || !userId || !record?.entityKey) return false;
  try {
    const reviews = normalizeReviewItems(record.reviews as unknown as Array<Record<string, unknown>>);
    const dist =
      reviews.length > 0 ? computeRatingDistribution(reviews) : record.ratingDistribution;
    const { error } = await supabase.from('review_intelligence').upsert(
      {
        user_id: userId,
        entity_type: record.entityType === 'shop' ? 'shop' : 'product',
        entity_key: record.entityKey,
        entity_title: record.entityTitle,
        marketplace: record.marketplace || 'shopee',
        source_url: record.sourceUrl || null,
        stored_image_url: record.storedImageUrl || null,
        reviews_json: reviews,
        rating_distribution_json: dist,
        total_reviews_captured: Math.max(reviews.length, record.totalReviewsCaptured || 0),
        ai_summary_json: record.aiSummary || {},
        evidence_sources_json: record.evidenceSources || [],
        updated_at: record.updatedAt || new Date().toISOString()
      },
      { onConflict: 'user_id,entity_type,entity_key' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function pullReviewIntelligenceFromCloud(
  supabase: SupabaseClient | null,
  userId: string
): Promise<Record<string, ReviewIntelligenceRecord>> {
  if (!supabase || !userId) return {};
  try {
    const { data, error } = await supabase
      .from('review_intelligence')
      .select(
        'id, entity_type, entity_key, entity_title, marketplace, source_url, stored_image_url, reviews_json, rating_distribution_json, total_reviews_captured, ai_summary_json, evidence_sources_json, updated_at'
      )
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);
    if (error || !Array.isArray(data)) return {};
    const out: Record<string, ReviewIntelligenceRecord> = {};
    for (const row of data as Array<Record<string, unknown>>) {
      const key = String(row.entity_key || '');
      if (!key) continue;
      const reviews = normalizeReviewItems(
        Array.isArray(row.reviews_json) ? (row.reviews_json as Array<Record<string, unknown>>) : []
      );
      const rawDist = row.rating_distribution_json as RatingDistribution | undefined;
      out[key] = {
        id: row.id ? String(row.id) : undefined,
        entityType: row.entity_type === 'shop' ? 'shop' : 'product',
        entityKey: key,
        entityTitle: String(row.entity_title || ''),
        marketplace: String(row.marketplace || 'shopee'),
        sourceUrl: row.source_url ? String(row.source_url) : null,
        storedImageUrl: row.stored_image_url ? String(row.stored_image_url) : null,
        reviews,
        ratingDistribution: rawDist && typeof rawDist === 'object' ? rawDist : computeRatingDistribution(reviews),
        totalReviewsCaptured: Number(row.total_reviews_captured) || reviews.length,
        aiSummary: (row.ai_summary_json as ReviewAiSummary) || undefined,
        evidenceSources: Array.isArray(row.evidence_sources_json)
          ? (row.evidence_sources_json as ReviewIntelligenceEvidenceSource[])
          : [],
        updatedAt: String(row.updated_at || new Date().toISOString()),
        source: 'cloud'
      };
    }
    return out;
  } catch {
    return {};
  }
}

export async function deleteKeywordSessionFromCloud(
  supabase: SupabaseClient | null,
  userId: string,
  sessionKey: string
): Promise<boolean> {
  if (!supabase || !userId || !sessionKey) return false;
  try {
    const { error } = await supabase
      .from('keyword_sessions')
      .delete()
      .eq('user_id', userId)
      .eq('session_key', sessionKey);
    return !error;
  } catch {
    return false;
  }
}

export async function deleteSellerProjectFromCloud(
  supabase: SupabaseClient | null,
  userId: string,
  projectId: string
): Promise<boolean> {
  if (!supabase || !userId || !projectId) return false;
  try {
    const { error } = await supabase
      .from('seller_projects')
      .delete()
      .eq('user_id', userId)
      .eq('project_id', projectId);
    return !error;
  } catch {
    return false;
  }
}

export async function deleteShopSnapshotFromCloud(
  supabase: SupabaseClient | null,
  userId: string,
  shopId: string
): Promise<boolean> {
  if (!supabase || !userId || !shopId) return false;
  try {
    const { error } = await supabase
      .from('shop_research_snapshots')
      .delete()
      .eq('user_id', userId)
      .eq('shop_id', shopId);
    return !error;
  } catch {
    return false;
  }
}

export async function pullAndMergeCloudWorkspace(
  supabase: SupabaseClient | null,
  userId: string,
  localState: {
    sessions: WebKeywordSession[];
    projects: WebSellerProject[];
    shops: WebShopResearchSnapshot[];
    keywordHistory: Record<string, KeywordHistorySnapshot[]>;
    shopHistory: Record<string, ShopHistorySnapshot[]>;
    reviewIntelligence?: Record<string, ReviewIntelligenceRecord>;
  },
  options: { allowLocalUpload?: boolean } = {}
): Promise<{
  ok: boolean;
  sessions: WebKeywordSession[];
  projects: WebSellerProject[];
  shops: WebShopResearchSnapshot[];
  keywordHistory: Record<string, KeywordHistorySnapshot[]>;
  shopHistory: Record<string, ShopHistorySnapshot[]>;
  reviewIntelligence: Record<string, ReviewIntelligenceRecord>;
  pdpAudit?: WebPdpAuditSnapshot | null;
  uploadedCounts: {
    sessions: number;
    projects: number;
    shops: number;
    keywordHistory: number;
    shopHistory: number;
  };
}> {
  const allowLocalUpload = options.allowLocalUpload !== false;
  const realLocal = allowLocalUpload
    ? filterSyncableWorkspaceState(localState)
    : {
        sessions: [] as WebKeywordSession[],
        projects: [] as WebSellerProject[],
        shops: [] as WebShopResearchSnapshot[],
        keywordHistory: {} as Record<string, KeywordHistorySnapshot[]>,
        shopHistory: {} as Record<string, ShopHistorySnapshot[]>
      };
  const localReviewMap = allowLocalUpload
    ? (localState.reviewIntelligence || loadLocalReviewIntelligence())
    : {};

  if (!supabase || !userId) {
    return {
      ok: false,
      sessions: realLocal.sessions,
      projects: realLocal.projects,
      shops: realLocal.shops,
      keywordHistory: realLocal.keywordHistory,
      shopHistory: realLocal.shopHistory,
      reviewIntelligence: localReviewMap,
      pdpAudit: null,
      uploadedCounts: { sessions: 0, projects: 0, shops: 0, keywordHistory: 0, shopHistory: 0 }
    };
  }

  try {
    const [kwRes, projRes, shopRes, histRes, cloudPdpAudit, cloudReviewMap] = await Promise.all([
      supabase
        .from('keyword_sessions')
        .select('session_key, keyword, marketplace, source_url, stored_image_url, opportunity_score, summary_json, items_json, excluded_ids, ai_strategy_json, updated_at')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(40),
      supabase
        .from('seller_projects')
        .select('project_id, name, stored_image_url, products_json, created_at, updated_at')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(30),
      supabase
        .from('shop_research_snapshots')
        .select('shop_id, shop_slug, shop_name, marketplace, stored_image_url, reported_total_products, out_of_stock_count, pareto_top3_pct, health_score, health_status, summary_json, top_products_json, updated_at')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(30),
      supabase
        .from('market_history_snapshots')
        .select('history_kind, entity_key, snapshot_id, marketplace, captured_at, summary_json, top_items_json')
        .eq('user_id', userId)
        .order('captured_at', { ascending: false })
        .limit(200),
      pullLatestPdpAuditFromCloud(supabase, userId),
      pullReviewIntelligenceFromCloud(supabase, userId)
    ]);

    if (kwRes.error || projRes.error || shopRes.error || histRes.error) {
      return {
        ok: false,
        sessions: realLocal.sessions,
        projects: realLocal.projects,
        shops: realLocal.shops,
        keywordHistory: realLocal.keywordHistory,
        shopHistory: realLocal.shopHistory,
        reviewIntelligence: localReviewMap,
        uploadedCounts: { sessions: 0, projects: 0, shops: 0, keywordHistory: 0, shopHistory: 0 }
      };
    }

    const cloudSessions: WebKeywordSession[] = ((kwRes.data || []) as Array<Record<string, unknown>>).map((row) => {
      const summaryObj = (row.summary_json || {}) as Record<string, unknown>;
      return {
        id: String(row.session_key),
        keyword: String(row.keyword || ''),
        marketplace: String(row.marketplace || 'shopee'),
        url: String(row.source_url || ''),
        updatedAt: String(row.updated_at || new Date().toISOString()),
        items: Array.isArray(row.items_json) ? row.items_json : [],
        excludedIds: Array.isArray(row.excluded_ids) ? (row.excluded_ids as string[]) : [],
        opportunityScore: row.opportunity_score
          ? { score: Number(row.opportunity_score), categoryLabel: String(summaryObj.categoryLabel || '') }
          : null,
        geminiInsight: (row.ai_strategy_json as WebKeywordSession['geminiInsight']) || null,
        source: 'cloud'
      };
    });

    const cloudProjects: WebSellerProject[] = ((projRes.data || []) as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.project_id),
      name: String(row.name || 'Project'),
      storedImageUrl: row.stored_image_url ? String(row.stored_image_url) : null,
      createdAt: String(row.created_at || row.updated_at || new Date().toISOString()),
      updatedAt: String(row.updated_at || new Date().toISOString()),
      products: Array.isArray(row.products_json) ? row.products_json : [],
      source: 'cloud'
    }));

    const cloudShops: WebShopResearchSnapshot[] = ((shopRes.data || []) as Array<Record<string, unknown>>).map((row) => {
      const s = (row.summary_json || {}) as Record<string, unknown>;
      return {
        id: String(row.shop_id),
        marketplace: String(row.marketplace || 'shopee'),
        shopSlug: String(row.shop_slug || ''),
        shopName: String(row.shop_name || ''),
        shopUrl: String(s.shopUrl || ''),
        storedImageUrl: row.stored_image_url ? String(row.stored_image_url) : null,
        location: (s.location as string | null) ?? null,
        badge: (s.badge as string | null) ?? null,
        rating: typeof s.rating === 'number' ? s.rating : null,
        reportedTotalReviews: typeof s.reportedTotalReviews === 'number' ? s.reportedTotalReviews : null,
        followerCount: typeof s.followerCount === 'number' ? s.followerCount : null,
        reportedTotalSold: typeof s.reportedTotalSold === 'number' ? s.reportedTotalSold : null,
        numericShopId: typeof s.numericShopId === 'string' ? s.numericShopId : null,
        reviewTabUrl: typeof s.reviewTabUrl === 'string' ? s.reviewTabUrl : null,
        totalActiveProducts: Number(s.totalActiveProducts) || 0,
        reportedTotalProducts: typeof row.reported_total_products === 'number' ? row.reported_total_products : null,
        catalogComplete: Boolean(s.catalogComplete),
        lastHarvestedPage: typeof s.lastHarvestedPage === 'number' ? s.lastHarvestedPage : 1,
        outOfStockCount: Number(row.out_of_stock_count) || 0,
        includeOutOfStock: Boolean(s.includeOutOfStock),
        paretoTop3Pct: typeof row.pareto_top3_pct === 'number' ? row.pareto_top3_pct : undefined,
        healthScore: typeof row.health_score === 'number' ? row.health_score : undefined,
        paretoFlag: (row.health_status as string | undefined) || undefined,
        estMonthlySold: Number(s.estMonthlySold) || 0,
        estMonthlyRevenueIdr: Number(s.estMonthlyRevenueIdr) || 0,
        priceDistribution: Array.isArray(s.priceDistribution) ? (s.priceDistribution as WebShopResearchSnapshot['priceDistribution']) : [],
        categoryDistribution: Array.isArray(s.categoryDistribution) ? (s.categoryDistribution as WebShopResearchSnapshot['categoryDistribution']) : [],
        topProducts: Array.isArray(row.top_products_json) ? (row.top_products_json as WebShopResearchSnapshot['topProducts']) : [],
        lowStarComplaints: Array.isArray(s.lowStarComplaints) ? (s.lowStarComplaints as WebShopResearchSnapshot['lowStarComplaints']) : [],
        updatedAt: String(row.updated_at || new Date().toISOString()),
        source: 'cloud'
      };
    });

    const cloudKwHistory: Record<string, KeywordHistorySnapshot[]> = {};
    const cloudShopHistory: Record<string, ShopHistorySnapshot[]> = {};
    for (const row of (histRes.data || []) as Array<Record<string, unknown>>) {
      const s = (row.summary_json || {}) as Record<string, unknown>;
      const entityKey = String(row.entity_key || '');
      if (!entityKey) continue;
      if (row.history_kind === 'keyword') {
        const list = cloudKwHistory[entityKey] || [];
        list.push({
          snapshotId: String(row.snapshot_id),
          keywordKey: entityKey,
          keyword: String(s.keyword || ''),
          marketplace: String(row.marketplace || 'shopee'),
          capturedAt: String(row.captured_at),
          totalProducts: Number(s.totalProducts) || 0,
          medianPrice: Number(s.medianPrice) || 0,
          avgPrice: Number(s.avgPrice) || 0,
          estMonthlySold: Number(s.estMonthlySold) || 0,
          estMonthlyRevenueIdr: Number(s.estMonthlyRevenueIdr) || 0,
          officialSharePct: Number(s.officialSharePct) || 0,
          topItems: Array.isArray(row.top_items_json) ? row.top_items_json : []
        });
        cloudKwHistory[entityKey] = list;
      } else if (row.history_kind === 'shop') {
        const list = cloudShopHistory[entityKey] || [];
        list.push({
          snapshotId: String(row.snapshot_id),
          shopKey: entityKey,
          marketplace: String(row.marketplace || 'shopee'),
          shopSlug: String(s.shopSlug || ''),
          shopName: String(s.shopName || ''),
          capturedAt: String(row.captured_at),
          totalActiveProducts: Number(s.totalActiveProducts) || 0,
          estMonthlySold: Number(s.estMonthlySold) || 0,
          estMonthlyRevenueIdr: Number(s.estMonthlyRevenueIdr) || 0,
          avgPrice: Number(s.avgPrice) || 0,
          topItems: Array.isArray(row.top_items_json) ? row.top_items_json : []
        });
        cloudShopHistory[entityKey] = list;
      }
    }

    const uploadableLocalSessions = realLocal.sessions.filter((s) => s.source !== 'cloud');
    const uploadableLocalProjects = realLocal.projects.filter((p) => p.source !== 'cloud');
    const uploadableLocalShops = realLocal.shops.filter((sh) => sh.source !== 'cloud');

    const mergedSessionsRes = mergeByUpdatedAt(uploadableLocalSessions, cloudSessions);
    const mergedProjectsRes = mergeByUpdatedAt(uploadableLocalProjects, cloudProjects);
    const mergedShopsRes = mergeByUpdatedAt(uploadableLocalShops, cloudShops);
    const mergedKwHistRes = mergeHistoryByCapturedAt(realLocal.keywordHistory, cloudKwHistory);
    const mergedShopHistRes = mergeHistoryByCapturedAt(realLocal.shopHistory, cloudShopHistory);

    if (allowLocalUpload && mergedSessionsRes.toUpload.length > 0) {
      await supabase
        .from('keyword_sessions')
        .upsert(
          mergedSessionsRes.toUpload.map((s) => toKeywordRow(userId, s)),
          { onConflict: 'user_id,session_key' }
        );
    }
    if (allowLocalUpload && mergedProjectsRes.toUpload.length > 0) {
      await supabase
        .from('seller_projects')
        .upsert(
          mergedProjectsRes.toUpload.map((p) => toSellerProjectRow(userId, p)),
          { onConflict: 'user_id,project_id' }
        );
    }
    if (allowLocalUpload && mergedShopsRes.toUpload.length > 0) {
      await supabase
        .from('shop_research_snapshots')
        .upsert(
          mergedShopsRes.toUpload.map((sh) => toShopRow(userId, sh)),
          { onConflict: 'user_id,shop_id' }
        );
    }
    const histUploads = allowLocalUpload
      ? [
          ...mergedKwHistRes.toUpload.map((u) => toHistoryRow(userId, 'keyword', u.entityKey, u.snapshot)),
          ...mergedShopHistRes.toUpload.map((u) => toHistoryRow(userId, 'shop', u.entityKey, u.snapshot))
        ]
      : [];
    if (histUploads.length > 0) {
      await supabase
        .from('market_history_snapshots')
        .upsert(histUploads, { onConflict: 'user_id,history_kind,entity_key,snapshot_id' });
    }

    const mergedReviews: Record<string, ReviewIntelligenceRecord> = { ...cloudReviewMap };
    const reviewsToUpload: ReviewIntelligenceRecord[] = [];
    if (allowLocalUpload) {
      for (const [k, localRec] of Object.entries(localReviewMap)) {
        if (localRec?.source === 'cloud') continue;
        const cloudRec = cloudReviewMap[k];
        if (!cloudRec) {
          mergedReviews[k] = localRec;
          if ((localRec.reviews?.length || 0) > 0 || localRec.aiSummary?.executiveSummary) {
            reviewsToUpload.push(localRec);
          }
        } else {
          const merged = mergeReviewIntelligenceRecords(cloudRec, localRec);
          mergedReviews[k] = merged;
          const localMs = Date.parse(localRec.updatedAt || '') || 0;
          const cloudMs = Date.parse(cloudRec.updatedAt || '') || 0;
          if (localMs > cloudMs) {
            reviewsToUpload.push(merged);
          }
        }
      }
      for (const rec of reviewsToUpload.slice(0, 15)) {
        await upsertReviewIntelligenceToCloud(supabase, userId, rec);
      }
    }

    return {
      ok: true,
      sessions: mergedSessionsRes.merged,
      projects: mergedProjectsRes.merged,
      shops: mergedShopsRes.merged,
      keywordHistory: mergedKwHistRes.merged,
      shopHistory: mergedShopHistRes.merged,
      reviewIntelligence: mergedReviews,
      pdpAudit: cloudPdpAudit,
      uploadedCounts: {
        sessions: mergedSessionsRes.toUpload.length,
        projects: mergedProjectsRes.toUpload.length,
        shops: mergedShopsRes.toUpload.length,
        keywordHistory: mergedKwHistRes.toUpload.length,
        shopHistory: mergedShopHistRes.toUpload.length
      }
    };
  } catch {
    return {
      ok: false,
      sessions: realLocal.sessions,
      projects: realLocal.projects,
      shops: realLocal.shops,
      keywordHistory: realLocal.keywordHistory,
      shopHistory: realLocal.shopHistory,
      reviewIntelligence: localReviewMap,
      pdpAudit: null,
      uploadedCounts: { sessions: 0, projects: 0, shops: 0, keywordHistory: 0, shopHistory: 0 }
    };
  }
}
