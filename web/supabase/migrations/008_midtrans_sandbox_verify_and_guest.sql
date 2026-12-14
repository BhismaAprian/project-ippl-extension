-- 008_midtrans_sandbox_verify_and_guest.sql
-- Perluasan skema Midtrans Snap Sandbox (CR-20261214-midtrans-sandbox / FR-57 / ADR-37)
-- Idempoten: menambah last_order_id + status 'cancelled' pada user_subscriptions,
-- serta mengizinkan user_id nullable (ON DELETE SET NULL) & gross_amount bigint pada payment_transactions
-- untuk pengujian lokal Mode Tamu tanpa mengurangi RLS ketat (SELECT auth.uid()) = user_id.

ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS last_order_id text;

DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'user_subscriptions'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.user_subscriptions DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.user_subscriptions
  ADD CONSTRAINT user_subscriptions_status_check
  CHECK (status IN ('active', 'expired', 'pending', 'cancelled'));

ALTER TABLE public.payment_transactions
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.payment_transactions
  ALTER COLUMN gross_amount TYPE bigint,
  ALTER COLUMN gross_amount SET DEFAULT 49000;

DO $$
DECLARE
  fk_name text;
BEGIN
  FOR fk_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'payment_transactions'
      AND con.contype = 'f'
  LOOP
    EXECUTE format('ALTER TABLE public.payment_transactions DROP CONSTRAINT IF EXISTS %I', fk_name);
  END LOOP;
END $$;

ALTER TABLE public.payment_transactions
  ADD CONSTRAINT payment_transactions_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_user_subscriptions_last_order
  ON public.user_subscriptions (last_order_id)
  WHERE last_order_id IS NOT NULL;
