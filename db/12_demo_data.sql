-- ============================================================
-- Public demo dataset + nightly reset   (OPTIONAL — demo deployments only)
--
-- Do NOT run this on a real lab database: demo.reset_demo_data()
-- TRUNCATES every operational table (COCs, samples, tests, results,
-- audit log, notifications, conflicts) and restores the methods to the
-- db/06 seed before generating synthetic data.
--
-- What it sets up:
--   * schema `demo` (not exposed through the Supabase REST API) holding
--     the demo people, projects, value ranges, a snapshot of the seeded
--     methods, and the reset function
--   * demo.reset_demo_data(): rebuilds a realistic, fully synthetic lab
--     history (~20 COCs over the last four months: completed, pending and
--     partially entered tests, exceedances with open and completed reviews,
--     amendments, FINAL COCs, an open conflict, announcements). Dates are relative to the day it runs, so
--     the demo always looks current. It also restores the demo accounts'
--     roles and password and removes accounts created by visitors.
--   * a pg_cron job that runs the reset every night at 09:00 UTC
--
-- Before running (Dashboard → Authentication → Users → Add user → Create
-- new user, with "Auto Confirm User" ticked):
--   1. demo.admin@example.com   (any password; the reset sets the public
--      demo.staff@example.com    demo password from src/shared/demo.ts)
--   2. your own account, then promote it in the SQL Editor:
--        UPDATE public.users SET role = 'SUPER_ADMIN', account_status = 'ACTIVE',
--               first_name = '<first>', last_name = '<last>'
--        WHERE email = '<your email>';
--      The reset keeps every SUPER_ADMIN and deletes all other non-demo
--      accounts, so promote yourself first.
--
-- Run after 01–11. Re-running is safe: it re-creates the function, re-
-- schedules the job, and resets the data.
-- ============================================================

CREATE SCHEMA IF NOT EXISTS demo;
REVOKE ALL ON SCHEMA demo FROM PUBLIC;

-- ------------------------------------------------------------
-- Snapshot of the db/06 methods, taken on first run. The reset restores
-- methods from it, undoing any edits / new versions / archives a visitor
-- made during the day.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS demo.seed_methods AS
  SELECT * FROM public.analytical_method WHERE id ~ '^m[0-9]+$';
CREATE TABLE IF NOT EXISTS demo.seed_params AS
  SELECT * FROM public.method_parameter WHERE id ~ '^mp[0-9]+$';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM demo.seed_methods) OR NOT EXISTS (SELECT 1 FROM demo.seed_params) THEN
    RAISE EXCEPTION 'demo.seed_methods is empty: run db/06_seed_data.sql first, then '
                    'DROP SCHEMA demo CASCADE and re-run this file.';
  END IF;
END $$;

-- ------------------------------------------------------------
-- Demo people. is_login = TRUE rows are the public demo accounts and must
-- exist in auth.users. The others are profile-only colleagues so the data
-- shows several people at work; they have no Auth account and cannot sign
-- in (a sign-up with their email fails on users.email UNIQUE).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS demo.people (
  email      TEXT PRIMARY KEY,
  profile_id TEXT,           -- NULL for login accounts (id comes from Auth)
  first_name TEXT NOT NULL,
  last_name  TEXT NOT NULL,
  role       TEXT NOT NULL,
  is_login   BOOLEAN NOT NULL,
  duty       TEXT NOT NULL CHECK (duty IN ('entry', 'admin'))
);
TRUNCATE demo.people;
INSERT INTO demo.people VALUES
  ('demo.admin@example.com',  NULL,            'Alex',   'Morgan', 'ADMIN', TRUE,  'admin'),
  ('demo.staff@example.com',  NULL,            'Jordan', 'Lee',    'STAFF', TRUE,  'entry'),
  ('mei.tanaka@example.com',  'demo-u-mei',    'Mei',    'Tanaka', 'ADMIN', FALSE, 'admin'),
  ('priya.nair@example.com',  'demo-u-priya',  'Priya',  'Nair',   'STAFF', FALSE, 'entry'),
  ('daniel.okafor@example.com','demo-u-daniel','Daniel', 'Okafor', 'STAFF', FALSE, 'entry');

