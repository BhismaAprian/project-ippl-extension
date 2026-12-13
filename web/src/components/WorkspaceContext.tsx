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
  clearExtensionAuthSession,
  fetchAllKeywordSessions,
  fetchKeywordHistoryFromExtension,
  fetchLatestPdpAudit,
  fetchReviewIntelligenceFromExtension,
  fetchSellerProjectsFromExtension,
  fetchShopHistoryFromExtension,
  fetchShopResearchFromExtension,
  pingExtension,
  pushKeywordHistoryToExtension,
  pushShopHistoryToExtension,
  resolveExtensionId,
  syncSellerProjectsToExtension,
  syncSessionToExtension,
  type KeywordHistorySnapshot,
  type ShopHistorySnapshot,
  type WebKeywordSession,
  type WebPdpAuditSnapshot,
  type WebSellerProject,
  type WebSellerProjectProduct,
  type WebShopResearchSnapshot
} from '@/lib/extension-bridge';
import {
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
  saveShopHistoryLocal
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
  type SubscriptionSummary
} from '@/lib/subscription';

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
  refreshSubscription: () => Promise<void>;
  upgradeModalOpen: boolean;
  upgradeReason: string | null;
  openUpgradeModal: (reason?: string) => void;
  closeUpgradeModal: () => void;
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
  const [subscription, setSubscription] = useState<SubscriptionSummary>(DEFAULT_FREE_SUBSCRIPTION);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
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

  const runCloudPullAndMerge = useCallback(async (uid: string) => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase || !uid) return;
    setCloudSyncStatus('syncing');
    const localState = {
      sessions: loadLocalKeywordSessions(),
      projects: loadLocalSellerProjects(),
      shops: loadLocalShopSnapshots(),
      keywordHistory: loadKeywordHistoryLocal(),
      shopHistory: loadShopHistoryLocal(),
      reviewIntelligence: loadLocalReviewIntelligence()
    };
    const res = await pullAndMergeCloudWorkspace(supabase, uid, localState);
    if (!res.ok) {
      // Guardrail #2: meskipun offline saat login Google, bersihkan data contoh agar hanya data riil yang tampil
      setSessions((prev) => prev.filter((s) => !isSampleKeywordSession(s)));
      setProjects((prev) => prev.filter((p) => !isSampleSellerProject(p)));
      setShops((prev) => prev.filter((sh) => !isSampleShopSnapshot(sh)));
      setCloudSyncStatus('offline');
      return;
    }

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
    }

    setLastSyncedAt(new Date().toISOString());
    setCloudSyncStatus('synced');
  }, []);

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

      if (session.access_token) {
        void syncSessionToExtension({
          accessToken: session.access_token,
          refreshToken: session.refresh_token || undefined,
          expiresAt: session.expires_at ?? null,
          userEmail: nextUser.email,
          userId: nextUser.id,
          fullName: nextUser.fullName || undefined,
          avatarUrl: nextUser.avatarUrl || undefined,
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        });
      }

      if (syncedUserIdRef.current !== nextUser.id) {
        syncedUserIdRef.current = nextUser.id;
        await runCloudPullAndMerge(nextUser.id);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      void handleSession(data?.session || null);
    });

    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        syncedUserIdRef.current = null;
        setAuthUser(null);
        setCloudSyncStatus('guest');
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
  }, [runCloudPullAndMerge]);

  const signOutCloud = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    syncedUserIdRef.current = null;
    setAuthUser(null);
    setCloudSyncStatus('guest');
    await clearExtensionAuthSession().catch(() => {});

    // Pulihkan tampilan contoh Mode Tamu saat kembali menjadi tamu jika lokal masih kosong
    const guestSessions = loadLocalKeywordSessions();
    const guestProjects = loadLocalSellerProjects();
    const guestShops = loadLocalShopSnapshots();
    setSessions(guestSessions);
    setProjects(guestProjects);
    setShops(guestShops);
    setKeywordHistory(loadKeywordHistoryLocal());
    setShopHistory(loadShopHistoryLocal());
    if (guestSessions[0]) setActiveSessionId(guestSessions[0].id);
    if (guestProjects[0]) setActiveProjectId(guestProjects[0].id);
    if (guestShops[0]) setActiveShopId(guestShops[0].id);
  }, []);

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
          if (!isSampleKeywordSession(extSess)) {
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
          if (!isSampleSellerProject(extProj)) {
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
          if (!isSampleShopSnapshot(extShop)) {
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
  }, [scheduleCloudUpsert]);

  useEffect(() => {
    void syncFromExtension();
  }, [syncFromExtension]);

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
      const cleanUrl = raw.url.split('?')[0];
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
          const filtered = p.products.filter((item) => item.url !== cleanUrl);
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

  const refreshSubscription = useCallback(async () => {
    try {
      const resp = await fetch('/api/payments/subscription', { cache: 'no-store' });
      if (!resp.ok) {
        setSubscription(DEFAULT_FREE_SUBSCRIPTION);
        return;
      }
      const json = (await resp.json()) as { ok?: boolean; subscription?: SubscriptionSummary };
      if (json.ok && json.subscription) {
        setSubscription(json.subscription);
      } else {
        setSubscription(DEFAULT_FREE_SUBSCRIPTION);
      }
    } catch {
      setSubscription(DEFAULT_FREE_SUBSCRIPTION);
    }
  }, []);

  useEffect(() => {
    if (!authUser) {
      setSubscription(DEFAULT_FREE_SUBSCRIPTION);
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

  const value: WorkspaceContextValue = {
    authUser,
    cloudSyncStatus,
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
    refreshSubscription,
    upgradeModalOpen,
    upgradeReason,
    openUpgradeModal,
    closeUpgradeModal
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
