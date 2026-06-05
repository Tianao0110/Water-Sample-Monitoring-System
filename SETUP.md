# Database setup

SQL files live at the repo root and are intentionally **idempotent** —
re-running after a code update is safe. Two paths:

---

## Fresh install (new Supabase project)

Run these files in order in **Supabase Dashboard → SQL Editor**:

| Order | File | What it does |
|-------|------|-------------|
| 1 | `lims_schema.sql` | All 9 tables, indexes, CHECK constraints, plus the Phase 3.0 `claimed_by`/`claimed_at` columns and the Phase 3.1 `record_version` columns + `UNIQUE (test_id, param_name)`. |
| 2 | `rls_policies.sql` | Helper functions (`current_user_id`, `current_user_role`, `is_admin_or_super`, `is_super_admin`) + RLS policies on all 9 tables (Phase 2.3.d). |
| 3 | `phase2_3_c2_invite.sql` | `on_auth_user_created` trigger that mirrors `auth.users` into `public.users` with first/last name lifted from signup metadata. |
| 4 | `phase3_0_claim_lock.sql` | `try_claim_test` / `refresh_test_claim` / `release_test_claim` / `force_release_test_claim` RPCs + column-level UPDATE lockdown on `test.claimed_by`/`claimed_at`. |
| 5 | `phase3_1_optimistic_concurrency.sql` | `bump_test_version` / `bump_result_version` triggers + `reject_writes_on_final_coc` trigger. |
| 6 | `seed_demo_data.sql` | 1 admin user (`admin@lims.com`), 8 methods, ~165 method parameters. |

Then in **Authentication → Sign In / Providers → Email**:
- **Allow new users to sign up**: ON (admin invite flow uses the anon `signUp` endpoint — see the known-limitation note in README).
- **Confirm email**: OFF (otherwise admin-set temp passwords can't log in until the invitee clicks an email link).

Then in **Authentication → URL Configuration**:
- **Site URL**: production origin (e.g. `https://your-app.vercel.app`).
- **Additional Redirect URLs**: `http://localhost:5173` for local dev.

---

## Existing install (upgrading after a `git pull`)

Only run the phase migration files you haven't run yet. Each
`phase*.sql` file is idempotent (CREATE OR REPLACE, IF NOT EXISTS,
DROP IF EXISTS before CREATE TRIGGER), so re-running is safe but
wasteful. The published history is:

- **Phase 2.3.d** → `rls_policies.sql`
- **Phase 2.3.c2** → `phase2_3_c2_invite.sql`
- **Phase 2.3.e** → `seed_demo_data.sql` carries the `ALTER TABLE users DROP COLUMN IF EXISTS pwd_hash` near the end. Re-running the whole seed file is safe because the seed INSERTs use `ON CONFLICT DO NOTHING` and the DROP is conditional.
- **Phase 3.0** → `phase3_0_claim_lock.sql`
- **Phase 3.1** → `phase3_1_optimistic_concurrency.sql`

If you're unsure what's already applied, re-running the whole list in
order is safe — no destructive operations happen on idempotent paths.

---

## Verification

After install you should be able to:

1. Sign in as `admin@lims.com` / `admin123`.
2. **Users tab → "+ Invite"** → fill the form → see the "✓ Account created" panel with the credentials.
3. **Users tab → "Reset" on any row** → that account gets a reset email.
4. From the Results tab, click **Input** on a PENDING test → dialog opens, claim row is set in `public.test` (`SELECT id, claimed_by FROM test WHERE claimed_by IS NOT NULL`).
5. Open the same test in a second browser session (different account) → "🔒 In use" modal with the first account's name.

Any of the above failing → check the matching phase SQL ran cleanly.
