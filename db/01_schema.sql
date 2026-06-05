-- ============================================================
-- LIMS Database Schema (current state — all phases applied)
--
-- Fresh install order (all files live in db/):
--   01_schema.sql                  (this file)
--   02_rls_policies.sql            (Phase 2.3.d — RLS + helpers)
--   03_invite_trigger.sql          (Phase 2.3.c2 — auth user trigger)
--   04_claim_lock.sql              (Phase 3.0 — claim RPCs + column GRANTs)
--   05_optimistic_concurrency.sql  (Phase 3.1 — version bump + final-coc trigger)
--   06_seed_data.sql               (demo accounts + methods)
-- See ../SETUP.md for the full bootstrap walkthrough.
--
-- Existing installs: re-running this file on a DB that already has
-- these tables fails (no IF NOT EXISTS on CREATE TABLE). For
-- upgrades, run only the new migration file (db/04_, db/05_, …)
-- that ships with the version you're upgrading to. ../CHANGELOG.md
-- lists what each phase added.
-- ============================================================

CREATE TABLE users (
    id              VARCHAR(36) PRIMARY KEY,
    email           VARCHAR(255) NOT NULL UNIQUE,
    first_name      VARCHAR(100) NOT NULL,
    last_name       VARCHAR(100) NOT NULL,
    -- Phase 2.3.e dropped pwd_hash. Passwords are owned by Supabase Auth
    -- (auth.users.encrypted_password) and never mirrored into public.users.
    role            VARCHAR(20)  NOT NULL DEFAULT 'STAFF',
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_user_role CHECK (role IN ('SUPER_ADMIN', 'ADMIN', 'STAFF'))
);
CREATE INDEX idx_user_email ON users(email);
CREATE INDEX idx_user_active ON users(is_active);

CREATE TABLE coc (
    id                   VARCHAR(36) PRIMARY KEY,
    coc_number           VARCHAR(50)  NOT NULL UNIQUE,
    project_name         VARCHAR(255) NOT NULL,
    report_to_name       VARCHAR(255),
    report_to_email      VARCHAR(255),
    coc_date             DATE         NOT NULL,
    special_instructions TEXT,
    coc_status           VARCHAR(20)  NOT NULL DEFAULT 'IN_PROGRESS',
    created_by           VARCHAR(36)  NOT NULL,
    created_at           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_coc_user FOREIGN KEY (created_by) REFERENCES users(id),
    CONSTRAINT chk_coc_status CHECK (coc_status IN ('IN_PROGRESS', 'UNDER_REVIEW', 'FINAL'))
);
CREATE INDEX idx_coc_status ON coc(coc_status);
CREATE INDEX idx_coc_date ON coc(coc_date);
CREATE INDEX idx_coc_created ON coc(created_at);

CREATE TABLE sample (
    id              VARCHAR(36)  PRIMARY KEY,
    coc_id          VARCHAR(36)  NOT NULL,
    sample_id       VARCHAR(100) NOT NULL,
    sampling_point  VARCHAR(255),
    matrix          VARCHAR(50)  NOT NULL DEFAULT 'Water',
    sampled_time    TIMESTAMP,
    initial_amount  DECIMAL(10,2),                   -- v3.1.1 sample amount tracking
    amount_unit     VARCHAR(10)  DEFAULT 'mL',       -- v3.1.1 sample amount tracking
    CONSTRAINT fk_sample_coc FOREIGN KEY (coc_id) REFERENCES coc(id)
);
CREATE INDEX idx_sample_coc ON sample(coc_id);
CREATE INDEX idx_sample_id ON sample(sample_id);

CREATE TABLE analytical_method (
    id              VARCHAR(36)  PRIMARY KEY,
    name            VARCHAR(100) NOT NULL,
    description     TEXT,
    version         INT          NOT NULL DEFAULT 1,
    is_archived     BOOLEAN      NOT NULL DEFAULT FALSE,
    created_by      VARCHAR(36)  NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_method_user FOREIGN KEY (created_by) REFERENCES users(id),
    CONSTRAINT uq_method_name_version UNIQUE (name, version)
);

