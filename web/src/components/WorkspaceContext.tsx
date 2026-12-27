'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import {
  cancelReviewQueueInExtension,
  clearExtensionAuthSession,
  enqueueProjectReviewsInExtension,
  fetchAllKeywordSessions,
  fetchKeywordHistoryFromExtension,
  fetchLatestPdpAudit,
  fetchReviewIntelligenceFromExtension,
  fetchReviewQueueStatusFromExtension,
  fetchSellerProjectsFromExtension,
  fetchShopHistoryFromExtension,
  fetchShopResearchFromExtension,
  notifyWebAuthSyncDone,
  openMarketplaceToHarvestReviews,
  pingExtension,
  pushKeywordHistoryToExtension,
  pushShopHistoryToExtension,
  resolveExtensionId,
  subscribeExtensionBridgeEvents,
  syncSellerProjectsToExtension,
  syncSessionToExtension,
  type ExtensionReviewQueueStatus,
  type KeywordHistorySnapshot,
  type ReviewQueueItemInput,
  type ShopHistorySnapshot,
  type WebKeywordSession,
  type WebPdpAuditSnapshot,
  type WebSellerProject,
  type WebSellerProjectProduct,
  type WebShopResearchSnapshot
} from '@/lib/extension-bridge';
import {
  clearAllWorkspaceLocalStorage,
  getWorkspaceOwnerUserId,
  isSampleHistorySnapshot,
  isSampleKeywordSession,
  isSampleSellerProject,
  isSampleShopSnapshot,
  loadKeywordHistoryLocal,
  loadLocalKeywordSessions,
  loadLocalPdpAudit,
  loadLocalSellerProjects,
  loadLocalShopSnapshots,
  loadShopHistoryLocal,
  mergeKeywordHistoryMaps,
  mergeKeywordSessions,
  mergeSellerProjects,
  mergeShopHistoryMaps,
  mergeShopSnapshots,
  recordKeywordHistoryLocal,
  recordShopHistoryLocal,
  saveKeywordHistoryLocal,
  saveLocalKeywordSessions,
  saveLocalPdpAudit,
  saveLocalSellerProjects,
  saveLocalShopSnapshots,
  saveShopHistoryLocal,
  setWorkspaceOwnerUserId
} from '@/lib/session-store';
import {
  deleteKeywordSessionFromCloud,
  deleteSellerProjectFromCloud,
  deleteShopSnapshotFromCloud,
  pullAndMergeCloudWorkspace,
  upsertHistorySnapshotToCloud,
  upsertKeywordSessionToCloud,
  upsertReviewIntelligenceToCloud,
  upsertSellerProjectToCloud,
  upsertShopSnapshotToCloud
} from '@/lib/cloud-sync';
import {
  computeRatingDistribution,
  computeSentimentScore,
  extractProductMatchKey,
  loadLocalReviewIntelligence,
  makeReviewEntityKey,
  mergeReviewIntelligenceRecords,
  normalizeReviewItems,
  saveLocalReviewIntelligence,
  type ReviewIntelligenceRecord
} from '@/lib/review-intelligence-store';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import {
  DEFAULT_FREE_SUBSCRIPTION,
  resolveSubscriptionSummary,
  type PaymentTransactionSummary,
  type SubscriptionPlan,
  type SubscriptionStatus,
  type SubscriptionSummary
} from '@/lib/subscription';

const GUEST_SANDBOX_SUB_KEY = 'si_guest_sandbox_sub_v1';
const GUEST_SANDBOX_TX_KEY = 'si_guest_sandbox_tx_v1';

function loadGuestSandboxSubscription(): SubscriptionSummary {
  if (typeof window === 'undefined') return DEFAULT_FREE_SUBSCRIPTION;
  try {
    const raw = window.localStorage.getItem(GUEST_SANDBOX_SUB_KEY);
    if (!raw) return DEFAULT_FREE_SUBSCRIPTION;
    const parsed = JSON.parse(raw) as {
      plan?: string;
      status?: string;
      current_period_end?: string | null;
      last_order_id?: string | null;
    };
    return resolveSubscriptionSummary(parsed);
  } catch {
    return DEFAULT_FREE_SUBSCRIPTION;
  }
}

function loadGuestSandboxTransactions(): PaymentTransactionSummary[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_SANDBOX_TX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PaymentTransactionSummary[]).slice(0, 10) : [];
  } catch {
    return [];
  }
}

export interface WorkspaceAuthUser {
  id: string;
  email: string;
  fullName?: string | null;
  avatarUrl?: string | null;
}

export type CloudSyncStatus = 'guest' | 'syncing' | 'synced' | 'offline';

export interface RoasModalTarget {
  productTitle: string;
  marketplace: 'shopee' | 'tokopedia' | 'lazada' | 'blibli' | 'custom';
  sellingPrice: number;
  defaultCogs?: number | null;
  marketMedianPrice?: number | null;
  projectId?: string;
  productUrl?: string;
}

export interface ProjectPickerTarget {
  product: Partial<WebSellerProjectProduct> & {
    url: string;
    title: string;
    price: number;
    reviews?: Array<{
      author?: string | null;
      rating?: number;
      starRating?: number;
      variant?: string | null;
      comment?: string;
      text?: string;
      createdAt?: string | null;
    }>;
  };
  onSaved?: (projectId: string, projectName: string) => void;
}

interface ExtensionStatus {
  connected: boolean;
  version?: string;
  extensionId?: string;
  reason?: string;
}

