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
  likesCount?: number;
  soldCount?: number;
  soldText?: string | null;
  soldRounded?: boolean;
  soldDataSource?: 'exact_json' | 'dom_estimated';
  ageDataSource?: 'exact_ctime' | 'estimated_tier';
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

export type ReviewHarvestStatus = 'pending' | 'enriched_exa' | 'exa_enriched' | 'harvested' | 'blocked';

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
  ratingDistribution?: Record<'1' | '2' | '3' | '4' | '5', number> | null;
  reviewHarvestStatus?: ReviewHarvestStatus;
  reviewHarvestedAt?: string | null;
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

export const DEFAULT_CWS_EXTENSION_ID = 'jjagejcpjgikghogaoehdnedanbjoipm';
export const CHROME_WEB_STORE_URL = `https://chromewebstore.google.com/detail/shopping-intelligence/${DEFAULT_CWS_EXTENSION_ID}`;

let windowBridgeInitialized = false;
let windowBridgeReady = false;
let windowBridgeExtensionId: string | null = null;
const pendingBridgeRequests = new Map<
  string,
  {
    resolve: (res: { ok: boolean; data?: unknown; reason?: string }) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();
const bridgeReadyListeners = new Set<(extensionId: string) => void>();
const bridgeAuthSyncListeners = new Set<(extensionId: string) => void>();

export function initWindowExtensionBridge(): void {
  if (typeof window === 'undefined' || windowBridgeInitialized) return;
  windowBridgeInitialized = true;

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data as Record<string, unknown> | null;
    if (!data || data.source !== 'si-ext-bridge') return;

    if (data.type === 'SI_EXT_READY') {
      windowBridgeReady = true;
      const extId = String(data.extensionId || '').trim();
      if (extId) {
        windowBridgeExtensionId = extId;
        saveExtensionId(extId);
      }
      for (const listener of Array.from(bridgeReadyListeners)) {
        try {
          listener(extId || resolveExtensionId());
        } catch {
          // Abaikan error listener individual
        }
      }
      return;
    }

    if (data.type === 'SI_EXT_REQUEST_AUTH_SYNC') {
      windowBridgeReady = true;
      const extId = String(data.extensionId || '').trim();
      if (extId) {
        windowBridgeExtensionId = extId;
        saveExtensionId(extId);
      }
      for (const listener of Array.from(bridgeAuthSyncListeners)) {
        try {
          listener(extId || resolveExtensionId());
        } catch {
          // Abaikan error listener individual
        }
      }
      return;
    }

    if (data.type === 'SI_EXT_RESPONSE') {
      const requestId = String(data.requestId || '');
      const pending = pendingBridgeRequests.get(requestId);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingBridgeRequests.delete(requestId);
      pending.resolve({
        ok: Boolean(data.ok),
        data: data.data,
        reason: typeof data.reason === 'string' ? data.reason : undefined
      });
    }
  });

  try {
    window.postMessage(
      { source: 'si-web-app', type: 'SI_WEB_PING_BRIDGE' },
      window.location.origin
    );
  } catch {
    // Abaikan jika postMessage tidak tersedia
  }
}

export function subscribeExtensionBridgeEvents(handlers: {
  onReady?: (extensionId: string) => void;
  onAuthSyncRequested?: (extensionId: string) => void;
}): () => void {
  if (typeof window === 'undefined') return () => {};
  initWindowExtensionBridge();
  if (handlers.onReady) {
    bridgeReadyListeners.add(handlers.onReady);
    if (windowBridgeReady && windowBridgeExtensionId) {
      const activeId = windowBridgeExtensionId;
      queueMicrotask(() => {
        try {
          handlers.onReady?.(activeId);
        } catch {
          // Abaikan error callback
        }
      });
    }
  }
  if (handlers.onAuthSyncRequested) {
    bridgeAuthSyncListeners.add(handlers.onAuthSyncRequested);
  }
  try {
    window.postMessage(
      { source: 'si-web-app', type: 'SI_WEB_PING_BRIDGE' },
      window.location.origin
    );
  } catch {
    // Abaikan
  }
  return () => {
    if (handlers.onReady) bridgeReadyListeners.delete(handlers.onReady);
    if (handlers.onAuthSyncRequested) bridgeAuthSyncListeners.delete(handlers.onAuthSyncRequested);
  };
}

export function notifyWebAuthSyncDone(status: {
  synced: boolean;
  loggedIn: boolean;
  userId?: string | null;
}): void {
  if (typeof window === 'undefined') return;
  try {
    window.postMessage(
      {
        source: 'si-web-app',
        type: 'SI_WEB_AUTH_SYNC_DONE',
        synced: Boolean(status.synced),
        loggedIn: Boolean(status.loggedIn),
        userId: status.userId || null
      },
      window.location.origin
    );
  } catch {
    // Abaikan
  }
}

