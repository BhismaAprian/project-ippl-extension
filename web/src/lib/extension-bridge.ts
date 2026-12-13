'use client';

export interface ExtensionSyncPayload {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number | null;
  userEmail?: string;
  userId?: string;
  fullName?: string;
  avatarUrl?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

export interface WebSrpItem {
  url: string;
  title: string;
  marketplace: string;
  shopName?: string | null;
  location?: string | null;
  price: number;
  priceMin?: number;
  priceMax?: number;
  hasPriceRange?: boolean;
  originalPrice?: number | null;
  rating?: number | null;
  reviewCount?: number;
  soldCount?: number;
  soldRounded?: boolean;
  monthlySoldEst?: number;
  monthlyRevenueEst?: number;
  listingAgeMonths?: number;
  listedDate?: string;
  isOfficial?: boolean;
  imageUrl?: string | null;
  storedImageUrl?: string | null;
}

export interface WebKeywordSession {
  id: string;
  keyword: string;
  marketplace: string;
  url?: string;
  updatedAt: string;
  items: WebSrpItem[];
  excludedIds: string[];
  opportunityScore?: {
    score: number;
    categoryLabel: string;
  } | null;
  exaCrossMarket?: Array<{
    title: string;
    url: string;
    marketplace: string;
    price?: number | null;
  }>;
  geminiInsight?: {
    status?: string;
    recommendedPrice?: number;
    summary?: string;
  } | null;
  source?: 'extension' | 'cloud' | 'local' | 'sample';
}

export interface WebSellerProjectProduct {
  id: string;
  url: string;
  marketplace: string;
  title: string;
  price: number;
  originalPrice?: number | null;
  rating?: number | null;
  reviewCount?: number;
  soldCount?: number;
  monthlySoldEst?: number;
  monthlyRevenueEst?: number;
  listingAgeMonths?: number;
  shopName?: string | null;
  location?: string | null;
  imageUrl?: string | null;
  storedImageUrl?: string | null;
  sourceKeyword?: string;
  isOfficial?: boolean;
  cogsEstimate?: number | null;
  notes?: string;
  lowStarReviews?: Array<{
    text: string;
    starRating?: number;
    variant?: string | null;
  }>;
  positiveReviews?: Array<{
    text: string;
    starRating?: number;
    variant?: string | null;
  }>;
  crossMarketSpread?: {
    checkedAt: string;
    minPrice: number;
    maxPrice: number;
    medianPrice: number;
    spreadPct: number;
    offersCount: number;
    marketplaces: string[];
  } | null;
  addedAt: string;
}

export interface WebSellerProject {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  storedImageUrl?: string | null;
  products: WebSellerProjectProduct[];
  source?: 'extension' | 'local' | 'cloud' | 'sample';
}

export interface WebShopResearchSnapshot {
  id: string;
  marketplace: 'shopee' | 'tokopedia' | 'lazada' | 'blibli' | string;
  shopSlug: string;
  shopName: string;
  shopUrl: string;
  storedImageUrl?: string | null;
  location?: string | null;
  badge?: string | null;
  rating?: number | null;
  totalActiveProducts: number;
  reportedTotalProducts?: number | null;
  reportedTotalReviews?: number | null;
  followerCount?: number | null;
  reportedTotalSold?: number | null;
  numericShopId?: string | null;
  reviewTabUrl?: string | null;
  catalogComplete?: boolean;
  lastHarvestedPage?: number;
  outOfStockCount?: number;
  includeOutOfStock?: boolean;
  paretoTop3Pct?: number;
  healthScore?: number;
  paretoFlag?: 'HIGH_DEPENDENCY' | 'BALANCED' | string;
  estMonthlySold: number;
  estMonthlyRevenueIdr: number;
  priceDistribution: Array<{ label: string; count: number; revenue30d: number }>;
  categoryDistribution: Array<{ category: string; count: number; sharePct: number }>;
  topProducts: Array<{
    id: string;
    url: string;
    marketplace: string;
    title: string;
    price: number;
    originalPrice?: number | null;
    rating?: number | null;
    reviewCount?: number;
    soldCount?: number;
    monthlySoldEst?: number;
    monthlyRevenueEst?: number;
    listingAgeMonths?: number;
    isOutOfStock?: boolean;
    shopName?: string | null;
    location?: string | null;
    imageUrl?: string | null;
    storedImageUrl?: string | null;
    addedAt?: string;
  }>;
  lowStarComplaints: Array<{
    text: string;
    starRating?: number;
    variant?: string | null;
    productTitle?: string;
  }>;
  updatedAt: string;
  source?: 'extension' | 'local' | 'cloud' | 'sample';
}

export interface OutOfStockOpportunity {
  id: string;
  url: string;
  title: string;
  marketplace: string;
  price: number;
  soldCount: number;
  monthlySoldEst: number;
  estLostMonthlyRevenueIdr: number;
  opportunityScore: number;
  imageUrl?: string | null;
}

export interface StoreParetoHealthResult {
  paretoTop3Pct: number;
  paretoFlag: 'HIGH_DEPENDENCY' | 'BALANCED';
  healthScore: number;
  activeCount: number;
  outOfStockCount: number;
  outOfStockRatePct: number;
  top3Titles: string[];
  recommendedActions: string[];
}

export interface StoreMirrorPlatformItem {
  marketplace: 'shopee' | 'tokopedia' | 'lazada' | 'blibli' | string;
  matched: boolean;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  shopName: string | null;
  shopUrl: string | null;
  avgPrice: number | null;
  priceDiffPct: number | null;
  source: 'local_snapshot' | 'exa_gemini' | 'deterministic_fallback';
  sampleProducts: Array<{ title: string; price: number; url: string }>;
}

export interface StoreMirrorCatalogGap {
  title: string;
  availableOn: string;
  missingOn: string;
  estPrice: number;
  reason: string;
}

export interface StoreMirrorResponse {
  ok: boolean;
  provider: string;
  shopName: string;
  sourceMarketplace: string;
  platforms: StoreMirrorPlatformItem[];
  catalogGaps: StoreMirrorCatalogGap[];
  summary: string;
  generatedAt: string;
}

export interface WebPdpAuditSnapshot {
  marketplace: string;
  source?: 'extension' | 'local' | 'cloud';
  product: {
    title: string;
    price: number;
    originalPrice?: number | null;
    rating?: number | null;
    reviewCount?: number;
    soldCount?: number;
    url: string;
    imageUrl?: string | null;
    storedImageUrl?: string | null;
    seller?: string | null;
    badges?: string[];
    reviews?: Array<{
      text: string;
      rating?: number;
      starRating?: number;
      variant?: string | null;
      author?: string | null;
    }>;
  };
  deal?: {
    verdict: 'BUY' | 'CHECK' | 'WAIT' | string;
    dealScore: number;
    priceScore?: number;
    reviewScore?: number;
    warrantyScore?: number;
    verdictReason?: string;
    cheaperRecommendation?: {
      title: string;
      url: string;
      savings?: string;
      rawPrice?: string;
    } | null;
  } | null;
  reviewSummary?: {
    pros?: Array<{ text: string } | string>;
    cons?: Array<{ text: string } | string>;
    risks?: Array<{ text: string } | string>;
  } | null;
  warranty?: {
    type?: string;
    duration?: string;
  } | null;
  alternatives?: Array<{
    title: string;
    price?: number | null;
    marketplace?: string;
    url: string;
  }>;
  updatedAt: string;
}

export interface AssistiveCartBundle {
  id: string;
  title: string;
  budget_limit?: number | null;
  total_estimated_price: number;
  status: 'DRAFT' | 'READY_FOR_CHECKOUT';
  items: Array<{
    id: string;
    marketplace: string;
    product_url: string;
    title: string;
    price: number;
    image_url?: string | null;
    role_label: string;
    selected_variant?: string | null;
    ai_rationale?: string;
  }>;
}

const EXTENSION_ID_STORAGE_KEY = 'si_extension_id_v1';

interface ChromeRuntimeLike {
  sendMessage?: (id: string, msg: unknown, cb: (res: unknown) => void) => void;
  lastError?: { message: string };
}

function getChromeRuntime(): ChromeRuntimeLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { chrome?: { runtime?: ChromeRuntimeLike } };
  return win.chrome?.runtime?.sendMessage ? win.chrome.runtime : null;
}

