-- ============================================================
-- Phase 3.2 — Realtime broadcast
--
-- Adds the tables whose changes other open sessions need to see live to
-- the Supabase Realtime publication. The client (src/App.tsx) subscribes
-- to postgres_changes on each and does a debounced refetch, so:
--   - test           → the "in use by X" claim lock appears / clears live
--                      on every open browser (Phase 3.0 was click-only).
--   - users          → the Pending Reviews account queue updates when a
--                      new sign-up lands, without a manual refresh.
--   - conflict_queue → filed conflicts appear for admins live.
--
-- Deliberately NOT added: result. Auto-refreshing result values would
-- keep every client's record_version fresh and thereby suppress the
-- Phase 3.3 stale-write conflicts we intentionally capture.
--
-- Realtime honours RLS: a client only receives change events for rows it
-- may SELECT, so conflict_queue events reach admins (and the filer),
-- matching db/08's policies.
--
-- Additive — only touches the publication membership. Idempotent: each
-- ADD TABLE is guarded so re-running is a no-op.
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='test') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.test;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='users') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.users;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='conflict_queue') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conflict_queue;
  END IF;
END $$;

-- ============================================================
-- END Phase 3.2
-- ============================================================