-- ------------------------------------------------------------
-- Fictional client projects. exceed = per-parameter probability that a
-- guideline-bearing result lands above its guideline.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS demo.projects (
  ord             INT PRIMARY KEY,
  name            TEXT NOT NULL,
  report_to_name  TEXT NOT NULL,
  report_to_email TEXT NOT NULL,
  prefix          TEXT NOT NULL,
  points          TEXT[] NOT NULL,
  methods         TEXT[] NOT NULL,
  exceed          NUMERIC NOT NULL
);
TRUNCATE demo.projects;
INSERT INTO demo.projects VALUES
  (1, 'Riverbend Utilities — Treated Water Compliance', 'Riverbend Utilities, Water Quality Office', 'wq@riverbend.example.com',
      'RBW', ARRAY['Clearwell', 'Reservoir Outlet', 'Distribution Node 4', 'Distribution Node 9'],
      ARRAY['pH-Conductivity', 'IC', 'ICP', 'Alkalinity'], 0.004),
  (2, 'North Ridge Mine — Tailings Seepage Monitoring', 'North Ridge Mining Ltd., Environment Dept.', 'environment@northridge.example.com',
      'NRM', ARRAY['Seepage Well SW-1', 'Seepage Well SW-3', 'Tailings Pond Decant', 'Downstream Creek D-2'],
      ARRAY['ICP', 'IC', 'pH-Conductivity', 'TSS', 'ICP Spike Results'], 0.04),
  (3, 'Cedar Lake Watershed Baseline Study', 'Cedar Lake Watershed Alliance', 'monitoring@cedarlake.example.com',
      'CLW', ARRAY['Inlet Creek', 'North Bay', 'Mid-Lake (5 m)', 'Outlet Weir'],
      ARRAY['pH-Conductivity', 'IC', 'TICTOC', 'TSS', 'Alkalinity'], 0.006),
  (4, 'Prairie Creek Groundwater Wells', 'Prairie Creek County, Public Works', 'groundwater@prairiecreek.example.com',
      'PCG', ARRAY['MW-01', 'MW-04', 'MW-07', 'MW-12'],
      ARRAY['ICP', 'IC', 'Alkalinity', 'pH-Conductivity', 'HPIC'], 0.015),
  (5, 'Harbor Industrial Park — Stormwater Discharge', 'Harbor Industrial Park Association', 'stormwater@harborpark.example.com',
      'HIP', ARRAY['Outfall A', 'Outfall B', 'Retention Pond', 'Upstream Reference'],
      ARRAY['ICP', 'TSS', 'pH-Conductivity', 'HPIC', 'TICTOC'], 0.025),
  (6, 'Pine Valley Water Plant — Raw Water Intake', 'Pine Valley Water Plant', 'lab@pinevalley.example.com',
      'PVW', ARRAY['Raw Intake', 'Post-Filtration', 'Treated Reservoir'],
      ARRAY['pH-Conductivity', 'IC', 'ICP', 'TICTOC'], 0.004);

-- ------------------------------------------------------------
-- Typical value ranges (log-uniform) for parameters WITHOUT a guideline,
-- keyed by base name (" DM" / " TM" stripped). Units follow db/06.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS demo.param_ranges (
  base TEXT PRIMARY KEY,
  lo   NUMERIC NOT NULL,
  hi   NUMERIC NOT NULL
);
TRUNCATE demo.param_ranges;
INSERT INTO demo.param_ranges VALUES
  ('Li', 2, 30), ('Be', 0.02, 0.4), ('Mg', 4000, 40000), ('P', 5, 150), ('Ca', 15000, 90000),
  ('Ti', 0.5, 15), ('V', 0.2, 4), ('Co', 0.05, 1.5), ('Ni', 0.3, 8), ('Sr', 80, 900),
  ('Mo', 0.2, 5), ('Tl', 0.005, 0.1), ('Ag', 0.005, 0.2),
  ('Na', 3, 80), ('Si', 1.5, 12), ('S', 4, 60), ('K', 0.8, 8),
  ('Br', 0.01, 0.25), ('PO4', 0.02, 0.6), ('SO3', 0.05, 1.5),
  ('Acetate-N', 0.05, 2), ('Propionate-N', 0.02, 0.8), ('Formate-N', 0.02, 1),
  ('Butyrate-N', 0.01, 0.5), ('Oxalate-N', 0.01, 0.4),
  ('Temperature', 3, 19), ('Conductivity', 0.15, 1.4), ('TSS', 1.5, 80);

-- ------------------------------------------------------------
-- Small helpers.
-- ------------------------------------------------------------
-- Log-uniform random number in [lo, hi].
CREATE OR REPLACE FUNCTION demo.lrnd(lo NUMERIC, hi NUMERIC)
RETURNS NUMERIC LANGUAGE sql VOLATILE AS $$
  SELECT exp(ln(lo) + random()::numeric * (ln(hi) - ln(lo)));
$$;

-- Round to N significant figures and render as text, like a lab report.
CREATE OR REPLACE FUNCTION demo.sig(v NUMERIC, digits INT DEFAULT 3)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN v IS NULL THEN NULL
              WHEN v = 0 THEN '0'
              ELSE round(v, (digits - 1 - floor(log(abs(v))))::int)::text END;
$$;

-- Format a value the way that parameter is normally reported.
CREATE OR REPLACE FUNCTION demo.fmt(p_name TEXT, v NUMERIC)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_name = 'pH'          THEN round(v, 2)::text
              WHEN p_name = 'Temperature' THEN round(v, 1)::text
              ELSE demo.sig(v) END;
$$;

