-- ============================================================
-- LIMS Demo Seed — foundational data only
--
-- Run this AFTER lims_schema.sql, in Supabase SQL Editor.
-- Idempotent: re-running does nothing if rows already exist.
--
-- Inserts:
--   3 demo users (matches App.tsx hardcoded credentials)
--   8 analytical methods + 152 parameters
--
-- Notes:
--   - pwd_hash stores PLAIN passwords for the demo, since the current
--     "login" is a fake client-side check. This is replaced by real
--     Supabase Auth in Phase 2.3 — at which point pwd_hash becomes
--     unused and these accounts will be re-provisioned via auth.users.
--   - IDs follow the App.tsx convention (u1/u2/u3, m1..m8, mp1..mp152)
--     so localStorage data can interoperate during the migration.
-- ============================================================

BEGIN;

-- ---------- USERS ----------
-- Single default demo account: admin@lims.com (SUPER_ADMIN).
-- All other accounts are intended to be provisioned via the in-app
-- admin invite flow once Phase 2.3 (Supabase Auth) is live — the
-- earlier 3-account demo seed (lab/manager) was dropped because
-- publishing those credentials in README invited anyone reading
-- the repo to log in as STAFF/ADMIN.
--
-- pwd_hash is left as an empty string here — once Phase 2.3 is in
-- place, public.users.pwd_hash is no longer consulted at login
-- (Supabase auth.users owns passwords) and the column is slated
-- for removal in Phase 2.3.e cleanup. The ON CONFLICT (email)
-- preserves whatever this row looks like if a fresh trigger run
-- ever tries to re-create it from a new auth.users insert.
-- target-less ON CONFLICT DO NOTHING catches BOTH a PK clash on id='u1'
-- AND a UNIQUE clash on email='admin@lims.com'. The trigger may already
-- have inserted a row with a different id (a UUID minted by Supabase
-- Auth) but the same email, and we want the seed to no-op in that case
-- instead of failing on the unique(email) constraint.
INSERT INTO users (id, email, first_name, last_name, pwd_hash, role, is_active, created_at) VALUES
  ('u1', 'admin@lims.com', 'Sarah', 'Chen', '', 'SUPER_ADMIN', TRUE, '2026-03-01 00:00:00')
ON CONFLICT DO NOTHING;

-- ---------- ANALYTICAL METHODS ----------
INSERT INTO analytical_method (id, name, description, version, is_archived, created_by, created_at, updated_at) VALUES
  ('m1', 'ICP',               'Inductively Coupled Plasma — metals analysis (DM/TM)',         1, FALSE, 'u1', '2026-03-01 00:00:00', '2026-03-01 00:00:00'),
  ('m2', 'IC',                'Ion Chromatography — anions',                                  1, FALSE, 'u1', '2026-03-01 00:00:00', '2026-03-01 00:00:00'),
  ('m3', 'HPIC',              'High Performance Ion Chromatography — anions and organic acids',1, FALSE, 'u1', '2026-03-01 00:00:00', '2026-03-01 00:00:00'),
  ('m4', 'ICP Spike Results', 'ICP spike recovery (DM/TM)',                                   1, FALSE, 'u1', '2026-03-01 00:00:00', '2026-03-01 00:00:00'),
  ('m5', 'Alkalinity',        'Alkalinity analysis — carbonate/bicarbonate/hydroxide',        1, FALSE, 'u1', '2026-03-01 00:00:00', '2026-03-01 00:00:00'),
  ('m6', 'pH-Conductivity',   'pH, temperature, and conductivity',                            1, FALSE, 'u1', '2026-03-01 00:00:00', '2026-03-01 00:00:00'),
  ('m7', 'TICTOC',            'Total Inorganic/Organic Carbon',                               1, FALSE, 'u1', '2026-03-01 00:00:00', '2026-03-01 00:00:00'),
  ('m8', 'TSS',               'Total Suspended Solids',                                       1, FALSE, 'u1', '2026-03-01 00:00:00', '2026-03-01 00:00:00')
-- target-less so an existing name+version row with a different id (rare,
-- but possible if an older seed used different id strings) also no-ops
-- instead of erroring on uq_method_name_version.
ON CONFLICT DO NOTHING;

