/**
 * backend/src/lib/supabase.js (Task T6.1)
 *
 * Klien Supabase terpusat dan abstraksi repositori data Phase 6.
 * Menggunakan @supabase/supabase-js saat SUPABASE_URL & key tersedia,
 * serta menyediakan InMemoryStore fallback deterministik untuk lingkungan
 * pengujian luring tanpa kredensial langsung.
 */

const crypto = require('crypto');

const DEV_BYPASS_TOKEN = 'dev-local-bypass-token';
const DEV_TESTER_ID = '00000000-0000-4000-8000-000000000001';
const DEV_TESTER_EMAIL = 'dev.tester@localhost.test';
const DEV_TESTER_NAME = 'Local Dev Tester';

let cachedDevUser = null;

function isDevAuthBypassEnabled() {
    return process.env.NODE_ENV !== 'production' && process.env.DEV_AUTH_BYPASS === 'true';
}

let createClientFn = null;
try {
    ({ createClient: createClientFn } = require('@supabase/supabase-js'));
} catch (e) {
    createClientFn = null;
}

function getSupabaseConfig() {
    const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    return {
        url,
        anonKey,
        serviceRoleKey,
        isConfigured: Boolean(url && (serviceRoleKey || anonKey) && typeof createClientFn === 'function')
    };
}

/**
 * Membuat Supabase admin client (menggunakan service_role_key jika tersedia).
 * @param {object} [overrides={}]
 */
function createSupabaseAdminClient(overrides = {}) {
    const cfg = getSupabaseConfig();
    const url = overrides.url || cfg.url;
    const key = overrides.serviceRoleKey || cfg.serviceRoleKey || cfg.anonKey;
    const factory = overrides.createClient || createClientFn;

    if (!url || !key || typeof factory !== 'function') {
        return null;
    }

    return factory(url, key, {
        auth: {
            autoRefreshToken: false,
            persistSession: false
        }
    });
}

/**
 * Membuat Supabase client terikat token JWT pengguna agar RLS berlaku.
 * @param {string} accessToken
 * @param {object} [overrides={}]
 */
function createSupabaseUserClient(accessToken, overrides = {}) {
    const cfg = getSupabaseConfig();
    const url = overrides.url || cfg.url;
    const anonKey = overrides.anonKey || cfg.anonKey || cfg.serviceRoleKey;
    const factory = overrides.createClient || createClientFn;

    if (!url || !anonKey || !accessToken || typeof factory !== 'function') {
        return null;
    }

    return factory(url, anonKey, {
        global: {
            headers: {
                Authorization: `Bearer ${accessToken}`
            }
        },
        auth: {
            autoRefreshToken: false,
            persistSession: false
        }
    });
}

/**
 * Memverifikasi JWT Supabase menggunakan auth.getUser(token).
 * @param {string} token
 * @param {object} [client=null]
 * @returns {Promise<{ id: string, email?: string } | null>}
 */
async function verifySupabaseJwt(token, client = null) {
    if (!token || typeof token !== 'string') return null;
    const sb = client || createSupabaseAdminClient();
    if (!sb || !sb.auth || typeof sb.auth.getUser !== 'function') {
        return null;
    }
    try {
        const { data, error } = await sb.auth.getUser(token);
        if (error || !data?.user) return null;
        return data.user;
    } catch (err) {
        return null;
    }
}

/**
 * Membangun canonical_key deterministik untuk deduplikasi produk.
 * @param {string} marketplace
 * @param {string|null} externalItemId
 * @param {string} url
 * @returns {string}
 */
function buildCanonicalKey(marketplace, externalItemId, url) {
    const m = String(marketplace || 'unknown').trim().toLowerCase();
    const ext = externalItemId ? String(externalItemId).trim() : '';
    if (ext) {
        return `${m}:${ext}`;
    }
    const cleanUrl = String(url || '').split('?')[0].trim().toLowerCase();
    const hash = crypto.createHash('sha1').update(cleanUrl).digest('hex').slice(0, 16);
    return `${m}:url_${hash}`;
}

/**
 * Store in-memory untuk pengujian deterministik atau fallback tanpa koneksi Supabase.
 */
