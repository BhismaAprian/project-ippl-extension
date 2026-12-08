-- ============================================================================
-- Migration: 004_extension_pdp_audits_and_watchlist.sql
-- Phase 11 (CR-20261209-v1-8-0): Extension PDP Audit Snapshots & FK Indexes
-- Master Reference: SPEC.md (FR-48, NFR-11, NFR-15, ADR-29)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. public.pdp_audit_snapshots (Audit PDP & Deal Score dari Chrome Side Panel)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pdp_audit_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    canonical_url TEXT NOT NULL,
    marketplace TEXT NOT NULL DEFAULT 'shopee',
    product_title TEXT NOT NULL,
    price BIGINT NOT NULL DEFAULT 0 CHECK (price >= 0),
    original_price BIGINT CHECK (original_price IS NULL OR original_price >= 0),
    deal_verdict TEXT CHECK (deal_verdict IS NULL OR deal_verdict IN ('BUY', 'CHECK', 'WAIT')),
    deal_score INTEGER CHECK (deal_score IS NULL OR (deal_score >= 0 AND deal_score <= 100)),
    product_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    deal_json JSONB,
    review_summary_json JSONB,
    warranty_json JSONB,
    alternatives_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, canonical_url)
);

CREATE INDEX IF NOT EXISTS idx_pdp_audit_snapshots_user_updated
    ON public.pdp_audit_snapshots(user_id, updated_at DESC);

ALTER TABLE public.pdp_audit_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pdp_audit_select_own" ON public.pdp_audit_snapshots;
CREATE POLICY "pdp_audit_select_own" ON public.pdp_audit_snapshots
    FOR SELECT USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "pdp_audit_insert_own" ON public.pdp_audit_snapshots;
CREATE POLICY "pdp_audit_insert_own" ON public.pdp_audit_snapshots
    FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "pdp_audit_update_own" ON public.pdp_audit_snapshots;
CREATE POLICY "pdp_audit_update_own" ON public.pdp_audit_snapshots
    FOR UPDATE USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "pdp_audit_delete_own" ON public.pdp_audit_snapshots;
CREATE POLICY "pdp_audit_delete_own" ON public.pdp_audit_snapshots
    FOR DELETE USING ((SELECT auth.uid()) = user_id);

DROP TRIGGER IF EXISTS trg_pdp_audit_snapshots_updated_at ON public.pdp_audit_snapshots;
CREATE TRIGGER trg_pdp_audit_snapshots_updated_at
    BEFORE UPDATE ON public.pdp_audit_snapshots
    FOR EACH ROW EXECUTE FUNCTION public.set_seller_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Indeks Foreign Key (Performance Advisor Remediation)
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_bundle_items_product_id ON public.bundle_items(product_id);
CREATE INDEX IF NOT EXISTS idx_watchlists_product_id ON public.watchlists(product_id);