/**
 * Menyimpan Extension ID hasil auto-discovery (?extId=) atau input manual ke localStorage.
 */
export function saveExtensionId(extensionId: string): void {
  if (typeof window === 'undefined') return;
  const clean = String(extensionId || '').trim();
  if (!clean) return;
  try {
    window.localStorage.setItem(EXTENSION_ID_STORAGE_KEY, clean);
  } catch {
    // Abaikan jika storage dibatasi peramban
  }
}

/**
 * Menentukan Extension ID aktif secara berurutan:
 * parameter fungsi -> query URL (?extId=) -> localStorage -> NEXT_PUBLIC_EXTENSION_ID.
 */
export function resolveExtensionId(explicitId?: string): string {
  if (explicitId && explicitId.trim()) {
    saveExtensionId(explicitId.trim());
    return explicitId.trim();
  }
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = params.get('extId');
      if (fromQuery && fromQuery.trim()) {
        saveExtensionId(fromQuery.trim());
        return fromQuery.trim();
      }
      const fromStorage = window.localStorage.getItem(EXTENSION_ID_STORAGE_KEY);
      if (fromStorage && fromStorage.trim()) {
        return fromStorage.trim();
      }
    } catch {
      // Lanjut ke env fallback
    }
  }
  return String(process.env.NEXT_PUBLIC_EXTENSION_ID || '').trim();
}