-- ---------- METHOD PARAMETERS ----------
-- ICP (m1) — 62 params (DM ppb 1-26, TM ppb 27-52, DM ppm 53-57, TM ppm 58-62)
INSERT INTO method_parameter (id, method_id, method_version, name, unit, guideline_value, guideline_op, sort_order) VALUES
  ('mp1',  'm1', 1, 'Li DM', 'ppb', NULL,   NULL, 1),
  ('mp2',  'm1', 1, 'Be DM', 'ppb', NULL,   NULL, 2),
  ('mp3',  'm1', 1, 'Mg DM', 'ppb', NULL,   NULL, 3),
  ('mp4',  'm1', 1, 'Al DM', 'ppb', 200,    '<=', 4),
  ('mp5',  'm1', 1, 'P DM',  'ppb', NULL,   NULL, 5),
  ('mp6',  'm1', 1, 'Ca DM', 'ppb', NULL,   NULL, 6),
  ('mp7',  'm1', 1, 'Ti DM', 'ppb', NULL,   NULL, 7),
  ('mp8',  'm1', 1, 'V DM',  'ppb', NULL,   NULL, 8),
  ('mp9',  'm1', 1, 'Cr DM', 'ppb', 50,     '<=', 9),
  ('mp10', 'm1', 1, 'Mn DM', 'ppb', 120,    '<=', 10),
  ('mp11', 'm1', 1, 'Fe DM', 'ppb', 300,    '<=', 11),
  ('mp12', 'm1', 1, 'Co DM', 'ppb', NULL,   NULL, 12),
  ('mp13', 'm1', 1, 'Ni DM', 'ppb', NULL,   NULL, 13),
  ('mp14', 'm1', 1, 'Cu DM', 'ppb', 2000,   '<=', 14),
  ('mp15', 'm1', 1, 'Zn DM', 'ppb', 5000,   '<=', 15),
  ('mp16', 'm1', 1, 'As DM', 'ppb', 10,     '<=', 16),
  ('mp17', 'm1', 1, 'Se DM', 'ppb', 50,     '<=', 17),
  ('mp18', 'm1', 1, 'Sr DM', 'ppb', NULL,   NULL, 18),
  ('mp19', 'm1', 1, 'Mo DM', 'ppb', NULL,   NULL, 19),
  ('mp20', 'm1', 1, 'Cd DM', 'ppb', 5,      '<=', 20),
  ('mp21', 'm1', 1, 'Sb DM', 'ppb', 6,      '<=', 21),
  ('mp22', 'm1', 1, 'Ba DM', 'ppb', 2000,   '<=', 22),
  ('mp23', 'm1', 1, 'Tl DM', 'ppb', NULL,   NULL, 23),
  ('mp24', 'm1', 1, 'Pb DM', 'ppb', 10,     '<=', 24),
  ('mp25', 'm1', 1, 'U DM',  'ppb', 20,     '<=', 25),
  ('mp26', 'm1', 1, 'Ag DM', 'ppb', NULL,   NULL, 26),
  ('mp27', 'm1', 1, 'Li TM', 'ppb', NULL,   NULL, 27),
  ('mp28', 'm1', 1, 'Be TM', 'ppb', NULL,   NULL, 28),
  ('mp29', 'm1', 1, 'Mg TM', 'ppb', NULL,   NULL, 29),
  ('mp30', 'm1', 1, 'Al TM', 'ppb', 200,    '<=', 30),
  ('mp31', 'm1', 1, 'P TM',  'ppb', NULL,   NULL, 31),
  ('mp32', 'm1', 1, 'Ca TM', 'ppb', NULL,   NULL, 32),
  ('mp33', 'm1', 1, 'Ti TM', 'ppb', NULL,   NULL, 33),
  ('mp34', 'm1', 1, 'V TM',  'ppb', NULL,   NULL, 34),
  ('mp35', 'm1', 1, 'Cr TM', 'ppb', 50,     '<=', 35),
  ('mp36', 'm1', 1, 'Mn TM', 'ppb', 120,    '<=', 36),
  ('mp37', 'm1', 1, 'Fe TM', 'ppb', 300,    '<=', 37),
  ('mp38', 'm1', 1, 'Co TM', 'ppb', NULL,   NULL, 38),
  ('mp39', 'm1', 1, 'Ni TM', 'ppb', NULL,   NULL, 39),
  ('mp40', 'm1', 1, 'Cu TM', 'ppb', 2000,   '<=', 40),
  ('mp41', 'm1', 1, 'Zn TM', 'ppb', 5000,   '<=', 41),
  ('mp42', 'm1', 1, 'As TM', 'ppb', 10,     '<=', 42),
  ('mp43', 'm1', 1, 'Se TM', 'ppb', 50,     '<=', 43),
  ('mp44', 'm1', 1, 'Sr TM', 'ppb', NULL,   NULL, 44),
  ('mp45', 'm1', 1, 'Mo TM', 'ppb', NULL,   NULL, 45),
  ('mp46', 'm1', 1, 'Cd TM', 'ppb', 5,      '<=', 46),
  ('mp47', 'm1', 1, 'Sb TM', 'ppb', 6,      '<=', 47),
  ('mp48', 'm1', 1, 'Ba TM', 'ppb', 2000,   '<=', 48),
  ('mp49', 'm1', 1, 'Tl TM', 'ppb', NULL,   NULL, 49),
  ('mp50', 'm1', 1, 'Pb TM', 'ppb', 10,     '<=', 50),
  ('mp51', 'm1', 1, 'U TM',  'ppb', 20,     '<=', 51),
  ('mp52', 'm1', 1, 'Ag TM', 'ppb', NULL,   NULL, 52),
  ('mp53', 'm1', 1, 'B DM',  'ppm', 5,      '<=', 53),
  ('mp54', 'm1', 1, 'Na DM', 'ppm', NULL,   NULL, 54),
  ('mp55', 'm1', 1, 'Si DM', 'ppm', NULL,   NULL, 55),
  ('mp56', 'm1', 1, 'S DM',  'ppm', NULL,   NULL, 56),
  ('mp57', 'm1', 1, 'K DM',  'ppm', NULL,   NULL, 57),
  ('mp58', 'm1', 1, 'B TM',  'ppm', 5,      '<=', 58),
  ('mp59', 'm1', 1, 'Na TM', 'ppm', NULL,   NULL, 59),
  ('mp60', 'm1', 1, 'Si TM', 'ppm', NULL,   NULL, 60),
  ('mp61', 'm1', 1, 'S TM',  'ppm', NULL,   NULL, 61),
  ('mp62', 'm1', 1, 'K TM',  'ppm', NULL,   NULL, 62),