interface WorkspaceContextValue {
  authUser: WorkspaceAuthUser | null;
  cloudSyncStatus: CloudSyncStatus;
  realtimeConnected: boolean;
  signOutCloud: () => Promise<void>;
  sessions: WebKeywordSession[];
  activeSessionId: string;
  activeSession: WebKeywordSession | null;
  setActiveSessionId: (id: string) => void;
  updateSessionLocally: (nextSession: WebKeywordSession) => void;
  deleteSession: (sessionId: string) => void;
  projects: WebSellerProject[];
  activeProjectId: string;
  activeProject: WebSellerProject | null;
  setActiveProjectId: (id: string) => void;
  createProject: (name: string, description?: string) => WebSellerProject | null;
  renameProject: (projectId: string, nextName: string) => void;
  deleteProject: (projectId: string) => void;
  addProductToProject: (
    projectId: string,
    product: Partial<WebSellerProjectProduct> & { url: string; title: string; price: number }
  ) => void;
  updateProductInProject: (
    projectId: string,
    productId: string,
    patch: Partial<WebSellerProjectProduct>
  ) => void;
  removeProductFromProject: (projectId: string, productId: string) => void;
  shops: WebShopResearchSnapshot[];
  activeShopId: string;
  activeShop: WebShopResearchSnapshot | null;
  setActiveShopId: (id: string) => void;
  updateShopComplaints: (
    shopId: string,
    complaints: WebShopResearchSnapshot['lowStarComplaints']
  ) => void;
  deleteShop: (shopId: string) => void;
  keywordHistory: Record<string, KeywordHistorySnapshot[]>;
  shopHistory: Record<string, ShopHistorySnapshot[]>;
  reviewIntelligenceMap: Record<string, ReviewIntelligenceRecord>;
  saveReviewIntelligence: (
    partial: Partial<ReviewIntelligenceRecord> & {
      entityType: 'product' | 'shop';
      entityKey: string;
      entityTitle: string;
    }
  ) => ReviewIntelligenceRecord;
  mirrorImageToStorage: (imageUrl: string | null | undefined, scope?: 'product' | 'shop') => Promise<string | null>;
  captureKeywordSnapshot: (session: WebKeywordSession, options?: { forceSnapshot?: boolean; capturedAt?: string }) => void;
  captureShopSnapshot: (shop: WebShopResearchSnapshot, options?: { forceSnapshot?: boolean; capturedAt?: string }) => void;
  pdpAudit: WebPdpAuditSnapshot | null;
  extensionStatus: ExtensionStatus;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  syncFromExtension: (explicitExtId?: string) => Promise<void>;
  refreshExtensionData: (explicitExtId?: string) => Promise<void>;
  copilotOpen: boolean;
  setCopilotOpen: (open: boolean) => void;
  openCopilotWithPrompt: (prompt?: string, pageCtx?: Record<string, unknown>) => void;
  pendingPrompt: string | null;
  consumePendingPrompt: () => void;
  activePageContext: Record<string, unknown>;
  setActivePageContext: (ctx: Record<string, unknown>) => void;
  roasTarget: RoasModalTarget | null;
  openRoasModal: (target: RoasModalTarget) => void;
  closeRoasModal: () => void;
  projectPickerTarget: ProjectPickerTarget | null;
  openProjectPickerModal: (target: ProjectPickerTarget) => void;
  closeProjectPickerModal: () => void;
  subscription: SubscriptionSummary;
  subscriptionPlan: SubscriptionPlan;
  subscriptionStatus: SubscriptionStatus;
  recentPaymentTransactions: PaymentTransactionSummary[];
  refreshSubscription: () => Promise<void>;
  applyVerifiedSandboxSubscription: (summary: SubscriptionSummary) => void;
  recordLocalPaymentTransaction: (tx: PaymentTransactionSummary) => void;
  upgradeModalOpen: boolean;
  upgradeReason: string | null;
  openUpgradeModal: (reason?: string) => void;
  closeUpgradeModal: () => void;
  reviewQueueStatus: ExtensionReviewQueueStatus | null;
  startProjectReviewHarvest: (
    projectId: string,
    items: ReviewQueueItemInput[]
  ) => Promise<{ ok: boolean; mode: 'extension' | 'extension-required'; status: ExtensionReviewQueueStatus | null }>;
  cancelProjectReviewHarvest: () => Promise<void>;
  harvestSingleProductReviews: (
    projectId: string,
    product: WebSellerProjectProduct
  ) => Promise<{ ok: boolean; reviewsCount: number; source: 'extension' | 'extension-required' | 'none' }>;
  openProductMarketplaceToHarvest: (
    projectId: string,
    product: Pick<WebSellerProjectProduct, 'id' | 'url' | 'title' | 'marketplace'>
  ) => Promise<{ ok: boolean; via: 'extension' | 'hash-fallback'; url: string }>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function slugifyId(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `proj_${clean || Date.now().toString(36)}`;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [sessions, setSessions] = useState<WebKeywordSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [projects, setProjects] = useState<WebSellerProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState('');
  const [shops, setShops] = useState<WebShopResearchSnapshot[]>([]);
  const [activeShopId, setActiveShopId] = useState('');
  const [keywordHistory, setKeywordHistory] = useState<Record<string, KeywordHistorySnapshot[]>>({});
  const [shopHistory, setShopHistory] = useState<Record<string, ShopHistorySnapshot[]>>({});
  const [reviewIntelligenceMap, setReviewIntelligenceMap] = useState<Record<string, ReviewIntelligenceRecord>>({});
  const [pdpAudit, setPdpAudit] = useState<WebPdpAuditSnapshot | null>(null);

  const [extensionStatus, setExtensionStatus] = useState<ExtensionStatus>({ connected: false });
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<WorkspaceAuthUser | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('guest');
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [subscription, setSubscription] = useState<SubscriptionSummary>(DEFAULT_FREE_SUBSCRIPTION);
  const [recentPaymentTransactions, setRecentPaymentTransactions] = useState<PaymentTransactionSummary[]>([]);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [reviewQueueStatus, setReviewQueueStatus] = useState<ExtensionReviewQueueStatus | null>(null);
  const reviewQueuePollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastFocusRefreshRef = useRef<number>(0);
  const debounceTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const authUserRef = useRef<WorkspaceAuthUser | null>(null);
  const syncedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    authUserRef.current = authUser;
  }, [authUser]);

  useEffect(() => {
    const timers = debounceTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t));
    };
  }, []);

  const scheduleCloudUpsert = useCallback((debounceKey: string, task: (userId: string) => Promise<boolean>) => {
    const activeAuth = authUserRef.current;
    if (!activeAuth?.id) return;
    if (debounceTimersRef.current[debounceKey]) {
      clearTimeout(debounceTimersRef.current[debounceKey]);
    }
    debounceTimersRef.current[debounceKey] = setTimeout(async () => {
      const supabase = createSupabaseBrowserClient();
      const uid = authUserRef.current?.id;
      if (!supabase || !uid) return;
      setCloudSyncStatus('syncing');
      const ok = await task(uid);
      setCloudSyncStatus(ok ? 'synced' : 'offline');
    }, 800);
  }, []);

  const cancelAllDebounceTimers = useCallback(() => {
    const timers = debounceTimersRef.current;
    Object.keys(timers).forEach((k) => {
      clearTimeout(timers[k]);
      delete timers[k];
    });
  }, []);

  const resetWorkspaceStateToEmpty = useCallback(() => {
    setSessions([]);
    setActiveSessionId('');
    setProjects([]);
    setActiveProjectId('');
    setShops([]);
    setActiveShopId('');
    setKeywordHistory({});
    setShopHistory({});
    setReviewIntelligenceMap({});
    setPdpAudit(null);
  }, []);

  const runCloudPullAndMerge = useCallback(
    async (uid: string, options?: { accountSwitched?: boolean; realtimePull?: boolean }) => {
      const supabase = createSupabaseBrowserClient();
      if (!supabase || !uid) return;
      const isRealtimePull = Boolean(options?.realtimePull);
      if (!isRealtimePull) {
        setCloudSyncStatus('syncing');
      }

      const prevOwnerId = getWorkspaceOwnerUserId();
      const rawLocalSessions = loadLocalKeywordSessions();
      const rawLocalProjects = loadLocalSellerProjects();
      const rawLocalShops = loadLocalShopSnapshots();
      const rawLocalReviews = loadLocalReviewIntelligence();

      // Deteksi pergantian akun (owner berbeda) ATAU cache cloud warisan tanpa owner tag -> wajib isolasi ketat!
      const hasLegacyCloudItems =
        !prevOwnerId &&
        (rawLocalSessions.some((s) => s.source === 'cloud') ||
          rawLocalProjects.some((p) => p.source === 'cloud') ||
          rawLocalShops.some((sh) => sh.source === 'cloud') ||
          Object.values(rawLocalReviews).some((r) => r?.source === 'cloud'));
      const isDifferentAccount = Boolean(
        options?.accountSwitched || (prevOwnerId && prevOwnerId !== uid) || hasLegacyCloudItems
      );

      if (isDifferentAccount) {
        cancelAllDebounceTimers();
        clearAllWorkspaceLocalStorage();
        resetWorkspaceStateToEmpty();
      }

      const skipLocalUpload = isDifferentAccount || isRealtimePull;
      const localState = skipLocalUpload
        ? {
            sessions: [],
            projects: [],
            shops: [],
            keywordHistory: {},
            shopHistory: {},
            reviewIntelligence: {}
          }
        : {
            sessions: rawLocalSessions,
            projects: rawLocalProjects,
            shops: rawLocalShops,
            keywordHistory: loadKeywordHistoryLocal(),
            shopHistory: loadShopHistoryLocal(),
            reviewIntelligence: rawLocalReviews
          };

      const res = await pullAndMergeCloudWorkspace(supabase, uid, localState, {
        allowLocalUpload: !isDifferentAccount && !isRealtimePull
      });
      if (!res.ok) {
        if (isDifferentAccount) {
          setWorkspaceOwnerUserId(uid);
          resetWorkspaceStateToEmpty();
        } else if (!isRealtimePull) {
          setSessions((prev) => prev.filter((s) => !isSampleKeywordSession(s)));
          setProjects((prev) => prev.filter((p) => !isSampleSellerProject(p)));
          setShops((prev) => prev.filter((sh) => !isSampleShopSnapshot(sh)));
        }
        setCloudSyncStatus('offline');
        return;
      }

      setWorkspaceOwnerUserId(uid);

      // Guardrail #2 (Zero Sample Data on Auth): terapkan array cloud/real secara penuh termasuk [] saat akun baru masih kosong
      saveLocalKeywordSessions(res.sessions);
      setSessions(res.sessions);
      setActiveSessionId((prev) =>
        res.sessions.length === 0 ? '' : (prev && res.sessions.some((s) => s.id === prev) ? prev : res.sessions[0].id)
      );

      saveLocalSellerProjects(res.projects);
      setProjects(res.projects);
      setActiveProjectId((prev) =>
        res.projects.length === 0 ? '' : (prev && res.projects.some((p) => p.id === prev) ? prev : res.projects[0].id)
      );

      saveLocalShopSnapshots(res.shops);
      setShops(res.shops);
      setActiveShopId((prev) =>
        res.shops.length === 0 ? '' : (prev && res.shops.some((sh) => sh.id === prev) ? prev : res.shops[0].id)
      );

      saveKeywordHistoryLocal(res.keywordHistory);
      setKeywordHistory(res.keywordHistory);

      saveShopHistoryLocal(res.shopHistory);
      setShopHistory(res.shopHistory);

      saveLocalReviewIntelligence(res.reviewIntelligence);
      setReviewIntelligenceMap(res.reviewIntelligence);

      if (res.pdpAudit) {
        saveLocalPdpAudit(res.pdpAudit);
        setPdpAudit(res.pdpAudit);
      } else if (isDifferentAccount || isRealtimePull) {
        setPdpAudit(null);
      }

      setLastSyncedAt(new Date().toISOString());
      setCloudSyncStatus('synced');
    },
    [cancelAllDebounceTimers, resetWorkspaceStateToEmpty]
  );

  const [copilotOpen, setCopilotOpen] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [activePageContext, setActivePageContext] = useState<Record<string, unknown>>({
    pageType: 'dashboard'
  });
  const [roasTarget, setRoasTarget] = useState<RoasModalTarget | null>(null);
  const [projectPickerTarget, setProjectPickerTarget] = useState<ProjectPickerTarget | null>(null);

  useEffect(() => {
    const localSessions = loadLocalKeywordSessions();
    setSessions(localSessions);
    const localProjects = loadLocalSellerProjects();
    setProjects(localProjects);
    const localShops = loadLocalShopSnapshots();
    setShops(localShops);
    setKeywordHistory(loadKeywordHistoryLocal());
    setShopHistory(loadShopHistoryLocal());
    setReviewIntelligenceMap(loadLocalReviewIntelligence());
    setPdpAudit(loadLocalPdpAudit());

    let urlSessionId = '';
    let urlProjectId = '';
    let urlShopId = '';
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      urlSessionId = params.get('session') || params.get('sessionId') || '';
      urlProjectId = params.get('project') || params.get('projectId') || '';
      urlShopId = params.get('shop') || params.get('shopId') || '';
    }
    if (urlSessionId && localSessions.some((s) => s.id === urlSessionId)) {
      setActiveSessionId(urlSessionId);
    } else if (localSessions[0]) {
      setActiveSessionId(localSessions[0].id);
    }
    if (urlProjectId && localProjects.some((p) => p.id === urlProjectId)) {
      setActiveProjectId(urlProjectId);
    } else if (localProjects[0]) {
      setActiveProjectId(localProjects[0].id);
    }
    if (urlShopId && localShops.some((s) => s.id === urlShopId)) {
      setActiveShopId(urlShopId);
    } else if (localShops[0]) {
      setActiveShopId(localShops[0].id);
    }
  }, []);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    const handleSession = async (
      session: {
        access_token?: string;
        refresh_token?: string;
        expires_at?: number;
        user?: { id?: string; email?: string; user_metadata?: Record<string, unknown> };
      } | null
    ) => {
      if (!session?.user?.id) {
        syncedUserIdRef.current = null;
        setAuthUser(null);
        setCloudSyncStatus('guest');
        return;
      }

      const meta = session.user.user_metadata || {};
      const nextUser: WorkspaceAuthUser = {
        id: session.user.id,
        email: session.user.email || '',
        fullName: (meta.full_name as string | undefined) || (meta.name as string | undefined) || null,
        avatarUrl: (meta.avatar_url as string | undefined) || (meta.picture as string | undefined) || null
      };
      setAuthUser(nextUser);

      const prevOwnerId = getWorkspaceOwnerUserId();
      const switchedAccount = Boolean(
        (syncedUserIdRef.current && syncedUserIdRef.current !== nextUser.id) ||
        (prevOwnerId && prevOwnerId !== nextUser.id)
      );
      if (switchedAccount) {
        cancelAllDebounceTimers();
        clearAllWorkspaceLocalStorage();
        resetWorkspaceStateToEmpty();
      } else {
        // Guardrail #2: langsung bersihkan seluruh data contoh dari state tampilan begitu login terdeteksi
        setSessions((prev) => prev.filter((s) => !isSampleKeywordSession(s)));
        setProjects((prev) => prev.filter((p) => !isSampleSellerProject(p)));
        setShops((prev) => prev.filter((sh) => !isSampleShopSnapshot(sh)));
        setKeywordHistory((prev) => {
          const clean: Record<string, KeywordHistorySnapshot[]> = {};
          for (const [k, list] of Object.entries(prev || {})) {
            const valid = (list || []).filter((snap) => !isSampleHistorySnapshot(snap));
            if (valid.length > 0) clean[k] = valid;
          }
          return clean;
        });
        setShopHistory((prev) => {
          const clean: Record<string, ShopHistorySnapshot[]> = {};
          for (const [k, list] of Object.entries(prev || {})) {
            const valid = (list || []).filter((snap) => !isSampleHistorySnapshot(snap));
            if (valid.length > 0) clean[k] = valid;
          }
          return clean;
        });
      }

      if (session.access_token) {
        // Await agar Chrome Extension menyelesaikan isolasi & ganti akun sebelum Web menarik data ekstensi
        await syncSessionToExtension({
          accessToken: session.access_token,
          refreshToken: session.refresh_token || undefined,
          expiresAt: session.expires_at ?? null,
          userEmail: nextUser.email,
          userId: nextUser.id,
          fullName: nextUser.fullName || undefined,
          avatarUrl: nextUser.avatarUrl || undefined,
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        }).catch(() => {});
      }

      if (syncedUserIdRef.current !== nextUser.id) {
        syncedUserIdRef.current = nextUser.id;
        await runCloudPullAndMerge(nextUser.id, { accountSwitched: switchedAccount });
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      void handleSession(data?.session || null);
    });

    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        cancelAllDebounceTimers();
        syncedUserIdRef.current = null;
        setAuthUser(null);
        setCloudSyncStatus('guest');
        clearAllWorkspaceLocalStorage();
        setWorkspaceOwnerUserId(null);
        resetWorkspaceStateToEmpty();
        setSubscription(DEFAULT_FREE_SUBSCRIPTION);
        setRecentPaymentTransactions([]);
        void clearExtensionAuthSession();
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') {
        void handleSession(session || null);
      }
    });

    return () => {
      authSub?.subscription?.unsubscribe();
    };
  }, [cancelAllDebounceTimers, resetWorkspaceStateToEmpty, runCloudPullAndMerge]);

  const signOutCloud = useCallback(async () => {
    cancelAllDebounceTimers();
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    syncedUserIdRef.current = null;
    setAuthUser(null);
    setCloudSyncStatus('guest');
    clearAllWorkspaceLocalStorage();
    setWorkspaceOwnerUserId(null);
    setSubscription(DEFAULT_FREE_SUBSCRIPTION);
    setRecentPaymentTransactions([]);
    await clearExtensionAuthSession().catch(() => {});

    // Setelah cache akun lama dibersihkan total, pulihkan tampilan contoh Mode Tamu bersih
    const guestSessions = loadLocalKeywordSessions();
    const guestProjects = loadLocalSellerProjects();
    const guestShops = loadLocalShopSnapshots();
    setSessions(guestSessions);
    setProjects(guestProjects);
    setShops(guestShops);
    setKeywordHistory(loadKeywordHistoryLocal());
    setShopHistory(loadShopHistoryLocal());
    setReviewIntelligenceMap({});
    setPdpAudit(null);
    setActiveSessionId(guestSessions[0]?.id || '');
    setActiveProjectId(guestProjects[0]?.id || '');
    setActiveShopId(guestShops[0]?.id || '');
  }, [cancelAllDebounceTimers]);

  const pushCurrentSupabaseSessionToExtension = useCallback(
    async (explicitExtId?: string): Promise<{ synced: boolean; loggedIn: boolean; userId: string | null }> => {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        return { synced: false, loggedIn: false, userId: null };
      }
      try {
        const { data } = await supabase.auth.getSession();
        const session = data?.session;
        if (!session?.access_token || !session.user?.id) {
          return { synced: false, loggedIn: false, userId: null };
        }
        const meta = session.user.user_metadata || {};
        const fullName =
          (meta.full_name as string | undefined) ||
          (meta.name as string | undefined) ||
          undefined;
        const avatarUrl =
          (meta.avatar_url as string | undefined) ||
          (meta.picture as string | undefined) ||
          undefined;
        const res = await syncSessionToExtension(
          {
            accessToken: session.access_token,
            refreshToken: session.refresh_token || undefined,
            expiresAt: session.expires_at ?? null,
            userEmail: session.user.email || undefined,
            userId: session.user.id,
            fullName,
            avatarUrl,
            supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
            supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
          },
          explicitExtId
        );
        return {
          synced: Boolean(res.synced),
          loggedIn: true,
          userId: session.user.id
        };
      } catch {
        return { synced: false, loggedIn: false, userId: null };
      }
    },
    []
  );

  const syncFromExtension = useCallback(async (explicitExtId?: string) => {
    const extId = resolveExtensionId(explicitExtId);
    if (!extId) {
      setExtensionStatus({ connected: false, reason: 'EXTENSION_ID_NOT_SET' });
      return;
    }
    setIsSyncing(true);
    try {
      const ping = await pingExtension(extId);
      setExtensionStatus(ping);
      if (!ping.connected) return;

      // Guard isolasi lintas akun: jika Web login & ekstensi masih akun lain / Mode Lokal, dorong sesi aktif dulu
      const currentAuthUid = authUserRef.current?.id || null;
      if (currentAuthUid && ping.cacheOwnerUserId !== currentAuthUid) {
        const pushed = await pushCurrentSupabaseSessionToExtension(extId);
        if (pushed.synced) {
          const rePing = await pingExtension(extId);
          setExtensionStatus(rePing);
          if (!rePing.connected) return;
          if (rePing.cacheOwnerUserId && rePing.cacheOwnerUserId !== currentAuthUid) {
            return;
          }
        } else if (ping.cacheOwnerUserId && ping.cacheOwnerUserId !== currentAuthUid) {
          return;
        }
      }

      const [sessRes, projRes, shopRes, auditRes, kwHistRes, shopHistRes, revIntelRes] = await Promise.all([
        fetchAllKeywordSessions(extId),
        fetchSellerProjectsFromExtension(extId),
        fetchShopResearchFromExtension(extId),
        fetchLatestPdpAudit(extId),
        fetchKeywordHistoryFromExtension(extId),
        fetchShopHistoryFromExtension(extId),
        fetchReviewIntelligenceFromExtension(extId)
      ]);

      const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const requestedSessionId = params?.get('session') || params?.get('sessionId') || '';
      const requestedProjectId = params?.get('project') || params?.get('projectId') || '';
      const requestedShopId = params?.get('shop') || params?.get('shopId') || '';

      if (sessRes.ok && sessRes.sessions.length > 0) {
        setSessions((prev) => {
          const merged = mergeKeywordSessions(prev, sessRes.sessions);
          saveLocalKeywordSessions(merged);
          return merged;
        });
        const targetSess =
          (requestedSessionId && sessRes.sessions.find((s) => s.id === requestedSessionId)) || sessRes.latest || sessRes.sessions[0];
        if (targetSess) setActiveSessionId(targetSess.id);
        for (const extSess of sessRes.sessions) {
          if (!isSampleKeywordSession(extSess) && extSess.source !== 'cloud') {
            scheduleCloudUpsert(`kw:${extSess.id}`, async (uid) => {
              const supabase = createSupabaseBrowserClient();
              return upsertKeywordSessionToCloud(supabase, uid, extSess);
            });
          }
        }
      }

      if (projRes.ok && projRes.projects.length > 0) {
        setProjects((prev) => {
          const merged = mergeSellerProjects(prev, projRes.projects);
          saveLocalSellerProjects(merged);
          return merged;
        });
        if (requestedProjectId && projRes.projects.some((p) => p.id === requestedProjectId)) {
          setActiveProjectId(requestedProjectId);
        } else if (projRes.activeProjectId) {
          setActiveProjectId(projRes.activeProjectId);
        }
        for (const extProj of projRes.projects) {
          if (!isSampleSellerProject(extProj) && extProj.source !== 'cloud') {
            scheduleCloudUpsert(`proj:${extProj.id}`, async (uid) => {
              const supabase = createSupabaseBrowserClient();
              return upsertSellerProjectToCloud(supabase, uid, extProj);
            });
          }
        }
      }

      if (shopRes.ok && shopRes.shops.length > 0) {
        setShops((prev) => {
          const merged = mergeShopSnapshots(prev, shopRes.shops);
          saveLocalShopSnapshots(merged);
          return merged;
        });
        const targetShop = (requestedShopId && shopRes.shops.find((s) => s.id === requestedShopId)) || shopRes.latest || shopRes.shops[0];
        if (targetShop) setActiveShopId(targetShop.id);
        for (const extShop of shopRes.shops) {
          if (!isSampleShopSnapshot(extShop) && extShop.source !== 'cloud') {
            scheduleCloudUpsert(`shop:${extShop.id}`, async (uid) => {
              const supabase = createSupabaseBrowserClient();
              return upsertShopSnapshotToCloud(supabase, uid, extShop);
            });
          }
        }
      }

      if (kwHistRes.ok && Object.keys(kwHistRes.history).length > 0) {
        const localHist = loadKeywordHistoryLocal();
        const mergedHist = mergeKeywordHistoryMaps(localHist, kwHistRes.history);
        saveKeywordHistoryLocal(mergedHist);
        setKeywordHistory(mergedHist);
        void pushKeywordHistoryToExtension(mergedHist, extId);
        for (const [eKey, snaps] of Object.entries(kwHistRes.history)) {
          for (const snap of snaps || []) {
            if (!isSampleHistorySnapshot(snap)) {
              scheduleCloudUpsert(`khist:${snap.snapshotId}`, async (uid) => {
                const supabase = createSupabaseBrowserClient();
                return upsertHistorySnapshotToCloud(supabase, uid, 'keyword', eKey, snap);
              });
            }
          }
        }
      }

      if (shopHistRes.ok && Object.keys(shopHistRes.history).length > 0) {
        const localShopHist = loadShopHistoryLocal();
        const mergedShopHist = mergeShopHistoryMaps(localShopHist, shopHistRes.history);
        saveShopHistoryLocal(mergedShopHist);
        setShopHistory(mergedShopHist);
        void pushShopHistoryToExtension(mergedShopHist, extId);
        for (const [eKey, snaps] of Object.entries(shopHistRes.history)) {
          for (const snap of snaps || []) {
            if (!isSampleHistorySnapshot(snap)) {
              scheduleCloudUpsert(`shist:${snap.snapshotId}`, async (uid) => {
                const supabase = createSupabaseBrowserClient();
                return upsertHistorySnapshotToCloud(supabase, uid, 'shop', eKey, snap);
              });
            }
          }
        }
      }

      const incomingReviewsMap: Record<string, ReviewIntelligenceRecord> = {};
      if (revIntelRes.ok && revIntelRes.records && Object.keys(revIntelRes.records).length > 0) {
        for (const [rawKey, rawRec] of Object.entries(revIntelRes.records)) {
          if (!rawRec || typeof rawRec !== 'object') continue;
          const entityType: 'product' | 'shop' = rawRec.entityType === 'shop' ? 'shop' : 'product';
          const mp = String(rawRec.marketplace || 'shopee').toLowerCase();
          const normalizedKey = String(rawRec.entityKey || rawKey).trim().replace(/\/+$/, '');
          if (!normalizedKey) continue;
          const normRevs = normalizeReviewItems(
            Array.isArray(rawRec.reviews) ? (rawRec.reviews as Array<Record<string, unknown>>) : []
          );
          const dist = computeRatingDistribution(normRevs);
          const aiRawObj = rawRec.aiSummary && typeof rawRec.aiSummary === 'object'
            ? (rawRec.aiSummary as Record<string, unknown>)
            : null;
          const aiRaw = aiRawObj
            ? {
                executiveSummary: typeof aiRawObj.executiveSummary === 'string' ? aiRawObj.executiveSummary : undefined,
                sentimentScore: typeof aiRawObj.sentimentScore === 'number' ? aiRawObj.sentimentScore : undefined,
                topComplaints: Array.isArray(aiRawObj.topComplaints)
                  ? aiRawObj.topComplaints
                      .map((c) => (typeof c === 'string' ? c : String((c as Record<string, unknown>)?.label || '')))
                      .filter(Boolean)
                  : [],
                topPraises: Array.isArray(aiRawObj.topPraises)
                  ? aiRawObj.topPraises.map((p) => String(p || '')).filter(Boolean)
                  : [],
                fiveUsp: Array.isArray(aiRawObj.fiveUsp)
                  ? aiRawObj.fiveUsp.map((u) => String(u || '')).filter(Boolean)
                  : [],
                seoTitle: typeof aiRawObj.seoTitle === 'string' ? aiRawObj.seoTitle : undefined,
                packagingAdvice: Array.isArray(aiRawObj.packagingAdvice)
                  ? aiRawObj.packagingAdvice.map((a) => String(a || '')).filter(Boolean)
                  : undefined
              }
            : undefined;
          incomingReviewsMap[normalizedKey] = {
            entityType,
            entityKey: normalizedKey,
            entityTitle: String(rawRec.entityTitle || 'Produk Marketplace'),
            marketplace: mp,
            sourceUrl: typeof rawRec.sourceUrl === 'string' ? rawRec.sourceUrl : null,
            storedImageUrl: typeof rawRec.storedImageUrl === 'string'
              ? rawRec.storedImageUrl
              : (typeof rawRec.imageUrl === 'string' ? rawRec.imageUrl : null),
            reviews: normRevs,
            ratingDistribution: normRevs.length > 0
              ? dist
              : ((rawRec.ratingDistribution as ReviewIntelligenceRecord['ratingDistribution']) || dist),
            totalReviewsCaptured: Math.max(Number(rawRec.totalReviewsCaptured) || 0, normRevs.length),
            aiSummary: aiRaw,
            evidenceSources: Array.isArray(rawRec.evidenceSources)
              ? (rawRec.evidenceSources as Array<Record<string, unknown>>).map((ev) => ({
                  title: String(ev?.title || rawRec.entityTitle || mp),
                  url: String(ev?.url || rawRec.sourceUrl || ''),
                  marketplace: String(ev?.marketplace || mp)
                }))
              : [],
            updatedAt: typeof rawRec.updatedAt === 'string' ? rawRec.updatedAt : new Date().toISOString(),
            source: 'extension'
          };
        }
      }

      if (auditRes.ok && auditRes.audit) {
        setPdpAudit(auditRes.audit);
        saveLocalPdpAudit(auditRes.audit);
        // Jika audit PDP membawa ulasan/ringkasan namun belum ada di incomingReviewsMap, turunkan otomatis
        const auditProd = auditRes.audit.product;
        const auditRevs = normalizeReviewItems(
          (Array.isArray(auditProd?.reviews) ? auditProd.reviews : []) as unknown as Array<Record<string, unknown>>
        );
        const rs = auditRes.audit.reviewSummary;
        if (auditProd && (auditRevs.length > 0 || rs)) {
          const mp = String(auditRes.audit.marketplace || 'shopee').toLowerCase();
          const eKey = makeReviewEntityKey('product', auditProd.url || auditProd.title || 'pdp', mp);
          if (!incomingReviewsMap[eKey]) {
            const dist = computeRatingDistribution(auditRevs);
            const pros = Array.isArray(rs?.pros)
              ? rs.pros.map((p) => (typeof p === 'string' ? p : p?.text || '')).filter(Boolean)
              : [];
            const cons = Array.isArray(rs?.cons)
              ? rs.cons.map((c) => (typeof c === 'string' ? c : c?.text || '')).filter(Boolean)
              : [];
            incomingReviewsMap[eKey] = {
              entityType: 'product',
              entityKey: eKey,
              entityTitle: auditProd.title || 'Produk Audit PDP',
              marketplace: mp,
              sourceUrl: auditProd.url || null,
              storedImageUrl: auditProd.storedImageUrl || auditProd.imageUrl || null,
              reviews: auditRevs,
              ratingDistribution: dist,
              totalReviewsCaptured: auditRevs.length,
              aiSummary: rs
                ? {
                    executiveSummary: pros.length || cons.length
                      ? `Ringkasan Cek Pembeli: ${pros.slice(0, 2).join('; ')}${cons.length ? `. Catatan: ${cons.slice(0, 2).join('; ')}` : ''}`
                      : `Terkumpul ${auditRevs.length} ulasan pembeli nyata dari Cek Pembeli.`,
                    sentimentScore: computeSentimentScore(auditRevs, dist),
                    topComplaints: cons.slice(0, 8),
                    topPraises: pros.slice(0, 8),
                    fiveUsp: []
                  }
                : undefined,
              evidenceSources: auditProd.url ? [{ title: auditProd.title || mp, url: auditProd.url, marketplace: mp }] : [],
              updatedAt: auditRes.audit.updatedAt || new Date().toISOString(),
              source: 'extension'
            };
          }
        }
      }

      if (Object.keys(incomingReviewsMap).length > 0) {
        setReviewIntelligenceMap((prev) => {
          const merged: Record<string, ReviewIntelligenceRecord> = { ...prev };
          for (const [k, rec] of Object.entries(incomingReviewsMap)) {
            merged[k] = mergeReviewIntelligenceRecords(merged[k], rec);
          }
          saveLocalReviewIntelligence(merged);
          return merged;
        });
        for (const rec of Object.values(incomingReviewsMap)) {
          scheduleCloudUpsert(`rev:${rec.entityKey}`, async (uid) => {
            const supabase = createSupabaseBrowserClient();
            return upsertReviewIntelligenceToCloud(supabase, uid, rec);
          });
        }
      }

      setLastSyncedAt(new Date().toISOString());
    } finally {
      setIsSyncing(false);
    }
  }, [pushCurrentSupabaseSessionToExtension, scheduleCloudUpsert]);

  useEffect(() => {
    void syncFromExtension();
  }, [syncFromExtension]);

  useEffect(() => {
    return subscribeExtensionBridgeEvents({
      onReady: (extId) => {
        void (async () => {
          await pushCurrentSupabaseSessionToExtension(extId);
          await syncFromExtension(extId);
        })();
      },
      onAuthSyncRequested: (extId) => {
        void (async () => {
          const res = await pushCurrentSupabaseSessionToExtension(extId);
          notifyWebAuthSyncDone(res);
          if (res.synced) {
            await syncFromExtension(extId);
          }
        })();
      }
    });
  }, [pushCurrentSupabaseSessionToExtension, syncFromExtension]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0] || null,
    [sessions, activeSessionId]
  );
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );
  const activeShop = useMemo(
    () => shops.find((s) => s.id === activeShopId) || shops[0] || null,
    [shops, activeShopId]
  );

  const updateSessionLocally = useCallback(
    (nextSession: WebKeywordSession) => {
      const normalized: WebKeywordSession = {
        ...nextSession,
        updatedAt: nextSession.updatedAt || new Date().toISOString()
      };
      setSessions((prev) => {
        const updated = prev.map((s) => (s.id === normalized.id ? normalized : s));
        saveLocalKeywordSessions(updated);
        return updated;
      });
      if (!isSampleKeywordSession(normalized)) {
        scheduleCloudUpsert(`kw:${normalized.id}`, async (uid) => {
          const supabase = createSupabaseBrowserClient();
          return upsertKeywordSessionToCloud(supabase, uid, normalized);
        });
      }
    },
    [scheduleCloudUpsert]
  );

  const deleteSession = useCallback((sessionId: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== sessionId);
      saveLocalKeywordSessions(next);
      return next;
    });
    if (activeSessionId === sessionId) {
      setActiveSessionId('');
    }
    const uid = authUserRef.current?.id;
    if (uid) {
      const supabase = createSupabaseBrowserClient();
      void deleteKeywordSessionFromCloud(supabase, uid, sessionId);
    }
  }, [activeSessionId]);

  const updateShopComplaints = useCallback(
    (shopId: string, complaints: WebShopResearchSnapshot['lowStarComplaints']) => {
      const now = new Date().toISOString();
      let updatedShop: WebShopResearchSnapshot | null = null;
      setShops((prev) => {
        const next = prev.map((sh) => {
          if (sh.id !== shopId) return sh;
          updatedShop = {
            ...sh,
            updatedAt: now,
            lowStarComplaints: complaints.slice(0, 30)
          };
          return updatedShop;
        });
        saveLocalShopSnapshots(next);
        return next;
      });
      if (updatedShop && !isSampleShopSnapshot(updatedShop)) {
        const targetShop = updatedShop;
        scheduleCloudUpsert(`shop:${shopId}`, async (uid) => {
          const supabase = createSupabaseBrowserClient();
          return upsertShopSnapshotToCloud(supabase, uid, targetShop);
        });
      }
    },
    [scheduleCloudUpsert]
  );

  const deleteShop = useCallback((shopId: string) => {
    setShops((prev) => {
      const next = prev.filter((s) => s.id !== shopId);
      saveLocalShopSnapshots(next);
      return next;
    });
    if (activeShopId === shopId) {
      setActiveShopId('');
    }
    const uid = authUserRef.current?.id;
    if (uid) {
      const supabase = createSupabaseBrowserClient();
      void deleteShopSnapshotFromCloud(supabase, uid, shopId);
    }
  }, [activeShopId]);

  const persistProjects = useCallback(
    (nextProjects: WebSellerProject[], nextActiveId?: string, changedProjectId?: string) => {
      setProjects(nextProjects);
      saveLocalSellerProjects(nextProjects);
      if (extensionStatus.connected) {
        void syncSellerProjectsToExtension(
          nextProjects,
          nextActiveId || activeProjectId || nextProjects[0]?.id || null,
          extensionStatus.extensionId
        );
      }
      if (changedProjectId) {
        const changed = nextProjects.find((p) => p.id === changedProjectId);
        if (changed && !isSampleSellerProject(changed)) {
          scheduleCloudUpsert(`proj:${changed.id}`, async (uid) => {
            const supabase = createSupabaseBrowserClient();
            return upsertSellerProjectToCloud(supabase, uid, changed);
          });
        }
      }
    },
    [extensionStatus.connected, extensionStatus.extensionId, activeProjectId, scheduleCloudUpsert]
  );

  const createProject = useCallback(
    (name: string, description = ''): WebSellerProject | null => {
      const clean = name.replace(/\s+/g, ' ').trim();
      if (!clean) return null;
      const now = new Date().toISOString();
      let id = slugifyId(clean);
      if (projects.some((p) => p.id === id)) {
        const match = projects.find((p) => p.id === id);
        if (match && match.name.toLowerCase() === clean.toLowerCase()) {
          setActiveProjectId(match.id);
          return match;
        }
        id = `${id}_${Date.now().toString(36).slice(-4)}`;
      }
      const created: WebSellerProject = {
        id,
        name: clean,
        description: description.trim(),
        createdAt: now,
        updatedAt: now,
        products: [],
        source: 'local'
      };
      const next = [created, ...projects];
      persistProjects(next, created.id, created.id);
      setActiveProjectId(created.id);
      return created;
    },
    [projects, persistProjects]
  );

  const renameProject = useCallback(
    (projectId: string, nextName: string) => {
      const clean = nextName.replace(/\s+/g, ' ').trim();
      if (!clean) return;
      const now = new Date().toISOString();
      const next = projects.map((p) =>
        p.id === projectId
          ? { ...p, name: clean, updatedAt: now, source: p.source === 'sample' ? 'local' : p.source }
          : p
      );
      persistProjects(next, projectId, projectId);
    },
    [projects, persistProjects]
  );

  const deleteProject = useCallback(
    (projectId: string) => {
      const next = projects.filter((p) => p.id !== projectId);
      const nextActive = activeProjectId === projectId ? (next[0]?.id || '') : activeProjectId;
      persistProjects(next, nextActive);
      if (activeProjectId === projectId) setActiveProjectId(nextActive);
      const uid = authUserRef.current?.id;
      if (uid) {
        const supabase = createSupabaseBrowserClient();
        void deleteSellerProjectFromCloud(supabase, uid, projectId);
      }
    },
    [projects, activeProjectId, persistProjects]
  );

  const mirrorImageToStorage = useCallback(
    async (imageUrl: string | null | undefined, scope: 'product' | 'shop' = 'product'): Promise<string | null> => {
      const clean = String(imageUrl || '').trim();
      if (!clean || !clean.startsWith('http')) return null;
      if (clean.includes('/storage/v1/object/public/product-images/')) return clean;
      try {
        const res = await fetch('/api/media/persist-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageUrl: clean, scope })
        });
        if (!res.ok) return null;
        const json = (await res.json()) as { ok?: boolean; storedImageUrl?: string | null };
        return json.ok && json.storedImageUrl ? json.storedImageUrl : null;
      } catch {
        return null;
      }
    },
    []
  );

  const saveReviewIntelligence = useCallback(
    (
      partial: Partial<ReviewIntelligenceRecord> & {
        entityType: 'product' | 'shop';
        entityKey: string;
        entityTitle: string;
      }
    ): ReviewIntelligenceRecord => {
      const normalizedReviews = normalizeReviewItems(
        (partial.reviews || []) as unknown as Array<Record<string, unknown>>
      );
      const dist =
        normalizedReviews.length > 0
          ? computeRatingDistribution(normalizedReviews)
          : partial.ratingDistribution || { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
      const sentiment =
        partial.aiSummary?.sentimentScore ?? computeSentimentScore(normalizedReviews, dist);
      const incoming: ReviewIntelligenceRecord = {
        entityType: partial.entityType,
        entityKey: partial.entityKey,
        entityTitle: partial.entityTitle,
        marketplace: (partial.marketplace || 'shopee').toLowerCase(),
        sourceUrl: partial.sourceUrl ?? null,
        storedImageUrl: partial.storedImageUrl ?? null,
        reviews: normalizedReviews,
        ratingDistribution: dist,
        totalReviewsCaptured: Math.max(normalizedReviews.length, Number(partial.totalReviewsCaptured) || 0),
        aiSummary: partial.aiSummary ? { ...partial.aiSummary, sentimentScore: sentiment } : undefined,
        evidenceSources: partial.evidenceSources || [],
        updatedAt: partial.updatedAt || new Date().toISOString(),
        source: partial.source || 'local'
      };

      let mergedResult = incoming;
      setReviewIntelligenceMap((prev) => {
        mergedResult = mergeReviewIntelligenceRecords(prev[incoming.entityKey], incoming);
        const nextMap = { ...prev, [incoming.entityKey]: mergedResult };
        saveLocalReviewIntelligence(nextMap);
        return nextMap;
      });

      scheduleCloudUpsert(`rev:${incoming.entityKey}`, async (uid) => {
        const supabase = createSupabaseBrowserClient();
        return upsertReviewIntelligenceToCloud(supabase, uid, mergedResult);
      });

      return mergedResult;
    },
    [scheduleCloudUpsert]
  );

  const addProductToProject = useCallback(
    (
      projectId: string,
      raw: Partial<WebSellerProjectProduct> & {
        url: string;
        title: string;
        price: number;
        reviews?: Array<{
          author?: string | null;
          rating?: number;
          starRating?: number;
          variant?: string | null;
          comment?: string;
          text?: string;
          createdAt?: string | null;
        }>;
      }
    ) => {
      const cleanUrl = raw.url.split('?')[0].split('#')[0].replace(/\/+$/, '');
      const targetMatchKey = extractProductMatchKey(cleanUrl, raw.marketplace || 'shopee');
      const now = new Date().toISOString();
      const normalized: WebSellerProjectProduct = {
        id: cleanUrl,
        url: cleanUrl,
        marketplace: (raw.marketplace || 'shopee').toLowerCase(),
        title: raw.title,
        price: Math.round(Number(raw.price) || 0),
        originalPrice: raw.originalPrice ?? null,
        rating: raw.rating ?? null,
        reviewCount: raw.reviewCount ?? 0,
        soldCount: raw.soldCount ?? 0,
        monthlySoldEst: raw.monthlySoldEst ?? 0,
        monthlyRevenueEst: raw.monthlyRevenueEst ?? 0,
        listingAgeMonths: raw.listingAgeMonths ?? 0,
        shopName: raw.shopName ?? null,
        location: raw.location ?? null,
        imageUrl: raw.imageUrl ?? null,
        storedImageUrl: raw.storedImageUrl ?? null,
        sourceKeyword: raw.sourceKeyword || activeSession?.keyword || '',
        cogsEstimate: raw.cogsEstimate ?? null,
        notes: raw.notes || '',
        lowStarReviews: raw.lowStarReviews || [],
        positiveReviews: raw.positiveReviews || [],
        ratingDistribution: raw.ratingDistribution ?? null,
        reviewHarvestStatus:
          raw.reviewHarvestStatus ||
          ((raw.lowStarReviews?.length || 0) > 0 || (raw.reviews?.length || 0) > 0
            ? 'harvested'
            : 'pending'),
        reviewHarvestedAt:
          raw.reviewHarvestedAt ??
          ((raw.lowStarReviews?.length || 0) > 0 || (raw.reviews?.length || 0) > 0 ? now : null),
        addedAt: now
      };

      const targetExists = projects.some((p) => p.id === projectId);
      let next: WebSellerProject[];
      let resolvedProjectId = projectId || 'proj_utama';
      if (!targetExists) {
        const created: WebSellerProject = {
          id: resolvedProjectId,
          name: 'Riset Utama',
          storedImageUrl: normalized.storedImageUrl || normalized.imageUrl || null,
          createdAt: now,
          updatedAt: now,
          products: [normalized],
          source: 'local'
        };
        next = [created, ...projects];
        setActiveProjectId(created.id);
      } else {
        next = projects.map((p) => {
          if (p.id !== projectId) return p;
          const filtered = p.products.filter((item) => {
            if (item.url === cleanUrl) return false;
            const itemKey = extractProductMatchKey(item.url || item.id, item.marketplace);
            return !(targetMatchKey && itemKey && itemKey === targetMatchKey);
          });
          return {
            ...p,
            storedImageUrl: p.storedImageUrl || normalized.storedImageUrl || normalized.imageUrl || null,
            updatedAt: now,
            source: p.source === 'sample' ? 'local' : p.source,
            products: [normalized, ...filtered]
          };
        });
      }
      persistProjects(next, resolvedProjectId, resolvedProjectId);

      // Persist foto produk ke Supabase Storage non-blocking lalu patch storedImageUrl
      if (normalized.imageUrl && !normalized.storedImageUrl) {
        void mirrorImageToStorage(normalized.imageUrl, 'product').then((storedUrl) => {
          if (!storedUrl) return;
          setProjects((prevProjects) => {
            const patched = prevProjects.map((p) => {
              if (p.id !== resolvedProjectId) return p;
              return {
                ...p,
                storedImageUrl: p.storedImageUrl || storedUrl,
                updatedAt: new Date().toISOString(),
                products: p.products.map((item) =>
                  item.id === normalized.id ? { ...item, storedImageUrl: storedUrl } : item
                )
              };
            });
            saveLocalSellerProjects(patched);
            const changedProj = patched.find((p) => p.id === resolvedProjectId);
            if (changedProj && !isSampleSellerProject(changedProj)) {
              scheduleCloudUpsert(`proj:${changedProj.id}`, async (uid) => {
                const supabase = createSupabaseBrowserClient();
                return upsertSellerProjectToCloud(supabase, uid, changedProj);
              });
            }
            return patched;
          });
        });
      }

      // Auto-simpan ulasan produk & pemicu AI summary ke review_intelligence secara non-blocking
      const entityKey = makeReviewEntityKey('product', cleanUrl || raw.title, normalized.marketplace);
      const rawReviewSeeds = [
        ...(Array.isArray(raw.reviews) ? raw.reviews : []),
        ...(Array.isArray(raw.lowStarReviews) ? raw.lowStarReviews : [])
      ];
      if (rawReviewSeeds.length > 0 || cleanUrl || raw.title) {
        if (rawReviewSeeds.length > 0) {
          saveReviewIntelligence({
            entityType: 'product',
            entityKey,
            entityTitle: raw.title,
            marketplace: normalized.marketplace,
            sourceUrl: cleanUrl,
            storedImageUrl: normalized.storedImageUrl || normalized.imageUrl,
            reviews: normalizeReviewItems(rawReviewSeeds as Array<Record<string, unknown>>)
          });
        }
        void fetch('/api/ai/review-auditor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productTitle: raw.title,
            entityType: 'product',
            entityKey,
            sourceUrl: cleanUrl,
            storedImageUrl: normalized.storedImageUrl || normalized.imageUrl,
            marketplace: normalized.marketplace,
            price: normalized.price,
            autoFetchReviews: rawReviewSeeds.length === 0,
            persistToDb: true,
            reviews: rawReviewSeeds
          })
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((aud: { reviewRecord?: ReviewIntelligenceRecord } | null) => {
            if (aud?.reviewRecord) {
              saveReviewIntelligence(aud.reviewRecord);
              const foundRevs = Array.isArray(aud.reviewRecord.reviews) ? aud.reviewRecord.reviews : [];
              if (foundRevs.length > 0) {
                const low = foundRevs
                  .filter((rv) => (Number(rv.rating) || 5) <= 2)
                  .slice(0, 15)
                  .map((rv) => ({
                    text: rv.comment,
                    starRating: rv.rating || 2,
                    variant: rv.variant || null
                  }));
                const pos = foundRevs
                  .filter((rv) => (Number(rv.rating) || 0) >= 4)
                  .slice(0, 20)
                  .map((rv) => ({
                    text: rv.comment,
                    starRating: rv.rating || 5,
                    variant: rv.variant || null
                  }));
                const enrichedAt = new Date().toISOString();
                setProjects((prevProjects) => {
                  const patched: WebSellerProject[] = prevProjects.map((p) => {
                    if (p.id !== resolvedProjectId) return p;
                    return {
                      ...p,
                      updatedAt: enrichedAt,
                      products: p.products.map((item) => {
                        const itemKey = extractProductMatchKey(item.url || item.id, item.marketplace);
                        const isSame =
                          item.id === normalized.id ||
                          item.url === cleanUrl ||
                          (targetMatchKey && itemKey && itemKey === targetMatchKey);
                        return isSame
                          ? {
                              ...item,
                              lowStarReviews: low.length > 0 ? low : item.lowStarReviews || [],
                              positiveReviews: pos.length > 0 ? pos : item.positiveReviews || [],
                              ratingDistribution: aud.reviewRecord?.ratingDistribution || item.ratingDistribution || null,
                              reviewHarvestStatus: (item.reviewHarvestStatus === 'harvested'
                                ? 'harvested'
                                : 'exa_enriched') as WebSellerProjectProduct['reviewHarvestStatus'],
                              reviewHarvestedAt: enrichedAt
                            }
                          : item;
                      })
                    };
                  });
                  saveLocalSellerProjects(patched);
                  const changedProj = patched.find((p) => p.id === resolvedProjectId);
                  if (changedProj && !isSampleSellerProject(changedProj)) {
                    scheduleCloudUpsert(`proj:${changedProj.id}`, async (uid) => {
                      const supabase = createSupabaseBrowserClient();
                      return upsertSellerProjectToCloud(supabase, uid, changedProj);
                    });
                  }
                  return patched;
                });
              }
            }
          })
          .catch(() => {
            // Non-blocking
          });
      }
    },
    [projects, activeSession?.keyword, persistProjects, mirrorImageToStorage, scheduleCloudUpsert, saveReviewIntelligence]
  );

  const updateProductInProject = useCallback(
    (projectId: string, productId: string, patch: Partial<WebSellerProjectProduct>) => {
      const now = new Date().toISOString();
      const next = projects.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          updatedAt: now,
          source: p.source === 'sample' ? 'local' : p.source,
          products: p.products.map((item) => (item.id === productId ? { ...item, ...patch } : item))
        };
      });
      persistProjects(next, projectId, projectId);
    },
    [projects, persistProjects]
  );

  const removeProductFromProject = useCallback(
    (projectId: string, productId: string) => {
      const now = new Date().toISOString();
      const next = projects.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          updatedAt: now,
          source: p.source === 'sample' ? 'local' : p.source,
          products: p.products.filter((item) => item.id !== productId)
        };
      });
      persistProjects(next, projectId, projectId);
    },
    [projects, persistProjects]
  );

  const openCopilotWithPrompt = useCallback(
    (prompt?: string, pageCtx?: Record<string, unknown>) => {
      if (pageCtx) setActivePageContext(pageCtx);
      if (prompt) setPendingPrompt(prompt);
      setCopilotOpen(true);
    },
    []
  );

  const consumePendingPrompt = useCallback(() => {
    setPendingPrompt(null);
  }, []);

  const openRoasModal = useCallback((target: RoasModalTarget) => {
    setRoasTarget(target);
  }, []);

  const closeRoasModal = useCallback(() => {
    setRoasTarget(null);
  }, []);

  const openProjectPickerModal = useCallback((target: ProjectPickerTarget) => {
    setProjectPickerTarget(target);
  }, []);

  const closeProjectPickerModal = useCallback(() => {
    setProjectPickerTarget(null);
  }, []);

  const captureKeywordSnapshot = useCallback(
    (session: WebKeywordSession, options: { forceSnapshot?: boolean; capturedAt?: string } = {}) => {
      setKeywordHistory((prev) => {
        const next = recordKeywordHistoryLocal(session, prev, options);
        const extId = resolveExtensionId();
        if (extId) void pushKeywordHistoryToExtension(next, extId);
        const latestSnap = next[session.id]?.[0];
        if (latestSnap && !isSampleHistorySnapshot(latestSnap)) {
          scheduleCloudUpsert(`khist:${latestSnap.snapshotId}`, async (uid) => {
            const supabase = createSupabaseBrowserClient();
            return upsertHistorySnapshotToCloud(supabase, uid, 'keyword', session.id, latestSnap);
          });
        }
        return next;
      });
    },
    [scheduleCloudUpsert]
  );

  const captureShopSnapshot = useCallback(
    (shop: WebShopResearchSnapshot, options: { forceSnapshot?: boolean; capturedAt?: string } = {}) => {
      setShopHistory((prev) => {
        const next = recordShopHistoryLocal(shop, prev, options);
        const extId = resolveExtensionId();
        if (extId) void pushShopHistoryToExtension(next, extId);
        const latestSnap = next[shop.id]?.[0];
        if (latestSnap && !isSampleHistorySnapshot(latestSnap)) {
          scheduleCloudUpsert(`shist:${latestSnap.snapshotId}`, async (uid) => {
            const supabase = createSupabaseBrowserClient();
            return upsertHistorySnapshotToCloud(supabase, uid, 'shop', shop.id, latestSnap);
          });
        }
        return next;
      });
    },
    [scheduleCloudUpsert]
  );

  const applyVerifiedSandboxSubscription = useCallback((summary: SubscriptionSummary) => {
    setSubscription(summary);
    if (typeof window !== 'undefined' && !authUserRef.current) {
      try {
        window.localStorage.setItem(
          GUEST_SANDBOX_SUB_KEY,
          JSON.stringify({
            plan: summary.plan,
            status: summary.status,
            current_period_end: summary.currentPeriodEnd,
            last_order_id: summary.lastOrderId || null
          })
        );
      } catch {
        // Abaikan bila localStorage tidak tersedia
      }
    }
  }, []);

  const recordLocalPaymentTransaction = useCallback((tx: PaymentTransactionSummary) => {
    setRecentPaymentTransactions((prev) => {
      const next = [tx, ...prev.filter((item) => item.orderId !== tx.orderId)].slice(0, 10);
      if (typeof window !== 'undefined' && !authUserRef.current) {
        try {
          window.localStorage.setItem(GUEST_SANDBOX_TX_KEY, JSON.stringify(next));
        } catch {
          // Abaikan error kuota localStorage
        }
      }
      return next;
    });
  }, []);

  const refreshSubscription = useCallback(async () => {
    try {
      const resp = await fetch('/api/payments/subscription', { cache: 'no-store' });
      if (!resp.ok) {
        if (!authUserRef.current) {
          setSubscription(loadGuestSandboxSubscription());
          setRecentPaymentTransactions(loadGuestSandboxTransactions());
        } else {
          setSubscription(DEFAULT_FREE_SUBSCRIPTION);
        }
        return;
      }
      const json = (await resp.json()) as {
        ok?: boolean;
        authenticated?: boolean;
        subscription?: SubscriptionSummary;
        recentTransactions?: PaymentTransactionSummary[];
      };
      if (json.ok && json.authenticated && json.subscription) {
        setSubscription(json.subscription);
        if (Array.isArray(json.recentTransactions)) {
          setRecentPaymentTransactions(json.recentTransactions);
        }
      } else if (!authUserRef.current) {
        setSubscription(loadGuestSandboxSubscription());
        setRecentPaymentTransactions(loadGuestSandboxTransactions());
      } else {
        setSubscription(DEFAULT_FREE_SUBSCRIPTION);
      }
    } catch {
      if (!authUserRef.current) {
        setSubscription(loadGuestSandboxSubscription());
        setRecentPaymentTransactions(loadGuestSandboxTransactions());
      } else {
        setSubscription(DEFAULT_FREE_SUBSCRIPTION);
      }
    }
  }, []);

  useEffect(() => {
    if (!authUser) {
      setSubscription(loadGuestSandboxSubscription());
      setRecentPaymentTransactions(loadGuestSandboxTransactions());
      return;
    }
    void refreshSubscription();
  }, [authUser, refreshSubscription]);

  const openUpgradeModal = useCallback((reason?: string) => {
    setUpgradeReason(reason || null);
    setUpgradeModalOpen(true);
  }, []);

  const closeUpgradeModal = useCallback(() => {
    setUpgradeModalOpen(false);
    setUpgradeReason(null);
  }, []);

  const stopReviewQueuePolling = useCallback(() => {
    if (reviewQueuePollRef.current) {
      clearInterval(reviewQueuePollRef.current);
      reviewQueuePollRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopReviewQueuePolling();
    };
  }, [stopReviewQueuePolling]);

  const startProjectReviewHarvest = useCallback(
    async (projectId: string, items: ReviewQueueItemInput[]) => {
      if (!items || items.length === 0) {
        return { ok: false, mode: 'extension' as const, status: reviewQueueStatus };
      }
      stopReviewQueuePolling();

      const buildExtensionRequiredStatus = (reasonDetail?: string): ExtensionReviewQueueStatus => ({
        status: 'extension_required',
        projectId,
        total: items.length,
        processed: 0,
        succeeded: 0,
        skippedCache: 0,
        failed: 0,
        currentItem: null,
        blockedCode: 'EXTENSION_NOT_CONNECTED',
        blockedReason:
          reasonDetail ||
          'Ekstensi Chrome belum terhubung ke Dashboard. Reload ekstensi di chrome://extensions lalu klik tombol "Buka Dashboard" dari overlay atau Side Panel ekstensi agar Extension ID tersinkronisasi, atau buka tab PDP produk secara langsung di bawah.',
        pendingDirectItems: items.slice(0, 6).map((it) => ({
          id: it.id,
          url: it.url,
          title: it.title,
          marketplace: it.marketplace
        })),
        startedAt: null,
        updatedAt: new Date().toISOString(),
        mode: 'extension-required'
      });

      // Jalur utama wajib melalui tab PDP Ekstensi Chrome (Brief Active Window ADR-04) - tanpa fallback diam-diam ke Exa
      if (!extensionStatus.connected) {
        const reqStatus = buildExtensionRequiredStatus();
        setReviewQueueStatus(reqStatus);
        return { ok: false, mode: 'extension-required' as const, status: reqStatus };
      }

      const extRes = await enqueueProjectReviewsInExtension(projectId, items);
      if (!extRes.ok || !extRes.status) {
        const reqStatus = buildExtensionRequiredStatus(
          extRes.reason
            ? `Gagal mengirim antrean panen ke ekstensi (${extRes.reason}). Reload ekstensi di chrome://extensions lalu buka Dashboard lewat tombol "Buka Dashboard" dari ekstensi.`
            : undefined
        );
        setReviewQueueStatus(reqStatus);
        return { ok: false, mode: 'extension-required' as const, status: reqStatus };
      }

      const nextStatus: ExtensionReviewQueueStatus = { ...extRes.status, mode: 'extension' };
      setReviewQueueStatus(nextStatus);
      if (nextStatus.status === 'running') {
        let lastProcessed = nextStatus.processed;
        reviewQueuePollRef.current = setInterval(() => {
          void fetchReviewQueueStatusFromExtension().then((poll) => {
            if (!poll.ok || !poll.status) return;
            const cur: ExtensionReviewQueueStatus = { ...poll.status, mode: 'extension' };
            setReviewQueueStatus(cur);
            if (cur.processed > lastProcessed) {
              lastProcessed = cur.processed;
              void syncFromExtension();
            }
            if (cur.status !== 'running') {
              stopReviewQueuePolling();
              void syncFromExtension();
            }
          });
        }, 1600);
      } else {
        await syncFromExtension();
      }
      return { ok: true, mode: 'extension' as const, status: nextStatus };
    },
    [extensionStatus.connected, reviewQueueStatus, stopReviewQueuePolling, syncFromExtension]
  );

  const cancelProjectReviewHarvest = useCallback(async () => {
    stopReviewQueuePolling();
    const res = await cancelReviewQueueInExtension();
    if (res.ok && res.status) {
      setReviewQueueStatus({ ...res.status, mode: 'extension' });
    } else {
      setReviewQueueStatus((prev) =>
        prev ? { ...prev, status: 'cancelled', currentItem: null, updatedAt: new Date().toISOString() } : null
      );
    }
  }, [stopReviewQueuePolling]);

  const harvestSingleProductReviews = useCallback(
    async (projectId: string, product: WebSellerProjectProduct) => {
      if (!extensionStatus.connected) {
        const reqStatus: ExtensionReviewQueueStatus = {
          status: 'extension_required',
          projectId,
          total: 1,
          processed: 0,
          succeeded: 0,
          skippedCache: 0,
          failed: 0,
          currentItem: null,
          blockedCode: 'EXTENSION_NOT_CONNECTED',
          blockedReason:
            'Ekstensi Chrome belum terhubung. Reload ekstensi di chrome://extensions lalu klik "Buka Dashboard" dari ekstensi untuk memanen ulasan tab PDP nyata.',
          pendingDirectItems: [
            {
              id: product.id,
              url: product.url,
              title: product.title,
              marketplace: product.marketplace
            }
          ],
          startedAt: null,
          updatedAt: new Date().toISOString(),
          mode: 'extension-required'
        };
        setReviewQueueStatus(reqStatus);
        return { ok: false, reviewsCount: 0, source: 'extension-required' as const };
      }

      const enq = await enqueueProjectReviewsInExtension(projectId, [
        {
          id: product.id,
          url: product.url,
          title: product.title,
          marketplace: product.marketplace,
          imageUrl: product.imageUrl || null
        }
      ]);
      if (!enq.ok) {
        return { ok: false, reviewsCount: 0, source: 'extension-required' as const };
      }
      if (enq.status) setReviewQueueStatus({ ...enq.status, mode: 'extension' });
      for (let i = 0; i < 14; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const poll = await fetchReviewQueueStatusFromExtension();
        if (poll.ok && poll.status) {
          setReviewQueueStatus({ ...poll.status, mode: 'extension' });
          if (poll.status.status !== 'running') {
            await syncFromExtension();
            return {
              ok: poll.status.succeeded > 0,
              reviewsCount: poll.status.succeeded,
              source: poll.status.succeeded > 0 ? ('extension' as const) : ('none' as const)
            };
          }
        }
      }
      await syncFromExtension();
      return { ok: false, reviewsCount: 0, source: 'none' as const };
    },
    [extensionStatus.connected, syncFromExtension]
  );

  const openProductMarketplaceToHarvest = useCallback(
    async (
      projectId: string,
      product: Pick<WebSellerProjectProduct, 'id' | 'url' | 'title' | 'marketplace'>
    ) => {
      const res = await openMarketplaceToHarvestReviews({
        projectId,
        productId: product.id,
        url: product.url,
        title: product.title,
        marketplace: product.marketplace,
        dashboardOrigin: typeof window !== 'undefined' ? window.location.origin : ''
      });
      return { ok: res.ok, via: res.via, url: res.url };
    },
    []
  );

  // Auto-refresh otomatis saat pengguna selesai memanen di tab marketplace lalu kembali ke dashboard
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const handleReturnToDashboard = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 3000) return;
      lastFocusRefreshRef.current = now;
      void syncFromExtension();
      const uid = authUserRef.current?.id;
      if (uid) {
        void runCloudPullAndMerge(uid);
      }
    };
    window.addEventListener('focus', handleReturnToDashboard);
    document.addEventListener('visibilitychange', handleReturnToDashboard);
    return () => {
      window.removeEventListener('focus', handleReturnToDashboard);
      document.removeEventListener('visibilitychange', handleReturnToDashboard);
    };
  }, [syncFromExtension, runCloudPullAndMerge]);

  // Supabase Realtime DB (postgres_changes) untuk sinkronisasi instan lintas Ekstensi <-> Web App
  useEffect(() => {
    const uid = authUser?.id;
    if (!uid) {
      setRealtimeConnected(false);
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase || typeof supabase.channel !== 'function') {
      setRealtimeConnected(false);
      return;
    }

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;

    const scheduleRealtimePull = () => {
      if (unmounted) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (unmounted || authUserRef.current?.id !== uid) return;
        void runCloudPullAndMerge(uid, { realtimePull: true });
      }, 350);
    };

    const realtimeTables = [
      'keyword_sessions',
      'seller_projects',
      'shop_research_snapshots',
      'market_history_snapshots',
      'pdp_audit_snapshots',
      'review_intelligence'
    ] as const;

    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase.channel(`workspace-realtime-${uid}`);
      for (const table of realtimeTables) {
        channel = channel.on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table,
            filter: `user_id=eq.${uid}`
          },
          scheduleRealtimePull
        );
      }

      channel.subscribe((status) => {
        if (unmounted) return;
        if (status === 'SUBSCRIBED') {
          setRealtimeConnected(true);
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeConnected(false);
        }
      });
    } catch {
      setRealtimeConnected(false);
    }

    return () => {
      unmounted = true;
      setRealtimeConnected(false);
      if (debounceTimer) clearTimeout(debounceTimer);
      if (channel && typeof supabase.removeChannel === 'function') {
        try {
          void supabase.removeChannel(channel);
        } catch {
          // Abaikan error pemutusan WebSocket saat unmount/logout
        }
      }
    };
  }, [authUser?.id, runCloudPullAndMerge]);

  const value: WorkspaceContextValue = {
    authUser,
    cloudSyncStatus,
    realtimeConnected,
    signOutCloud,
    sessions,
    activeSessionId: activeSession?.id || '',
    activeSession,
    setActiveSessionId,
    updateSessionLocally,
    deleteSession,
    projects,
    activeProjectId: activeProject?.id || '',
    activeProject,
    setActiveProjectId,
    createProject,
    renameProject,
    deleteProject,
    addProductToProject,
    updateProductInProject,
    removeProductFromProject,
    shops,
    activeShopId: activeShop?.id || '',
    activeShop,
    setActiveShopId,
    updateShopComplaints,
    deleteShop,
    keywordHistory,
    shopHistory,
    reviewIntelligenceMap,
    saveReviewIntelligence,
    mirrorImageToStorage,
    captureKeywordSnapshot,
    captureShopSnapshot,
    pdpAudit,
    extensionStatus,
    isSyncing,
    lastSyncedAt,
    syncFromExtension,
    refreshExtensionData: syncFromExtension,
    copilotOpen,
    setCopilotOpen,
    openCopilotWithPrompt,
    pendingPrompt,
    consumePendingPrompt,
    activePageContext,
    setActivePageContext,
    roasTarget,
    openRoasModal,
    closeRoasModal,
    projectPickerTarget,
    openProjectPickerModal,
    closeProjectPickerModal,
    subscription,
    subscriptionPlan: subscription.plan,
    subscriptionStatus: subscription.status,
    recentPaymentTransactions,
    refreshSubscription,
    applyVerifiedSandboxSubscription,
    recordLocalPaymentTransaction,
    upgradeModalOpen,
    upgradeReason,
    openUpgradeModal,
    closeUpgradeModal,
    reviewQueueStatus,
    startProjectReviewHarvest,
    cancelProjectReviewHarvest,
    harvestSingleProductReviews,
    openProductMarketplaceToHarvest
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace harus dipanggil di dalam WorkspaceProvider');
  }
  return ctx;
}