function sendExternalMessage<T>(
  payload: Record<string, unknown>,
  extensionId?: string
): Promise<{ ok: boolean; data?: T; reason?: string }> {
  const targetId = resolveExtensionId(extensionId);
  if (!targetId) {
    return Promise.resolve({ ok: false, reason: 'EXTENSION_ID_NOT_SET' });
  }
  const runtime = getChromeRuntime();
  if (!runtime?.sendMessage) {
    return Promise.resolve({ ok: false, reason: 'CHROME_RUNTIME_UNAVAILABLE' });
  }

  return new Promise((resolve) => {
    try {
      runtime.sendMessage!(targetId, payload, (res) => {
        if (runtime.lastError) {
          resolve({ ok: false, reason: runtime.lastError.message });
          return;
        }
        resolve({ ok: true, data: res as T });
      });
    } catch (err) {
      resolve({ ok: false, reason: (err as Error).message });
    }
  });
}

export async function pingExtension(
  extensionId?: string
): Promise<{ connected: boolean; version?: string; extensionId?: string; reason?: string }> {
  const res = await sendExternalMessage<{ success?: boolean; version?: string; extensionId?: string }>(
    { action: 'PING_EXTENSION' },
    extensionId
  );
  if (!res.ok || !res.data?.success) {
    return { connected: false, reason: res.reason || 'NO_RESPONSE' };
  }
  return {
    connected: true,
    version: res.data.version,
    extensionId: res.data.extensionId || resolveExtensionId(extensionId)
  };
}

export async function fetchAllKeywordSessions(
  extensionId?: string
): Promise<{ ok: boolean; sessions: WebKeywordSession[]; latest: WebKeywordSession | null; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    sessions?: WebKeywordSession[];
    latest?: WebKeywordSession | null;
    error?: string;
  }>({ action: 'GET_ALL_KEYWORD_SESSIONS' }, extensionId);

  if (!res.ok || !res.data?.success) {
    return { ok: false, sessions: [], latest: null, reason: res.reason || res.data?.error };
  }
  const sessions = (res.data.sessions || []).map((s) => ({ ...s, source: 'extension' as const }));
  return {
    ok: true,
    sessions,
    latest: res.data.latest ? { ...res.data.latest, source: 'extension' } : (sessions[0] || null)
  };
}

export async function fetchLatestKeywordSession(
  sessionId?: string,
  extensionId?: string
): Promise<{ ok: boolean; session: WebKeywordSession | null; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    session?: WebKeywordSession | null;
    error?: string;
  }>({ action: 'GET_LATEST_KEYWORD_SESSION', sessionId: sessionId || '' }, extensionId);

  if (!res.ok || !res.data?.success || !res.data.session) {
    return { ok: false, session: null, reason: res.reason || res.data?.error };
  }
  return { ok: true, session: { ...res.data.session, source: 'extension' } };
}