-- IC (m2) — 7 params
  ('mp63', 'm2', 1, 'F',   'ppm', 1.5, '<=', 1),
  ('mp64', 'm2', 1, 'Cl',  'ppm', 250, '<=', 2),
  ('mp65', 'm2', 1, 'NO2', 'ppm', 1,   '<=', 3),
  ('mp66', 'm2', 1, 'Br',  'ppm', NULL, NULL, 4),
  ('mp67', 'm2', 1, 'NO3', 'ppm', 45,  '<=', 5),
  ('mp68', 'm2', 1, 'SO4', 'ppm', 500, '<=', 6),
  ('mp69', 'm2', 1, 'PO4', 'ppm', NULL, NULL, 7),

-- HPIC (m3) — 13 params
  ('mp70', 'm3', 1, 'F',            'ppm', 1.5, '<=', 1),
  ('mp71', 'm3', 1, 'Cl',           'ppm', 250, '<=', 2),
  ('mp72', 'm3', 1, 'NO2',          'ppm', 1,   '<=', 3),
  ('mp73', 'm3', 1, 'Br',           'ppm', NULL, NULL, 4),
  ('mp74', 'm3', 1, 'NO3',          'ppm', 45,  '<=', 5),
  ('mp75', 'm3', 1, 'SO4',          'ppm', 500, '<=', 6),
  ('mp76', 'm3', 1, 'SO3',          'ppm', NULL, NULL, 7),
  ('mp77', 'm3', 1, 'PO4',          'ppm', NULL, NULL, 8),
  ('mp78', 'm3', 1, 'Acetate-N',    'ppm', NULL, NULL, 9),
  ('mp79', 'm3', 1, 'Propionate-N', 'ppm', NULL, NULL, 10),
  ('mp80', 'm3', 1, 'Formate-N',    'ppm', NULL, NULL, 11),
  ('mp81', 'm3', 1, 'Butyrate-N',   'ppm', NULL, NULL, 12),
  ('mp82', 'm3', 1, 'Oxalate-N',    'ppm', NULL, NULL, 13),

