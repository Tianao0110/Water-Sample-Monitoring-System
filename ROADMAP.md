# Roadmap

What's planned, what's deferred, what won't ship in this project.
For what's already shipped, see `CHANGELOG.md`.

---

## In scope — to do

### Phase 3.2 — Realtime broadcast
Live "Locked by X" indicator that updates across all open sessions
without requiring a click. Builds on Phase 3.0 by subscribing to
Supabase Realtime changes on the `test` table; when a `claimed_by`
event fires server-side, every open browser updates the affected
test card immediately. Today the status only refreshes when the user
clicks Input — adding live awareness removes the "wait, who's editing
this?" surprise.

### Phase 3.3 + 2.3.g — Admin review queue (combined)
Two queue-shaped problems share UI shape: **pending-account approval**
(rogue self-signups need SUPER_ADMIN endorsement before they can log
in — closes the open-signup-endpoint caveat from the README), and
**conflict resolution** (offline writes that land after a remote
update need a human decision: Keep A / Keep B / merge / new value).
One "Pending Reviews" tab with row-level Approve/Reject and
Keep-A/Keep-B controls covers both, sharing the same notification
patterns and audit-log hooks.

### Phase 3.4 — Split `src/App.tsx`
The single-file App is now ~3,000 lines holding every page, every
event handler, and every dialog. Splitting into per-page files
(`LoginPg`, `RecoveryPg`, `DashboardPg`, `CocPg`, `TestPg`, `ReportPg`,
`MethodsPg`, `UserPg`, `AuditPg`) makes each file editable without
scrolling, recovers IDE responsiveness, and unlocks per-page
`React.memo`'d containers for the next phase.

### Phase 3.5 — Loading + render optimisation pass
Audit every page after the 3.4 split for:
- Filter / map / sort calls in render bodies that should be `useMemo`
- Stable refs + `React.memo` for big subtrees
- Lazy-load heavy tabs (`Reports` with jspdf, `Methods` with the param
  editor) via `React.lazy` + Suspense so the first paint isn't blocked
- Defer non-critical Supabase hydration so the dashboard renders
  before audit + notifications finish loading

Goal: no visible stall on COC or Results tab open, even with 50+ COCs
and 1,000+ results.

---

## Designed, won't ship in this project

### Phase 4.0 — Data archive
Design lives in `PHASE_4_ARCHIVE_DESIGN.md`. Three-tier storage (hot
Postgres / warm Supabase Storage / cold offsite PDFs), annual archive
event run by SUPER_ADMIN via a Supabase Edge Function, read-only
viewer that ships as a lazy-loaded React module with SHA-256 integrity
verification. Roughly one week of focused work for a competent
React + Supabase engineer.

### Phase 5.0 — Production hardening
Items needed to graduate from "school project with real architecture"
to "actually deployed to a real lab":

- Supabase Edge Function for admin invite using the service role key
  — closes the open-signup-endpoint caveat in README, replaces the
  current `signUp`-from-the-browser path.
- Custom SMTP for password reset and notification email — the
  Supabase default has low daily caps and frequently lands in spam.
- Electronic signatures on result submission and amendments (21 CFR
  Part 11 § Electronic signatures). Re-auth + signed timestamp +
  signature-meaning declaration stored alongside the result row.
- Monitoring / observability (Sentry or equivalent) so production
  errors surface without the admin tail-ing console logs.
- Separate staging + production Supabase projects + environment-aware
  build so test changes don't touch real lab data.
- Automated backup verification + disaster recovery runbook so a
  Supabase outage is recoverable from a known state.

---

## Glossary of phases (cross-reference)

| Phase | Status | File |
|-------|--------|------|
| 0 → 3.1 | Shipped | See `CHANGELOG.md` |
| 3.2 | Planned | this file |
| 3.3 + 2.3.g | Planned | this file |
| 3.4 | Planned | this file |
| 3.5 | Planned | this file |
| 4.0 | Designed only | `PHASE_4_ARCHIVE_DESIGN.md` + this file |
| 5.0 | Designed only | this file |