export async function fetchLatestPdpAudit(
  extensionId?: string
): Promise<{ ok: boolean; audit: WebPdpAuditSnapshot | null; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    audit?: WebPdpAuditSnapshot | null;
    error?: string;
  }>({ action: 'GET_LATEST_PDP_AUDIT' }, extensionId);

  if (!res.ok || !res.data?.success) {
    return { ok: false, audit: null, reason: res.reason || res.data?.error };
  }
  return { ok: true, audit: res.data.audit || null };
}

/**
 * Meneruskan paket READY_FOR_CHECKOUT ke Chrome Extension secara asistif (Zero Auto-Checkout).
 */
export async function sendAssistiveCartToExtension(
  bundle: AssistiveCartBundle,
  extensionId?: string
): Promise<{ handled: boolean; openedCount: number; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    handled?: boolean;
    openedTabIds?: number[];
    reason?: string;
    error?: string;
  }>({ action: 'PREPARE_ASSISTIVE_CART', bundle }, extensionId);

  if (!res.ok) {
    return { handled: false, openedCount: 0, reason: res.reason };
  }
  return {
    handled: Boolean(res.data?.handled || res.data?.success),
    openedCount: Array.isArray(res.data?.openedTabIds) ? res.data.openedTabIds.length : 0,
    reason: res.data?.reason || res.data?.error
  };
}

export async function fetchSellerProjectsFromExtension(
  extensionId?: string
): Promise<{ ok: boolean; projects: WebSellerProject[]; activeProjectId: string | null; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    projects?: WebSellerProject[];
    activeProjectId?: string | null;
    error?: string;
  }>({ action: 'GET_SELLER_PROJECTS' }, extensionId);

  if (!res.ok || !res.data?.success) {
    return { ok: false, projects: [], activeProjectId: null, reason: res.reason || res.data?.error };
  }
  const projects = (res.data.projects || []).map((p) => ({ ...p, source: 'extension' as const }));
  return {
    ok: true,
    projects,
    activeProjectId: res.data.activeProjectId || projects[0]?.id || null
  };
}

export async function syncSellerProjectsToExtension(
  projects: WebSellerProject[],
  activeProjectId?: string | null,
  extensionId?: string
): Promise<{ ok: boolean; count: number; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    count?: number;
    error?: string;
  }>(
    {
      action: 'UPSERT_SELLER_PROJECTS',
      projects: projects.map(({ source: _omit, ...rest }) => rest),
      activeProjectId: activeProjectId || projects[0]?.id || null
    },
    extensionId
  );

  if (!res.ok || !res.data?.success) {
    return { ok: false, count: 0, reason: res.reason || res.data?.error };
  }
  return { ok: true, count: Number(res.data.count || projects.length) };
}

export async function fetchShopResearchFromExtension(
  extensionId?: string
): Promise<{ ok: boolean; shops: WebShopResearchSnapshot[]; latest: WebShopResearchSnapshot | null; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    shops?: WebShopResearchSnapshot[];
    latest?: WebShopResearchSnapshot | null;
    error?: string;
  }>({ action: 'GET_ALL_SHOP_RESEARCH' }, extensionId);

  if (!res.ok || !res.data?.success) {
    return { ok: false, shops: [], latest: null, reason: res.reason || res.data?.error };
  }
  const shops = (res.data.shops || []).map((s) => ({ ...s, source: 'extension' as const }));
  return {
    ok: true,
    shops,
    latest: res.data.latest ? { ...res.data.latest, source: 'extension' } : (shops[0] || null)
  };
}

/**
 * Mengirimkan token sesi Supabase dari Web App ke Chrome Extension MV3
 * melalui API chrome.runtime.sendMessage (externally_connectable).
 */
export async function syncSessionToExtension(
  payload: ExtensionSyncPayload,
  extensionId?: string
): Promise<{ synced: boolean; reason?: string }> {
  const webOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const res = await sendExternalMessage<{ success?: boolean }>(
    { action: 'SYNC_AUTH_SESSION', session: payload, webOrigin },
    extensionId
  );
  return {
    synced: Boolean(res.ok && res.data?.success),
    reason: res.ok ? undefined : res.reason
  };
}

/**
 * Menghapus sesi Supabase tersimpan di Chrome Extension ketika pengguna keluar di Web App.
 */
