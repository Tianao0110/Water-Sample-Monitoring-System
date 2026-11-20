-- ============================================================
-- Phase 3.6 — Account status and role changes enforced in Postgres
--
-- Two rules must hold even for a client that calls the REST API directly
-- instead of going through the UI:
--
--   1. "Only ACTIVE accounts may use the app." Supabase Auth knows
--      nothing about account_status, so a PENDING self-signup still gets
--      a real session token. App.tsx (resolveProfile) signs it out, but
--      only the database can stop it from calling the API.
--
--   2. "You cannot change your own role." users_update lets a user
--      UPDATE their own row, so without a column guard that UPDATE could
--      set `role` or `account_status`.
--
-- Without both, anyone with the public URL could sign up and then run
--   supabase.from('users').update({ role: 'SUPER_ADMIN',
--                                   account_status: 'ACTIVE' })
--          .eq('email', '<their email>')
-- to become SUPER_ADMIN without anyone approving them.
--
-- Fixes, all enforced in Postgres:
--   a. current_user_id() / current_user_role() resolve only ACTIVE
--      accounts. Every RLS policy and RPC built on them (is_admin_or_super,
--      try_claim_test, …) now treats a PENDING / SUSPENDED session as
--      "nobody".
--   b. RESTRICTIVE "active_only" policies on every table AND-gate the
--      existing permissive policies (e.g. coc_insert WITH CHECK (true)).
--      One exception: a non-active user may still SELECT their own users
--      row, so the login screen can say "awaiting approval".
--   c. guard_user_privileged_columns trigger: role / account_status /
--      email / id changes need ADMIN+, nobody changes their own role or
--      status, and only a SUPER_ADMIN can grant SUPER_ADMIN or modify a
--      SUPER_ADMIN account. Trusted contexts with no end-user JWT (SQL
--      Editor, pg_cron, service-role key) are not restricted.
--   d. audit_log rows can only be written under your own user_id, so
--      one user cannot forge audit entries in another's name.
--
-- Idempotent: CREATE OR REPLACE / DROP … IF EXISTS before CREATE.
-- Run after 01–09.
-- ============================================================

-- ------------------------------------------------------------
-- a. Identity helpers resolve ACTIVE accounts only.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_id()
RETURNS TEXT
LANGUAGE SQL
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT id FROM public.users
  WHERE email = (auth.jwt() ->> 'email')
    AND account_status = 'ACTIVE'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE SQL
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT role FROM public.users
  WHERE email = (auth.jwt() ->> 'email')
    AND account_status = 'ACTIVE'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT public.current_user_id() IS NOT NULL;
$$;

-- ------------------------------------------------------------
-- b. RESTRICTIVE policies: a session must belong to an ACTIVE account.
-- ------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'coc', 'sample', 'test', 'result', 'audit_log', 'notification',
    'conflict_queue', 'analytical_method', 'method_parameter'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS active_only ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY active_only ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      'USING (public.is_active_user()) WITH CHECK (public.is_active_user())', tbl);
  END LOOP;
END $$;

-- users: non-active accounts may read only their own row (so LoginPg can
-- show "awaiting approval" / "deactivated"), and may not update anything.
DROP POLICY IF EXISTS active_only_select ON public.users;
CREATE POLICY active_only_select ON public.users
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.is_active_user() OR email = (auth.jwt() ->> 'email'));

DROP POLICY IF EXISTS active_only_update ON public.users;
CREATE POLICY active_only_update ON public.users
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.is_active_user()) WITH CHECK (public.is_active_user());

-- ------------------------------------------------------------
-- c. Privileged columns on users.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_user_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me   TEXT := public.current_user_id();
  v_role TEXT := public.current_user_role();
BEGIN
  -- No end-user JWT → SQL Editor, pg_cron, or the service-role key.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'users.id cannot be changed' USING ERRCODE = '42501';
  END IF;

  IF NEW.role           IS NOT DISTINCT FROM OLD.role
     AND NEW.account_status IS NOT DISTINCT FROM OLD.account_status
     AND NEW.email          IS NOT DISTINCT FROM OLD.email THEN
    RETURN NEW;  -- only profile fields (names) changed
  END IF;

  IF v_role IS NULL OR v_role NOT IN ('ADMIN', 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'Only an administrator can change role, status or email'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.id = v_me AND (NEW.role IS DISTINCT FROM OLD.role
                        OR NEW.account_status IS DISTINCT FROM OLD.account_status) THEN
    RAISE EXCEPTION 'You cannot change your own role or account status'
      USING ERRCODE = '42501';
  END IF;

  IF v_role <> 'SUPER_ADMIN' AND (OLD.role = 'SUPER_ADMIN' OR NEW.role = 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'Only a SUPER_ADMIN can grant SUPER_ADMIN or modify a SUPER_ADMIN account'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_user_privileged_columns ON public.users;
CREATE TRIGGER guard_user_privileged_columns
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_privileged_columns();

-- Trigger functions don't need to be callable over the REST API.
REVOKE EXECUTE ON FUNCTION public.guard_user_privileged_columns() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------
-- d. Audit entries are written under your own identity only.
-- ------------------------------------------------------------
DROP POLICY IF EXISTS audit_insert_self ON public.audit_log;
CREATE POLICY audit_insert_self ON public.audit_log
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (user_id = public.current_user_id());

-- ============================================================
-- END Phase 3.6
-- ============================================================
