-- ============================================================
-- DANGER — wipes the ENTIRE LIMS backend in this Supabase project.
--
-- What it removes (cannot be undone):
--   * every table, view and function this project created in the
--     `public` schema (all COCs, samples, results, audit log, users …)
--   * the `demo` schema (db/11_demo_data.sql) and its nightly cron job
--   * the on_auth_user_created trigger on auth.users
--   * EVERY Supabase Auth account (auth.users) — nobody can sign in
--     afterwards until you create accounts again
--
-- What it keeps: the project itself, its URL and API keys, Auth
-- settings (sign-up / confirm-email switches, Site URL), extensions,
-- and Supabase's own schemas (auth, storage, realtime, …).
--
-- Use it to rebuild from a clean slate, then run db/01 → db/11 in
-- order. Take a backup first if anything in the database matters.
--
-- Run in: Supabase Dashboard → SQL Editor (runs as `postgres`).
-- ============================================================

BEGIN;

-- 1. Nightly demo-reset cron job (only exists if db/11 was run).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'lims-demo-nightly-reset';
  END IF;
END $$;

-- 2. Demo schema (snapshot tables + reset function).
DROP SCHEMA IF EXISTS demo CASCADE;

-- 3. Signup trigger lives on auth.users, so dropping public functions
--    alone would leave it dangling.
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

-- 4. Every table / view / function in `public` that is not owned by an
--    extension. Tables first (CASCADE takes their triggers, policies,
--    indexes, FKs and realtime-publication membership with them).
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT c.oid, c.relname, c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d
                      WHERE d.classid = 'pg_class'::regclass
                        AND d.objid = c.oid AND d.deptype = 'e')
  LOOP
    IF r.relkind = 'v' THEN
      EXECUTE format('DROP VIEW IF EXISTS public.%I CASCADE', r.relname);
    ELSIF r.relkind = 'm' THEN
      EXECUTE format('DROP MATERIALIZED VIEW IF EXISTS public.%I CASCADE', r.relname);
    ELSE
      EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE', r.relname);
    END IF;
    RAISE NOTICE 'dropped %', r.relname;
  END LOOP;

  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d
                      WHERE d.classid = 'pg_proc'::regclass
                        AND d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s CASCADE', r.sig);
    RAISE NOTICE 'dropped function %', r.sig;
  END LOOP;
END $$;

-- 5. All Auth accounts. Cascades to auth.identities, sessions and
--    refresh tokens, so every signed-in browser is logged out.
DELETE FROM auth.users;

COMMIT;

-- Check: both lists should come back empty.
SELECT 'table' AS kind, tablename AS name FROM pg_tables WHERE schemaname = 'public'
UNION ALL
SELECT 'auth user', email FROM auth.users;