function sendViaWindowBridge<T>(
  payload: Record<string, unknown>,
  timeoutMs = 4500
): Promise<{ ok: boolean; data?: T; reason?: string }> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ ok: false, reason: 'WINDOW_UNAVAILABLE' });
  }
  initWindowExtensionBridge();

  const requestId = `si_req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingBridgeRequests.delete(requestId);
      resolve({ ok: false, reason: 'BRIDGE_TIMEOUT' });
    }, timeoutMs);

    pendingBridgeRequests.set(requestId, {
      resolve: (res) => resolve(res as { ok: boolean; data?: T; reason?: string }),
      timer
    });

    try {
      window.postMessage(
        {
          source: 'si-web-app',
          type: 'SI_WEB_REQUEST',
          requestId,
          payload
        },
        window.location.origin
      );
    } catch (err) {
      clearTimeout(timer);
      pendingBridgeRequests.delete(requestId);
      resolve({ ok: false, reason: (err as Error).message });
    }
  });
}

/**
 * Menyimpan Extension ID hasil auto-discovery (?extId= / SI_EXT_READY) atau input manual ke localStorage.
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
 * parameter fungsi -> bridge auto-discovery -> query URL (?extId=) -> localStorage -> NEXT_PUBLIC_EXTENSION_ID -> DEFAULT_CWS_EXTENSION_ID.
 */
export function resolveExtensionId(explicitId?: string): string {
  if (explicitId && explicitId.trim()) {
    saveExtensionId(explicitId.trim());
    return explicitId.trim();
  }
  if (windowBridgeExtensionId && windowBridgeExtensionId.trim()) {
    return windowBridgeExtensionId.trim();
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
      // Lanjut ke env / CWS default fallback
    }
  }
  return String(process.env.NEXT_PUBLIC_EXTENSION_ID || DEFAULT_CWS_EXTENSION_ID).trim();
}

function sendViaChromeRuntime<T>(
  payload: Record<string, unknown>,
  targetId: string
): Promise<{ ok: boolean; data?: T; reason?: string }> {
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

async function sendExternalMessage<T>(
  payload: Record<string, unknown>,
  extensionId?: string
): Promise<{ ok: boolean; data?: T; reason?: string }> {
  initWindowExtensionBridge();

  if (windowBridgeReady) {
    const bridgeRes = await sendViaWindowBridge<T>(payload, 4500);
    if (bridgeRes.ok) return bridgeRes;
  }

  const targetId = resolveExtensionId(extensionId);
  const runtimeRes = await sendViaChromeRuntime<T>(payload, targetId);
  if (runtimeRes.ok) return runtimeRes;

  // Fallback otomatis ke window bridge apabila ID lokal unpacked berbeda dari DEFAULT_CWS_EXTENSION_ID
  const fallbackBridgeRes = await sendViaWindowBridge<T>(payload, 1800);
  if (fallbackBridgeRes.ok) return fallbackBridgeRes;

  return runtimeRes;
}

export async function pingExtension(
  extensionId?: string
): Promise<{
  connected: boolean;
  version?: string;
  extensionId?: string;
  cacheOwnerUserId?: string | null;
  reason?: string;
}> {
  const res = await sendExternalMessage<{
    success?: boolean;
    version?: string;
    extensionId?: string;
    cacheOwnerUserId?: string | null;
  }>(
    { action: 'PING_EXTENSION' },
    extensionId
  );
  if (!res.ok || !res.data?.success) {
    return { connected: false, reason: res.reason || 'NO_RESPONSE' };
  }
  return {
    connected: true,
    version: res.data.version,
    extensionId: res.data.extensionId || resolveExtensionId(extensionId),
    cacheOwnerUserId: res.data.cacheOwnerUserId ?? null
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

export interface ReviewQueueItemInput {
  id: string;
  url: string;
  title: string;
  marketplace: string;
  imageUrl?: string | null;
}

export interface ExtensionReviewQueueStatus {
  status: 'idle' | 'running' | 'completed' | 'cancelled' | 'blocked' | 'extension_required';
  projectId: string | null;
  total: number;
  processed: number;
  succeeded: number;
  skippedCache: number;
  failed: number;
  currentItem: {
    id: string;
    url: string;
    title: string;
    marketplace: string;
  } | null;
  blockedReason: string | null;
  blockedCode?: 'LOGIN_REQUIRED' | 'BLOCKED' | 'EXTENSION_NOT_CONNECTED' | string | null;
  pendingDirectItems?: Array<{ id: string; url: string; title: string; marketplace: string }>;
  startedAt: string | null;
  updatedAt: string;
  mode?: 'extension' | 'extension-required';
}

export async function enqueueProjectReviewsInExtension(
  projectId: string,
  items: ReviewQueueItemInput[],
  extensionId?: string
): Promise<{ ok: boolean; enqueuedCount: number; status: ExtensionReviewQueueStatus | null; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    ok?: boolean;
    enqueuedCount?: number;
    status?: ExtensionReviewQueueStatus | null;
    error?: string;
  }>(
    {
      action: 'ENQUEUE_PROJECT_REVIEWS',
      projectId,
      items
    },
    extensionId
  );
  if (!res.ok || (!res.data?.success && !res.data?.ok)) {
    return {
      ok: false,
      enqueuedCount: 0,
      status: null,
      reason: res.reason || res.data?.error
    };
  }
  return {
    ok: true,
    enqueuedCount: Number(res.data?.enqueuedCount) || 0,
    status: res.data?.status || null
  };
}

export async function fetchReviewQueueStatusFromExtension(
  extensionId?: string
): Promise<{ ok: boolean; status: ExtensionReviewQueueStatus | null; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    ok?: boolean;
    status?: ExtensionReviewQueueStatus | null;
    error?: string;
  }>({ action: 'GET_REVIEW_QUEUE_STATUS' }, extensionId);
  if (!res.ok || (!res.data?.success && !res.data?.ok)) {
    return { ok: false, status: null, reason: res.reason || res.data?.error };
  }
  return { ok: true, status: res.data?.status || null };
}

export async function cancelReviewQueueInExtension(
  extensionId?: string
): Promise<{ ok: boolean; status: ExtensionReviewQueueStatus | null; reason?: string }> {
  const res = await sendExternalMessage<{
    success?: boolean;
    ok?: boolean;
    status?: ExtensionReviewQueueStatus | null;
    error?: string;
  }>({ action: 'CANCEL_REVIEW_QUEUE' }, extensionId);
  if (!res.ok || (!res.data?.success && !res.data?.ok)) {
    return { ok: false, status: null, reason: res.reason || res.data?.error };
  }
  return { ok: true, status: res.data?.status || null };
}

export interface OpenMarketplaceHarvestPayload {
  projectId: string;
  productId: string;
  url: string;
  title: string;
  marketplace: string;
  dashboardOrigin?: string;
}

export function buildDirectHarvestFallbackUrl(payload: OpenMarketplaceHarvestPayload): string {
  const base = String(payload.url || '').trim().split('#')[0];
  if (!base) return '';
  const hashParams = new URLSearchParams();
  hashParams.set('si_harvest_review', '1');
  if (payload.projectId) hashParams.set('projectId', payload.projectId);
  if (payload.productId) hashParams.set('productId', payload.productId);
  if (payload.dashboardOrigin) hashParams.set('dashboardOrigin', payload.dashboardOrigin);
  return `${base}#${hashParams.toString()}`;
}