CREATE TABLE method_parameter (
    id              VARCHAR(36)  PRIMARY KEY,
    method_id       VARCHAR(36)  NOT NULL,
    method_version  INT          NOT NULL,
    name            VARCHAR(100) NOT NULL,
    unit            VARCHAR(50)  NOT NULL,
    guideline_value DECIMAL(12,4),
    guideline_op    VARCHAR(5),
    sort_order      INT          NOT NULL DEFAULT 0,
    CONSTRAINT fk_param_method FOREIGN KEY (method_id) REFERENCES analytical_method(id)
);
CREATE INDEX idx_param_method_ver ON method_parameter(method_id, method_version);

CREATE TABLE test (
    id                       VARCHAR(36) PRIMARY KEY,
    sample_id                VARCHAR(36) NOT NULL,
    method_id                VARCHAR(36) NOT NULL,
    method_name_snapshot     VARCHAR(100) NOT NULL,
    method_version_snapshot  INT          NOT NULL,
    status                   VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
    voided_by                VARCHAR(36),
    voided_at                TIMESTAMP,
    void_reason              TEXT,
    amount_used              DECIMAL(10,2),   -- v3.1.1 sample amount tracking
    claimed_by               VARCHAR(36),     -- Phase 3.0 input claim lock
    claimed_at               TIMESTAMP,       -- Phase 3.0 input claim lock
    record_version           INT          NOT NULL DEFAULT 1,  -- Phase 3.1 optimistic concurrency
    created_at               TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_test_sample  FOREIGN KEY (sample_id)  REFERENCES sample(id),
    CONSTRAINT fk_test_method  FOREIGN KEY (method_id)  REFERENCES analytical_method(id),
    CONSTRAINT fk_test_voider  FOREIGN KEY (voided_by)  REFERENCES users(id),
    CONSTRAINT fk_test_claimer FOREIGN KEY (claimed_by) REFERENCES users(id),
    CONSTRAINT chk_test_status CHECK (status IN ('PENDING', 'COMPLETED', 'VOIDED'))
);
CREATE INDEX idx_test_sample ON test(sample_id);
CREATE INDEX idx_test_method ON test(method_id);
CREATE INDEX idx_test_status ON test(status);
CREATE INDEX idx_test_claim  ON test(claimed_by, claimed_at);

CREATE TABLE result (
    id                       VARCHAR(36)  PRIMARY KEY,
    test_id                  VARCHAR(36)  NOT NULL,
    param_name               VARCHAR(100) NOT NULL,
    value                    VARCHAR(50)  NOT NULL,
    unit                     VARCHAR(50)  NOT NULL,
    guideline_value_snapshot DECIMAL(12,4),
    guideline_op_snapshot    VARCHAR(5),
    original_value           VARCHAR(50),
    amended_by               VARCHAR(36),
    amended_at               TIMESTAMP,
    amendment_reason         TEXT,
    record_version           INT          NOT NULL DEFAULT 1,  -- Phase 3.1 optimistic concurrency
    created_at               TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_result_test    FOREIGN KEY (test_id)    REFERENCES test(id),
    CONSTRAINT fk_result_amender FOREIGN KEY (amended_by) REFERENCES users(id),
    -- Phase 3.1: two stale dialogs each INSERT-ing a value for the same
    -- parameter on the same test used to silently produce two rows
    -- with different ids. UNIQUE makes the second INSERT raise 23505,
    -- which api/results.ts re-throws as DuplicateResultError.
    CONSTRAINT uq_result_test_param UNIQUE (test_id, param_name)
);
CREATE INDEX idx_result_test ON result(test_id);
CREATE INDEX idx_result_param ON result(param_name);

CREATE TABLE audit_log (
    id              VARCHAR(36)  PRIMARY KEY,
    user_id         VARCHAR(36)  NOT NULL,
    action          VARCHAR(20)  NOT NULL,
    table_name      VARCHAR(50)  NOT NULL,
    record_id       VARCHAR(36)  NOT NULL,
    old_value       TEXT,
    new_value       TEXT         NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id),
    CONSTRAINT chk_audit_action CHECK (action IN ('INSERT', 'UPDATE', 'DELETE'))
);
CREATE INDEX idx_audit_user ON audit_log(user_id);
CREATE INDEX idx_audit_table ON audit_log(table_name);
CREATE INDEX idx_audit_record ON audit_log(record_id);
CREATE INDEX idx_audit_time ON audit_log(created_at);