-- Exceedance summary for one test, worded exactly like the app's
-- exceedanceSummary() in src/shared/helpers.tsx: first three, then
-- "+N more", in method-parameter order. p_as_entered = TRUE reads each
-- value as first entered (original_value), FALSE the current value.
CREATE OR REPLACE FUNCTION demo.exceed_summary(p_test TEXT, p_as_entered BOOLEAN, OUT n INT, OUT txt TEXT)
LANGUAGE sql STABLE AS $$
  SELECT count(*)::int,
         string_agg(line, '; ' ORDER BY ord) FILTER (WHERE ord <= 3)
           || CASE WHEN count(*) > 3 THEN format('; +%s more', count(*) - 3) ELSE '' END
    FROM (SELECT row_number() OVER (ORDER BY mp.sort_order) AS ord,
                 r.param_name || ' = ' || x.v || CASE WHEN r.unit <> '' THEN ' ' || r.unit ELSE '' END
                 || ' (guideline ' || CASE WHEN r.param_name = 'pH' THEN '6.5-' ELSE r.guideline_op_snapshot || ' ' END
                 || trim_scale(r.guideline_value_snapshot)::text || ')' AS line
            FROM public.result r
            JOIN public.test t ON t.id = r.test_id
            JOIN public.method_parameter mp
              ON mp.method_id = t.method_id AND mp.method_version = t.method_version_snapshot
             AND mp.name = r.param_name
            CROSS JOIN LATERAL (SELECT CASE WHEN p_as_entered THEN COALESCE(r.original_value, r.value)
                                            ELSE r.value END AS v) x
           WHERE r.test_id = p_test
             AND r.guideline_value_snapshot IS NOT NULL
             AND CASE WHEN r.param_name = 'pH'
                      THEN x.v::numeric < 6.5 OR x.v::numeric > r.guideline_value_snapshot
                      ELSE r.guideline_op_snapshot = '<=' AND x.v::numeric > r.guideline_value_snapshot END) s;
$$;

-- ------------------------------------------------------------
-- The reset.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION demo.reset_demo_data()
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public, demo, extensions
AS $$
DECLARE
  -- Must match DEMO_PASSWORD in src/shared/demo.ts.
  c_password CONSTANT TEXT := 'LimsDemo2026!';
  c_cocs     CONSTANT INT  := 20;
  c_reasons  CONSTANT TEXT[] := ARRAY[
    'Transcription error — decimal place corrected',
    'Dilution factor not applied on first entry',
    'Re-run after instrument recalibration'];
  c_notes    CONSTANT TEXT[] := ARRAY[
    '', '', '', 'Rush — results needed within 5 business days',
    'Field-filtered for dissolved metals; keep at 4 °C',
    'Phone the client about any guideline exceedance',
    'Composite sample — see attached field sheet'];
  c_confirm_notes CONSTANT TEXT[] := ARRAY[
    'Re-ran the sample; duplicate agrees within 5 %.',
    'Checked against the raw instrument file; value confirmed.',
    'Calibration and blanks verified; result stands.'];

  -- Timestamps are written as UTC wall-clock, the same way the app's
  -- now() writes them. Nothing is newer than 12 h ago, so no viewer
  -- timezone can render a demo row as "in the future".
  v_now     TIMESTAMP := date_trunc('minute', now() AT TIME ZONE 'UTC');
  v_latest  TIMESTAMP := date_trunc('minute', now() AT TIME ZONE 'UTC') - INTERVAL '12 hours';

  v_admin_login TEXT;
  v_admins   TEXT[];
  v_entrants TEXT[];
  v_n_proj   INT;

  pr  demo.projects%ROWTYPE;
  p   RECORD;
  v_i INT; v_s INT;
  v_age INT; v_date DATE; v_created TIMESTAMP;
  v_year_seq JSONB := '{}'; v_samp_seq JSONB := '{}';
  v_seq INT; v_coc TEXT; v_coc_no TEXT; v_creator TEXT;
  v_methods TEXT[]; v_mname TEXT; v_mid TEXT;
  v_sample TEXT; v_sample_no TEXT;
  v_test TEXT; v_done BOOLEAN; v_partial BOOLEAN; v_pcount INT;
  v_entry TIMESTAMP; v_entrant TEXT;
  v_all_done BOOLEAN; v_last_entry TIMESTAMP; v_status_at TIMESTAMP;
  v_elem JSONB; v_derived JSONB; v_base TEXT;
  v_tm NUMERIC; v_val NUMERIC; v_orig NUMERIC; v_x NUMERIC; v_y NUMERIC;
  v_text TEXT; v_orig_text TEXT; v_reason TEXT;
  v_result TEXT; v_amend_at TIMESTAMP; v_amender TEXT;
  v_cf RECORD;
  v_exc_n INT; v_exc_text TEXT; v_cur_n INT; v_cur_text TEXT;
  v_force_left BOOLEAN; v_forced INT := 0; v_hit BOOLEAN;
  v_rev TEXT; v_rev_at TIMESTAMP; v_reviewer TEXT; v_rname TEXT; v_note TEXT; v_outcome TEXT;
