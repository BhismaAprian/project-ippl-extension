-- ============================================================================
-- Migration: 002_seller_keyword_sessions.sql
-- Phase 6B (CR-20261207-v1-3-0): Seller Market Research Cloud Persistence
-- Master Reference: SPEC.md (FR-37, FR-38, NFR-15, ADR-24)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.keyword_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    session_key TEXT NOT NULL,
    keyword TEXT NOT NULL,
    marketplace TEXT NOT NULL DEFAULT 'shopee',
    source_url TEXT,
    opportunity_score INTEGER NOT NULL DEFAULT 0 CHECK (opportunity_score >= 0 AND opportunity_score <= 100),
    summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    excluded_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    ai_strategy_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, session_key)
);

CREATE INDEX IF NOT EXISTS idx_keyword_sessions_user_updated
    ON public.keyword_sessions(user_id, updated_at DESC);

ALTER TABLE public.keyword_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "keyword_sessions_all_own" ON public.keyword_sessions;
CREATE POLICY "keyword_sessions_all_own" ON public.keyword_sessions
    FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
