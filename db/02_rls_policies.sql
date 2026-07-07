-- ============================================================
-- Phase 2.3.d — Row Level Security policies
--
-- Re-enables RLS on all 9 tables (Phase 2.2 had DISABLE-d them so
-- the anon key could read/write while Supabase Auth was not yet
-- live) and installs role-based policies.
--
-- Role matrix (matches the README "Roles & Permissions" section):
--   STAFF       lab tech     — read everything; enter / amend results;
--                              read own audit only
--   ADMIN       lab manager  — STAFF + create / edit COCs + add samples +
--                              edit methods + manage non-SUPER_ADMIN users +
--                              send notifications + see all audit
--   SUPER_ADMIN sys admin    — ADMIN + create / archive methods +
--                              promote to SUPER_ADMIN
--
-- Linking model: public.users.id may be either a UUID (rows minted by
-- the on_auth_user_created trigger) or a legacy short string like 'u1'
-- (rows that were seeded before Supabase Auth was wired up). Either
-- way, the canonical identifier for the *current* request is the JWT
-- email, looked up through public.current_user_id() below. Existing
-- FK references (coc.created_by, audit_log.user_id, …) still point
-- at whatever id was stored at write time; the helpers compare to
-- that, not to auth.uid().
--
-- Idempotency: every CREATE OR REPLACE / DROP POLICY IF EXISTS pair
-- makes this whole file safe to re-run after edits.
-- ============================================================

-- ------------------------------------------------------------
-- Helpers
-- ------------------------------------------------------------
-- SECURITY DEFINER lets these read public.users even when the calling
-- session has no SELECT policy on that table (which would otherwise
-- recurse infinitely once the users_select policy itself calls one of
-- these). Functions are STABLE so PostgreSQL can cache the result for
-- the duration of a single statement.
CREATE OR REPLACE FUNCTION public.current_user_id()
RETURNS TEXT
LANGUAGE SQL
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT id FROM public.users
  WHERE email = (auth.jwt() ->> 'email')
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
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_super()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT public.current_user_role() IN ('ADMIN', 'SUPER_ADMIN');
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT public.current_user_role() = 'SUPER_ADMIN';
$$;

-- ============================================================
-- users
-- ============================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS users_select ON public.users;
CREATE POLICY users_select ON public.users
  FOR SELECT TO authenticated USING (true);
-- ^ Every authenticated session can read the full user list — UserPg,
--   the audit avatars, the assignee dropdowns all need it. Whether
--   STAFF *sees the Users tab* is a UI decision in App.tsx, not a
--   DB decision.

DROP POLICY IF EXISTS users_insert ON public.users;
CREATE POLICY users_insert ON public.users
  FOR INSERT TO authenticated WITH CHECK (false);
-- ^ Direct INSERT from the browser is blocked outright. The only
--   legitimate path is the on_auth_user_created trigger, which runs
--   SECURITY DEFINER and bypasses RLS — so signup still works.

DROP POLICY IF EXISTS users_update ON public.users;
CREATE POLICY users_update ON public.users
  FOR UPDATE TO authenticated
  USING (id = public.current_user_id() OR public.is_admin_or_super());
