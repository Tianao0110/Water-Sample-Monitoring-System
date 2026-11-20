# Changelog

Phase-by-phase summary of what each delivery added. Chronological order
within v3.x; newer phases appear at the top.

Everything in scope (Phase 0 → 3.6) is shipped. For work **designed but
out of scope** (Phase 4.0 Archive, Phase 5.0 Production hardening), see
`ROADMAP.md`.

---

## Phase 3.6 — Security hardening + public demo

- **Privilege escalation closed (`db/10_harden_auth.sql`).** The
  PENDING/SUSPENDED gate and "can't change your own role" lived only in
  the UI. Any signed-up account (approved or not) could call the REST API
  directly and set its own `role = 'SUPER_ADMIN', account_status =
  'ACTIVE'`. Now enforced in Postgres: identity helpers resolve only
  ACTIVE accounts, RESTRICTIVE policies gate every table, a trigger
  guards role / status / email changes, and audit rows can only be
  written under your own user id. Verified against simulated pending,
  STAFF, ADMIN and SUPER_ADMIN sessions.
- **Lists no longer truncate at 1000 rows.** PostgREST silently caps a
  response at the project's Max rows (default 1000). Every `list*` call
  now pages through `.range()` (`src/api/paginate.ts`) with a unique
  `id` tie-break.
- **Fresh install fixed.** `db/06` inserted into `pwd_hash`, a column
  `db/01` no longer has, so a fresh install failed at 06. The seed user
  is now a system profile that owns the methods and cannot sign in.
- **Public demo (`db/12_demo_data.sql`, `VITE_DEMO_MODE`).** Deterministic
  synthetic history (~20 COCs, ~1,700 results, exceedances, amendments,
  FINAL COCs, an open conflict) with dates relative to today, rebuilt
  nightly by pg_cron along with the demo accounts. Login screen shows
  click-to-fill demo accounts; the app shows a synthetic-data banner.
- **Renamed to Water Sample Monitoring System.** The remaining
  institution name ("ARIS" / its department tagline) is gone from the
  title, nav, login, export filenames (`WSMS_…`) and PDF footer; the
  name lives in `src/shared/brand.ts`.
- **Exceedance review (`db/11_exceedance_review.sql`).** The manual
  promised exceedance notifications but nothing sent them. Now results
  over guideline (on entry, or after an amendment) open one review per
  test and notify the reviewers (ADMIN + SUPER_ADMIN) instead of the
  whole lab. A reviewer re-checks, corrects if needed, and completes the
  review: still over guideline → one notice to the SUPER_ADMIN(s); back
  in range → one notice to the technician. Enforced by RLS (only
  reviewers close, only in their own name; closed reviews are immutable;
  one open review per test). Notifications link straight to the sample.
  The demo dataset produces reviews in every state with identical wording.
- `db/maintenance/wipe_everything.sql` for rebuilding a project from
  scratch.

---

## Phase 3.5 — Loading + render optimisation pass

Builds on the 3.4 split. Behavior-neutral performance pass; build green.