-- ICP Spike Results (m4) — 52 params (DM spike 1-26, TM spike 27-52)
  ('mp83',  'm4', 1, 'Li DM Spike', 'ppb', NULL, NULL, 1),
  ('mp84',  'm4', 1, 'Be DM Spike', 'ppb', NULL, NULL, 2),
  ('mp85',  'm4', 1, 'Mg DM Spike', 'ppb', NULL, NULL, 3),
  ('mp86',  'm4', 1, 'Al DM Spike', 'ppb', NULL, NULL, 4),
  ('mp87',  'm4', 1, 'P DM Spike',  'ppb', NULL, NULL, 5),
  ('mp88',  'm4', 1, 'Ca DM Spike', 'ppb', NULL, NULL, 6),
  ('mp89',  'm4', 1, 'Ti DM Spike', 'ppb', NULL, NULL, 7),
  ('mp90',  'm4', 1, 'V DM Spike',  'ppb', NULL, NULL, 8),
  ('mp91',  'm4', 1, 'Cr DM Spike', 'ppb', NULL, NULL, 9),
  ('mp92',  'm4', 1, 'Mn DM Spike', 'ppb', NULL, NULL, 10),
  ('mp93',  'm4', 1, 'Fe DM Spike', 'ppb', NULL, NULL, 11),
  ('mp94',  'm4', 1, 'Co DM Spike', 'ppb', NULL, NULL, 12),
  ('mp95',  'm4', 1, 'Ni DM Spike', 'ppb', NULL, NULL, 13),
  ('mp96',  'm4', 1, 'Cu DM Spike', 'ppb', NULL, NULL, 14),
  ('mp97',  'm4', 1, 'Zn DM Spike', 'ppb', NULL, NULL, 15),
  ('mp98',  'm4', 1, 'As DM Spike', 'ppb', NULL, NULL, 16),
  ('mp99',  'm4', 1, 'Se DM Spike', 'ppb', NULL, NULL, 17),
  ('mp100', 'm4', 1, 'Sr DM Spike', 'ppb', NULL, NULL, 18),
  ('mp101', 'm4', 1, 'Mo DM Spike', 'ppb', NULL, NULL, 19),
  ('mp102', 'm4', 1, 'Cd DM Spike', 'ppb', NULL, NULL, 20),
  ('mp103', 'm4', 1, 'Sb DM Spike', 'ppb', NULL, NULL, 21),
  ('mp104', 'm4', 1, 'Ba DM Spike', 'ppb', NULL, NULL, 22),
  ('mp105', 'm4', 1, 'Tl DM Spike', 'ppb', NULL, NULL, 23),
  ('mp106', 'm4', 1, 'Pb DM Spike', 'ppb', NULL, NULL, 24),
  ('mp107', 'm4', 1, 'U DM Spike',  'ppb', NULL, NULL, 25),
  ('mp108', 'm4', 1, 'Ag DM Spike', 'ppb', NULL, NULL, 26),
  ('mp109', 'm4', 1, 'Li TM Spike', 'ppb', NULL, NULL, 27),
  ('mp110', 'm4', 1, 'Be TM Spike', 'ppb', NULL, NULL, 28),
  ('mp111', 'm4', 1, 'Mg TM Spike', 'ppb', NULL, NULL, 29),
  ('mp112', 'm4', 1, 'Al TM Spike', 'ppb', NULL, NULL, 30),
  ('mp113', 'm4', 1, 'P TM Spike',  'ppb', NULL, NULL, 31),
  ('mp114', 'm4', 1, 'Ca TM Spike', 'ppb', NULL, NULL, 32),
  ('mp115', 'm4', 1, 'Ti TM Spike', 'ppb', NULL, NULL, 33),
  ('mp116', 'm4', 1, 'V TM Spike',  'ppb', NULL, NULL, 34),
  ('mp117', 'm4', 1, 'Cr TM Spike', 'ppb', NULL, NULL, 35),
  ('mp118', 'm4', 1, 'Mn TM Spike', 'ppb', NULL, NULL, 36),
  ('mp119', 'm4', 1, 'Fe TM Spike', 'ppb', NULL, NULL, 37),
  ('mp120', 'm4', 1, 'Co TM Spike', 'ppb', NULL, NULL, 38),
  ('mp121', 'm4', 1, 'Ni TM Spike', 'ppb', NULL, NULL, 39),
  ('mp122', 'm4', 1, 'Cu TM Spike', 'ppb', NULL, NULL, 40),
  ('mp123', 'm4', 1, 'Zn TM Spike', 'ppb', NULL, NULL, 41),
  ('mp124', 'm4', 1, 'As TM Spike', 'ppb', NULL, NULL, 42),
  ('mp125', 'm4', 1, 'Se TM Spike', 'ppb', NULL, NULL, 43),
  ('mp126', 'm4', 1, 'Sr TM Spike', 'ppb', NULL, NULL, 44),
  ('mp127', 'm4', 1, 'Mo TM Spike', 'ppb', NULL, NULL, 45),
  ('mp128', 'm4', 1, 'Cd TM Spike', 'ppb', NULL, NULL, 46),
  ('mp129', 'm4', 1, 'Sb TM Spike', 'ppb', NULL, NULL, 47),
  ('mp130', 'm4', 1, 'Ba TM Spike', 'ppb', NULL, NULL, 48),
  ('mp131', 'm4', 1, 'Tl TM Spike', 'ppb', NULL, NULL, 49),
  ('mp132', 'm4', 1, 'Pb TM Spike', 'ppb', NULL, NULL, 50),
  ('mp133', 'm4', 1, 'U TM Spike',  'ppb', NULL, NULL, 51),
  ('mp134', 'm4', 1, 'Ag TM Spike', 'ppb', NULL, NULL, 52),

