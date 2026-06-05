-- ============================================================
-- Phase 3.0 — Input Claim Lock (pessimistic UI layer)
--
-- Adds two columns to public.test (claimed_by / claimed_at) plus
-- two RPC functions that gate them. Full design rationale lives
-- in DATA_INTEGRITY.md § "Phase 3.0: Input Claim Lock".
--
-- Depends on the helpers installed by 02_rls_policies.sql
-- (current_user_id, is_super_admin). Run that file first.
--
-- Idempotent: every statement uses IF NOT EXISTS / OR REPLACE,
-- so re-running after edits is safe.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Columns + index
-- ------------------------------------------------------------
ALTER TABLE public.test
  ADD COLUMN IF NOT EXISTS claimed_by VARCHAR(36) REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMP;

-- Supports the "find stale claims" cleanup query if we ever surface
-- one; not on the hot path (atomic claim hits the PK).
CREATE INDEX IF NOT EXISTS idx_test_claim
  ON public.test (claimed_by, claimed_at);

-- ------------------------------------------------------------
-- 2. try_claim_test() — atomic claim attempt
--
-- Returns exactly one row: (success, claimed_by, claimed_at).
--   success=TRUE   — caller now owns the claim; fields echo caller + NOW().
--   success=FALSE  — somebody else holds it; fields expose the current
--                     owner so the UI can render "Locked by X until HH:MM".
--
-- Self re-acquire is silent: if claimed_by already = caller, the UPDATE
-- still matches and just refreshes claimed_at — no UI warning, no
-- "locked by yourself" weirdness when the user reopens the dialog.
--
-- SECURITY DEFINER so it can read users.email → users.id even under
-- the RLS policies installed in Phase 2.3.d.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.try_claim_test(
  p_test_id     TEXT,
  p_ttl_seconds INT DEFAULT 180
)
RETURNS TABLE (success BOOLEAN, claimed_by TEXT, claimed_at TIMESTAMP)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := public.current_user_id();
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'try_claim_test: not authenticated';
  END IF;

  UPDATE public.test t
  SET claimed_by = v_me,
      claimed_at = NOW()
  WHERE t.id = p_test_id
    AND (t.claimed_by IS NULL
         OR t.claimed_by = v_me
         OR t.claimed_at < NOW() - (p_ttl_seconds || ' seconds')::INTERVAL);

  IF FOUND THEN
    RETURN QUERY SELECT TRUE, v_me, NOW()::TIMESTAMP;
  ELSE
    -- Explicit ::TEXT cast: public.test.claimed_by is VARCHAR(36), and
    -- RETURNS TABLE declares TEXT. Without the cast Postgres raises
    -- 42804 "structure of query does not match function result type"
    -- only on this branch (the success branch uses v_me which is
    -- already declared TEXT).
    RETURN QUERY
      SELECT FALSE, t.claimed_by::TEXT, t.claimed_at
      FROM public.test t
      WHERE t.id = p_test_id;
  END IF;
END;
$$;

-- ------------------------------------------------------------
-- 3. force_release_test_claim() — SUPER_ADMIN escape valve
--
-- Clears the lock unconditionally and returns the previous owner
-- so the calling client can write an audit_log row attributing the
-- override. The audit row is the caller's responsibility — this
-- function only mutates the test row.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.force_release_test_claim(
  p_test_id TEXT
)
RETURNS TABLE (previous_owner TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev TEXT;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'force_release_test_claim: SUPER_ADMIN only';
  END IF;

  SELECT t.claimed_by INTO v_prev
  FROM public.test t
  WHERE t.id = p_test_id;

  UPDATE public.test
  SET claimed_by = NULL,
      claimed_at = NULL
  WHERE id = p_test_id;

  RETURN QUERY SELECT v_prev;
END;
$$;

-- ------------------------------------------------------------
-- 4. refresh_test_claim() — JWT-gated heartbeat
--
-- The old client-side path was `update test set claimed_at = now()
-- where id = ? and claimed_by = <userId>`, with userId supplied by
-- the caller. Anyone authenticated could pass another user's id and
-- extend their claim. This RPC closes the gap: the holder is read
-- from current_user_id() server-side, never from the request body.
-- Returns TRUE if we still owned the lock, FALSE otherwise.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refresh_test_claim(
  p_test_id TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := public.current_user_id();
BEGIN
  IF v_me IS NULL THEN
    RETURN FALSE;
  END IF;
  UPDATE public.test
  SET claimed_at = NOW()
  WHERE id = p_test_id AND claimed_by = v_me;
  RETURN FOUND;
END;
$$;

-- ------------------------------------------------------------
-- 5. release_test_claim() — JWT-gated explicit release
--
-- Same threat model as refresh_test_claim: without server-side
-- guard, an authenticated client could pass another user's id to
-- release their lock and race to claim. SECURITY DEFINER + the
-- column-level GRANT lockdown below make this RPC the only path
-- that can touch claimed_by/claimed_at as a non-SUPER_ADMIN caller.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_test_claim(
  p_test_id TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := public.current_user_id();
BEGIN
  IF v_me IS NULL THEN
    RETURN FALSE;
  END IF;
  UPDATE public.test
  SET claimed_by = NULL, claimed_at = NULL
  WHERE id = p_test_id AND claimed_by = v_me;
  RETURN FOUND;
END;
$$;

-- ------------------------------------------------------------
-- 6. Grants
-- ------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.try_claim_test(TEXT, INT)         TO authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_test_claim(TEXT)          TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_test_claim(TEXT)          TO authenticated;
GRANT EXECUTE ON FUNCTION public.force_release_test_claim(TEXT)    TO authenticated;

-- ------------------------------------------------------------
-- 7. Column-level UPDATE lockdown — defense in depth
--
-- The RPCs above only matter if the direct table UPDATE path is
-- closed; otherwise an attacker can sidestep them with
-- `supabase.from('test').update({claimed_by: null}).eq('id', ?)`
-- and the existing test_update RLS (USING true) would let it
-- through. Revoking table-wide UPDATE and re-granting on the
-- operational columns only means claimed_by / claimed_at can be
-- written exclusively by the SECURITY DEFINER RPCs (which run as
-- the function owner and bypass column ACLs).
--
-- If a new mutable column is added to test, append it to the GRANT
-- list below. Forgetting will surface as "permission denied for
-- column X" the first time the app tries to write it.
-- ------------------------------------------------------------
REVOKE UPDATE ON public.test FROM authenticated;
GRANT UPDATE (status, voided_by, voided_at, void_reason, amount_used)
  ON public.test TO authenticated;

-- ============================================================
-- END Phase 3.0
-- ============================================================
