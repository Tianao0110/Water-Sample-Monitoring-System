# Database setup

All SQL files live in **`db/`** and are numbered in run order. Each
file is **idempotent** — re-running after a code update is safe.
Two paths:

---

## Fresh install (new Supabase project)

In **Supabase Dashboard → SQL Editor**, open and run each file in
order — copy the contents into a new query, hit **Run**, move to the
next number:

| # | File | What it does |
|---|------|-------------|
| 01 | `db/01_schema.sql` | All 9 tables, indexes, CHECK constraints, and every column added through Phase 3.1 (claim lock, record_version, unique-result constraint, amount tracking). |
| 02 | `db/02_rls_policies.sql` | Helper functions (`current_user_id`, `current_user_role`, `is_admin_or_super`, `is_super_admin`) + Row Level Security policies on all 9 tables. |
| 03 | `db/03_invite_trigger.sql` | `on_auth_user_created` trigger that mirrors `auth.users` into `public.users` with first/last name from the admin invite metadata. |
| 04 | `db/04_claim_lock.sql` | `try_claim_test` / `refresh_test_claim` / `release_test_claim` / `force_release_test_claim` RPCs + column-level UPDATE lockdown on the lock columns. |
| 05 | `db/05_optimistic_concurrency.sql` | `bump_test_version` / `bump_result_version` triggers + `reject_writes_on_final_coc` trigger. |
| 06 | `db/06_seed_data.sql` | 1 admin user (`admin@lims.com`), 8 methods, ~165 method parameters. |

Then in **Authentication → Sign In / Providers → Email**:
- **Allow new users to sign up**: ON (admin invite flow uses the anon `signUp` endpoint — see the known-limitation note in README).
- **Confirm email**: OFF (otherwise admin-set temp passwords can't log in until the invitee clicks an email link).

Then in **Authentication → URL Configuration**:
- **Site URL**: production origin (e.g. `https://your-app.vercel.app`).
- **Additional Redirect URLs**: `http://localhost:5173` for local dev.

---

## Existing install (upgrading after a `git pull`)

Only run the migration files you haven't run yet. Every file in
`db/` is idempotent (CREATE OR REPLACE, IF NOT EXISTS,
DROP IF EXISTS before CREATE TRIGGER), so re-running is safe but
wasteful. Phase ↔ file mapping:

- **Phase 2.3.d** → `db/02_rls_policies.sql`
- **Phase 2.3.c2** → `db/03_invite_trigger.sql`
- **Phase 2.3.e** → `db/06_seed_data.sql` carries the `ALTER TABLE users DROP COLUMN IF EXISTS pwd_hash` near the end. Re-running the whole seed is safe (seed INSERTs use `ON CONFLICT DO NOTHING`, drop is conditional).
- **Phase 3.0** → `db/04_claim_lock.sql`
- **Phase 3.1** → `db/05_optimistic_concurrency.sql`

If you're unsure what's already applied, re-running 02 → 05 in order
is safe — no destructive operations happen on idempotent paths.

---

## Verification

After install you should be able to:

1. Sign in as `admin@lims.com` / `admin123`.
2. **Users tab → "+ Invite"** → fill the form → see the "✓ Account created" panel with the credentials.
3. **Users tab → "Reset" on any row** → that account gets a reset email.
4. From the Results tab, click **Input** on a PENDING test → dialog opens, claim row is set in `public.test` (`SELECT id, claimed_by FROM test WHERE claimed_by IS NOT NULL`).
5. Open the same test in a second browser session (different account) → "🔒 In use" modal with the first account's name.

Any of the above failing → check the matching phase SQL ran cleanly.