- **Lazy tabs.** Reports, Methods, Users, Review, and Audit are now
  `React.lazy` behind a single Suspense boundary — their code (and the
  Reports tab's jspdf/xlsx export path) leaves the initial bundle and
  loads on first open. Main chunk 1,225 → 1,176 KB; each page becomes its
  own chunk. Dashboard / COC / Results stay eager (default + core flow).
- **Memoised hotspots.** CocPg's COC sort+filter and ReportPg's
  `filteredCocs` are now `useMemo`'d so they don't re-run on unrelated
  re-renders (TestPg was already memoised).
- **Two-pass hydration.** Mount first loads the tables the main UI needs
  (users/methods/params + COC/sample/test/result) and paints, then fetches
  audit / notifications / conflicts in a second pass — a large audit table
  no longer delays the dashboard's first render.
- `React.memo` on page components was intentionally skipped: Radix mounts
  only the active tab, so the win is small and would require pervasive
  `useCallback` on the handler props for little benefit.

## Phase 3.4 — Split `src/App.tsx`

The single-file App (~3,235 lines — including a ~150 KB base64 logo on
one line that made the file too large for editors and tools to open) is
split into modular files. Pure refactor: code moved verbatim, no
behavior change; `tsc -b && vite build` green.

- `src/shared/` — foundation: `types.ts`, `theme.ts` (cx), `ui.tsx`
  (context + icons + confirm dialog), `helpers.tsx` (checkR/getGL/gid/
  now/relTime/NICON/exportCSV/renderReportRows + localStorage), `seed.ts`,
  and `logo.ts` (the base64 logo, pulled out first so App.tsx became
  readable again).
- `src/pages/` — one file per page: Login, Recovery, Audit, Dashboard,
  NotifPanel, SendNotifDialog, User, Review, Methods, Report, Coc, TestPg.
- `src/App.tsx` is now ~735 lines: just the orchestrator (state, effects,
  handlers, tab render). Dead imports pruned.
- Unlocks per-page `React.memo` / lazy-loading for Phase 3.5.

## Phase 3.2 — Realtime broadcast

Live cross-session updates via Supabase Realtime, so the claim lock, the
pending-account queue, and the conflict queue refresh without a manual
click.

- `db/09_realtime.sql` adds `test`, `users`, `conflict_queue` to the
  `supabase_realtime` publication. A client subscription does a debounced
  (400 ms) refetch of the changed table — the debounce coalesces the 30 s
  claim-heartbeat bursts. Deliberately NOT `result`: auto-refreshing it
  would keep `record_version` fresh and suppress the Phase 3.3 conflicts.
- PENDING test cards show a live "🔒 In use · <name> · <expiry>" badge and
  hide the Input button when another session holds the claim, instead of
  only discovering the lock on click (Phase 3.0).
- Pending Reviews (accounts + conflicts) update live; the Refresh button
  stays as a fallback.

Also fixes a pre-existing login bug: Supabase hydration ran once on mount
(before auth), so a cold login showed no data until a manual refresh. It
now waits for the session and re-runs the moment login resolves.

## Phase 3.3 — Conflict resolution queue

DATA_INTEGRITY.md's Layer 3 (human resolution) for the *online* path.
When two sessions amend the same result, the second amend fails the
Phase 3.1 `record_version` check; instead of just losing with a
"refresh and try again" toast, the attempted edit is now captured for an
admin to resolve.

- New `conflict_queue` table (`db/08_conflict_queue.sql`, additive)
  storing the attempted value + base version and a snapshot of the
  server value that won. RLS: select ADMIN+ or own, insert any
  authenticated, update ADMIN+.
- The amend handler catches `StaleWriteError`, snapshots the current row
  via `getResultById`, files the conflict, and refreshes the stale local
  row so the losing user immediately sees what beat them.
- "Data conflicts" section on the Pending Reviews tab (ADMIN+): resolve
  via Keep Submitted / Keep Current / New Value. The choice is written as
  a normal amendment (both values stay in the audit trail) and notifies
  the original submitter. Badge on the tab counts open conflicts.
- Scope: result amendments only; test status/amount stale-writes stay a
  toast. The offline-reconnect conflict path (needs an offline write
  queue) remains out of scope. New `src/api/conflicts.ts`.

## Phase 2.3.g — Pending account approval

Closes the README "open signup endpoint" limitation: the anon key ships
in the browser bundle, so anyone could `signUp` and land a live STAFF
account. New sign-ups now start PENDING and cannot log in until a
SUPER_ADMIN approves them.

- `users.is_active` (boolean) replaced by `account_status`
  ('PENDING' | 'ACTIVE' | 'SUSPENDED'), default PENDING (fail closed).
  `db/07_account_approval.sql` backfills from is_active then drops it,
  and rewrites the signup trigger to land new rows PENDING.
- Login gate allows only ACTIVE; PENDING / SUSPENDED are bounced with a
  distinct message shown on the login screen.
- New "Pending Reviews" tab (ADMIN+) with a count badge → `ReviewPg`.
  Approve / Reject are SUPER_ADMIN-only (Reject behind the 4-digit
  confirm). `inviteUser` now activates invited accounts immediately, so
  admin invites never land in the queue.
- localStorage cache version bumped (the persisted User shape changed).

## Phase 3.1 — Optimistic concurrency + FINAL COC immutability

Closes the two races Phase 3.0 left open (force-release stale dialog,
post-finalize submit). The lock is now a UI courtesy backed by DB-level
correctness; an out-of-date client can no longer commit duplicate or
post-finalize data.

- `record_version INT` on `test` and `result`, auto-bumped by
  `bump_test_version` / `bump_result_version` BEFORE UPDATE triggers
  (test trigger skips claim-only changes so Phase 3.0 lock mutations
  don't trip Phase 3.1 stale-write checks).
- `updateTest` / `amendResult` send `WHERE record_version = expected`;
  zero-row response throws `StaleWriteError`.
- `reject_writes_on_final_coc` BEFORE INSERT/UPDATE trigger on
  `result` and `test` walks the parent chain and blocks data writes
  when `coc.coc_status = 'FINAL'`. Claim mutations on `test` are
  exempt (operational, not scientific data).
- `UNIQUE (test_id, param_name)` on `result` closes the
  duplicate-result branch — second INSERT raises 23505 →
  `DuplicateResultError`.
- Typed errors (`StaleWriteError`, `FinalizedCocError`,
  `DuplicateResultError`) in `src/api/errors.ts`. `tryWrite` surfaces
  `err.message` verbatim instead of the generic "Cloud save failed"
  fallback.
- New file: `db/05_optimistic_concurrency.sql`.

## Phase 3.0 — Input claim lock with heartbeat

Pessimistic UI layer that prevents most concurrent edits before they
happen, so the conflict story below stays reserved for genuinely
unavoidable offline cases.

- `test.claimed_by` / `claimed_at` columns + `idx_test_claim` index.
- `try_claim_test(test_id, ttl)` RPC: atomic UPDATE with TTL escape;
  returns granted-or-locked-by + owner id. Self re-acquire is silent.
- `refresh_test_claim` / `release_test_claim` RPCs (JWT-gated via
  `current_user_id()`; the older client-side UPDATE was a lock-bypass
  vector).
- `force_release_test_claim` SUPER_ADMIN escape valve, audit-logged
  in the App-level handler.
- Column-level `REVOKE UPDATE` on `test` + targeted GRANT of the
  operational columns only — claim columns are reachable exclusively
  through the SECURITY DEFINER RPCs above (defense in depth).
- TestPg: 30s heartbeat, beforeunload release, cleanup release on
  dialog close; "🔒 In use" modal on collision with owner name + local
  expiry time; "Force release (SUPER_ADMIN)" button in the modal.
- New file: `db/04_claim_lock.sql`.

## Phase 2.3.f — Password reset

End-to-end recovery flow without any service-side code; both entry
points share a 60s per-email cooldown that matches Supabase's
server-side default so users get a clean local message instead of a
cryptic Supabase rate-limit error.

- LoginPg "Forgot password?" link → email dialog → reset email.
- UserPg per-row "Reset" button (admin-triggered, audit-logged).
- `RecoveryPg`: PASSWORD_RECOVERY event handler renders a "Set new
  password" form, calls `supabase.auth.updateUser({password})`.
- `getResetCooldownRemaining` / `markResetSent` in `src/api/users.ts`,
  localStorage-backed and shared between both UI paths.
- README **Forgot / Reset Password** section, including the required
  Supabase **Authentication → URL Configuration** setup.

## Phase 2.3.e — Drop `public.users.pwd_hash`

Removes the dead credential column from `public.users`. Passwords have
lived in `auth.users.encrypted_password` since Phase 2.3.b; the column
was a recurring source of "is this still a credential leak?" review
flags. Schema doc, seed, and `users.ts` selects all updated.

## Phase 2.3.d — Row-level security

Re-enables RLS on all nine tables and installs role-based policies
backed by `current_user_id()` / `current_user_role()` /
`is_admin_or_super()` / `is_super_admin()` helpers (SECURITY DEFINER
so the policies don't recurse on `public.users`). README role matrix
matches the SQL.

## Phase 2.3.c2 — Real admin invite

Replaces the placeholder "+ Invite" dialog with a working form that
provisions the account immediately, so the displaced user can sign in
with the admin-set temp password without any email round-trip.

- `inviteSupabase` throwaway client (`persistSession:false`) so
  `signUp` doesn't swap the admin's active session.
- `on_auth_user_created` trigger rewritten to read first/last name
  from signup metadata. Role stays hard-coded `STAFF` server-side —
  anon-key signup cannot self-promote; promotion goes through the
  ADMIN+'s authenticated `updateUser` against `users_update` RLS.
- UserPg: form (email/first/last/role/temp password) →
  "✓ Account created" panel with Copy buttons for the credentials.
- New file: `db/03_invite_trigger.sql`.

## Phase 2.3.c — Invite placeholder

Explanatory dialog that told the admin to use the Supabase Dashboard
to add the auth user, then come back here to set name + role. Real
flow shipped in 2.3.c2 above.

## Phase 2.3.b — Supabase Auth login

Replaces the localStorage password-compare login with
`supabase.auth.signInWithPassword`. App.tsx subscribes to
`onAuthStateChange`; SIGNED_IN resolves the public.users profile,
SIGNED_OUT clears it. Auth-loading gate prevents the LoginPg flicker
on every reload.

## Phase 2.2 — Data layer

All nine tables go through `src/api/*.ts` modules with `fromRow` /
`toRow` translation, `tryWrite()` wraps every cloud write so the
handler can roll back local state on failure, and App.tsx hydrates
from `Promise.allSettled` so a single table outage doesn't fall back
to seed data for the rest.

## Phase 2.1 — Supabase schema + seed

`db/01_schema.sql` (9 tables + indexes + role/status CHECKs) and
`db/06_seed_data.sql` (8 methods, ~165 params, 1 admin user).

## Phase 1 — GitHub + Vercel

Pushed to the Tianao0110 fork; Vercel auto-deploys `origin/main`.
Production URL configured.

## Phase 0 — Code health pass

Removed `vite-plugin-singlefile` (was bundling everything inline → no
chunk caching), removed dead code, set up the standard Vite asset
chunks the deployment relies on now.
