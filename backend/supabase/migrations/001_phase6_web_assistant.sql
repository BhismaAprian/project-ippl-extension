-- ============================================================================
-- Migration: 001_phase6_web_assistant.sql
-- Phase 6 (CR-20261129): Web App Command Center & Extension Sync
-- Master Reference: SPEC.md (FR-28..FR-31, NFR-15, ADR-18)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. users (Profil pengguna, skin_profile, notification_prefs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT,
    avatar_url TEXT,
    skin_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
    notification_prefs JSONB NOT NULL DEFAULT '{"email": true, "web_push": true}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. user_gear (Inventaris perangkat & ukuran milik pengguna untuk My Gear)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_gear (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    gear_name TEXT NOT NULL,
    category TEXT NOT NULL,
    specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_gear_user_id ON public.user_gear(user_id);

-- ----------------------------------------------------------------------------
-- 3. products (Katalog produk kanonikal lintas marketplace)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    canonical_key TEXT UNIQUE NOT NULL,
    marketplace TEXT NOT NULL,
    external_item_id TEXT,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    brand TEXT,
    category TEXT,
    specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
    image_url TEXT,
    official_store BOOLEAN NOT NULL DEFAULT FALSE,
    warranty_status TEXT,
    last_scraped_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_marketplace ON public.products(marketplace);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products(category);

-- ----------------------------------------------------------------------------
-- 4. price_history (Ledger pasif harga faktual terobservasi)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.price_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    price BIGINT NOT NULL CHECK (price >= 0),
    original_price BIGINT CHECK (original_price IS NULL OR original_price >= 0),
    observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_price_history_product_time
    ON public.price_history(product_id, observed_at DESC);

-- ----------------------------------------------------------------------------
-- 5. watchlists (Daftar pantauan target harga pengguna)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.watchlists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    target_price BIGINT NOT NULL CHECK (target_price >= 0),
    alert_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    last_notified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_watchlists_user_id ON public.watchlists(user_id);

-- ----------------------------------------------------------------------------
-- 6. bundles & bundle_items (AI Conversational Bundler & Assistive Cart)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bundles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    prompt_context TEXT,
    budget_limit BIGINT CHECK (budget_limit IS NULL OR budget_limit >= 0),
    total_estimated_price BIGINT NOT NULL DEFAULT 0 CHECK (total_estimated_price >= 0),
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'READY_FOR_CHECKOUT')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bundles_user_status ON public.bundles(user_id, status);

CREATE TABLE IF NOT EXISTS public.bundle_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bundle_id UUID NOT NULL REFERENCES public.bundles(id) ON DELETE CASCADE,
    product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
    marketplace TEXT NOT NULL,
    product_url TEXT NOT NULL,
    title TEXT NOT NULL,
    price BIGINT NOT NULL CHECK (price >= 0),
    image_url TEXT,
    role_label TEXT NOT NULL,
    selected_variant TEXT,
    ai_rationale TEXT,
    cart_prep_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (cart_prep_status IN ('PENDING', 'OPENED', 'CHECKED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bundle_items_bundle_id ON public.bundle_items(bundle_id);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_gear ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bundles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bundle_items ENABLE ROW LEVEL SECURITY;

-- users policies
DROP POLICY IF EXISTS "users_select_own" ON public.users;
CREATE POLICY "users_select_own" ON public.users
    FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "users_insert_own" ON public.users;
CREATE POLICY "users_insert_own" ON public.users
    FOR INSERT WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own" ON public.users
    FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- user_gear policies
DROP POLICY IF EXISTS "user_gear_all_own" ON public.user_gear;
CREATE POLICY "user_gear_all_own" ON public.user_gear
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- products policies (public catalog read; authenticated/service write)
DROP POLICY IF EXISTS "products_select_all" ON public.products;
CREATE POLICY "products_select_all" ON public.products
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "products_write_authenticated" ON public.products;
CREATE POLICY "products_write_authenticated" ON public.products
    FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "products_update_authenticated" ON public.products;
CREATE POLICY "products_update_authenticated" ON public.products
    FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- price_history policies (public factual ledger read; authenticated/service write)
DROP POLICY IF EXISTS "price_history_select_all" ON public.price_history;
CREATE POLICY "price_history_select_all" ON public.price_history
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "price_history_insert_authenticated" ON public.price_history;
CREATE POLICY "price_history_insert_authenticated" ON public.price_history
    FOR INSERT TO authenticated WITH CHECK (true);

-- watchlists policies
DROP POLICY IF EXISTS "watchlists_all_own" ON public.watchlists;
CREATE POLICY "watchlists_all_own" ON public.watchlists
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- bundles policies
DROP POLICY IF EXISTS "bundles_all_own" ON public.bundles;
CREATE POLICY "bundles_all_own" ON public.bundles
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- bundle_items policies (via parent bundle ownership)
DROP POLICY IF EXISTS "bundle_items_all_own" ON public.bundle_items;
CREATE POLICY "bundle_items_all_own" ON public.bundle_items
    FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.bundles b
            WHERE b.id = bundle_items.bundle_id AND b.user_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.bundles b
            WHERE b.id = bundle_items.bundle_id AND b.user_id = auth.uid()
        )
    );

-- ============================================================================
-- PRIVATE STORAGE BUCKET FOR TRY-ON PHOTOS (NFR-15 / UU PDP)
-- ============================================================================
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'storage') THEN
        INSERT INTO storage.buckets (id, name, public)
        VALUES ('tryon-uploads', 'tryon-uploads', FALSE)
        ON CONFLICT (id) DO UPDATE SET public = FALSE;

        DROP POLICY IF EXISTS "tryon_uploads_owner_select" ON storage.objects;
        CREATE POLICY "tryon_uploads_owner_select" ON storage.objects
            FOR SELECT TO authenticated
            USING (bucket_id = 'tryon-uploads' AND auth.uid()::text = (storage.foldername(name))[1]);

        DROP POLICY IF EXISTS "tryon_uploads_owner_insert" ON storage.objects;
        CREATE POLICY "tryon_uploads_owner_insert" ON storage.objects
            FOR INSERT TO authenticated
            WITH CHECK (bucket_id = 'tryon-uploads' AND auth.uid()::text = (storage.foldername(name))[1]);

        DROP POLICY IF EXISTS "tryon_uploads_owner_delete" ON storage.objects;
        CREATE POLICY "tryon_uploads_owner_delete" ON storage.objects
            FOR DELETE TO authenticated
            USING (bucket_id = 'tryon-uploads' AND auth.uid()::text = (storage.foldername(name))[1]);
    END IF;
END $$;

-- ============================================================================
-- SUPABASE REALTIME PUBLICATION
-- ============================================================================
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.watchlists;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END;
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.price_history;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END;
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.bundles;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END;
    END IF;
END $$;
