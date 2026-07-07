-- ============================================================
-- Phase 2.3.c2 — admin invite flow
--
-- Replaces the on_auth_user_created trigger so it reads first_name /
-- last_name from auth.users.raw_user_meta_data (populated by the
-- inviteSupabase signUp call in src/api/users.ts). Role is INTENTIONALLY
-- not read from metadata — anyone with the anon key could otherwise call
-- signUp({ ..., data: { role: 'SUPER_ADMIN' } }) directly. Promotion
-- always goes through the authenticated client's updateUser() against
-- the users_update RLS policy (ADMIN+ only).
--
-- Prereqs:
--   - Supabase Dashboard → Authentication → Sign In / Providers → Email
--     → "Confirm email" turned OFF. Otherwise signUp leaves the new
--     auth.users row in an unconfirmed state and the user can't sign in
--     until they click an email link.
--
-- Idempotent: CREATE OR REPLACE on the function + DROP IF EXISTS + CREATE
-- on the trigger. Safe to re-run.
--
-- Updated in Phase 2.3.g: new self-signups now land account_status =
-- 'PENDING' (was is_active = TRUE) so they cannot sign in until a
-- SUPER_ADMIN approves them — see db/07_account_approval.sql, which is
-- the authoritative migration. This body is kept in sync so re-running
-- this file alone can't reopen the open-signup hole.
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_first TEXT := COALESCE(NEW.raw_user_meta_data->>'first_name', '');
  v_last  TEXT := COALESCE(NEW.raw_user_meta_data->>'last_name', '');
BEGIN
  INSERT INTO public.users (id, email, first_name, last_name, role, account_status)
  VALUES (NEW.id::TEXT, NEW.email, v_first, v_last, 'STAFF', 'PENDING');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================
-- END Phase 2.3.c2
-- ============================================================