-- Alkalinity (m5) — 8 params
  ('mp135', 'm5', 1, 'P Alkalinity',                  'ppm as CaCO3', NULL, NULL, 1),
  ('mp136', 'm5', 1, 'T Alkalinity',                  'ppm as CaCO3', NULL, NULL, 2),
  ('mp137', 'm5', 1, 'Hydrate Alkalinity (OH-)',      'ppm as CaCO3', NULL, NULL, 3),
  ('mp138', 'm5', 1, 'Carbonate Alkalinity (CO32-)',  'ppm as CaCO3', NULL, NULL, 4),
  ('mp139', 'm5', 1, 'Bicarbonate Alkalinity (HCO3-)','ppm as CaCO3', NULL, NULL, 5),
  ('mp140', 'm5', 1, 'Carbonate Alkalinity as CO2-',  'mg/L',         NULL, NULL, 6),
  ('mp141', 'm5', 1, 'Bicarbonate Alkalinity as HCO3-','mg/L',        NULL, NULL, 7),
  ('mp142', 'm5', 1, 'Hydroxide Alkalinity as OH-',   'mg/L',         NULL, NULL, 8),

-- pH-Conductivity (m6) — 3 params
  ('mp143', 'm6', 1, 'pH',           '',      8.5,  '<=', 1),
  ('mp144', 'm6', 1, 'Temperature',  '°C',    NULL, NULL, 2),
  ('mp145', 'm6', 1, 'Conductivity', 'mS/cm', NULL, NULL, 3),

-- TICTOC (m7) — 6 params
  ('mp146', 'm7', 1, 'TIC result',       'ppm IC',  NULL, NULL, 1),
  ('mp147', 'm7', 1, 'TIC final result', 'ppm IC',  NULL, NULL, 2),
  ('mp148', 'm7', 1, 'TIC as CaCO3',     'mg/L',    NULL, NULL, 3),
  ('mp149', 'm7', 1, 'TOC result',       'ppm TOC', NULL, NULL, 4),
  ('mp150', 'm7', 1, 'TOC final result', 'ppm TOC', NULL, NULL, 5),
  ('mp151', 'm7', 1, 'TOC as CaCO3',     'mg/L',    NULL, NULL, 6),

-- TSS (m8) — 1 param
  ('mp152', 'm8', 1, 'TSS', 'mg/L TSS', NULL, NULL, 1)
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- ============================================================
-- Sanity check (uncomment to verify counts after running):
-- ============================================================
-- SELECT 'users' AS table_name, COUNT(*) FROM users
-- UNION ALL SELECT 'analytical_method', COUNT(*) FROM analytical_method
-- UNION ALL SELECT 'method_parameter', COUNT(*) FROM method_parameter;
-- Expected: 3, 8, 152