export async function clearExtensionAuthSession(
  extensionId?: string
): Promise<{ cleared: boolean; reason?: string }> {
  const res = await sendExternalMessage<{ success?: boolean }>(
    { action: 'CLEAR_AUTH_SESSION' },
    extensionId
  );
  return {
    cleared: Boolean(res.ok && res.data?.success),
    reason: res.ok ? undefined : res.reason
  };
}

export interface KeywordHistoryTopItem {
  itemKey: string;
  rank: number;
  title: string;
  price: number;
  sold: number;
  rating?: number | null;
  marketplace: string;
  productUrl?: string;
  isOfficial?: boolean;
}

export interface KeywordHistorySnapshot {
  snapshotId: string;
  keywordKey: string;
  keyword: string;
  marketplace: string;
  capturedAt: string;
  totalProducts: number;
  medianPrice: number;
  avgPrice: number;
  estMonthlySold: number;
  estMonthlyRevenueIdr: number;
  officialSharePct: number;
  topItems: KeywordHistoryTopItem[];
}

export interface ShopHistoryTopItem {
  itemKey: string;
  rank: number;
  title: string;
  price: number;
  sold: number;
  rating?: number | null;
  productUrl?: string;
}

export interface ShopHistorySnapshot {
  snapshotId: string;
  shopKey: string;
  marketplace: string;
  shopSlug: string;
  shopName: string;
  capturedAt: string;
  totalActiveProducts: number;
  estMonthlySold: number;
  estMonthlyRevenueIdr: number;
  avgPrice: number;
  topItems: ShopHistoryTopItem[];
}

export async function fetchKeywordHistoryFromExtension(
  extensionId?: string
): Promise<{ ok: boolean; history: Record<string, KeywordHistorySnapshot[]>; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    history?: Record<string, KeywordHistorySnapshot[]>;
    error?: string;
  }>({ action: 'GET_KEYWORD_HISTORY' }, extensionId);
  if (!res.ok || !res.data?.success) {
    return { ok: false, history: {}, reason: res.reason || res.data?.error };
  }
  return { ok: true, history: res.data.history || {} };
}

export async function pushKeywordHistoryToExtension(
  history: Record<string, KeywordHistorySnapshot[]>,
  extensionId?: string
): Promise<{ ok: boolean; history?: Record<string, KeywordHistorySnapshot[]>; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    history?: Record<string, KeywordHistorySnapshot[]>;
    error?: string;
  }>({ action: 'UPSERT_KEYWORD_HISTORY', history }, extensionId);
  return {
    ok: Boolean(res.ok && res.data?.success),
    history: res.data?.history,
    reason: res.ok ? undefined : res.reason
  };
}

export async function fetchShopHistoryFromExtension(
  extensionId?: string
): Promise<{ ok: boolean; history: Record<string, ShopHistorySnapshot[]>; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    history?: Record<string, ShopHistorySnapshot[]>;
    error?: string;
  }>({ action: 'GET_SHOP_HISTORY' }, extensionId);
  if (!res.ok || !res.data?.success) {
    return { ok: false, history: {}, reason: res.reason || res.data?.error };
  }
  return { ok: true, history: res.data.history || {} };
}

export async function pushShopHistoryToExtension(
  history: Record<string, ShopHistorySnapshot[]>,
  extensionId?: string
): Promise<{ ok: boolean; history?: Record<string, ShopHistorySnapshot[]>; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    history?: Record<string, ShopHistorySnapshot[]>;
    error?: string;
  }>({ action: 'UPSERT_SHOP_HISTORY', history }, extensionId);
  return {
    ok: Boolean(res.ok && res.data?.success),
    history: res.data?.history,
    reason: res.ok ? undefined : res.reason
  };
}

export async function fetchReviewIntelligenceFromExtension(
  extensionId?: string
): Promise<{ ok: boolean; records: Record<string, Record<string, unknown>>; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    records?: Record<string, Record<string, unknown>>;
    error?: string;
  }>({ action: 'GET_REVIEW_INTELLIGENCE' }, extensionId);
  if (!res.ok || !res.data?.success) {
    return { ok: false, records: {}, reason: res.reason || res.data?.error };
  }
  return { ok: true, records: res.data.records || {} };
}