class InMemoryStore {
    constructor() {
        this.reset();
    }

    reset() {
        this.users = new Map();
        this.userGear = new Map();
        this.products = new Map(); // canonical_key -> product
        this.productsById = new Map();
        this.priceHistory = [];
        this.priceSeq = 1;
        this.watchlists = new Map();
        this.bundles = new Map();
        this.tryonPhotos = new Map();
    }

    async ensureUser(user) {
        if (!user?.id) return null;
        if (!this.users.has(user.id)) {
            this.users.set(user.id, {
                id: user.id,
                email: user.email || `${user.id}@local.test`,
                full_name: user.full_name || null,
                avatar_url: user.avatar_url || null,
                skin_profile: user.skin_profile || {},
                notification_prefs: user.notification_prefs || { email: true, web_push: true },
                created_at: new Date().toISOString()
            });
        }
        return this.users.get(user.id);
    }

    async upsertProductAndPrice(input) {
        const marketplace = String(input.marketplace || input.source || 'tokopedia').toLowerCase();
        const canonicalKey = input.canonical_key || buildCanonicalKey(marketplace, input.external_item_id || input.itemId, input.url);
        const now = new Date().toISOString();

        let existing = this.products.get(canonicalKey);
        if (!existing) {
            existing = {
                id: crypto.randomUUID(),
                canonical_key: canonicalKey,
                marketplace,
                external_item_id: input.external_item_id || input.itemId || null,
                url: input.url,
                title: input.title,
                brand: input.brand || null,
                category: input.category || null,
                specifications: input.specifications || {},
                image_url: input.image_url || input.imageUrl || null,
                official_store: Boolean(input.official_store),
                warranty_status: input.warranty_status || null,
                last_scraped_at: now
            };
        } else {
            existing = {
                ...existing,
                url: input.url || existing.url,
                title: input.title || existing.title,
                brand: input.brand ?? existing.brand,
                category: input.category ?? existing.category,
                specifications: input.specifications ? { ...existing.specifications, ...input.specifications } : existing.specifications,
                image_url: input.image_url || input.imageUrl || existing.image_url,
                official_store: input.official_store !== undefined ? Boolean(input.official_store) : existing.official_store,
                warranty_status: input.warranty_status ?? existing.warranty_status,
                last_scraped_at: now
            };
        }

        this.products.set(canonicalKey, existing);
        this.productsById.set(existing.id, existing);

        let priceEntry = null;
        if (typeof input.price === 'number' && input.price >= 0) {
            priceEntry = {
                id: this.priceSeq++,
                product_id: existing.id,
                price: Math.round(input.price),
                original_price: typeof input.original_price === 'number' ? Math.round(input.original_price) : null,
                observed_at: input.observed_at || now
            };
            this.priceHistory.push(priceEntry);
        }

        return { product: existing, pricePoint: priceEntry };
    }

    async listWatchlists(userId) {
        const items = [];
        for (const entry of this.watchlists.values()) {
            if (userId && entry.user_id !== userId) continue;
            const product = this.productsById.get(entry.product_id) || null;
            const history = this.priceHistory
                .filter(p => p.product_id === entry.product_id)
                .sort((a, b) => new Date(a.observed_at) - new Date(b.observed_at));
            const latestPrice = history.length > 0 ? history[history.length - 1].price : null;
            items.push({
                ...entry,
                product,
                latest_price: latestPrice,
                price_history: history
            });
        }
        return items;
    }

    async upsertWatchlist({ user_id, product_id, target_price, alert_enabled = true }) {
        const key = `${user_id}:${product_id}`;
        const existing = this.watchlists.get(key);
        const record = existing
            ? { ...existing, target_price: Math.round(target_price), alert_enabled: Boolean(alert_enabled) }
            : {
                id: crypto.randomUUID(),
                user_id,
                product_id,
                target_price: Math.round(target_price),
                alert_enabled: Boolean(alert_enabled),
                last_notified_at: null,
                created_at: new Date().toISOString()
            };
        this.watchlists.set(key, record);
        return record;
    }