-- ============================================================
-- Phase 2.2f.B2 schema migrations (idempotent — safe to re-run).
-- These columns exist in App.tsx's Sample / TestR interfaces but were
-- commented out in the original lims_schema.sql. Adding them here so
-- the browser writes don't fail on missing columns once cocs/samples/
-- tests start syncing to Supabase.
-- ============================================================
ALTER TABLE sample ADD COLUMN IF NOT EXISTS initial_amount DECIMAL(10,2);
ALTER TABLE sample ADD COLUMN IF NOT EXISTS amount_unit    VARCHAR(10) DEFAULT 'mL';
ALTER TABLE test   ADD COLUMN IF NOT EXISTS amount_used    DECIMAL(10,2);

-- ============================================================
-- Phase 2.3.e: drop public.users.pwd_hash entirely.
-- Password storage moved to auth.users.encrypted_password in Phase 2.3.b;
-- this column has been dead client-side ever since (Phase 2.3.b stopped
-- selecting it, Phase 2.3.e wave 3 fix stopped writing real values into
-- it). With it gone, the credential-leak class of bugs Copilot kept
-- raising on PR review waves 1 and 3 cannot recur.
-- ============================================================
ALTER TABLE users DROP COLUMN IF EXISTS pwd_hash;

-- ============================================================
-- PR review wave 2 (Copilot #2-#6): relax test.method_id NOT NULL.
--
-- A test row's canonical identity is the (method_name_snapshot,
-- method_version_snapshot) pair, frozen at the time of test creation
-- — that is the GLP-compliant "what method was used here" answer.
-- The method_id FK is a convenience pointer to the current
-- analytical_method row of that name/version.
--
-- The FK can legitimately be NULL when the source method was
-- archived between the user opening "+ New COC" and submitting it
-- (the method is no longer in activeMethods, so the mint-site
-- lookup `methods.find(m => m.name === tp && !m.isArchived)` returns
-- undefined). Forcing NOT NULL here would punish the lab technician
-- for an admin's operational decision they had no warning of —
-- they'd lose the entire form on submit. Snapshot-canonical identity
-- means we can safely accept NULL here and still display "ICP v1"
-- on the test card from the snapshot fields.
-- ============================================================
ALTER TABLE test ALTER COLUMN method_id DROP NOT NULL;

-- ============================================================
-- Phase 2.2f.B4: widen audit_log.action CHECK to include 'EXPORT'
-- App.tsx logs full-data exports through the same audit pipeline as
-- INSERT/UPDATE/DELETE; the original CHECK constraint rejected it.
-- (Safe to re-run: DROP IF EXISTS, then re-add.)
-- ============================================================
ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS chk_audit_action;
ALTER TABLE audit_log
  ADD CONSTRAINT chk_audit_action
  CHECK (action IN ('INSERT', 'UPDATE', 'DELETE', 'EXPORT'));

-- ============================================================
-- RLS:
--
-- Phase 2.2 (read + write before Auth existed) required the anon key
-- to have unrestricted access, so this file used to DISABLE ROW LEVEL
-- SECURITY on every table the migration touched, one table per phase.
--
-- Phase 2.3.d supersedes that block — RLS is re-enabled with role-based
-- policies defined in rls_policies.sql, which you should run on top of
-- this seed (after lims_schema.sql + seed_demo_data.sql + the Phase
-- 2.3.a auth trigger). rls_policies.sql is idempotent; the policies
-- map directly to the README "Roles & Permissions" section.
--
-- If you really need the old open-anon behaviour for a quick local
-- demo without Auth (e.g. a one-off screenshot), run this snippet:
--   ALTER TABLE users             DISABLE ROW LEVEL SECURITY;
--   ALTER TABLE analytical_method DISABLE ROW LEVEL SECURITY;
--   ALTER TABLE method_parameter  DISABLE ROW LEVEL SECURITY;
--   ALTER TABLE coc               DISABLE ROW LEVEL SECURITY;
--   ALTER TABLE sample            DISABLE ROW LEVEL SECURITY;
--   ALTER TABLE test              DISABLE ROW LEVEL SECURITY;
--   ALTER TABLE result            DISABLE ROW LEVEL SECURITY;
--   ALTER TABLE audit_log         DISABLE ROW LEVEL SECURITY;
--   ALTER TABLE notification      DISABLE ROW LEVEL SECURITY;
-- ============================================================
