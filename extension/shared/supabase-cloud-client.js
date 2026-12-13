/**
 * extension/shared/supabase-cloud-client.js
 *
 * Klien Supabase PostgREST & Auth native berbasis UMD-Lite IIFE (tanpa dependensi NPM)
 * untuk Chrome Extension MV3 (Service Worker & Side Panel).
 * - Hanya menyimpan URL & public publishable/anon key (NFR-11).
 * - Mendukung Auto Token Refresh, PostgREST 7 domain, antrean retry offline (si_cloud_sync_queue_v1),
 *   dan Initial Sync data lokal nyata ke cloud saat login diterima (ADR-29).
 */

(function (root) {
    'use strict';

    const DEFAULT_SUPABASE_URL = 'https://mbrxjixaoamaseaabzxg.supabase.co';
    const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_OTrMo4w-80nAvlRE8VLV2w_R3QukVRZ';
    const AUTH_SESSION_KEY = 'si_supabase_auth_session_v1';
    const LEGACY_SESSION_KEY = 'supabaseSession';
    const SYNC_QUEUE_KEY = 'si_cloud_sync_queue_v1';
    const REVIEW_INTEL_STORAGE_KEY = 'si_review_intelligence_v1';
    const CACHE_OWNER_KEY = 'si_workspace_owner_user_id_v1';
    const WORKSPACE_CACHE_KEYS = [
        'si_seller_keyword_research_v1',
        'si_keyword_research_v1',
        'si_seller_projects_v1',
        'si_shop_research_v1',
        'si_keyword_history_v1',
        'si_shop_history_v1',
        'si_latest_pdp_audit_v1',
        REVIEW_INTEL_STORAGE_KEY,
        SYNC_QUEUE_KEY
    ];
    const MAX_QUEUE_ITEMS = 100;
    const TOKEN_REFRESH_MARGIN_MS = 60 * 1000;

    function resolveStorage(deps = {}) {
        if (deps.storage) return deps.storage;
        if (typeof chrome !== 'undefined' && chrome.storage?.local) return chrome.storage.local;
        return null;
    }

    function resolveFetch(deps = {}) {
        if (typeof deps.fetchFn === 'function') return deps.fetchFn;
        if (typeof fetch === 'function') return fetch;
        return null;
    }

    function sanitizeBaseUrl(rawUrl) {
        const clean = String(rawUrl || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, '');
        return clean || DEFAULT_SUPABASE_URL;
    }

    function canonicalizeUrlSimple(rawUrl) {
        const str = String(rawUrl || '').trim();
        if (!str) return '';
        try {
            const u = new URL(str);
            return (u.origin + u.pathname).replace(/\/+$/, '');
        } catch (_) {
            return str.split('?')[0].replace(/\/+$/, '');
        }
    }

    function isSampleRecord(obj) {
        if (!obj || typeof obj !== 'object') return true;
        if (obj.source === 'sample') return true;
        if (obj.snapshotId && /^(kw|sh)_sample_/i.test(String(obj.snapshotId))) return true;
        return false;
    }

    function normalizeExpiresAtMs(expiresAt) {
        if (expiresAt === null || expiresAt === undefined || expiresAt === '') return null;
        const n = Number(expiresAt);
        if (!Number.isFinite(n) || n <= 0) return null;
        return n < 1e12 ? n * 1000 : n;
    }

    function isTokenExpiring(session, nowMs = Date.now()) {
        if (!session || !session.accessToken) return true;
        if (session.accessToken === 'dev-local-bypass-token') return false;
        const expMs = normalizeExpiresAtMs(session.expiresAt);
        if (!expMs) return false;
        return expMs - nowMs <= TOKEN_REFRESH_MARGIN_MS;
    }

    function normalizeSessionPayload(raw = {}, prev = null) {
        if (!raw || !raw.accessToken) return null;
        const base = prev && typeof prev === 'object' ? prev : {};
        return {
            accessToken: String(raw.accessToken),
            refreshToken: raw.refreshToken ? String(raw.refreshToken) : (base.refreshToken || ''),
            expiresAt: normalizeExpiresAtMs(raw.expiresAt ?? base.expiresAt),
            userId: String(raw.userId || raw.user?.id || base.userId || ''),
            userEmail: String(raw.userEmail || raw.user?.email || base.userEmail || ''),
            fullName: raw.fullName ?? raw.user?.fullName ?? base.fullName ?? null,
            avatarUrl: raw.avatarUrl ?? raw.user?.avatarUrl ?? base.avatarUrl ?? null,
            supabaseUrl: sanitizeBaseUrl(raw.supabaseUrl || base.supabaseUrl),
            supabaseAnonKey: String(raw.supabaseAnonKey || base.supabaseAnonKey || DEFAULT_SUPABASE_ANON_KEY),
            updatedAt: new Date().toISOString()
        };
    }

    async function getAuthSession(deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return null;
        try {
            const data = await storage.get([AUTH_SESSION_KEY, LEGACY_SESSION_KEY]);
            const raw = data?.[AUTH_SESSION_KEY] || data?.[LEGACY_SESSION_KEY] || null;
            if (!raw || !raw.accessToken) return null;
            return normalizeSessionPayload(raw);
        } catch (_) {
            return null;
        }
    }

    async function getCacheOwnerUserId(deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return null;
        try {
            const data = await storage.get([CACHE_OWNER_KEY, AUTH_SESSION_KEY, LEGACY_SESSION_KEY]);
            const explicitOwner = data?.[CACHE_OWNER_KEY];
            if (typeof explicitOwner === 'string' && explicitOwner.trim()) {
                return explicitOwner.trim();
            }
            const sess = data?.[AUTH_SESSION_KEY] || data?.[LEGACY_SESSION_KEY];
            const sessUid = sess?.userId || sess?.user?.id || '';
            return sessUid ? String(sessUid).trim() : null;
        } catch (_) {
            return null;
        }
    }

    async function clearWorkspaceLocalCache(deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return false;
        try {
            await storage.remove([...WORKSPACE_CACHE_KEYS, CACHE_OWNER_KEY]);
            return true;
        } catch (_) {
            return false;
        }
    }

    async function hasLegacyCloudCachedData(storage) {
        try {
            const raw = await storage.get([
                'si_seller_keyword_research_v1',
                'si_seller_projects_v1',
                'si_shop_research_v1',
                'si_latest_pdp_audit_v1',
                REVIEW_INTEL_STORAGE_KEY
            ]);
            const kwVals = Object.values(raw?.si_seller_keyword_research_v1 || {});
            if (kwVals.some((s) => s && s.source === 'cloud')) return true;
            const projArr = Array.isArray(raw?.si_seller_projects_v1?.projects)
                ? raw.si_seller_projects_v1.projects
                : [];
            if (projArr.some((p) => p && p.source === 'cloud')) return true;
            const shopVals = Object.values(raw?.si_shop_research_v1 || {});
            if (shopVals.some((sh) => sh && sh.source === 'cloud')) return true;
            if (raw?.si_latest_pdp_audit_v1?.source === 'cloud') return true;
            const revVals = Object.values(raw?.[REVIEW_INTEL_STORAGE_KEY] || {});
            if (revVals.some((r) => r && r.source === 'cloud')) return true;
            return false;
        } catch (_) {
            return false;
        }
    }

    async function saveAuthSession(rawSession, deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage || !rawSession || !rawSession.accessToken) return null;
        const prev = await getAuthSession(deps);
        const prevOwner = (await getCacheOwnerUserId(deps)) || prev?.userId || '';
        const incomingUserId = String(rawSession.userId || rawSession.user?.id || '').trim();
        const isSwitchingUser = Boolean(prevOwner && incomingUserId && prevOwner !== incomingUserId);
        // Jangan pernah mewarisi field sesi pengguna sebelumnya saat berganti akun
        const normalized = normalizeSessionPayload(rawSession, isSwitchingUser ? null : prev);
        if (!normalized) return null;

        let accountSwitched = isSwitchingUser;
        if (!accountSwitched && !prevOwner && normalized.userId) {
            // Cache cloud warisan tanpa owner tag harus dianggap berasal dari akun sebelumnya
            accountSwitched = await hasLegacyCloudCachedData(storage);
        }

        try {
            if (accountSwitched) {
                await clearWorkspaceLocalCache(deps);
            }
            const nextPayload = {
                [AUTH_SESSION_KEY]: normalized,
                [LEGACY_SESSION_KEY]: normalized
            };
            if (normalized.userId) {
                nextPayload[CACHE_OWNER_KEY] = normalized.userId;
            }
            await storage.set(nextPayload);
            return { ...normalized, accountSwitched };
        } catch (_) {
            return null;
        }
    }

    async function clearAuthSession(deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return false;
        try {
            await storage.remove([AUTH_SESSION_KEY, LEGACY_SESSION_KEY]);
            await clearWorkspaceLocalCache(deps);
            return true;
        } catch (_) {
            return false;
        }
    }

    async function refreshAccessToken(session, deps = {}) {
        const fetchFn = resolveFetch(deps);
        if (!fetchFn || !session?.refreshToken) return null;
        const baseUrl = sanitizeBaseUrl(session.supabaseUrl);
        const anonKey = String(session.supabaseAnonKey || DEFAULT_SUPABASE_ANON_KEY);
        try {
            const resp = await fetchFn(`${baseUrl}/auth/v1/token?grant_type=refresh_token`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    apikey: anonKey
                },
                body: JSON.stringify({ refresh_token: session.refreshToken })
            });
            if (!resp.ok) return null;
            const json = await resp.json();
            if (!json?.access_token) return null;
            const nextExpires = json.expires_at
                ? normalizeExpiresAtMs(json.expires_at)
                : (json.expires_in ? Date.now() + Number(json.expires_in) * 1000 : session.expiresAt);
            const updated = await saveAuthSession(
                {
                    ...session,
                    accessToken: json.access_token,
                    refreshToken: json.refresh_token || session.refreshToken,
                    expiresAt: nextExpires,
                    userId: json.user?.id || session.userId,
                    userEmail: json.user?.email || session.userEmail
                },
                deps
            );
            return updated || {
                ...session,
                accessToken: json.access_token,
                refreshToken: json.refresh_token || session.refreshToken,
                expiresAt: nextExpires
            };
        } catch (_) {
            return null;
        }
    }

    async function ensureValidSession(deps = {}) {
        const session = deps.session ? normalizeSessionPayload(deps.session) : await getAuthSession(deps);
        if (!session || !session.accessToken) return null;
        if (session.accessToken === 'dev-local-bypass-token') return null;
        if (!session.userId) return null;
        if (isTokenExpiring(session, deps.nowMs || Date.now())) {
            if (session.refreshToken) {
                const refreshed = await refreshAccessToken(session, deps);
                if (refreshed && refreshed.accessToken) return refreshed;
            }
            return null;
        }
        return session;
    }

    async function restRequest(method, pathWithQuery, options = {}, deps = {}) {
        const fetchFn = resolveFetch(deps);
        if (!fetchFn) {
            return { ok: false, status: 0, data: null, error: 'FETCH_UNAVAILABLE' };
        }
        let session = options.session || (await ensureValidSession(deps));
        if (!session || !session.accessToken || !session.userId) {
            return { ok: false, status: 401, data: null, error: 'AUTH_REQUIRED' };
        }

        const baseUrl = sanitizeBaseUrl(session.supabaseUrl);
        const anonKey = String(session.supabaseAnonKey || DEFAULT_SUPABASE_ANON_KEY);
        const headers = {
            apikey: anonKey,
            Authorization: `Bearer ${session.accessToken}`,
            'Content-Type': 'application/json'
        };
        if (options.prefer) {
            headers.Prefer = options.prefer;
        }

        try {
            const resp = await fetchFn(`${baseUrl}/rest/v1/${pathWithQuery}`, {
                method,
                headers,
                body: options.body !== undefined ? JSON.stringify(options.body) : undefined
            });

            if (resp.status === 401 && !options._retried && session.refreshToken) {
                const refreshed = await refreshAccessToken(session, deps);
                if (refreshed && refreshed.accessToken) {
                    return restRequest(
                        method,
                        pathWithQuery,
                        { ...options, session: refreshed, _retried: true },
                        deps
                    );
                }
            }

            const text = await resp.text();
            let parsed = null;
            if (text) {
                try { parsed = JSON.parse(text); } catch (_) { parsed = text; }
            }
            if (!resp.ok) {
                return {
                    ok: false,
                    status: resp.status,
                    data: parsed,
                    error: (parsed && (parsed.message || parsed.error)) || `HTTP_${resp.status}`
                };
            }
            return { ok: true, status: resp.status, data: parsed, error: null };
        } catch (err) {
            return {
                ok: false,
                status: 0,
                data: null,
                error: err?.message || 'NETWORK_ERROR'
            };
        }
    }

    async function enqueueSyncOp(op, deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage || !op || !op.opType || !op.opKey) return false;
        try {
            const data = await storage.get([SYNC_QUEUE_KEY]);
            const queue = Array.isArray(data?.[SYNC_QUEUE_KEY]) ? [...data[SYNC_QUEUE_KEY]] : [];
            const filtered = queue.filter((item) => item && item.opKey !== op.opKey);
            filtered.push({
                opKey: String(op.opKey),
                opType: String(op.opType),
                payload: op.payload || {},
                attempts: Number(op.attempts) || 0,
                createdAt: op.createdAt || new Date().toISOString()
            });
            const trimmed = filtered.slice(-MAX_QUEUE_ITEMS);
            await storage.set({ [SYNC_QUEUE_KEY]: trimmed });
            return true;
        } catch (_) {
            return false;
        }
    }

    function toKeywordSessionRow(userId, sessionObj) {
        return {
            user_id: userId,
            session_key: String(sessionObj.id),
            keyword: String(sessionObj.keyword || ''),
            marketplace: String(sessionObj.marketplace || 'shopee').toLowerCase(),
            source_url: sessionObj.url || null,
            opportunity_score: Math.round(Number(sessionObj.opportunityScore?.score) || 0),
            summary_json: {
                categoryLabel: sessionObj.opportunityScore?.categoryLabel || ''
            },
            items_json: Array.isArray(sessionObj.items) ? sessionObj.items.slice(0, 400) : [],
            excluded_ids: Array.isArray(sessionObj.excludedIds) ? sessionObj.excludedIds : [],
            ai_strategy_json: sessionObj.geminiInsight || null,
            updated_at: sessionObj.updatedAt || new Date().toISOString()
        };
    }

    function toSellerProjectRow(userId, proj) {
        return {
            user_id: userId,
            project_id: String(proj.id),
            name: String(proj.name || 'Riset Utama'),
            products_json: Array.isArray(proj.products) ? proj.products.slice(0, 250) : [],
            updated_at: proj.updatedAt || new Date().toISOString()
        };
    }

    function toShopSnapshotRow(userId, shop) {
        return {
            user_id: userId,
            shop_id: String(shop.id),
            shop_slug: String(shop.shopSlug || ''),
            shop_name: String(shop.shopName || ''),
            marketplace: String(shop.marketplace || 'shopee').toLowerCase(),
            reported_total_products: shop.reportedTotalProducts ?? null,
            out_of_stock_count: Number(shop.outOfStockCount) || 0,
            pareto_top3_pct: typeof shop.paretoTop3Pct === 'number' ? shop.paretoTop3Pct : null,
            health_score: typeof shop.healthScore === 'number' ? Math.round(shop.healthScore) : null,
            health_status: shop.healthStatus || shop.paretoFlag || null,
            summary_json: {
                shopUrl: shop.shopUrl || '',
                location: shop.location ?? null,
                badge: shop.badge ?? null,
                rating: shop.rating ?? null,
                reportedTotalReviews: shop.reportedTotalReviews ?? null,
                followerCount: shop.followerCount ?? null,
                reportedTotalSold: shop.reportedTotalSold ?? null,
                numericShopId: shop.numericShopId ?? null,
                reviewTabUrl: shop.reviewTabUrl ?? null,
                totalActiveProducts: Number(shop.totalActiveProducts) || 0,
                catalogComplete: Boolean(shop.catalogComplete),
                lastHarvestedPage: shop.lastHarvestedPage ?? 1,
                includeOutOfStock: Boolean(shop.includeOutOfStock),
                estMonthlySold: Number(shop.estMonthlySold) || 0,
                estMonthlyRevenueIdr: Number(shop.estMonthlyRevenueIdr) || 0,
                priceDistribution: Array.isArray(shop.priceDistribution) ? shop.priceDistribution : [],
                categoryDistribution: Array.isArray(shop.categoryDistribution) ? shop.categoryDistribution : [],
                lowStarComplaints: Array.isArray(shop.lowStarComplaints) ? shop.lowStarComplaints : []
            },
            top_products_json: Array.isArray(shop.topProducts) ? shop.topProducts.slice(0, 250) : [],
            updated_at: shop.updatedAt || new Date().toISOString()
        };
    }

    function toHistorySnapshotRow(userId, kind, entityKey, snap) {
        const isKw = kind === 'keyword';
        return {
            user_id: userId,
            history_kind: isKw ? 'keyword' : 'shop',
            entity_key: String(entityKey),
            snapshot_id: String(snap.snapshotId),
            marketplace: String(snap.marketplace || 'shopee').toLowerCase(),
            captured_at: snap.capturedAt || new Date().toISOString(),
            summary_json: isKw
                ? {
                    keyword: snap.keyword || '',
                    totalProducts: Number(snap.totalProducts) || 0,
                    medianPrice: Number(snap.medianPrice) || 0,
                    avgPrice: Number(snap.avgPrice) || 0,
                    estMonthlySold: Number(snap.estMonthlySold) || 0,
                    estMonthlyRevenueIdr: Number(snap.estMonthlyRevenueIdr) || 0,
                    officialSharePct: Number(snap.officialSharePct) || 0
                }
                : {
                    shopSlug: snap.shopSlug || '',
                    shopName: snap.shopName || '',
                    totalActiveProducts: Number(snap.totalActiveProducts) || 0,
                    estMonthlySold: Number(snap.estMonthlySold) || 0,
                    estMonthlyRevenueIdr: Number(snap.estMonthlyRevenueIdr) || 0,
                    avgPrice: Number(snap.avgPrice) || 0
                },
            top_items_json: Array.isArray(snap.topItems) ? snap.topItems.slice(0, 30) : []
        };
    }

    function toPdpAuditRow(userId, audit) {
        const prod = audit.product || {};
        const canonicalUrl = canonicalizeUrlSimple(prod.url || audit.url || '');
        const verdict = audit.deal?.classification || audit.deal?.verdict || null;
        const normalizedVerdict = ['BUY', 'CHECK', 'WAIT'].includes(String(verdict || '').toUpperCase())
            ? String(verdict).toUpperCase()
            : null;
        return {
            user_id: userId,
            canonical_url: canonicalUrl,
            marketplace: String(audit.marketplace || prod.source || 'shopee').toLowerCase(),
            product_title: String(prod.title || 'Produk Marketplace').slice(0, 220),
            price: Math.max(0, Math.round(Number(prod.price) || 0)),
            original_price: Number(prod.originalPrice) > 0 ? Math.round(Number(prod.originalPrice)) : null,
            stored_image_url: prod.storedImageUrl || prod.imageUrl || null,
            deal_verdict: normalizedVerdict,
            deal_score: typeof audit.deal?.score === 'number' ? Math.max(0, Math.min(100, Math.round(audit.deal.score))) : null,
            product_json: prod,
            deal_json: audit.deal || null,
            review_summary_json: audit.reviewSummary || null,
            warranty_json: audit.warranty || null,
            alternatives_json: Array.isArray(audit.alternatives) ? audit.alternatives.slice(0, 8) : [],
            updated_at: audit.updatedAt || new Date().toISOString()
        };
    }

    function computeRatingDistSimple(reviews) {
        const dist = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
        for (const r of Array.isArray(reviews) ? reviews : []) {
            const num = Math.round(Number(r?.rating ?? r?.starRating ?? 5) || 5);
            const key = String(Math.max(1, Math.min(5, num)));
            dist[key] = (dist[key] || 0) + 1;
        }
        return dist;
    }

    function toReviewIntelligenceRow(userId, rec) {
        const reviews = Array.isArray(rec?.reviews)
            ? rec.reviews
                .map((r) => ({
                    author: r?.author || null,
                    rating: Math.max(1, Math.min(5, Math.round(Number(r?.rating ?? r?.starRating ?? 5) || 5))),
                    variant: r?.variant || null,
                    comment: String(r?.comment || r?.text || r?.issue || '').trim().slice(0, 500),
                    createdAt: r?.createdAt || null,
                    source: r?.source || 'extension',
                    sourceUrl: r?.sourceUrl || null
                }))
                .filter((r) => r.comment.length >= 3)
                .slice(0, 60)
            : [];
        const dist = reviews.length > 0
            ? computeRatingDistSimple(reviews)
            : (rec?.ratingDistribution || { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 });
        return {
            user_id: userId,
            entity_type: rec?.entityType === 'shop' ? 'shop' : 'product',
            entity_key: String(rec?.entityKey || '').slice(0, 180),
            entity_title: String(rec?.entityTitle || 'Produk Marketplace').slice(0, 200),
            marketplace: String(rec?.marketplace || 'shopee').toLowerCase(),
            source_url: rec?.sourceUrl || null,
            stored_image_url: rec?.storedImageUrl || null,
            reviews_json: reviews,
            rating_distribution_json: dist,
            total_reviews_captured: Math.max(reviews.length, Number(rec?.totalReviewsCaptured) || 0),
            ai_summary_json: rec?.aiSummary || {},
            evidence_sources_json: Array.isArray(rec?.evidenceSources) ? rec.evidenceSources.slice(0, 12) : [],
            updated_at: rec?.updatedAt || new Date().toISOString()
        };
    }

    async function upsertReviewIntelligence(record, deps = {}) {
        if (!record || !record.entityKey) return { ok: false, skipped: true };
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true };
        const row = toReviewIntelligenceRow(session.userId, record);
        const res = await restRequest(
            'POST',
            'review_intelligence?on_conflict=user_id,entity_type,entity_key',
            { body: [row], prefer: 'resolution=merge-duplicates,return=representation', session },
            deps
        );
        if (!res.ok && res.status !== 401 && deps.queueOnFail !== false) {
            await enqueueSyncOp(
                { opType: 'review_intelligence', opKey: `rev:${record.entityKey}`, payload: record },
                deps
            );
        }
        return res;
    }

    async function pullReviewIntelligence(deps = {}) {
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true, records: {} };
        const res = await restRequest(
            'GET',
            `review_intelligence?user_id=eq.${encodeURIComponent(session.userId)}&order=updated_at.desc&limit=50`,
            { session },
            deps
        );
        if (!res.ok) return { ok: false, records: {}, error: res.error };
        const records = {};
        for (const row of Array.isArray(res.data) ? res.data : []) {
            if (!row?.entity_key) continue;
            records[row.entity_key] = {
                id: row.id,
                entityType: row.entity_type === 'shop' ? 'shop' : 'product',
                entityKey: row.entity_key,
                entityTitle: row.entity_title,
                marketplace: row.marketplace,
                sourceUrl: row.source_url || null,
                storedImageUrl: row.stored_image_url || null,
                reviews: Array.isArray(row.reviews_json) ? row.reviews_json : [],
                ratingDistribution: row.rating_distribution_json || { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
                totalReviewsCaptured: Number(row.total_reviews_captured) || 0,
                aiSummary: row.ai_summary_json || undefined,
                evidenceSources: Array.isArray(row.evidence_sources_json) ? row.evidence_sources_json : [],
                updatedAt: row.updated_at,
                source: 'cloud'
            };
        }
        return { ok: true, records };
    }

    async function upsertKeywordSession(sessionObj, deps = {}) {
        if (!sessionObj || !sessionObj.id || isSampleRecord(sessionObj)) {
            return { ok: false, skipped: true };
        }
        const session = await ensureValidSession(deps);
        if (!session) {
            return { ok: false, needsAuth: true };
        }
        const row = toKeywordSessionRow(session.userId, sessionObj);
        const res = await restRequest(
            'POST',
            'keyword_sessions?on_conflict=user_id,session_key',
            { body: [row], prefer: 'resolution=merge-duplicates,return=representation', session },
            deps
        );
        if (!res.ok && res.status !== 401 && deps.queueOnFail !== false) {
            await enqueueSyncOp({ opType: 'keyword_session', opKey: `kw:${sessionObj.id}`, payload: sessionObj }, deps);
        }
        return res;
    }

    async function pullKeywordSessions(deps = {}) {
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true, sessions: [] };
        const res = await restRequest(
            'GET',
            `keyword_sessions?user_id=eq.${encodeURIComponent(session.userId)}&order=updated_at.desc&limit=40`,
            { session },
            deps
        );
        if (!res.ok || !Array.isArray(res.data)) return { ok: false, error: res.error, sessions: [] };
        const sessions = res.data.map((row) => ({
            id: row.session_key,
            keyword: row.keyword,
            marketplace: row.marketplace || 'shopee',
            url: row.source_url || '',
            updatedAt: row.updated_at,
            items: Array.isArray(row.items_json) ? row.items_json : [],
            excludedIds: Array.isArray(row.excluded_ids) ? row.excluded_ids : [],
            opportunityScore: row.opportunity_score
                ? { score: row.opportunity_score, categoryLabel: row.summary_json?.categoryLabel || '' }
                : null,
            geminiInsight: row.ai_strategy_json || null,
            source: 'cloud'
        }));
        return { ok: true, sessions };
    }

    async function upsertSellerProject(projectObj, deps = {}) {
        if (!projectObj || !projectObj.id || isSampleRecord(projectObj)) {
            return { ok: false, skipped: true };
        }
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true };
        const row = toSellerProjectRow(session.userId, projectObj);
        const res = await restRequest(
            'POST',
            'seller_projects?on_conflict=user_id,project_id',
            { body: [row], prefer: 'resolution=merge-duplicates,return=representation', session },
            deps
        );
        if (!res.ok && res.status !== 401 && deps.queueOnFail !== false) {
            await enqueueSyncOp({ opType: 'seller_project', opKey: `proj:${projectObj.id}`, payload: projectObj }, deps);
        }
        return res;
    }

    async function pullSellerProjects(deps = {}) {
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true, projects: [] };
        const res = await restRequest(
            'GET',
            `seller_projects?user_id=eq.${encodeURIComponent(session.userId)}&order=updated_at.desc&limit=30`,
            { session },
            deps
        );
        if (!res.ok || !Array.isArray(res.data)) return { ok: false, error: res.error, projects: [] };
        const projects = res.data.map((row) => ({
            id: row.project_id,
            name: row.name,
            createdAt: row.created_at || row.updated_at,
            updatedAt: row.updated_at,
            products: Array.isArray(row.products_json) ? row.products_json : [],
            source: 'cloud'
        }));
        return { ok: true, projects };
    }

    async function upsertShopSnapshot(shopObj, deps = {}) {
        if (!shopObj || !shopObj.id || isSampleRecord(shopObj)) {
            return { ok: false, skipped: true };
        }
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true };
        const row = toShopSnapshotRow(session.userId, shopObj);
        const res = await restRequest(
            'POST',
            'shop_research_snapshots?on_conflict=user_id,shop_id',
            { body: [row], prefer: 'resolution=merge-duplicates,return=representation', session },
            deps
        );
        if (!res.ok && res.status !== 401 && deps.queueOnFail !== false) {
            await enqueueSyncOp({ opType: 'shop_snapshot', opKey: `shop:${shopObj.id}`, payload: shopObj }, deps);
        }
        return res;
    }

    async function pullShopSnapshots(deps = {}) {
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true, shops: [] };
        const res = await restRequest(
            'GET',
            `shop_research_snapshots?user_id=eq.${encodeURIComponent(session.userId)}&order=updated_at.desc&limit=30`,
            { session },
            deps
        );
        if (!res.ok || !Array.isArray(res.data)) return { ok: false, error: res.error, shops: [] };
        const shops = res.data.map((row) => {
            const s = row.summary_json || {};
            return {
                id: row.shop_id,
                marketplace: row.marketplace || 'shopee',
                shopSlug: row.shop_slug,
                shopName: row.shop_name,
                shopUrl: s.shopUrl || '',
                location: s.location ?? null,
                badge: s.badge ?? null,
                rating: s.rating ?? null,
                reportedTotalReviews: typeof s.reportedTotalReviews === 'number' ? s.reportedTotalReviews : null,
                followerCount: typeof s.followerCount === 'number' ? s.followerCount : null,
                reportedTotalSold: typeof s.reportedTotalSold === 'number' ? s.reportedTotalSold : null,
                numericShopId: typeof s.numericShopId === 'string' ? s.numericShopId : null,
                reviewTabUrl: typeof s.reviewTabUrl === 'string' ? s.reviewTabUrl : null,
                totalActiveProducts: Number(s.totalActiveProducts) || 0,
                reportedTotalProducts: row.reported_total_products ?? null,
                catalogComplete: Boolean(s.catalogComplete),
                lastHarvestedPage: s.lastHarvestedPage ?? 1,
                outOfStockCount: Number(row.out_of_stock_count) || 0,
                includeOutOfStock: Boolean(s.includeOutOfStock),
                paretoTop3Pct: typeof row.pareto_top3_pct === 'number' ? Number(row.pareto_top3_pct) : undefined,
                healthScore: typeof row.health_score === 'number' ? row.health_score : undefined,
                healthStatus: row.health_status || undefined,
                estMonthlySold: Number(s.estMonthlySold) || 0,
                estMonthlyRevenueIdr: Number(s.estMonthlyRevenueIdr) || 0,
                priceDistribution: Array.isArray(s.priceDistribution) ? s.priceDistribution : [],
                categoryDistribution: Array.isArray(s.categoryDistribution) ? s.categoryDistribution : [],
                topProducts: Array.isArray(row.top_products_json) ? row.top_products_json : [],
                lowStarComplaints: Array.isArray(s.lowStarComplaints) ? s.lowStarComplaints : [],
                updatedAt: row.updated_at,
                source: 'cloud'
            };
        });
        return { ok: true, shops };
    }

    async function upsertHistorySnapshot(kind, entityKey, snapshot, deps = {}) {
        if (!snapshot || !snapshot.snapshotId || !entityKey || isSampleRecord(snapshot)) {
            return { ok: false, skipped: true };
        }
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true };
        const row = toHistorySnapshotRow(session.userId, kind, entityKey, snapshot);
        const res = await restRequest(
            'POST',
            'market_history_snapshots?on_conflict=user_id,history_kind,entity_key,snapshot_id',
            { body: [row], prefer: 'resolution=merge-duplicates,return=representation', session },
            deps
        );
        if (!res.ok && res.status !== 401 && deps.queueOnFail !== false) {
            await enqueueSyncOp(
                {
                    opType: 'history_snapshot',
                    opKey: `hist:${kind}:${snapshot.snapshotId}`,
                    payload: { kind, entityKey, snapshot }
                },
                deps
            );
        }
        return res;
    }

    async function pullHistorySnapshots(kind, deps = {}) {
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true, history: {} };
        const cleanKind = kind === 'shop' ? 'shop' : 'keyword';
        const res = await restRequest(
            'GET',
            `market_history_snapshots?user_id=eq.${encodeURIComponent(session.userId)}&history_kind=eq.${cleanKind}&order=captured_at.desc&limit=120`,
            { session },
            deps
        );
        if (!res.ok || !Array.isArray(res.data)) return { ok: false, error: res.error, history: {} };
        const history = {};
        for (const row of res.data) {
            const key = row.entity_key;
            if (!key) continue;
            const s = row.summary_json || {};
            const list = history[key] || [];
            if (cleanKind === 'keyword') {
                list.push({
                    snapshotId: row.snapshot_id,
                    keywordKey: key,
                    keyword: s.keyword || '',
                    marketplace: row.marketplace || 'shopee',
                    capturedAt: row.captured_at,
                    totalProducts: Number(s.totalProducts) || 0,
                    medianPrice: Number(s.medianPrice) || 0,
                    avgPrice: Number(s.avgPrice) || 0,
                    estMonthlySold: Number(s.estMonthlySold) || 0,
                    estMonthlyRevenueIdr: Number(s.estMonthlyRevenueIdr) || 0,
                    officialSharePct: Number(s.officialSharePct) || 0,
                    topItems: Array.isArray(row.top_items_json) ? row.top_items_json : []
                });
            } else {
                list.push({
                    snapshotId: row.snapshot_id,
                    shopKey: key,
                    marketplace: row.marketplace || 'shopee',
                    shopSlug: s.shopSlug || '',
                    shopName: s.shopName || '',
                    capturedAt: row.captured_at,
                    totalActiveProducts: Number(s.totalActiveProducts) || 0,
                    estMonthlySold: Number(s.estMonthlySold) || 0,
                    estMonthlyRevenueIdr: Number(s.estMonthlyRevenueIdr) || 0,
                    avgPrice: Number(s.avgPrice) || 0,
                    topItems: Array.isArray(row.top_items_json) ? row.top_items_json : []
                });
            }
            history[key] = list.slice(0, 20);
        }
        return { ok: true, history };
    }

    async function upsertPdpAudit(auditObj, deps = {}) {
        const canonicalUrl = canonicalizeUrlSimple(auditObj?.product?.url || auditObj?.url || '');
        if (!auditObj || !canonicalUrl) return { ok: false, skipped: true };
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true };
        const row = toPdpAuditRow(session.userId, auditObj);
        const res = await restRequest(
            'POST',
            'pdp_audit_snapshots?on_conflict=user_id,canonical_url',
            { body: [row], prefer: 'resolution=merge-duplicates,return=representation', session },
            deps
        );
        if (!res.ok && res.status !== 401 && deps.queueOnFail !== false) {
            await enqueueSyncOp({ opType: 'pdp_audit', opKey: `pdp:${canonicalUrl}`, payload: auditObj }, deps);
        }
        return res;
    }

    async function pullLatestPdpAudit(deps = {}) {
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true, audit: null };
        const res = await restRequest(
            'GET',
            `pdp_audit_snapshots?user_id=eq.${encodeURIComponent(session.userId)}&order=updated_at.desc&limit=1`,
            { session },
            deps
        );
        if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) {
            return { ok: res.ok, audit: null, error: res.error };
        }
        const row = res.data[0];
        return {
            ok: true,
            audit: {
                marketplace: row.marketplace,
                product: {
                    ...(row.product_json || {}),
                    title: row.product_title,
                    price: Number(row.price) || row.product_json?.price || 0,
                    originalPrice: row.original_price ?? row.product_json?.originalPrice ?? null,
                    url: row.canonical_url
                },
                deal: row.deal_json || null,
                reviewSummary: row.review_summary_json || null,
                warranty: row.warranty_json || null,
                alternatives: Array.isArray(row.alternatives_json) ? row.alternatives_json : [],
                updatedAt: row.updated_at,
                source: 'cloud'
            }
        };
    }

    async function flushSyncQueue(deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return { ok: false, processed: 0, remaining: 0 };
        const session = await ensureValidSession(deps);
        if (!session) return { ok: false, needsAuth: true, processed: 0, remaining: 0 };

        const data = await storage.get([SYNC_QUEUE_KEY]);
        const queue = Array.isArray(data?.[SYNC_QUEUE_KEY]) ? data[SYNC_QUEUE_KEY] : [];
        if (queue.length === 0) return { ok: true, processed: 0, remaining: 0 };

        const remaining = [];
        let processed = 0;

        for (const item of queue) {
            if (!item || !item.opType) continue;
            let res = { ok: false };
            const innerDeps = { ...deps, session, queueOnFail: false };
            if (item.opType === 'keyword_session') {
                res = await upsertKeywordSession(item.payload, innerDeps);
            } else if (item.opType === 'seller_project') {
                res = await upsertSellerProject(item.payload, innerDeps);
            } else if (item.opType === 'shop_snapshot') {
                res = await upsertShopSnapshot(item.payload, innerDeps);
            } else if (item.opType === 'history_snapshot') {
                res = await upsertHistorySnapshot(item.payload?.kind, item.payload?.entityKey, item.payload?.snapshot, innerDeps);
            } else if (item.opType === 'pdp_audit') {
                res = await upsertPdpAudit(item.payload, innerDeps);
            } else if (item.opType === 'review_intelligence') {
                res = await upsertReviewIntelligence(item.payload, innerDeps);
            }
            if (res.ok || res.skipped) {
                processed += 1;
            } else {
                const nextAttempts = (Number(item.attempts) || 0) + 1;
                if (nextAttempts < 8) {
                    remaining.push({ ...item, attempts: nextAttempts });
                }
            }
        }

        await storage.set({ [SYNC_QUEUE_KEY]: remaining });
        return { ok: remaining.length === 0, processed, remaining: remaining.length };
    }

    function mergeRecordMapsByTimestamp(localList, cloudList) {
        const map = new Map();
        for (const item of [...(localList || []), ...(cloudList || [])]) {
            if (!item || !item.id || isSampleRecord(item)) continue;
            const prev = map.get(item.id);
            if (!prev) {
                map.set(item.id, item);
            } else {
                const pMs = Date.parse(prev.updatedAt || '') || 0;
                const nMs = Date.parse(item.updatedAt || '') || 0;
                map.set(item.id, nMs >= pMs ? item : prev);
            }
        }
        return Array.from(map.values()).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    }

    async function syncAllExtensionData(deps = {}) {
        const storage = resolveStorage(deps);
        const session = await ensureValidSession(deps);
        if (!storage || !session) return { ok: false, needsAuth: !session };

        const pullOnly = Boolean(deps.pullOnly);

        let kwMap = {};
        let rawProjStore = null;
        let localProjectsList = [];
        let shopMap = {};
        let kwHist = {};
        let shopHist = {};
        let revMap = {};

        if (!pullOnly) {
            await flushSyncQueue({ ...deps, session });

            const localRaw = await storage.get([
                'si_seller_keyword_research_v1',
                'si_keyword_research_v1',
                'si_seller_projects_v1',
                'si_shop_research_v1',
                'si_keyword_history_v1',
                'si_shop_history_v1',
                'si_latest_pdp_audit_v1',
                REVIEW_INTEL_STORAGE_KEY
            ]);

            // Unggah hanya data nyata lokal NON-CLOUD agar data akun lain tidak pernah ter-reupload
            kwMap = localRaw?.si_seller_keyword_research_v1 || localRaw?.si_keyword_research_v1 || {};
            for (const sess of Object.values(kwMap)) {
                if (sess && !isSampleRecord(sess) && sess.source !== 'cloud') {
                    await upsertKeywordSession(sess, { ...deps, session });
                }
            }
            rawProjStore = localRaw?.si_seller_projects_v1 || null;
            localProjectsList = Array.isArray(rawProjStore?.projects)
                ? rawProjStore.projects
                : (rawProjStore && typeof rawProjStore === 'object' && !Array.isArray(rawProjStore)
                    ? Object.values(rawProjStore).filter((p) => p && typeof p === 'object' && p.id && Array.isArray(p.products))
                    : []);
            for (const proj of localProjectsList) {
                if (proj && !isSampleRecord(proj) && proj.source !== 'cloud') {
                    await upsertSellerProject(proj, { ...deps, session });
                }
            }
            shopMap = localRaw?.si_shop_research_v1 || {};
            for (const shop of Object.values(shopMap)) {
                if (shop && !isSampleRecord(shop) && shop.source !== 'cloud') {
                    await upsertShopSnapshot(shop, { ...deps, session });
                }
            }
            kwHist = localRaw?.si_keyword_history_v1 || {};
            for (const [k, list] of Object.entries(kwHist)) {
                for (const snap of (Array.isArray(list) ? list.slice(0, 5) : [])) {
                    if (snap && !isSampleRecord(snap)) {
                        await upsertHistorySnapshot('keyword', k, snap, { ...deps, session });
                    }
                }
            }
            shopHist = localRaw?.si_shop_history_v1 || {};
            for (const [k, list] of Object.entries(shopHist)) {
                for (const snap of (Array.isArray(list) ? list.slice(0, 5) : [])) {
                    if (snap && !isSampleRecord(snap)) {
                        await upsertHistorySnapshot('shop', k, snap, { ...deps, session });
                    }
                }
            }
            if (localRaw?.si_latest_pdp_audit_v1 && localRaw.si_latest_pdp_audit_v1.source !== 'cloud') {
                await upsertPdpAudit(localRaw.si_latest_pdp_audit_v1, { ...deps, session });
            }
            revMap = localRaw?.[REVIEW_INTEL_STORAGE_KEY] || {};
            for (const rec of Object.values(revMap)) {
                if (rec && rec.entityKey && rec.source !== 'cloud') {
                    await upsertReviewIntelligence(rec, { ...deps, session });
                }
            }
        }

        // Tarik data terbaru dari cloud dan sinkronkan balik ke L1 chrome.storage.local
        const [cKw, cProj, cShop, cKwHist, cShopHist, cPdp, cRev] = await Promise.all([
            pullKeywordSessions({ ...deps, session }),
            pullSellerProjects({ ...deps, session }),
            pullShopSnapshots({ ...deps, session }),
            pullHistorySnapshots('keyword', { ...deps, session }),
            pullHistorySnapshots('shop', { ...deps, session }),
            pullLatestPdpAudit({ ...deps, session }),
            pullReviewIntelligence({ ...deps, session })
        ]);

        const updates = {
            [CACHE_OWNER_KEY]: session.userId
        };
        if (cKw.ok) {
            const mergedKw = pullOnly ? (cKw.sessions || []) : mergeRecordMapsByTimestamp(Object.values(kwMap), cKw.sessions);
            const nextKwMap = {};
            for (const s of mergedKw) nextKwMap[s.id] = s;
            updates.si_seller_keyword_research_v1 = nextKwMap;
            updates.si_keyword_research_v1 = nextKwMap;
        }
        if (cProj.ok) {
            const mergedProj = pullOnly ? (cProj.projects || []) : mergeRecordMapsByTimestamp(localProjectsList, cProj.projects);
            const existingActive = !pullOnly && rawProjStore && typeof rawProjStore.activeProjectId === 'string'
                ? rawProjStore.activeProjectId
                : null;
            const activeProjectId = (existingActive && mergedProj.some((p) => p.id === existingActive))
                ? existingActive
                : (mergedProj[0]?.id || null);
            updates.si_seller_projects_v1 = {
                activeProjectId,
                projects: mergedProj
            };
        }
        if (cShop.ok) {
            const mergedShops = pullOnly ? (cShop.shops || []) : mergeRecordMapsByTimestamp(Object.values(shopMap), cShop.shops);
            const nextShopMap = {};
            for (const sh of mergedShops) nextShopMap[sh.id] = sh;
            updates.si_shop_research_v1 = nextShopMap;
        }
        if (cKwHist.ok) {
            updates.si_keyword_history_v1 = pullOnly ? (cKwHist.history || {}) : { ...kwHist, ...(cKwHist.history || {}) };
        }
        if (cShopHist.ok) {
            updates.si_shop_history_v1 = pullOnly ? (cShopHist.history || {}) : { ...shopHist, ...(cShopHist.history || {}) };
        }
        if (cPdp.ok && cPdp.audit) {
            updates.si_latest_pdp_audit_v1 = cPdp.audit;
        } else if (pullOnly) {
            await storage.remove(['si_latest_pdp_audit_v1']).catch(() => {});
        }
        if (cRev?.ok) {
            updates[REVIEW_INTEL_STORAGE_KEY] = pullOnly ? (cRev.records || {}) : { ...revMap, ...(cRev.records || {}) };
        }

        if (Object.keys(updates).length > 0) {
            await storage.set(updates);
        }

        return {
            ok: true,
            syncedAt: new Date().toISOString(),
            counts: {
                keywordSessions: cKw.sessions?.length || 0,
                projects: cProj.projects?.length || 0,
                shops: cShop.shops?.length || 0,
                hasPdpAudit: Boolean(cPdp.audit)
            }
        };
    }

    const api = {
        DEFAULT_SUPABASE_URL,
        DEFAULT_SUPABASE_ANON_KEY,
        AUTH_SESSION_KEY,
        LEGACY_SESSION_KEY,
        SYNC_QUEUE_KEY,
        REVIEW_INTEL_STORAGE_KEY,
        CACHE_OWNER_KEY,
        WORKSPACE_CACHE_KEYS,
        isSampleRecord,
        isTokenExpiring,
        getCacheOwnerUserId,
        clearWorkspaceLocalCache,
        getAuthSession,
        saveAuthSession,
        clearAuthSession,
        refreshAccessToken,
        ensureValidSession,
        restRequest,
        enqueueSyncOp,
        flushSyncQueue,
        upsertKeywordSession,
        pullKeywordSessions,
        upsertSellerProject,
        pullSellerProjects,
        upsertShopSnapshot,
        pullShopSnapshots,
        upsertHistorySnapshot,
        pullHistorySnapshots,
        upsertPdpAudit,
        pullLatestPdpAudit,
        upsertReviewIntelligence,
        pullReviewIntelligence,
        syncAllExtensionData
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    root.SupabaseCloudClient = api;
    if (typeof window !== 'undefined') {
        window.SupabaseCloudClient = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this));