    async markWatchlistNotified(watchlistId, notifiedAt = new Date().toISOString()) {
        for (const [key, entry] of this.watchlists.entries()) {
            if (entry.id === watchlistId) {
                const updated = { ...entry, last_notified_at: notifiedAt };
                this.watchlists.set(key, updated);
                return updated;
            }
        }
        return null;
    }

    async deleteWatchlist(userId, watchlistId) {
        for (const [key, entry] of this.watchlists.entries()) {
            if (entry.id === watchlistId && entry.user_id === userId) {
                this.watchlists.delete(key);
                return true;
            }
        }
        return false;
    }

    async listUserGear(userId) {
        const list = [];
        for (const gear of this.userGear.values()) {
            if (gear.user_id === userId) list.push(gear);
        }
        return list;
    }

    async addUserGear({ user_id, gear_name, category, specifications = {} }) {
        const record = {
            id: crypto.randomUUID(),
            user_id,
            gear_name,
            category: String(category || 'general').toLowerCase(),
            specifications,
            created_at: new Date().toISOString()
        };
        this.userGear.set(record.id, record);
        return record;
    }

    async deleteUserGear(userId, gearId) {
        const gear = this.userGear.get(gearId);
        if (!gear || gear.user_id !== userId) return false;
        this.userGear.delete(gearId);
        return true;
    }

    async saveBundle({ user_id, title, prompt_context, budget_limit, items = [], status = 'DRAFT' }) {
        const total = items.reduce((acc, it) => acc + (Number(it.price) || 0), 0);
        const bundleId = crypto.randomUUID();
        const now = new Date().toISOString();
        const bundleItems = items.map(it => ({
            id: crypto.randomUUID(),
            bundle_id: bundleId,
            product_id: it.product_id || null,
            marketplace: it.marketplace || it.source || 'tokopedia',
            product_url: it.product_url || it.url,
            title: it.title,
            price: Math.round(Number(it.price) || 0),
            image_url: it.image_url || it.imageUrl || null,
            role_label: it.role_label || 'Produk Utama',
            selected_variant: it.selected_variant || null,
            ai_rationale: it.ai_rationale || '',
            cart_prep_status: it.cart_prep_status || 'PENDING',
            created_at: now
        }));

        const bundle = {
            id: bundleId,
            user_id,
            title,
            prompt_context: prompt_context || '',
            budget_limit: budget_limit !== null && budget_limit !== undefined ? Math.round(budget_limit) : null,
            total_estimated_price: Math.round(total),
            status,
            created_at: now,
            updated_at: now,
            items: bundleItems
        };
        this.bundles.set(bundleId, bundle);
        return bundle;
    }

    async updateBundleStatus(userId, bundleId, status) {
        const bundle = this.bundles.get(bundleId);
        if (!bundle || bundle.user_id !== userId) return null;
        const updated = {
            ...bundle,
            status,
            updated_at: new Date().toISOString()
        };
        this.bundles.set(bundleId, updated);
        return updated;
    }

    async getPendingCheckoutBundles(userId) {
        const pending = [];
        for (const bundle of this.bundles.values()) {
            if (bundle.user_id === userId && bundle.status === 'READY_FOR_CHECKOUT') {
                pending.push(bundle);
            }
        }
        return pending;
    }

    async saveTryOnPhoto({ user_id, photoPath, metadata = {} }) {
        const key = `${user_id}/${photoPath}`;
        this.tryonPhotos.set(key, { user_id, path: key, metadata, created_at: new Date().toISOString() });
        return key;
    }

    async deleteTryOnPhoto(userId, photoPath) {
        const normalized = photoPath.startsWith(`${userId}/`) ? photoPath : `${userId}/${photoPath}`;
        return this.tryonPhotos.delete(normalized);
    }
}

const defaultMemoryStore = new InMemoryStore();

/**
 * Factory repositori terpadu yang memilih Supabase Admin/User client jika tersedia
 * atau InMemoryStore jika berjalan dalam mode offline/unit test.
 */
