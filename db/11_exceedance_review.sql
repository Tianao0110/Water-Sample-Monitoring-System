-- ============================================================
-- Phase 3.7 — Exceedance review
--
-- A result over its guideline is not broadcast to the whole lab any
-- more. Instead it opens a review on that test:
--
--   1. Results with exceedances are submitted (or an amendment pushes a
--      value over its guideline) → the client opens a review and
--      notifies the reviewers (every active ADMIN and SUPER_ADMIN).
--   2. A reviewer re-checks the raw data, amends values if needed, and
--      completes the review. The outcome is decided by the values at
--      that moment:
--        STILL_EXCEEDS  — confirmed as-is, or corrected but still high /
--                         low → one notification to the SUPER_ADMIN(s).
--        BACK_IN_RANGE  — corrected into range → one notification to the
--                         technician who entered the data.
--
-- One review per test covers every exceeding parameter of that test. At
-- most one review per test can be OPEN at a time; a closed review is
-- immutable (it is part of the audit record).
--
-- Idempotent: CREATE … IF NOT EXISTS, DROP POLICY IF EXISTS before CREATE.
-- Run after 01–10.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.exceedance_review (
    id              VARCHAR(36)  PRIMARY KEY,
    test_id         VARCHAR(36)  NOT NULL REFERENCES public.test(id),
    status          VARCHAR(10)  NOT NULL DEFAULT 'OPEN',
    -- Snapshot of what was flagged when the review opened, e.g.
    -- "Fe TM = 528 ppb (guideline <= 300); Pb TM = 12 ppb (guideline <= 10)".
    flagged_params  TEXT         NOT NULL,
    opened_by       VARCHAR(36)  NOT NULL REFERENCES public.users(id),
    opened_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    outcome         VARCHAR(20),
    review_note     TEXT,
    reviewed_by     VARCHAR(36)  REFERENCES public.users(id),
    reviewed_at     TIMESTAMP,
    CONSTRAINT chk_review_status  CHECK (status IN ('OPEN', 'CLOSED')),
    CONSTRAINT chk_review_outcome CHECK (outcome IS NULL OR outcome IN ('STILL_EXCEEDS', 'BACK_IN_RANGE')),
    -- CLOSED ⇔ outcome, reviewer and time are all recorded.
    CONSTRAINT chk_review_closed  CHECK (
      (status = 'OPEN'   AND outcome IS NULL     AND reviewed_by IS NULL     AND reviewed_at IS NULL) OR
      (status = 'CLOSED' AND outcome IS NOT NULL AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_review_test ON public.exceedance_review(test_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_review_open_per_test
  ON public.exceedance_review(test_id) WHERE status = 'OPEN';

ALTER TABLE public.exceedance_review ENABLE ROW LEVEL SECURITY;

-- Everyone in the lab can see review status on the Results tab.
DROP POLICY IF EXISTS review_select ON public.exceedance_review;
CREATE POLICY review_select ON public.exceedance_review
  FOR SELECT TO authenticated USING (true);

-- Whoever submits the exceeding results opens the review, in their own name.
DROP POLICY IF EXISTS review_insert ON public.exceedance_review;
CREATE POLICY review_insert ON public.exceedance_review
  FOR INSERT TO authenticated
  WITH CHECK (opened_by = public.current_user_id() AND status = 'OPEN');

-- Only reviewers close a review, only while it is open, and only in their
-- own name.
DROP POLICY IF EXISTS review_update ON public.exceedance_review;
CREATE POLICY review_update ON public.exceedance_review
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_super() AND status = 'OPEN')
  WITH CHECK (public.is_admin_or_super() AND reviewed_by = public.current_user_id());

-- Same ACTIVE-account gate as every other table (db/10).
DROP POLICY IF EXISTS active_only ON public.exceedance_review;
CREATE POLICY active_only ON public.exceedance_review
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.is_active_user()) WITH CHECK (public.is_active_user());

-- ============================================================
-- END Phase 3.7
-- ============================================================