export async function openMarketplaceToHarvestReviews(
  payload: OpenMarketplaceHarvestPayload,
  extensionId?: string
): Promise<{ ok: boolean; via: 'extension' | 'hash-fallback'; url: string; reason?: string }> {
  const dashboardOrigin =
    payload.dashboardOrigin ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const enrichedPayload: OpenMarketplaceHarvestPayload = {
    ...payload,
    dashboardOrigin
  };
  const fallbackUrl = buildDirectHarvestFallbackUrl(enrichedPayload);

  const res = await sendExternalMessage<{
    success?: boolean;
    ok?: boolean;
    url?: string;
    error?: string;
  }>(
    {
      action: 'OPEN_PDP_AND_HARVEST_REVIEWS',
      ...enrichedPayload
    },
    extensionId
  );

  if (res.ok && (res.data?.success || res.data?.ok)) {
    return {
      ok: true,
      via: 'extension',
      url: res.data?.url || fallbackUrl
    };
  }

  // Fallback aman: buka tab PDP dengan hash #si_harvest_review=1 agar pdp-action-bar.js tetap panen mandiri
  if (typeof window !== 'undefined' && fallbackUrl) {
    window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    return {
      ok: true,
      via: 'hash-fallback',
      url: fallbackUrl,
      reason: res.reason || res.data?.error
    };
  }

  return {
    ok: false,
    via: 'hash-fallback',
    url: fallbackUrl,
    reason: res.reason || 'WINDOW_UNAVAILABLE'
  };
}
