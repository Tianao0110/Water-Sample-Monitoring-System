-- ============================================================
-- Phase 2.3.g — Pending account approval
--
-- Closes the open-signup hole. The anon key ships in the browser
-- bundle, so anyone could call supabase.auth.signUp(...) and the
-- on_auth_user_created trigger would mint a LIVE (is_active = TRUE)
-- STAFF profile that could sign in immediately. Now new self-signups
-- land PENDING and CANNOT sign in until a SUPER_ADMIN approves them
-- in the in-app "Pending Reviews" tab.
--
-- Model change: the boolean users.is_active is replaced by a single
-- three-state column so one field answers "what state is this account
-- in?" with no ambiguity:
--
--   account_status = 'PENDING'    -- signed up, awaiting approval (no login)
--                  | 'ACTIVE'     -- approved; normal access
--                  | 'SUSPENDED'  -- deactivated by an admin (no login)
--
-- The login gate (src/App.tsx resolveProfile) allows ONLY 'ACTIVE'.
-- The admin-invite flow (src/api/users.ts inviteUser) flips the new
-- account to 'ACTIVE' immediately via an authenticated ADMIN+ updateUser
-- right after signUp, so invited users are never stuck PENDING.
--
-- This is the ONLY file you need to run on an existing database — it
-- supersedes the is_active column and rewrites the signup trigger.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS, guarded backfill / CHECK / drop,
-- CREATE OR REPLACE on the trigger function. Safe to re-run, and safe on
-- a fresh database where is_active may already be gone.
-- ============================================================

-- ------------------------------------------------------------
-- 1. New column (nullable first so the backfill can populate it).
-- ------------------------------------------------------------
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS account_status VARCHAR(20);

-- ------------------------------------------------------------
-- 2. Backfill from the old boolean, but only if is_active still exists
--    (it won't on a fresh DB created after this migration) and only for
--    rows not already set. TRUE -> ACTIVE, FALSE -> SUSPENDED.
-- ------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'users'
      AND column_name  = 'is_active'
  ) THEN
    UPDATE public.users
       SET account_status = CASE WHEN is_active THEN 'ACTIVE' ELSE 'SUSPENDED' END
     WHERE account_status IS NULL;
  END IF;
END $$;

-- ------------------------------------------------------------
-- 3. Any rows still NULL (a fresh DB with no is_active to read from)
--    default to PENDING — fail closed.
-- ------------------------------------------------------------
UPDATE public.users SET account_status = 'PENDING' WHERE account_status IS NULL;

-- ------------------------------------------------------------
-- 4. Enforce the column: default PENDING (so any direct INSERT that
--    forgets the column fails closed), NOT NULL, and a CHECK matching
--    the three allowed states.
-- ------------------------------------------------------------
ALTER TABLE public.users ALTER COLUMN account_status SET DEFAULT 'PENDING';
ALTER TABLE public.users ALTER COLUMN account_status SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_account_status'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT chk_account_status
      CHECK (account_status IN ('PENDING', 'ACTIVE', 'SUSPENDED'));
  END IF;
END $$;

-- ------------------------------------------------------------
-- 5. Swap the index from is_active to account_status, then drop the old
--    boolean column. Both guarded so a re-run is a no-op.
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_user_status ON public.users(account_status);
DROP INDEX IF EXISTS idx_user_active;
ALTER TABLE public.users DROP COLUMN IF EXISTS is_active;

-- ------------------------------------------------------------
-- 6. Self-signups land PENDING.
--
-- Replaces the Phase 2.3.c2 trigger body (which wrote is_active = TRUE).
-- Role stays hard-coded STAFF — the anon key cannot self-promote (any
-- role in signup metadata is ignored; promotion goes through the
-- authenticated, RLS-gated updateUser). CREATE OR REPLACE keeps the
-- existing on_auth_user_created trigger binding, so no DROP/CREATE
-- TRIGGER is needed here.
-- ------------------------------------------------------------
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

-- ============================================================
-- END Phase 2.3.g
-- ============================================================
