# Changelog

Phase-by-phase summary of what each delivery added. Chronological order
within v3.x; newer phases appear at the top.

For what's **planned** (Phase 3.2 Realtime, Phase 3.3 + 2.3.g review
queue, Phase 3.4 App.tsx split, Phase 3.5 render pass) and **designed
but out of scope** (Phase 4.0 Archive, Phase 5.0 Production hardening),
see `ROADMAP.md`.

---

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
