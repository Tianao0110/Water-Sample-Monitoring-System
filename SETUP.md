# Database setup

All SQL files live in **`db/`** and are numbered in run order. Each
file is **idempotent** — re-running after a code update is safe
(except `01_schema.sql`, see `db/README.md`).

---

## Fresh install (new or wiped Supabase project)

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
| 06 | `db/06_seed_data.sql` | System profile `u1` (owns the seeded methods, cannot sign in), 8 methods, 152 method parameters. |
| 07 | `db/07_account_approval.sql` | `account_status` (PENDING / ACTIVE / SUSPENDED); new sign-ups land PENDING. |
| 08 | `db/08_conflict_queue.sql` | `conflict_queue` table for amendments that lost an optimistic-concurrency race. |
| 09 | `db/09_realtime.sql` | Adds `test`, `users`, `conflict_queue` to the Realtime publication. |
| 10 | `db/10_harden_auth.sql` | Enforces ACTIVE-only access and role/status changes in the database itself. |
| 11 | `db/11_exceedance_review.sql` | `exceedance_review` table: exceedances go to reviewers, confirmed ones are reported to the SUPER_ADMIN. |
| 12 | `db/12_demo_data.sql` | **Public demo deployments only** — synthetic dataset + nightly reset. See below. |

Then in **Authentication → Sign In / Providers → Email**:
- **Allow new users to sign up**: ON (admin invite flow uses the anon `signUp` endpoint — see the known-limitation note in README).
- **Confirm email**: OFF (otherwise admin-set temp passwords can't log in until the invitee clicks an email link).

Then in **Authentication → URL Configuration**:
- **Site URL**: production origin (e.g. `https://your-app.vercel.app`).
- **Additional Redirect URLs**: `http://localhost:5173` for local dev.

### First administrator

1. **Authentication → Users → Add user → Create new user** with your
   email and a password, **Auto Confirm User** ticked. The signup
   trigger creates a PENDING STAFF profile for it.
2. Promote it in the SQL Editor:
   ```sql
   UPDATE public.users
      SET role = 'SUPER_ADMIN', account_status = 'ACTIVE',
          first_name = 'First', last_name = 'Last'
    WHERE email = 'you@example.com';
   ```
3. Sign in. Add everyone else from **Users → + Invite**.

---

## Public demo deployment

1. Fresh install 01 → 11 and the first administrator, as above.
2. **Authentication → Users → Add user** (Auto Confirm) for
   `demo.admin@example.com` and `demo.staff@example.com`. Any password —
   the reset replaces it with the public demo password from
   `src/shared/demo.ts`.
3. Run `db/12_demo_data.sql`. It generates the dataset and schedules
   `demo.reset_demo_data()` nightly at 09:00 UTC with pg_cron. If it
   reports pg_cron unavailable, enable **pg_cron** under
   **Database → Extensions** and run the file again.
4. Set `VITE_DEMO_MODE=true` in the deployment's environment variables
   (and `.env.local` to see it locally).

To reset by hand at any time: `SELECT demo.reset_demo_data();`

The nightly reset keeps every SUPER_ADMIN and the demo people and
**deletes every other account**, so promote your own account first.

### Starting over

`db/maintenance/wipe_everything.sql` removes every table, function,
the demo schema and cron job, and **all Auth accounts**, leaving an
empty project with the same URL and API keys. Back up first if
anything in the database matters, then run 01 → 12 again.

---

## Existing install (upgrading after a `git pull`)

Only run the migration files you haven't run yet. Every file in
`db/` except 01 is idempotent (CREATE OR REPLACE, IF NOT EXISTS,
DROP IF EXISTS before CREATE TRIGGER), so re-running is safe but
wasteful. Phase ↔ file mapping:

- **Phase 2.3.d** → `db/02_rls_policies.sql`
- **Phase 2.3.c2** → `db/03_invite_trigger.sql`
- **Phase 2.3.e** → `db/06_seed_data.sql` carries the `ALTER TABLE users DROP COLUMN IF EXISTS pwd_hash` near the end. Re-running the whole seed is safe (seed INSERTs use `ON CONFLICT DO NOTHING`, drop is conditional).
- **Phase 3.0** → `db/04_claim_lock.sql`
- **Phase 3.1** → `db/05_optimistic_concurrency.sql`
- **Phase 2.3.g** → `db/07_account_approval.sql`
- **Phase 3.3** → `db/08_conflict_queue.sql`
- **Phase 3.2** → `db/09_realtime.sql`
- **Phase 3.6** → `db/10_harden_auth.sql` — **run this on every existing install**; it closes a privilege-escalation hole.
- **Phase 3.7** → `db/11_exceedance_review.sql`

If you're unsure what's already applied, re-running 02 → 11 in order
is safe — no destructive operations happen on idempotent paths.

---

## Verification

After install you should be able to:

1. Sign in with the administrator account you created above.
2. **Users tab → "+ Invite"** → fill the form → see the "✓ Account created" panel with the credentials.
3. **Users tab → "Reset" on any row** → that account gets a reset email.
4. From the Results tab, click **Input** on a PENDING test → dialog opens, claim row is set in `public.test` (`SELECT id, claimed_by FROM test WHERE claimed_by IS NOT NULL`).
5. Open the same test in a second browser session (different account) → "🔒 In use" modal with the first account's name.

Any of the above failing → check the matching phase SQL ran cleanly.