-- ^ A user can edit their own row (profile fields); ADMIN+ can edit
--   anybody. Fine-grained restrictions (e.g. "STAFF can change own
--   name but not own role") stay in App.tsx — the DB allows the
--   write, the UI hides the control.

-- No DELETE policy: UserPg deactivates (account_status='SUSPENDED',
-- Phase 2.3.g; was is_active=false) instead.

-- ============================================================
-- analytical_method
-- ============================================================
ALTER TABLE public.analytical_method ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS method_select ON public.analytical_method;
CREATE POLICY method_select ON public.analytical_method
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS method_insert ON public.analytical_method;
CREATE POLICY method_insert ON public.analytical_method
  FOR INSERT TO authenticated WITH CHECK (public.is_admin_or_super());

DROP POLICY IF EXISTS method_update ON public.analytical_method;
CREATE POLICY method_update ON public.analytical_method
  FOR UPDATE TO authenticated USING (public.is_admin_or_super());

-- No DELETE: methods are archived (is_archived=true), not removed.

-- ============================================================
-- method_parameter
-- ============================================================
ALTER TABLE public.method_parameter ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mp_select ON public.method_parameter;
CREATE POLICY mp_select ON public.method_parameter
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS mp_insert ON public.method_parameter;
CREATE POLICY mp_insert ON public.method_parameter
  FOR INSERT TO authenticated WITH CHECK (public.is_admin_or_super());

-- No UPDATE / DELETE: method_parameter is append-only — every version
-- bump appends new rows with new ids, so old version params stay frozen.

-- ============================================================
-- coc
-- ============================================================
ALTER TABLE public.coc ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS coc_select ON public.coc;
CREATE POLICY coc_select ON public.coc
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS coc_insert ON public.coc;
CREATE POLICY coc_insert ON public.coc
  FOR INSERT TO authenticated WITH CHECK (true);
-- ^ STAFF must be able to create a COC: the typical workflow is the
--   tech receives samples from a client at the bench and starts the
--   chain-of-custody form right there. Locking creation to ADMIN+
--   would force every intake to wait on a manager and break the
--   day-to-day flow. README's role table does not list COC creation
--   as an ADMIN-only privilege — ADMIN's COC-specific powers are
--   "Edit COC details and add samples" (see coc_update below).

DROP POLICY IF EXISTS coc_update ON public.coc;
CREATE POLICY coc_update ON public.coc
  FOR UPDATE TO authenticated USING (public.is_admin_or_super());

-- No DELETE: COCs are permanent records.

-- ============================================================
-- sample
-- ============================================================
ALTER TABLE public.sample ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sample_select ON public.sample;
CREATE POLICY sample_select ON public.sample
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS sample_insert ON public.sample;
CREATE POLICY sample_insert ON public.sample
  FOR INSERT TO authenticated WITH CHECK (true);
-- ^ Mirrors coc_insert: a STAFF-created COC has to be allowed to
--   land its samples too, otherwise the create call fails on the
--   second statement and the COC is left orphan. The ADMIN-only
--   "Edit COC → Add new samples" path uses the same INSERT —
--   role restriction lives in the UI gating that button.

DROP POLICY IF EXISTS sample_update ON public.sample;
CREATE POLICY sample_update ON public.sample
  FOR UPDATE TO authenticated USING (true);
-- ^ Amount editing (initial_amount / amount_unit) is operational; any
--   STAFF on the bench can record it.

-- No DELETE.

-- ============================================================
-- test
-- ============================================================
ALTER TABLE public.test ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS test_select ON public.test;
CREATE POLICY test_select ON public.test
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS test_insert ON public.test;
CREATE POLICY test_insert ON public.test
  FOR INSERT TO authenticated WITH CHECK (true);
-- ^ Tests get created in three places, all of which the UI gates by
--   role: the COC-create dialog (ADMIN+), CocPg "Add samples" path
--   (ADMIN+), and ResultsPg "+ Add Method" (ADMIN+). At the DB layer
--   we allow any authenticated INSERT — the role check is in App.tsx.
--   Also: onVoidTest mints a replacement PENDING test from any
--   STAFF session, and we want that path to keep working.

DROP POLICY IF EXISTS test_update ON public.test;
CREATE POLICY test_update ON public.test
  FOR UPDATE TO authenticated USING (true);
-- ^ STAFF flips PENDING → COMPLETED via result entry; voiding is also
--   STAFF-allowed; ADMIN+ may amend amount_used.

DROP POLICY IF EXISTS test_delete ON public.test;
CREATE POLICY test_delete ON public.test
  FOR DELETE TO authenticated USING (public.is_admin_or_super());
-- ^ README: "Removing an Incorrect Test" is ADMIN/SUPER_ADMIN only,
--   and only allowed when zero results are attached (UI enforces that).

-- ============================================================
-- result
-- ============================================================
ALTER TABLE public.result ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS result_select ON public.result;
CREATE POLICY result_select ON public.result
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS result_insert ON public.result;
CREATE POLICY result_insert ON public.result
  FOR INSERT TO authenticated WITH CHECK (true);
-- ^ Entering results is the core STAFF action.

DROP POLICY IF EXISTS result_update ON public.result;
CREATE POLICY result_update ON public.result
  FOR UPDATE TO authenticated USING (true);
-- ^ Amend is STAFF-allowed (it preserves original_value, so it's
--   never destructive). Immutable column protection is handled in
--   src/api/results.ts (the toRow patch in amendResult only sends
--   the amendment fields, not id / test_id / param_name / unit /
--   guideline_*_snapshot / created_at).

-- No DELETE: results are immutable. Corrections go through amend.

-- ============================================================
-- audit_log
-- ============================================================
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_select ON public.audit_log;
CREATE POLICY audit_select ON public.audit_log
  FOR SELECT TO authenticated
  USING (user_id = public.current_user_id() OR public.is_admin_or_super());
-- ^ README: "STAFF Visibility — STAFF users only see their own audit
--   entries. ADMIN and SUPER_ADMIN see all entries."

DROP POLICY IF EXISTS audit_insert ON public.audit_log;
CREATE POLICY audit_insert ON public.audit_log
  FOR INSERT TO authenticated WITH CHECK (true);

-- No UPDATE / DELETE: audit_log is append-only by GLP requirement.

-- ============================================================
-- notification
-- ============================================================
ALTER TABLE public.notification ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notif_select ON public.notification;
CREATE POLICY notif_select ON public.notification
  FOR SELECT TO authenticated
  USING (
    recipient_id IS NULL                          -- broadcasts
    OR recipient_id = public.current_user_id()    -- mine
    OR sender_id    = public.current_user_id()    -- ones I sent
    OR public.is_admin_or_super()                 -- admin sees all
  );

DROP POLICY IF EXISTS notif_insert ON public.notification;
CREATE POLICY notif_insert ON public.notification
  FOR INSERT TO authenticated WITH CHECK (true);
-- ^ System messages (test completed, exceedance) come from any session;
--   admin-sent broadcasts come from ADMIN+. Role check in UI.

DROP POLICY IF EXISTS notif_update ON public.notification;
CREATE POLICY notif_update ON public.notification
  FOR UPDATE TO authenticated
  USING (recipient_id = public.current_user_id() OR public.is_admin_or_super());
-- ^ Mark-read on own notifs; ADMIN+ also clears broadcasts on
--   markAllRead.

-- No DELETE: notifications are kept for the audit trail.

-- ============================================================
-- END Phase 2.3.d
-- ============================================================
