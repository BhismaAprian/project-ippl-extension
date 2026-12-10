-- Migrasi 006: Optimasi Auth RLS Initialization Plan (001 - 004)
-- Mengganti auth.uid() menjadi (SELECT auth.uid()) agar PostgreSQL mengevaluasi identitas pengguna 1x per kueri (Auth RLS InitPlan)
-- Idempoten & Non-Destruktif (CR-20261211-v1-12-0)

-- 1. public.users
DROP POLICY IF EXISTS users_select_own ON public.users;
CREATE POLICY users_select_own ON public.users
  FOR SELECT USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS users_insert_own ON public.users;
CREATE POLICY users_insert_own ON public.users
  FOR INSERT WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS users_update_own ON public.users;
CREATE POLICY users_update_own ON public.users
  FOR UPDATE USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- 2. public.user_gear
DROP POLICY IF EXISTS user_gear_all_own ON public.user_gear;
CREATE POLICY user_gear_all_own ON public.user_gear
  FOR ALL USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 3. public.watchlists
DROP POLICY IF EXISTS watchlists_all_own ON public.watchlists;
CREATE POLICY watchlists_all_own ON public.watchlists
  FOR ALL USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 4. public.bundles
DROP POLICY IF EXISTS bundles_all_own ON public.bundles;
CREATE POLICY bundles_all_own ON public.bundles
  FOR ALL USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 5. public.bundle_items
DROP POLICY IF EXISTS bundle_items_all_own ON public.bundle_items;
CREATE POLICY bundle_items_all_own ON public.bundle_items
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.bundles b
      WHERE b.id = bundle_items.bundle_id AND b.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bundles b
      WHERE b.id = bundle_items.bundle_id AND b.user_id = (SELECT auth.uid())
    )
  );

-- 6. public.keyword_sessions
DROP POLICY IF EXISTS keyword_sessions_all_own ON public.keyword_sessions;
CREATE POLICY keyword_sessions_all_own ON public.keyword_sessions
  FOR ALL USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7. public.seller_projects
DROP POLICY IF EXISTS seller_projects_select_own ON public.seller_projects;
CREATE POLICY seller_projects_select_own ON public.seller_projects
  FOR SELECT USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS seller_projects_insert_own ON public.seller_projects;
CREATE POLICY seller_projects_insert_own ON public.seller_projects
  FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS seller_projects_update_own ON public.seller_projects;
CREATE POLICY seller_projects_update_own ON public.seller_projects
  FOR UPDATE USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS seller_projects_delete_own ON public.seller_projects;
CREATE POLICY seller_projects_delete_own ON public.seller_projects
  FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- 8. public.shop_research_snapshots
DROP POLICY IF EXISTS shop_research_select_own ON public.shop_research_snapshots;
CREATE POLICY shop_research_select_own ON public.shop_research_snapshots
  FOR SELECT USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS shop_research_insert_own ON public.shop_research_snapshots;
CREATE POLICY shop_research_insert_own ON public.shop_research_snapshots
  FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS shop_research_update_own ON public.shop_research_snapshots;
CREATE POLICY shop_research_update_own ON public.shop_research_snapshots
  FOR UPDATE USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS shop_research_delete_own ON public.shop_research_snapshots;
CREATE POLICY shop_research_delete_own ON public.shop_research_snapshots
  FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- 9. public.market_history_snapshots
DROP POLICY IF EXISTS market_history_select_own ON public.market_history_snapshots;
CREATE POLICY market_history_select_own ON public.market_history_snapshots
  FOR SELECT USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS market_history_insert_own ON public.market_history_snapshots;
CREATE POLICY market_history_insert_own ON public.market_history_snapshots
  FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS market_history_update_own ON public.market_history_snapshots;
CREATE POLICY market_history_update_own ON public.market_history_snapshots
  FOR UPDATE USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS market_history_delete_own ON public.market_history_snapshots;
CREATE POLICY market_history_delete_own ON public.market_history_snapshots
  FOR DELETE USING ((SELECT auth.uid()) = user_id);
