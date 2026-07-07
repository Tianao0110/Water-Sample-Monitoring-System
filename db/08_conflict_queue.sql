-- ============================================================
-- Phase 3.3 — Conflict resolution queue
--
-- The append-only + optimistic-concurrency layers (Phase 3.1) already
-- guarantee no scientific data is ever silently overwritten: when two
-- people amend the same result, the second amend runs
-- WHERE record_version = <expected>, matches 0 rows, and the API throws
-- StaleWriteError. Until now the losing edit was just dropped with a
-- "refresh and try again" toast.
--
-- This table is Layer 3 — human resolution (see DATA_INTEGRITY.md
-- §Data Conflict Resolution). The losing amend is captured here: the
-- value the user tried to write, the record_version they were working
-- from, and a snapshot of the server value that beat them — so an ADMIN
-- can decide Keep Mine / Keep Server / New Value instead of the work
-- being lost.
--
-- Scope: result amendments only (the scientific-data conflict). Test
-- status / amount stale-writes stay a plain toast.
--
-- Additive migration — creates one new table and its policies, touches
-- nothing existing, so unlike 07 it does not break an already-deployed
-- build. Idempotent: CREATE TABLE IF NOT EXISTS + DROP POLICY/CREATE.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.conflict_queue (
    id                 VARCHAR(36)  PRIMARY KEY,
    table_name         VARCHAR(50)  NOT NULL DEFAULT 'result',
    record_id          VARCHAR(36)  NOT NULL,
    param_name         VARCHAR(255),
    -- "Mine": the amendment that lost the optimistic-concurrency race.
    -- It was NEVER persisted to the result row — it only exists here.
    attempted_value    TEXT         NOT NULL,
    attempted_reason   TEXT,
    base_version       INT          NOT NULL,
    attempted_by       VARCHAR(36)  NOT NULL REFERENCES public.users(id),
    attempted_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- "Server": snapshot of the winning result row at detection time.
    server_value       TEXT         NOT NULL,
    server_version     INT          NOT NULL,
    server_amended_by  VARCHAR(36)  REFERENCES public.users(id),
    -- Resolution.
    status             VARCHAR(20)  NOT NULL DEFAULT 'OPEN',
    resolution         VARCHAR(20),
    resolved_value     TEXT,
    resolved_by        VARCHAR(36)  REFERENCES public.users(id),
    resolved_reason    TEXT,
    resolved_at        TIMESTAMP,
    created_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_conflict_status CHECK (status IN ('OPEN', 'RESOLVED')),
    CONSTRAINT chk_conflict_resolution
      CHECK (resolution IS NULL OR resolution IN ('KEEP_MINE', 'KEEP_SERVER', 'NEW_VALUE'))
);
CREATE INDEX IF NOT EXISTS idx_conflict_status ON public.conflict_queue(status);

-- ------------------------------------------------------------
-- RLS: admins resolve; you can see your own filed conflicts; the losing
-- writer (any authenticated session) can file one.
-- ------------------------------------------------------------
ALTER TABLE public.conflict_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS conflict_select ON public.conflict_queue;
CREATE POLICY conflict_select ON public.conflict_queue
  FOR SELECT TO authenticated
  USING (public.is_admin_or_super() OR attempted_by = public.current_user_id());
-- ^ ADMIN+ see the whole queue (they resolve it). A STAFF user can see
--   the conflicts they themselves filed, so their own client can show
--   "sent for review" state — but not other people's conflicts.

DROP POLICY IF EXISTS conflict_insert ON public.conflict_queue;
CREATE POLICY conflict_insert ON public.conflict_queue
  FOR INSERT TO authenticated WITH CHECK (true);
-- ^ The session whose amend just lost the race files the conflict; that
--   can be any authenticated user (STAFF included). Filing is not a
--   privileged action, so no role check.

DROP POLICY IF EXISTS conflict_update ON public.conflict_queue;
CREATE POLICY conflict_update ON public.conflict_queue
  FOR UPDATE TO authenticated USING (public.is_admin_or_super());
-- ^ Only ADMIN+ resolves. The actual result amendment written on resolve
--   is governed separately by the existing result_update policy.

-- No DELETE: a resolved conflict stays as an audit record of the decision.

-- ============================================================
-- END Phase 3.3
-- ============================================================
