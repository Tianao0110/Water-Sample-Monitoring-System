-- ============================================================
-- LIMS Database Schema v3.1
-- Changes from v3.0: users.is_active, coc.coc_status,
-- test VOIDED status + void columns, result.amendment_reason,
-- additional performance indexes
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
    claimed_by               VARCHAR(36),     -- Phase 3.0 input claim lock
    claimed_at               TIMESTAMP,       -- Phase 3.0 input claim lock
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
    created_at               TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_result_test FOREIGN KEY (test_id) REFERENCES test(id),
    CONSTRAINT fk_result_amender FOREIGN KEY (amended_by) REFERENCES users(id)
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
-- MIGRATION from v3.0 to v3.1 (run on existing databases)
-- ============================================================
-- ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
-- ALTER TABLE coc ADD COLUMN coc_status VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS';
-- ALTER TABLE test ADD COLUMN voided_by VARCHAR(36) REFERENCES users(id);
-- ALTER TABLE test ADD COLUMN voided_at TIMESTAMP;
-- ALTER TABLE test ADD COLUMN void_reason TEXT;
-- ALTER TABLE test DROP CONSTRAINT chk_test_status;
-- ALTER TABLE test ADD CONSTRAINT chk_test_status CHECK (status IN ('PENDING', 'COMPLETED', 'VOIDED'));
-- ALTER TABLE result ADD COLUMN amendment_reason TEXT;

-- Seed data lives in seed_demo_data.sql — run that after this file.
-- (Previously contained an older inline seed of 3 users + 5 methods;
--  removed to avoid ID/name conflicts with the canonical 8-method seed.)

-- v3.1.1 additions: Sample amount tracking
-- ALTER TABLE sample ADD COLUMN initial_amount DECIMAL(10,2);
-- ALTER TABLE sample ADD COLUMN amount_unit VARCHAR(10) DEFAULT 'mL';
-- ALTER TABLE test ADD COLUMN amount_used DECIMAL(10,2);

-- v3.2 additions: Phase 3.0 input claim lock.
-- The columns / index below are applied by phase3_0_claim_lock.sql
-- (idempotent), which ALSO installs the try_claim_test and
-- force_release_test_claim RPCs. Run that file once on existing DBs.
-- ALTER TABLE test ADD COLUMN claimed_by VARCHAR(36) REFERENCES users(id);
-- ALTER TABLE test ADD COLUMN claimed_at TIMESTAMP;
-- CREATE INDEX idx_test_claim ON test(claimed_by, claimed_at);
