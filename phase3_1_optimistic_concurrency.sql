-- ============================================================
-- Phase 3.1 — Optimistic concurrency + FINAL COC immutability
--
-- Closes the two known races left by Phase 3.0 (see DATA_INTEGRITY.md
-- §Phase 3.0 → What Phase 3.0 Does NOT Solve):
--
--   1. force-release stale dialog: SUPER_ADMIN preempts user A's lock,
--      submits results, but A's open dialog still has its old form state
--      and Submits → previously this duplicated rows / clobbered status.
--   2. post-finalize submit: parent COC flipped to FINAL while A's
--      dialog stayed open → previously results landed on a frozen COC.
--
-- Three mechanisms:
--   (a) record_version column on test + result, auto-bumped on data
--       UPDATE by a BEFORE trigger. amendResult / updateTest in the API
--       layer send WHERE record_version = expected; mismatch returns
--       0 rows and the client throws StaleWriteError.
--   (b) reject_writes_on_final_coc trigger blocks data INSERT/UPDATE on
--       test + result whenever the resolved parent COC is FINAL. Claim
--       mutations (claimed_by / claimed_at on test) are exempt — locks
--       are operational, not scientific data.
--   (c) UNIQUE (test_id, param_name) on result so the duplicate-result
--       branch of race #1 is rejected by the DB instead of silently
--       producing two values for the same parameter.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS, CREATE OR REPLACE on functions,
-- DROP TRIGGER IF EXISTS before CREATE TRIGGER, UNIQUE constraint
-- guarded by NOT EXISTS lookup. Safe to re-run.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Version columns
-- ------------------------------------------------------------
ALTER TABLE public.test
  ADD COLUMN IF NOT EXISTS record_version INT NOT NULL DEFAULT 1;
ALTER TABLE public.result
  ADD COLUMN IF NOT EXISTS record_version INT NOT NULL DEFAULT 1;

-- ------------------------------------------------------------
-- 2. UNIQUE (test_id, param_name) on result
--
-- Two technicians entering values for the same test in stale
-- dialogs would each INSERT distinct id rows for "Fe TM" → reports
-- showed two values. With this constraint the second INSERT
-- raises 23505 and the API layer surfaces a clean error.
--
-- Guarded so re-running the file after the constraint already
-- exists isn't an error.
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_result_test_param'
  ) THEN
    ALTER TABLE public.result
      ADD CONSTRAINT uq_result_test_param UNIQUE (test_id, param_name);
  END IF;
END $$;

-- ------------------------------------------------------------
-- 3. record_version bump triggers
--
-- Result: every UPDATE is an amendment, always a data change → always bump.
-- Test: UPDATEs that touch only claimed_by / claimed_at are operational
--       (Phase 3.0 lock) and must NOT bump version — otherwise the next
--       legitimate amend would see a spurious version mismatch. We test
--       a ROW(...) comparison on the data columns; if none differ, the
--       version stays. INSERTs don't fire this trigger (version is 1 by
--       column default).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bump_result_version()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.record_version := OLD.record_version + 1;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.bump_test_version()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.status, NEW.voided_by, NEW.voided_at, NEW.void_reason, NEW.amount_used)
     IS DISTINCT FROM
     ROW(OLD.status, OLD.voided_by, OLD.voided_at, OLD.void_reason, OLD.amount_used)
  THEN
    NEW.record_version := OLD.record_version + 1;
  ELSE
    NEW.record_version := OLD.record_version;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bump_result_version_trigger ON public.result;
CREATE TRIGGER bump_result_version_trigger
  BEFORE UPDATE ON public.result
  FOR EACH ROW EXECUTE FUNCTION public.bump_result_version();

DROP TRIGGER IF EXISTS bump_test_version_trigger ON public.test;
CREATE TRIGGER bump_test_version_trigger
  BEFORE UPDATE ON public.test
  FOR EACH ROW EXECUTE FUNCTION public.bump_test_version();

-- ------------------------------------------------------------
-- 4. reject_writes_on_final_coc trigger
--
-- FINAL is the ISO 17025 / GLP "frozen record" state. Phase 3.0
-- gated this in the UI only (Input button hidden, Edit disabled)
-- — but a stale dialog left over from before finalization could
-- still bypass the gate, and RLS on result/test was USING(true).
-- This trigger enforces the rule at the DB layer.
--
-- For test, claim-only UPDATEs are exempt so lock release / heartbeat
-- still works on a finalized COC (operational state, not scientific
-- data). To genuinely edit a FINAL COC, SUPER_ADMIN must first
-- move it back to UNDER_REVIEW via the COC status dropdown.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reject_writes_on_final_coc()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_status         TEXT;
  v_is_data_change BOOLEAN := TRUE;  -- INSERTs are always data
BEGIN
  IF TG_TABLE_NAME = 'result' THEN
    SELECT c.coc_status INTO v_status
    FROM public.coc c
    JOIN public.sample s ON s.coc_id = c.id
    JOIN public.test   t ON t.sample_id = s.id
    WHERE t.id = COALESCE(NEW.test_id, OLD.test_id);
    -- All result mutations carry scientific data.
  ELSIF TG_TABLE_NAME = 'test' THEN
    SELECT c.coc_status INTO v_status
    FROM public.coc c
    JOIN public.sample s ON s.coc_id = c.id
    WHERE s.id = COALESCE(NEW.sample_id, OLD.sample_id);
    IF TG_OP = 'UPDATE' THEN
      v_is_data_change :=
        ROW(NEW.status, NEW.voided_by, NEW.voided_at, NEW.void_reason, NEW.amount_used)
        IS DISTINCT FROM
        ROW(OLD.status, OLD.voided_by, OLD.voided_at, OLD.void_reason, OLD.amount_used);
    END IF;
  END IF;

  IF v_status = 'FINAL' AND v_is_data_change THEN
    RAISE EXCEPTION 'COC is FINAL — data writes are blocked'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS reject_result_writes_on_final_coc ON public.result;
CREATE TRIGGER reject_result_writes_on_final_coc
  BEFORE INSERT OR UPDATE ON public.result
  FOR EACH ROW EXECUTE FUNCTION public.reject_writes_on_final_coc();

DROP TRIGGER IF EXISTS reject_test_writes_on_final_coc ON public.test;
CREATE TRIGGER reject_test_writes_on_final_coc
  BEFORE INSERT OR UPDATE ON public.test
  FOR EACH ROW EXECUTE FUNCTION public.reject_writes_on_final_coc();

-- ============================================================
-- END Phase 3.1
-- ============================================================