function createDataRepository(options = {}) {
    const { supabaseClient = null, memoryStore = null } = options;
    const useExplicitMemory = Boolean(memoryStore && !supabaseClient);
    const client = useExplicitMemory ? null : (supabaseClient || createSupabaseAdminClient());
    const resolvedMemoryStore = memoryStore || defaultMemoryStore;

    if (!client) {
        return {
            mode: 'memory',
            store: resolvedMemoryStore,
            upsertProductAndPrice: (input) => resolvedMemoryStore.upsertProductAndPrice(input),
            listWatchlists: (userId) => resolvedMemoryStore.listWatchlists(userId),
            upsertWatchlist: (payload) => resolvedMemoryStore.upsertWatchlist(payload),
            markWatchlistNotified: (id, ts) => resolvedMemoryStore.markWatchlistNotified(id, ts),
            deleteWatchlist: (userId, id) => resolvedMemoryStore.deleteWatchlist(userId, id),
            listUserGear: (userId) => resolvedMemoryStore.listUserGear(userId),
            addUserGear: (payload) => resolvedMemoryStore.addUserGear(payload),
            deleteUserGear: (userId, id) => resolvedMemoryStore.deleteUserGear(userId, id),
            saveBundle: (payload) => resolvedMemoryStore.saveBundle(payload),
            updateBundleStatus: (userId, id, status) => resolvedMemoryStore.updateBundleStatus(userId, id, status),
            getPendingCheckoutBundles: (userId) => resolvedMemoryStore.getPendingCheckoutBundles(userId),
            saveTryOnPhoto: (payload) => resolvedMemoryStore.saveTryOnPhoto(payload),
            deleteTryOnPhoto: (userId, photoPath) => resolvedMemoryStore.deleteTryOnPhoto(userId, photoPath),
            ensureUser: (user) => resolvedMemoryStore.ensureUser(user)
        };
    }

    return {
        mode: 'supabase',
        client,
        async ensureUser(user) {
            if (!user?.id) return null;
            const { data, error } = await client
                .from('users')
                .upsert({
                    id: user.id,
                    email: user.email,
                    full_name: user.user_metadata?.full_name || user.full_name || null,
                    avatar_url: user.user_metadata?.avatar_url || user.avatar_url || null
                }, { onConflict: 'id' })
                .select()
                .single();
            if (error) throw new Error(error.message);
            return data;
        },
        async upsertProductAndPrice(input) {
            const marketplace = String(input.marketplace || input.source || 'tokopedia').toLowerCase();
            const canonicalKey = input.canonical_key || buildCanonicalKey(marketplace, input.external_item_id || input.itemId, input.url);
            const now = new Date().toISOString();

            const { data: product, error: prodErr } = await client
                .from('products')
                .upsert({
                    canonical_key: canonicalKey,
                    marketplace,
                    external_item_id: input.external_item_id || input.itemId || null,
                    url: input.url,
                    title: input.title,
                    brand: input.brand || null,
                    category: input.category || null,
                    specifications: input.specifications || {},
                    image_url: input.image_url || input.imageUrl || null,
                    official_store: Boolean(input.official_store),
                    warranty_status: input.warranty_status || null,
                    last_scraped_at: now
                }, { onConflict: 'canonical_key' })
                .select()
                .single();
            if (prodErr) throw new Error(prodErr.message);

            let pricePoint = null;
            if (typeof input.price === 'number' && input.price >= 0) {
                const { data: hist, error: histErr } = await client
                    .from('price_history')
                    .insert({
                        product_id: product.id,
                        price: Math.round(input.price),
                        original_price: typeof input.original_price === 'number' ? Math.round(input.original_price) : null,
                        observed_at: input.observed_at || now
                    })
                    .select()
                    .single();
                if (histErr) throw new Error(histErr.message);
                pricePoint = hist;
            }
            return { product, pricePoint };
        },
        async listWatchlists(userId) {
            let query = client
                .from('watchlists')
                .select('*, product:products(*, price_history(id, price, original_price, observed_at))')
                .order('created_at', { ascending: false });
            if (userId) query = query.eq('user_id', userId);
            const { data, error } = await query;
            if (error) throw new Error(error.message);
            return (data || []).map(row => {
                const history = Array.isArray(row.product?.price_history)
                    ? [...row.product.price_history].sort((a, b) => new Date(a.observed_at) - new Date(b.observed_at))
                    : [];
                const latestPrice = history.length > 0 ? history[history.length - 1].price : null;
                return {
                    ...row,
                    latest_price: latestPrice,
                    price_history: history
                };
            });
        },
        async upsertWatchlist({ user_id, product_id, target_price, alert_enabled = true }) {
            const { data, error } = await client
                .from('watchlists')
                .upsert({
                    user_id,
                    product_id,
                    target_price: Math.round(target_price),
                    alert_enabled: Boolean(alert_enabled)
                }, { onConflict: 'user_id,product_id' })
                .select()
                .single();
            if (error) throw new Error(error.message);
            return data;
        },
        async markWatchlistNotified(watchlistId, notifiedAt = new Date().toISOString()) {
            const { data, error } = await client
                .from('watchlists')
                .update({ last_notified_at: notifiedAt })
                .eq('id', watchlistId)
                .select()
                .single();
            if (error) throw new Error(error.message);
            return data;
        },
        async deleteWatchlist(userId, watchlistId) {
            const { error } = await client
                .from('watchlists')
                .delete()
                .eq('id', watchlistId)
                .eq('user_id', userId);
            if (error) throw new Error(error.message);
            return true;
        },
        async listUserGear(userId) {
            const { data, error } = await client
                .from('user_gear')
                .select('*')
                .eq('user_id', userId)
                .order('created_at', { ascending: false });
            if (error) throw new Error(error.message);
            return data || [];
        },
        async addUserGear({ user_id, gear_name, category, specifications = {} }) {
            const { data, error } = await client
                .from('user_gear')
                .insert({
                    user_id,
                    gear_name,
                    category: String(category || 'general').toLowerCase(),
                    specifications
                })
                .select()
                .single();
            if (error) throw new Error(error.message);
            return data;
        },
        async deleteUserGear(userId, gearId) {
            const { error } = await client
                .from('user_gear')
                .delete()
                .eq('id', gearId)
                .eq('user_id', userId);
            if (error) throw new Error(error.message);
            return true;
        },
        async saveBundle({ user_id, title, prompt_context, budget_limit, items = [], status = 'DRAFT' }) {
            const total = items.reduce((acc, it) => acc + (Number(it.price) || 0), 0);
            const { data: bundle, error: bErr } = await client
                .from('bundles')
                .insert({
                    user_id,
                    title,
                    prompt_context: prompt_context || '',
                    budget_limit: budget_limit !== null && budget_limit !== undefined ? Math.round(budget_limit) : null,
                    total_estimated_price: Math.round(total),
                    status
                })
                .select()
                .single();
            if (bErr) throw new Error(bErr.message);

            const itemRows = items.map(it => ({
                bundle_id: bundle.id,
                product_id: it.product_id || null,
                marketplace: it.marketplace || it.source || 'tokopedia',
                product_url: it.product_url || it.url,
                title: it.title,
                price: Math.round(Number(it.price) || 0),
                image_url: it.image_url || it.imageUrl || null,
                role_label: it.role_label || 'Produk Utama',
                selected_variant: it.selected_variant || null,
                ai_rationale: it.ai_rationale || '',
                cart_prep_status: it.cart_prep_status || 'PENDING'
            }));

            let savedItems = [];
            if (itemRows.length > 0) {
                const { data: insertedItems, error: iErr } = await client
                    .from('bundle_items')
                    .insert(itemRows)
                    .select();
                if (iErr) throw new Error(iErr.message);
                savedItems = insertedItems || [];
            }

            return { ...bundle, items: savedItems };
        },
        async updateBundleStatus(userId, bundleId, status) {
            const { data, error } = await client
                .from('bundles')
                .update({ status, updated_at: new Date().toISOString() })
                .eq('id', bundleId)
                .eq('user_id', userId)
                .select('*, items:bundle_items(*)')
                .single();
            if (error) throw new Error(error.message);
            return data;
        },
        async getPendingCheckoutBundles(userId) {
            const { data, error } = await client
                .from('bundles')
                .select('*, items:bundle_items(*)')
                .eq('user_id', userId)
                .eq('status', 'READY_FOR_CHECKOUT')
                .order('updated_at', { ascending: false });
            if (error) throw new Error(error.message);
            return data || [];
        },
        async saveTryOnPhoto({ user_id, photoPath, buffer, contentType = 'image/jpeg' }) {
            const objectPath = photoPath.startsWith(`${user_id}/`) ? photoPath : `${user_id}/${photoPath}`;
            const { error } = await client.storage
                .from('tryon-uploads')
                .upload(objectPath, buffer, { contentType, upsert: true });
            if (error) throw new Error(error.message);
            return objectPath;
        },
        async deleteTryOnPhoto(userId, photoPath) {
            const objectPath = photoPath.startsWith(`${userId}/`) ? photoPath : `${userId}/${photoPath}`;
            const { error } = await client.storage
                .from('tryon-uploads')
                .remove([objectPath]);
            if (error) throw new Error(error.message);
            return true;
        }
    };
}

