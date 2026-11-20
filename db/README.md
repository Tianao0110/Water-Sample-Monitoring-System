# Database files — load in order

Open each file in the order shown below in **Supabase Dashboard → SQL
Editor**, paste the contents into a new query, and hit **Run**. Move
to the next number once the previous one finishes without errors.

| # | File | One-sentence summary |
|---|------|----------------------|
| 01 | `01_schema.sql` | All 9 tables, indexes, and constraints — the empty database structure. |
| 02 | `02_rls_policies.sql` | Permission rules (Row Level Security) so users only see what they're allowed to. |
| 03 | `03_invite_trigger.sql` | Auto-creates a `public.users` profile row whenever Supabase Auth registers a new account. |
| 04 | `04_claim_lock.sql` | Server-side functions for "who's editing this test right now" — heartbeat, release, force release. |
| 05 | `05_optimistic_concurrency.sql` | "Last write loses" protection + blocks any data writes to a FINAL (signed-off) COC. |
| 06 | `06_seed_data.sql` | The starter dataset: a system profile that owns the methods, eight analytical methods, 152 parameters. |
| 07 | `07_account_approval.sql` | New sign-ups start as "pending" and can't log in until an admin approves them — closes the open sign-up hole. |
| 08 | `08_conflict_queue.sql` | When two people edit the same result and one loses the race, the change is parked here for an admin to sort out instead of being dropped. |
| 09 | `09_realtime.sql` | Turns on live updates so the "in use" lock, the pending-approval list, and the conflict queue refresh across open browsers without a manual click. |
| 10 | `10_harden_auth.sql` | Moves the "only approved accounts get in" and "nobody changes their own role" rules into the database, so they hold even against direct API calls. |
| 11 | `11_exceedance_review.sql` | One review per test with results over guideline: reviewers (ADMIN + SUPER_ADMIN) confirm or correct, then the SUPER_ADMIN or the technician is told the outcome. |
| 12 | `12_demo_data.sql` | **Demo deployments only.** Synthetic lab history plus a nightly reset. Wipes operational data every time it runs — never run it on a real lab database. |

`maintenance/wipe_everything.sql` is not part of the sequence: it drops
everything above and deletes all Auth accounts, for starting over.

## Re-running

Every file is idempotent — re-running on the same database is safe
and does nothing if everything is already applied. The exception is
`01_schema.sql`, whose `CREATE TABLE` statements fail if the tables
already exist; on an existing install you only re-run the migration
files that ship with new versions (typically the higher-numbered ones).

## Why this order?

Earlier files build the foundation each later file depends on:

- 02 references `users` (created in 01).
- 03 references `public.users` (created in 01) and uses `auth.users` (provided by Supabase).
- 04 references `current_user_id()` and `is_super_admin()` (created in 02).
- 05 references `coc`, `test`, `result` (created in 01) and the parent-walking joins assume 02's policies don't block the trigger (they don't, because the trigger runs as table owner).
- 06 references every table and uses `ON CONFLICT DO NOTHING` so a partial re-run is harmless.
- 07 alters `users` (created in 01) and replaces the sign-up trigger from 03. It backfills then drops the old `is_active` column, so on an **existing** database this is the only file you need to run for the pending-approval feature.
- 08 adds the `conflict_queue` table and references `users` (01) plus the `is_admin_or_super()` / `current_user_id()` helpers (02). Purely additive — safe to run on a live database without downtime.
- 09 adds `test` / `users` (01) and `conflict_queue` (08) to the Realtime publication. Additive and idempotent; run it after 08 so the conflict table exists.
- 10 replaces the 02 helpers and adds policies on every table, including `conflict_queue` (08) and `account_status` (07), so it runs last.
- 11 references `test` / `users` (01) and the helpers that 10 redefines.
- 12 snapshots the methods seeded by 06, truncates every table up to 11, and needs the demo Auth accounts to exist; see `../SETUP.md`.

If you skip 02 no real auth flow can succeed. If you skip 03, the admin
invite flow in the app silently fails to create profile rows. If you
skip 04 or 05, the app loads but result-entry and amendments error
out when they try to call functions that don't exist.

## More context

- Full project changelog: `../CHANGELOG.md`
- Setup walkthrough including Supabase Dashboard switches: `../SETUP.md`
- Design rationale for the data-integrity layers (Phase 3.0 / 3.1): `../DATA_INTEGRITY.md`
