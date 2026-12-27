-- Migration 009: Aktifkan Publikasi Supabase Realtime (postgres_changes)
-- Idempoten: memeriksa keberadaan tabel (to_regclass) dan keanggotaan di pg_publication_tables
-- agar aman dijalankan berulang kali tanpa error duplikat.

DO $$
DECLARE
  target_table text;
  realtime_tables text[] := ARRAY[
    'keyword_sessions',
    'seller_projects',
    'shop_research_snapshots',
    'market_history_snapshots',
    'pdp_audit_snapshots',
    'review_intelligence'
  ];
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;

  FOREACH target_table IN ARRAY realtime_tables LOOP
    IF to_regclass(format('public.%I', target_table)) IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = target_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', target_table);
      END IF;
    END IF;
  END LOOP;
END
$$;
