-- ============================================================================
-- Migration: 003_seller_projects_shops_history.sql
-- Phase 10 (CR-20261209-v1-7-0): Full Seller Cloud Persistence & History Sync
-- Master Reference: SPEC.md (FR-47, NFR-15, ADR-28)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION public.set_seller_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. public.seller_projects (Folder & Produk Riset Produk)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.seller_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL,
    name TEXT NOT NULL,
    products_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, project_id)
);

CREATE INDEX IF NOT EXISTS idx_seller_projects_user_updated
    ON public.seller_projects(user_id, updated_at DESC);

ALTER TABLE public.seller_projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "seller_projects_select_own" ON public.seller_projects;
CREATE POLICY "seller_projects_select_own" ON public.seller_projects
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "seller_projects_insert_own" ON public.seller_projects;
CREATE POLICY "seller_projects_insert_own" ON public.seller_projects
    FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "seller_projects_update_own" ON public.seller_projects;
CREATE POLICY "seller_projects_update_own" ON public.seller_projects
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "seller_projects_delete_own" ON public.seller_projects;
CREATE POLICY "seller_projects_delete_own" ON public.seller_projects
    FOR DELETE USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_seller_projects_updated_at ON public.seller_projects;
CREATE TRIGGER trg_seller_projects_updated_at
    BEFORE UPDATE ON public.seller_projects
    FOR EACH ROW EXECUTE FUNCTION public.set_seller_updated_at();

-- ----------------------------------------------------------------------------
-- 2. public.shop_research_snapshots (Panen Katalog Riset Toko + Pareto/OOS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shop_research_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    shop_id TEXT NOT NULL,
    shop_slug TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    marketplace TEXT NOT NULL,
    reported_total_products INTEGER,
    out_of_stock_count INTEGER NOT NULL DEFAULT 0,
    pareto_top3_pct NUMERIC(5,2),
    health_score INTEGER,
    health_status TEXT,
    summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    top_products_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, shop_id)
);

CREATE INDEX IF NOT EXISTS idx_shop_research_user_updated
    ON public.shop_research_snapshots(user_id, updated_at DESC);

ALTER TABLE public.shop_research_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "shop_research_select_own" ON public.shop_research_snapshots;
CREATE POLICY "shop_research_select_own" ON public.shop_research_snapshots
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "shop_research_insert_own" ON public.shop_research_snapshots;
CREATE POLICY "shop_research_insert_own" ON public.shop_research_snapshots
    FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "shop_research_update_own" ON public.shop_research_snapshots;
CREATE POLICY "shop_research_update_own" ON public.shop_research_snapshots
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "shop_research_delete_own" ON public.shop_research_snapshots;
CREATE POLICY "shop_research_delete_own" ON public.shop_research_snapshots
    FOR DELETE USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_shop_research_updated_at ON public.shop_research_snapshots;
CREATE TRIGGER trg_shop_research_updated_at
    BEFORE UPDATE ON public.shop_research_snapshots
    FOR EACH ROW EXECUTE FUNCTION public.set_seller_updated_at();

-- ----------------------------------------------------------------------------
-- 3. public.market_history_snapshots (Riwayat Multi-Sesi Keyword & Toko)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.market_history_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    history_kind TEXT NOT NULL CHECK (history_kind IN ('keyword', 'shop')),
    entity_key TEXT NOT NULL,
    snapshot_id TEXT NOT NULL,
    marketplace TEXT NOT NULL,
    captured_at TIMESTAMPTZ NOT NULL,
    summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    top_items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, history_kind, entity_key, snapshot_id)
);

CREATE INDEX IF NOT EXISTS idx_market_history_user_kind_captured
    ON public.market_history_snapshots(user_id, history_kind, entity_key, captured_at DESC);

ALTER TABLE public.market_history_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "market_history_select_own" ON public.market_history_snapshots;
CREATE POLICY "market_history_select_own" ON public.market_history_snapshots
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "market_history_insert_own" ON public.market_history_snapshots;
CREATE POLICY "market_history_insert_own" ON public.market_history_snapshots
    FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "market_history_update_own" ON public.market_history_snapshots;
CREATE POLICY "market_history_update_own" ON public.market_history_snapshots
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "market_history_delete_own" ON public.market_history_snapshots;
CREATE POLICY "market_history_delete_own" ON public.market_history_snapshots
    FOR DELETE USING (auth.uid() = user_id);