/**
 * Memastikan akun pengujian lokal tersedia di Supabase Auth + public.users
 * (atau InMemoryStore jika Supabase tidak terkonfigurasi) saat DEV_AUTH_BYPASS aktif.
 * @param {object} [options={}]
 */
async function ensureDevUser(options = {}) {
    if (!isDevAuthBypassEnabled()) {
        return null;
    }

    const isMemoryRepo = options.repo && options.repo.mode === 'memory';
    if (cachedDevUser && !options.forceRefresh && !options.adminClient && !isMemoryRepo) {
        if (options.repo && typeof options.repo.ensureUser === 'function') {
            await options.repo.ensureUser(cachedDevUser);
        }
        return cachedDevUser;
    }

    const fallbackUser = {
        id: DEV_TESTER_ID,
        email: DEV_TESTER_EMAIL,
        full_name: DEV_TESTER_NAME,
        user_metadata: { full_name: DEV_TESTER_NAME },
        isDevBypass: true
    };

    const adminClient = options.adminClient !== undefined
        ? options.adminClient
        : (isMemoryRepo ? null : createSupabaseAdminClient());
    if (adminClient && adminClient.auth?.admin) {
        try {
            let authUser = null;
            if (typeof adminClient.auth.admin.listUsers === 'function') {
                const { data: listData } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
                authUser = (listData?.users || []).find(u => u.email === DEV_TESTER_EMAIL) || null;
            }
            if (!authUser && typeof adminClient.auth.admin.createUser === 'function') {
                const { data: createdData } = await adminClient.auth.admin.createUser({
                    email: DEV_TESTER_EMAIL,
                    email_confirm: true,
                    user_metadata: { full_name: DEV_TESTER_NAME }
                });
                authUser = createdData?.user || null;
            }

            if (authUser && authUser.id) {
                if (typeof adminClient.from === 'function') {
                    await adminClient
                        .from('users')
                        .upsert({
                            id: authUser.id,
                            email: DEV_TESTER_EMAIL,
                            full_name: DEV_TESTER_NAME
                        }, { onConflict: 'id' });
                }

                const resolved = {
                    id: authUser.id,
                    email: DEV_TESTER_EMAIL,
                    full_name: DEV_TESTER_NAME,
                    user_metadata: { full_name: DEV_TESTER_NAME },
                    isDevBypass: true
                };
                if (!options.adminClient) cachedDevUser = resolved;
                return resolved;
            }
        } catch (err) {
            console.warn(`[Supabase:DevUser] Gagal provisioning Supabase Cloud (${err.message}), memakai fallback lokal.`);
        }
    }

    if (options.repo && typeof options.repo.ensureUser === 'function') {
        await options.repo.ensureUser(fallbackUser);
    } else {
        await defaultMemoryStore.ensureUser(fallbackUser);
    }

    if (!options.adminClient) cachedDevUser = fallbackUser;
    return fallbackUser;
}

module.exports = {
    DEV_BYPASS_TOKEN,
    DEV_TESTER_ID,
    DEV_TESTER_EMAIL,
    isDevAuthBypassEnabled,
    ensureDevUser,
    getSupabaseConfig,
    createSupabaseAdminClient,
    createSupabaseUserClient,
    verifySupabaseJwt,
    buildCanonicalKey,
    InMemoryStore,
    defaultMemoryStore,
    createDataRepository
};