CREATE TABLE notification (
    id              VARCHAR(36)  PRIMARY KEY,
    type            VARCHAR(30)  NOT NULL,
    title           VARCHAR(255) NOT NULL,
    message         TEXT         NOT NULL,
    recipient_id    VARCHAR(36),
    sender_id       VARCHAR(36)  NOT NULL,
    is_read         BOOLEAN      NOT NULL DEFAULT FALSE,
    link_to         VARCHAR(255),
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notif_recipient FOREIGN KEY (recipient_id) REFERENCES users(id),
    CONSTRAINT fk_notif_sender FOREIGN KEY (sender_id) REFERENCES users(id)
);
CREATE INDEX idx_notif_recipient ON notification(recipient_id);
CREATE INDEX idx_notif_read ON notification(is_read);
CREATE INDEX idx_notif_time ON notification(created_at);

-- ============================================================
-- Historical migrations (for reference)
--
-- The CREATE TABLE definitions above already include every column
-- the application currently uses. The list below documents what was
-- added when, so an existing install upgrading from an earlier
-- version can re-run only the migration steps it's missing rather
-- than trying to diff CREATE TABLE statements.
--
-- All ALTER snippets are idempotent (IF NOT EXISTS / IF EXISTS
-- guards) so re-running a previously-applied step is a no-op.
-- ============================================================

-- v3.1 (initial): adds amendment_reason, void columns, coc_status, is_active
--   ALTER TABLE users  ADD COLUMN IF NOT EXISTS is_active   BOOLEAN NOT NULL DEFAULT TRUE;
--   ALTER TABLE coc    ADD COLUMN IF NOT EXISTS coc_status  VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS';
--   ALTER TABLE test   ADD COLUMN IF NOT EXISTS voided_by   VARCHAR(36) REFERENCES users(id);
--   ALTER TABLE test   ADD COLUMN IF NOT EXISTS voided_at   TIMESTAMP;
--   ALTER TABLE test   ADD COLUMN IF NOT EXISTS void_reason TEXT;
--   ALTER TABLE result ADD COLUMN IF NOT EXISTS amendment_reason TEXT;
--
-- v3.1.1: sample amount tracking
--   ALTER TABLE sample ADD COLUMN IF NOT EXISTS initial_amount DECIMAL(10,2);
--   ALTER TABLE sample ADD COLUMN IF NOT EXISTS amount_unit    VARCHAR(10) DEFAULT 'mL';
--   ALTER TABLE test   ADD COLUMN IF NOT EXISTS amount_used    DECIMAL(10,2);
--
-- Phase 2.3.e: drop pwd_hash (applied by 06_seed_data.sql)
--   ALTER TABLE users  DROP COLUMN IF EXISTS pwd_hash;
--
-- Phase 3.0: input claim lock (applied by 04_claim_lock.sql)
--   ALTER TABLE test ADD COLUMN IF NOT EXISTS claimed_by VARCHAR(36) REFERENCES users(id);
--   ALTER TABLE test ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMP;
--   CREATE INDEX IF NOT EXISTS idx_test_claim ON test(claimed_by, claimed_at);
--   -- plus try_claim_test / refresh_test_claim / release_test_claim /
--   -- force_release_test_claim RPCs and a column-level UPDATE lockdown
--   -- on test.claimed_by / claimed_at.
--
-- Phase 3.1: optimistic concurrency + FINAL COC immutability
--           (applied by 05_optimistic_concurrency.sql)
--   ALTER TABLE test   ADD COLUMN IF NOT EXISTS record_version INT NOT NULL DEFAULT 1;
--   ALTER TABLE result ADD COLUMN IF NOT EXISTS record_version INT NOT NULL DEFAULT 1;
--   ALTER TABLE result ADD CONSTRAINT uq_result_test_param UNIQUE (test_id, param_name);
--   -- plus bump_test_version / bump_result_version BEFORE UPDATE triggers
--   -- and reject_writes_on_final_coc BEFORE INSERT/UPDATE trigger on
--   -- result + test.
