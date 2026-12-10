-- 005_review_intelligence_and_media_persistence.sql
-- Migrasi idempoten untuk Review Intelligence DB, kolom stored_image_url,
-- serta Storage bucket product-images dengan policy keamanan ketat.

CREATE TABLE IF NOT EXISTS public.review_intelligence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('product', 'shop')),
  entity_key text NOT NULL,
  entity_title text NOT NULL,
  marketplace text NOT NULL,
  source_url text,
  stored_image_url text,
  reviews_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  rating_distribution_json jsonb NOT NULL DEFAULT '{"1":0,"2":0,"3":0,"4":0,"5":0}'::jsonb,
  total_reviews_captured integer NOT NULL DEFAULT 0,
  ai_summary_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_sources_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT review_intelligence_user_entity_unique UNIQUE (user_id, entity_type, entity_key)
);

CREATE INDEX IF NOT EXISTS idx_review_intelligence_user_entity_updated
  ON public.review_intelligence (user_id, entity_type, updated_at DESC);

ALTER TABLE public.review_intelligence ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "review_intelligence_select_own" ON public.review_intelligence;
CREATE POLICY "review_intelligence_select_own"
  ON public.review_intelligence FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "review_intelligence_insert_own" ON public.review_intelligence;
CREATE POLICY "review_intelligence_insert_own"
  ON public.review_intelligence FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "review_intelligence_update_own" ON public.review_intelligence;
CREATE POLICY "review_intelligence_update_own"
  ON public.review_intelligence FOR UPDATE
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "review_intelligence_delete_own" ON public.review_intelligence;
CREATE POLICY "review_intelligence_delete_own"
  ON public.review_intelligence FOR DELETE
  USING ((SELECT auth.uid()) = user_id);

DROP TRIGGER IF EXISTS trg_review_intelligence_updated_at ON public.review_intelligence;
CREATE TRIGGER trg_review_intelligence_updated_at
  BEFORE UPDATE ON public.review_intelligence
  FOR EACH ROW
  EXECUTE FUNCTION public.set_seller_updated_at();

-- Kolom media permanen pada tabel riset eksisting (idempoten)
ALTER TABLE public.seller_projects ADD COLUMN IF NOT EXISTS stored_image_url text;
ALTER TABLE public.shop_research_snapshots ADD COLUMN IF NOT EXISTS stored_image_url text;
ALTER TABLE public.keyword_sessions ADD COLUMN IF NOT EXISTS stored_image_url text;
ALTER TABLE public.pdp_audit_snapshots ADD COLUMN IF NOT EXISTS stored_image_url text;

-- Supabase Storage Bucket khusus foto produk permanen (publik baca, maks 2MB, MIME image/*)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "product_images_public_read" ON storage.objects;
CREATE POLICY "product_images_public_read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "product_images_auth_insert" ON storage.objects;
CREATE POLICY "product_images_auth_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "product_images_auth_update" ON storage.objects;
CREATE POLICY "product_images_auth_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'product-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text)
  WITH CHECK (bucket_id = 'product-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "product_images_auth_delete" ON storage.objects;
CREATE POLICY "product_images_auth_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'product-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