BEGIN
  -- ---------- 0. Preconditions ----------
  IF (SELECT count(*) FROM auth.users a JOIN demo.people d ON d.email = a.email WHERE d.is_login)
     < (SELECT count(*) FROM demo.people WHERE is_login) THEN
    RAISE EXCEPTION 'Demo login accounts missing. Create them under Authentication → Users → Add user (Auto Confirm): %',
      (SELECT string_agg(email, ', ') FROM demo.people WHERE is_login);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u JOIN auth.users a ON a.email = u.email
                 WHERE u.role = 'SUPER_ADMIN' AND u.account_status = 'ACTIVE') THEN
    RAISE EXCEPTION 'No SUPER_ADMIN login found. Promote your own account first (see the header of db/12_demo_data.sql); '
                    'the reset deletes every other non-demo account.';
  END IF;

  -- ---------- 1. Clear operational data + methods ----------
  TRUNCATE public.exceedance_review, public.conflict_queue, public.notification, public.audit_log, public.result,
           public.test, public.sample, public.coc, public.method_parameter, public.analytical_method;

  -- ---------- 2. Accounts ----------
  -- Remove anything visitors created (self sign-ups, invites). Keep the
  -- system profile, every SUPER_ADMIN (the owner), and the demo people.
  DELETE FROM public.users u
  WHERE u.id <> 'u1'
    AND u.role <> 'SUPER_ADMIN'
    AND u.email NOT IN (SELECT email FROM demo.people);
  DELETE FROM auth.users a
  WHERE NOT EXISTS (SELECT 1 FROM public.users u WHERE u.email = a.email);

  INSERT INTO public.users (id, email, first_name, last_name, role, account_status, created_at)
  SELECT d.profile_id, d.email, d.first_name, d.last_name, d.role, 'ACTIVE', v_now - INTERVAL '200 days'
  FROM demo.people d WHERE NOT d.is_login
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email, first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name,
        role = EXCLUDED.role, account_status = 'ACTIVE';

  UPDATE public.users u
     SET first_name = d.first_name, last_name = d.last_name, role = d.role, account_status = 'ACTIVE'
    FROM demo.people d
   WHERE d.is_login AND u.email = d.email;

  UPDATE auth.users a
     SET encrypted_password = crypt(c_password, gen_salt('bf')),
         email_confirmed_at = COALESCE(a.email_confirmed_at, now()),
         banned_until = NULL
    FROM demo.people d
   WHERE d.is_login AND a.email = d.email;

  SELECT u.id INTO v_admin_login FROM public.users u
   WHERE u.email = (SELECT email FROM demo.people WHERE is_login AND duty = 'admin' LIMIT 1);
  SELECT array_agg(u.id ORDER BY d.is_login DESC, d.email) INTO v_admins
    FROM demo.people d JOIN public.users u ON u.email = d.email WHERE d.duty = 'admin';
  -- The demo STAFF login appears twice so it owns a larger share of the work.
  SELECT array_agg(u.id ORDER BY d.is_login DESC, d.email) INTO v_entrants
    FROM demo.people d JOIN public.users u ON u.email = d.email WHERE d.duty = 'entry';
  v_entrants := v_entrants || v_entrants[1];

  -- ---------- 3. Methods back to the seed ----------
  INSERT INTO public.analytical_method SELECT * FROM demo.seed_methods;
  INSERT INTO public.method_parameter  SELECT * FROM demo.seed_params;

  -- ---------- 4. Synthetic lab history ----------
  -- Same seed → same dataset every night (only the dates move).
  PERFORM setseed(0.4242);
  SELECT count(*) INTO v_n_proj FROM demo.projects;

  FOR v_i IN 1..c_cocs LOOP
    -- Oldest first: ~120 days ago down to today, denser toward the present.
    v_age := round(118 * power((c_cocs - v_i)::numeric / (c_cocs - 1), 1.2))::int
             + floor(random() * 3)::int;
    v_date := v_now::date - v_age;
    v_created := date_trunc('minute', LEAST(v_date + INTERVAL '14 hours' + random() * INTERVAL '8 hours', v_latest));

    -- Pick the index first: random() inside WHERE would be re-evaluated per row.
    v_seq := 1 + floor(random() * v_n_proj)::int;
    SELECT * INTO pr FROM demo.projects WHERE ord = v_seq;

    v_seq := COALESCE((v_year_seq ->> extract(year FROM v_date)::text)::int, 0) + 1;
    v_year_seq := v_year_seq || jsonb_build_object(extract(year FROM v_date)::text, v_seq);
    v_coc_no := format('COC-%s-%s', extract(year FROM v_date), lpad(v_seq::text, 3, '0'));
    v_coc := gen_random_uuid()::text;
    v_creator := v_admins[1 + floor(random() * array_length(v_admins, 1))::int];

    INSERT INTO public.coc (id, coc_number, project_name, report_to_name, report_to_email, coc_date,
                            special_instructions, coc_status, created_by, created_at)
    VALUES (v_coc, v_coc_no, pr.name, pr.report_to_name, pr.report_to_email, v_date,
            c_notes[1 + floor(random() * array_length(c_notes, 1))::int], 'IN_PROGRESS', v_creator, v_created);
    INSERT INTO public.audit_log (id, user_id, action, table_name, record_id, old_value, new_value, created_at)
    VALUES (gen_random_uuid()::text, v_creator, 'INSERT', 'coc', v_coc, '', v_coc_no, v_created);

    -- 2–3 methods from the project's menu, applied to every sample on the COC.
    SELECT array_agg(m ORDER BY random()) INTO v_methods FROM unnest(pr.methods) AS m;
    v_methods := v_methods[1 : LEAST(2 + floor(random() * 2)::int, array_length(v_methods, 1))];

    v_all_done := TRUE;
    v_last_entry := v_created;

    FOR v_s IN 1..(2 + floor(random() * 3)::int) LOOP
      v_seq := COALESCE((v_samp_seq ->> pr.prefix)::int, 0) + 1;
      v_samp_seq := v_samp_seq || jsonb_build_object(pr.prefix, v_seq);
      v_sample_no := pr.prefix || '-' || lpad(v_seq::text, 3, '0');
      v_sample := gen_random_uuid()::text;

      INSERT INTO public.sample (id, coc_id, sample_id, sampling_point, matrix, sampled_time, initial_amount, amount_unit)
      VALUES (v_sample, v_coc, v_sample_no,
              pr.points[1 + ((v_s - 1 + floor(random() * 2)::int) % array_length(pr.points, 1))],
              'Water',
              date_trunc('minute', LEAST((v_date - 1) + INTERVAL '13 hours' + random() * INTERVAL '9 hours', v_created - INTERVAL '1 hour')),
              (ARRAY[250, 500, 500, 1000])[1 + floor(random() * 4)::int], 'mL');

      FOREACH v_mname IN ARRAY v_methods LOOP
        SELECT id INTO v_mid FROM public.analytical_method WHERE name = v_mname AND version = 1;
        -- Older work is finished; recent work is still in the queue.
        v_done := v_created < v_latest - INTERVAL '8 hours'
                  AND random() < CASE WHEN v_age >= 21 THEN 1.0 WHEN v_age >= 7 THEN 0.75 ELSE 0.3 END;
        v_test := gen_random_uuid()::text;

        IF v_done THEN
          v_entry := date_trunc('minute', LEAST(v_created + INTERVAL '2 hours' + random() * LEAST(v_age, 9) * INTERVAL '1 day', v_latest));
          v_entrant := v_entrants[1 + floor(random() * array_length(v_entrants, 1))::int];
        END IF;

        INSERT INTO public.test (id, sample_id, method_id, method_name_snapshot, method_version_snapshot,
                                 status, amount_used, created_at)
        VALUES (v_test, v_sample, v_mid, v_mname, 1,
                CASE WHEN v_done THEN 'COMPLETED' ELSE 'PENDING' END,
                CASE WHEN v_done THEN round(10 + random() * 50) END,
                v_created);

        IF NOT v_done THEN
          v_all_done := FALSE;
          CONTINUE;
        END IF;
        v_last_entry := GREATEST(v_last_entry, v_entry);

        SELECT count(*) INTO v_pcount FROM public.method_parameter WHERE method_id = v_mid AND method_version = 1;
        -- A few completed tests miss some parameters → "+ Add (N)" in the UI.
        v_partial := v_pcount > 3 AND random() < 0.06;
        -- Guarantee a couple of exceedances in the last ~10 days, so the
        -- demo always has open reviews waiting for a reviewer.
        v_force_left := v_age <= 10 AND v_forced < 2 AND v_mname IN ('ICP', 'IC', 'pH-Conductivity');
        IF v_force_left THEN v_forced := v_forced + 1; END IF;

        -- Linked values: DM ≤ TM per element; alkalinity / carbon species
        -- derived from each other so the numbers are chemically coherent.
        v_elem := '{}';
        v_derived := '{}';
        IF v_mname = 'Alkalinity' THEN
          v_x := demo.lrnd(60, 260);                                   -- total alkalinity
          v_y := CASE WHEN random() < 0.6 THEN 0 ELSE v_x * random()::numeric * 0.05 END;  -- P alkalinity
          v_derived := jsonb_build_object(
            'T Alkalinity', v_x, 'P Alkalinity', v_y,
            'Hydrate Alkalinity (OH-)', 0,
            'Carbonate Alkalinity (CO32-)', 2 * v_y,
            'Bicarbonate Alkalinity (HCO3-)', v_x - 2 * v_y,
            'Carbonate Alkalinity as CO2-', 2 * v_y * 0.6,
            'Bicarbonate Alkalinity as HCO3-', (v_x - 2 * v_y) * 1.22,
            'Hydroxide Alkalinity as OH-', 0);
        ELSIF v_mname = 'TICTOC' THEN
          v_x := demo.lrnd(8, 60);
          v_y := demo.lrnd(0.8, 12);
          v_derived := jsonb_build_object(
            'TIC result', v_x, 'TIC final result', v_x * (0.98 + random()::numeric * 0.04), 'TIC as CaCO3', v_x * 8.33,
            'TOC result', v_y, 'TOC final result', v_y * (0.98 + random()::numeric * 0.04), 'TOC as CaCO3', v_y * 8.33);
        END IF;

        FOR p IN SELECT * FROM public.method_parameter
                  WHERE method_id = v_mid AND method_version = 1 ORDER BY sort_order LOOP
          IF v_partial AND p.sort_order > 1 AND random() < 0.15 THEN
            CONTINUE;
          END IF;

          v_base := regexp_replace(p.name, ' (DM|TM)( Spike)?$', '');
          IF v_derived ? p.name THEN
            v_val := (v_derived ->> p.name)::numeric;
          ELSIF p.name = 'pH' THEN
            v_hit := v_force_left OR random() < pr.exceed * 5;
            v_force_left := v_force_left AND NOT v_hit;
            v_val := CASE WHEN v_hit THEN 8.55 + random()::numeric * 0.5
                          ELSE 6.9 + random()::numeric * 1.3 END;
          ELSIF p.name ~ ' Spike$' THEN
            v_val := 85 + random()::numeric * 30;                       -- spike recovery
          ELSIF p.name ~ ' (DM|TM)$' THEN
            IF NOT v_elem ? v_base THEN
              IF p.guideline_value IS NULL THEN
                v_tm := demo.lrnd((SELECT lo FROM demo.param_ranges WHERE base = v_base),
                                  (SELECT hi FROM demo.param_ranges WHERE base = v_base));
              ELSE
                v_hit := v_force_left OR random() < pr.exceed;
                v_force_left := v_force_left AND NOT v_hit;
                v_tm := CASE WHEN v_hit THEN p.guideline_value * (1.05 + random()::numeric * 0.8)
                             ELSE p.guideline_value * demo.lrnd(0.01, 0.6) END;
              END IF;
              v_elem := v_elem || jsonb_build_object(v_base, v_tm);
            END IF;
            v_tm := (v_elem ->> v_base)::numeric;
            v_val := CASE WHEN p.name ~ ' DM$' THEN v_tm * (0.45 + random()::numeric * 0.45) ELSE v_tm END;
          ELSIF p.guideline_value IS NOT NULL THEN
            v_hit := v_force_left OR random() < pr.exceed;
            v_force_left := v_force_left AND NOT v_hit;
            v_val := CASE WHEN v_hit THEN p.guideline_value * (1.05 + random()::numeric * 0.8)
                          ELSE p.guideline_value * demo.lrnd(0.01, 0.6) END;
          ELSE
            v_val := demo.lrnd(COALESCE((SELECT lo FROM demo.param_ranges WHERE base = p.name), 0.1),
                               COALESCE((SELECT hi FROM demo.param_ranges WHERE base = p.name), 10));
          END IF;

          v_text := demo.fmt(p.name, v_val);
          v_result := gen_random_uuid()::text;
          v_orig_text := NULL;
          v_amend_at := NULL;

          -- ~1% of results were later amended; the original is preserved.
          IF v_val > 0 AND random() < 0.01 AND v_entry + INTERVAL '1 day' < v_latest THEN
            v_reason := c_reasons[1 + floor(random() * 3)::int];
            -- A dilution factor only applies to concentrations.
            IF v_reason = c_reasons[2] AND p.name IN ('pH', 'Temperature', 'Conductivity') THEN
              v_reason := c_reasons[3];
            END IF;
            v_orig := CASE v_reason
                        WHEN c_reasons[1] THEN v_val * 10
                        WHEN c_reasons[2] THEN v_val / 5
                        ELSE v_val * (0.88 + random()::numeric * 0.07) END;
            v_orig_text := demo.fmt(p.name, v_orig);
            v_amend_at := date_trunc('minute', LEAST(v_entry + INTERVAL '1 day' + random() * INTERVAL '3 days', v_latest));
            v_amender := v_admins[1 + floor(random() * array_length(v_admins, 1))::int];
          END IF;

          INSERT INTO public.result (id, test_id, param_name, value, unit, guideline_value_snapshot,
                                     guideline_op_snapshot, original_value, amended_by, amended_at,
                                     amendment_reason, record_version, created_at)
          VALUES (v_result, v_test, p.name, v_text, p.unit, p.guideline_value, p.guideline_op,
                  v_orig_text, CASE WHEN v_orig_text IS NOT NULL THEN v_amender END, v_amend_at,
                  CASE WHEN v_orig_text IS NOT NULL THEN v_reason END,
                  CASE WHEN v_orig_text IS NOT NULL THEN 2 ELSE 1 END, v_entry);

          INSERT INTO public.audit_log (id, user_id, action, table_name, record_id, old_value, new_value, created_at)
          VALUES (gen_random_uuid()::text, v_entrant, 'INSERT', 'result', v_result, '',
                  p.name || ' = ' || COALESCE(v_orig_text, v_text) || ' ' || p.unit, v_entry);
          IF v_orig_text IS NOT NULL THEN
            INSERT INTO public.audit_log (id, user_id, action, table_name, record_id, old_value, new_value, created_at)
            VALUES (gen_random_uuid()::text, v_amender, 'UPDATE', 'result', v_result,
                    p.name || ' = ' || v_orig_text, p.name || ' = ' || v_text || ' | Reason: ' || v_reason, v_amend_at);
          END IF;
        END LOOP;

        -- Exceedance review (db/11), mirroring the app: the request goes
        -- to every reviewer except whoever entered the data; recent ones are
        -- still open, older ones were reviewed and either reported to the
        -- SUPER_ADMIN or, when corrected into range, sent back to the
        -- technician.
        SELECT n, txt INTO v_exc_n, v_exc_text FROM demo.exceed_summary(v_test, TRUE);
        IF v_exc_n > 0 THEN
          v_rev := gen_random_uuid()::text;
          INSERT INTO public.audit_log (id, user_id, action, table_name, record_id, old_value, new_value, created_at)
          VALUES (gen_random_uuid()::text, v_entrant, 'INSERT', 'exceedance_review', v_rev, '', v_exc_text, v_entry);
          INSERT INTO public.notification (id, type, title, message, recipient_id, sender_id, is_read, link_to, created_at)
          SELECT gen_random_uuid()::text, 'exceedance', format('Exceedance needs review: %s · %s', v_sample_no, v_mname),
                 v_exc_text, u.id, v_entrant, v_age > 10, 'sample:' || v_sample, v_entry
            FROM public.users u
           WHERE u.role IN ('ADMIN', 'SUPER_ADMIN') AND u.account_status = 'ACTIVE'
             AND u.id <> 'u1' AND u.id <> v_entrant;

          IF v_age <= 10 THEN
            INSERT INTO public.exceedance_review (id, test_id, status, flagged_params, opened_by, opened_at)
            VALUES (v_rev, v_test, 'OPEN', v_exc_text, v_entrant, v_entry);
          ELSE
            -- Reviewed within ~2 days, and after any corrections were made.
            v_rev_at := date_trunc('minute', LEAST(
              GREATEST(v_entry + INTERVAL '3 hours' + random() * INTERVAL '2 days',
                       COALESCE((SELECT max(amended_at) FROM public.result WHERE test_id = v_test), v_entry)
                         + INTERVAL '30 minutes'),
              v_latest));
            v_reviewer := v_admins[1 + floor(random() * array_length(v_admins, 1))::int];
            SELECT first_name || ' ' || last_name INTO v_rname FROM public.users WHERE id = v_reviewer;
            SELECT n, txt INTO v_cur_n, v_cur_text FROM demo.exceed_summary(v_test, FALSE);
            v_outcome := CASE WHEN v_cur_n > 0 THEN 'STILL_EXCEEDS' ELSE 'BACK_IN_RANGE' END;
            v_note := CASE WHEN v_cur_n > 0
                           THEN c_confirm_notes[1 + floor(random() * array_length(c_confirm_notes, 1))::int]
                           ELSE 'Entry error corrected; value is within guideline.' END;
            INSERT INTO public.exceedance_review (id, test_id, status, flagged_params, opened_by, opened_at,
                                                  outcome, review_note, reviewed_by, reviewed_at)
            VALUES (v_rev, v_test, 'CLOSED', v_exc_text, v_entrant, v_entry, v_outcome, v_note, v_reviewer, v_rev_at);
            INSERT INTO public.audit_log (id, user_id, action, table_name, record_id, old_value, new_value, created_at)
            VALUES (gen_random_uuid()::text, v_reviewer, 'UPDATE', 'exceedance_review', v_rev, 'OPEN',
                    'CLOSED: ' || v_outcome || ' | ' || v_note, v_rev_at);
            IF v_cur_n > 0 THEN
              INSERT INTO public.notification (id, type, title, message, recipient_id, sender_id, is_read, link_to, created_at)
              SELECT gen_random_uuid()::text, 'exceedance', format('Exceedance confirmed: %s · %s', v_sample_no, v_mname),
                     v_cur_text || ' — reviewed by ' || v_rname || ': ' || v_note, u.id, v_reviewer,
                     v_rev_at < v_latest - INTERVAL '30 days', 'sample:' || v_sample, v_rev_at
                FROM public.users u
               WHERE u.role = 'SUPER_ADMIN' AND u.account_status = 'ACTIVE' AND u.id <> 'u1' AND u.id <> v_reviewer;
            ELSIF v_entrant <> v_reviewer THEN
              INSERT INTO public.notification (id, type, title, message, recipient_id, sender_id, is_read, link_to, created_at)
              VALUES (gen_random_uuid()::text, 'completed', format('Exceedance cleared: %s · %s', v_sample_no, v_mname),
                      'Corrected values are back within guidelines — reviewed by ' || v_rname || ': ' || v_note,
                      v_entrant, v_reviewer, v_rev_at < v_latest - INTERVAL '30 days', 'sample:' || v_sample, v_rev_at);
            END IF;
          END IF;
        END IF;
      END LOOP;
    END LOOP;

    -- Finished, older COCs move through review to FINAL. Results are all
    -- inserted above first: once FINAL, the db/05 trigger blocks writes.
    IF v_all_done AND v_age >= 21 THEN
      v_status_at := date_trunc('minute', LEAST(v_last_entry + INTERVAL '1 day' + random() * INTERVAL '2 days', v_latest));
      UPDATE public.coc SET coc_status = 'UNDER_REVIEW' WHERE id = v_coc;
      INSERT INTO public.audit_log (id, user_id, action, table_name, record_id, old_value, new_value, created_at)
      VALUES (gen_random_uuid()::text, v_creator, 'UPDATE', 'coc', v_coc, 'status=IN_PROGRESS', 'status=UNDER_REVIEW', v_status_at);
      IF v_age >= 40 AND random() < 0.85 THEN
        v_status_at := date_trunc('minute', LEAST(v_status_at + INTERVAL '2 days' + random() * INTERVAL '3 days', v_latest));
        UPDATE public.coc SET coc_status = 'FINAL' WHERE id = v_coc;
        INSERT INTO public.audit_log (id, user_id, action, table_name, record_id, old_value, new_value, created_at)
        VALUES (gen_random_uuid()::text, v_creator, 'UPDATE', 'coc', v_coc, 'status=UNDER_REVIEW', 'status=FINAL', v_status_at);
      END IF;
    END IF;
  END LOOP;

  -- ---------- 5. One open conflict for the review queue ----------
  -- A technician's late edit lost the optimistic-concurrency race against
  -- the most recent amendment on a COC that is still editable.
  SELECT r.id, r.param_name, r.value, r.amended_by, r.amended_at INTO v_cf
    FROM public.result r
    JOIN public.test t   ON t.id = r.test_id
    JOIN public.sample s ON s.id = t.sample_id
    JOIN public.coc c    ON c.id = s.coc_id
   WHERE r.amended_by IS NOT NULL AND c.coc_status <> 'FINAL'
   ORDER BY r.amended_at DESC
   LIMIT 1;
  IF FOUND THEN
    v_entrant := (SELECT u.id FROM public.users u JOIN demo.people d ON d.email = u.email
                   WHERE d.duty = 'entry' AND NOT d.is_login AND u.id <> v_cf.amended_by LIMIT 1);
    v_x := v_cf.value::numeric * 1.07;
    v_test := gen_random_uuid()::text;
    INSERT INTO public.conflict_queue (id, table_name, record_id, param_name, attempted_value, attempted_reason,
                                       base_version, attempted_by, attempted_at, server_value, server_version,
                                       server_amended_by, status, created_at)
    VALUES (v_test, 'result', v_cf.id, v_cf.param_name, demo.fmt(v_cf.param_name, v_x),
            'Re-checked against the raw instrument file', 1, v_entrant,
            LEAST(v_cf.amended_at + INTERVAL '20 minutes', v_latest), v_cf.value, 2, v_cf.amended_by, 'OPEN',
            LEAST(v_cf.amended_at + INTERVAL '20 minutes', v_latest));
    INSERT INTO public.audit_log (id, user_id, action, table_name, record_id, old_value, new_value, created_at)
    VALUES (gen_random_uuid()::text, v_entrant, 'INSERT', 'conflict', v_test, '',
            format('%s: mine="%s" vs current="%s"', v_cf.param_name, demo.fmt(v_cf.param_name, v_x), v_cf.value),
            LEAST(v_cf.amended_at + INTERVAL '20 minutes', v_latest));
  END IF;

  -- ---------- 6. Announcements ----------
  INSERT INTO public.notification (id, type, title, message, recipient_id, sender_id, is_read, link_to, created_at) VALUES
    (gen_random_uuid()::text, 'announcement', 'Welcome to the demo',
     'Everything here is synthetic. Try entering results on a PENDING test (a value over its guideline opens an exceedance review), completing a review as the Lab Manager, opening the same test in two browsers to see the input lock, or exporting a report. The demo resets every night.',
     NULL, v_admin_login, FALSE, NULL, v_latest),
    (gen_random_uuid()::text, 'announcement', 'ICP-OES maintenance',
     'Torch and nebulizer replacement is scheduled for Thursday 09:00–12:00. Please queue ICP samples around it.',
     NULL, v_admins[array_length(v_admins, 1)], FALSE, NULL, v_latest - INTERVAL '9 days'),
    (gen_random_uuid()::text, 'announcement', 'Updated QC acceptance criteria',
     'Spike recoveries outside 85–115 % now require a re-run before results are entered.',
     NULL, v_admin_login, TRUE, 'methods', v_latest - INTERVAL '33 days');

  RETURN format('demo reset: %s COCs, %s samples, %s tests (%s pending), %s results (%s amended), %s audit rows, %s notifications, %s exceedance reviews (%s open)',
    (SELECT count(*) FROM public.coc), (SELECT count(*) FROM public.sample),
    (SELECT count(*) FROM public.test), (SELECT count(*) FROM public.test WHERE status = 'PENDING'),
    (SELECT count(*) FROM public.result), (SELECT count(*) FROM public.result WHERE original_value IS NOT NULL),
    (SELECT count(*) FROM public.audit_log), (SELECT count(*) FROM public.notification),
    (SELECT count(*) FROM public.exceedance_review), (SELECT count(*) FROM public.exceedance_review WHERE status = 'OPEN'));
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA demo FROM PUBLIC;

-- ------------------------------------------------------------
-- Nightly reset at 09:00 UTC (≈ 02:00–03:00 in North America).
-- ------------------------------------------------------------
DO $$
BEGIN
  BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron unavailable (%): enable it under Database → Extensions and re-run this file, '
                 'or reset by hand with SELECT demo.reset_demo_data();', SQLERRM;
    RETURN;
  END;
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'lims-demo-nightly-reset';
  PERFORM cron.schedule('lims-demo-nightly-reset', '0 9 * * *', 'SELECT demo.reset_demo_data()');
END $$;

-- Build the dataset now.
SELECT demo.reset_demo_data();
