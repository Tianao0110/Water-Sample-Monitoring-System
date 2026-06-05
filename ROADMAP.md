# Roadmap

What's planned, what's deferred, what won't ship in this project.
For shipped work, see `CHANGELOG.md`.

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
One "Pending Reviews" tab with row-level Approve / Reject and
Keep-A / Keep-B controls covers both, sharing the same notification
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

Supabase's free tier caps the operational database at 500 MB. With
typical write volume (~300 KB per fully-populated COC), that boundary
is reached at roughly 1,600 COCs — one to two years of moderately
active lab use. Two options at that point:

1. **Pay for Supabase Pro** ($25 / month, 8 GB) — zero code change.
2. **Implement this archive layer** that moves cold data out of hot
   Postgres tables and serves it on demand.

Option 1 is recommended for any production lab. The design below is
for the free-tier-only path, or for labs that want explicit lab-side
data sovereignty in addition to the cloud copy.

#### Goals

- Keep the operational Postgres footprint bounded as the lab grows.
- Maintain regulatory access to old data through the retention period
  (GLP / 21 CFR Part 11: typically 7–10 years).
- Preserve scientific data integrity across the archive transition: an
  archived row is a byte-for-byte snapshot of what was queryable on
  the day it was archived.
- Don't impose archive complexity on day-to-day STAFF flows. The
  archive UI is admin-only, opt-in, and lazy-loaded so it ships zero
  bytes to users who never open it.

#### Non-goals

- Not a backup story (Supabase Pro provides point-in-time recovery;
  offsite backups are a separate procedure).
- Not a deletion story — archived data remains accessible, just at a
  colder, cheaper tier.
- Not a cross-archive search story — each archive year is loaded one
  at a time.

#### Three storage tiers

```
Tier              Storage                 Latency           Who sees it
----              -------                 -------           ------------
Hot     (0-1 y)   Postgres tables         ms                every authenticated user, every page
Warm    (1-7 y)   Supabase Storage        hundreds of ms    SUPER_ADMIN, via the archive viewer
Cold    (7 y+)    Lab-side PDF + offsite  N/A               regulatory inquiry only
```

The boundary between Hot and Warm is the **annual archive event**.
Between Warm and Cold, the **retention-period expiry + finalize event**.

#### Hot → Warm migration ("Archive Year N")

Annual procedure, performed by SUPER_ADMIN:

1. **UI trigger.** "Archive year YYYY" button on the Users page. Year
   defaults to current minus 2 so live data is never accidentally
   archived.
2. **Server-side build, in a Supabase Edge Function with the service
   role key:**
   - Fetch every COC row with `coc_date` in `[YYYY-01-01, YYYY-12-31]`.
   - Fetch every child row in dependency order: `sample`, `test`,
     `result`, plus the `audit_log` and `notification` rows whose
     `record_id` / `link_to` references those COCs.
   - Bundle into a single JSON document with a versioned envelope:
     ```json
     { "schema": "lims-archive-v1",
       "year": 2025,
       "exported_at": "...",
       "sha256": "...",
       "data": { "coc": [...], "sample": [...], ... } }
     ```
   - Upload to a Supabase Storage bucket `lims-archive`, path
     `archive-YYYY.json`.
   - INSERT a tombstone row into `archive_index` (schema below).
   - DELETE the original rows from Postgres in dependency order:
     `result` → `test` → `sample` → `coc` → matching `audit_log` /
     `notification`.
3. **Client offers a same-bundle download** so the lab keeps an
   offsite copy. The SHA-256 matches the cloud copy.

The Storage upload must succeed before any DELETE runs. The Edge
Function wraps both phases atomically so a failed upload does not
corrupt the hot tables.

#### Warm → archive viewer (lazy-loaded)

```ts
const ArchiveViewer = lazy(() => import('@/archive/ArchiveViewer'));
```

The main bundle stays small — STAFF users never download archive code.
SUPER_ADMIN clicking "Open Archive" pays a one-time chunk download
(estimated 50–100 KB gzipped). Viewer flow:

1. Pick a year from `archive_index` (one row per archived year).
2. Fetch the bundle from Supabase Storage.
3. Verify the SHA-256 matches the index row before rendering anything.
4. Render through read-only versions of the existing Dashboard /
   COC list / Results / Reports components. Mutating buttons are
   hidden or disabled; everything else looks identical.

#### Cold → offline storage (Finalize)

When archived data reaches the end of its retention period, SUPER_ADMIN
runs "Finalize" on the relevant `archive_index` row:

- Downloads the bundle locally one last time.
- Records the offsite location in `archive_index.finalized_to` (NAS
  path, archive box number, regulatory submission ID — free-form text
  the lab decides).
- Deletes the Storage object.
- Keeps the `archive_index` row forever as a tombstone of what existed
  and where it went.

A finalized row still answers "did this year of data ever exist?"
even after the actual data has left the system.

#### Schema additions

```sql
CREATE TABLE archive_index (
  id              VARCHAR(36)  PRIMARY KEY,
  year            INT          NOT NULL UNIQUE,
  sha256          VARCHAR(64)  NOT NULL,
  byte_count      BIGINT       NOT NULL,
  row_counts      JSONB        NOT NULL,  -- {coc: N, sample: M, ...}
  bucket          VARCHAR(50)  NOT NULL DEFAULT 'lims-archive',
  object_path     VARCHAR(255) NOT NULL,
  archived_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  archived_by     VARCHAR(36)  NOT NULL REFERENCES users(id),
  finalized_at    TIMESTAMP,
  finalized_to    TEXT,
  finalized_by    VARCHAR(36)  REFERENCES users(id)
);
CREATE INDEX idx_archive_year ON archive_index(year DESC);
```

`row_counts` is a JSONB summary so the viewer can show "2025 archive:
412 COCs, 1,180 samples, 28,500 results" without loading the bundle.

#### Edge Function

```
supabase/functions/archive-year/index.ts
```

Triggered from the admin UI:

```ts
await supabase.functions.invoke('archive-year', { body: { year: 2025 } });
```

Service role key lives in the Edge Function environment, never in the
browser bundle. The function is the only path with DELETE permission
on the archived tables (RLS denies admin-side bulk delete).

#### Risks and mitigations

| Risk | Mitigation |
|------|-----------|
| Archive bundle becomes the canonical record after delete; loss = irrecoverable | Supabase Storage redundancy + lab-side download copy + SHA-256 tamper check on every read |
| Schema evolution post-archive (new column added to `result`) | Bundle carries `schema: lims-archive-v1`; viewer dispatches per-version renderers; older bundles continue working forever |
| Concurrency during archive (user editing a row about to be deleted) | Archive a year at least 30 days old; Edge Function holds a brief whole-table lock during the dependency-ordered delete |
| Integrity check fails (SHA mismatch) | Viewer refuses to render and surfaces an alert; admin can re-upload from the lab's offsite copy |
| Storage hits quota | `archive_index.byte_count` makes growth visible; admin can finalize the oldest year manually |

#### Out of scope (of Phase 4 itself)

- Per-COC archive granularity — annual is simpler and matches
  regulatory reporting periods.
- Bundle-level encryption beyond what Supabase Storage already does
  at rest.
- Cross-year search.
- UI for editing inside the archive — archived data is read-only
  forever; corrections to old data must be made via a new amended
  COC in the hot tables that references the archived original.

#### Estimated effort

For a competent React + Supabase engineer picking this up cold:

| Piece | Effort |
|------|--------|
| `archive_index` schema migration + RLS policies | 1 hour |
| Edge Function (build + upload + delete) | 1 day |
| Admin trigger UI + "year picker" | 1 day |
| Lazy-loaded ArchiveViewer module | 2–3 days |
| Finalize flow + tombstone UI | 0.5 day |
| Integrity check (SHA-256 on download) | 0.5 day |
| End-to-end testing with a 50-COC sample year | 1 day |
| **Total** | **~1 week of focused work** |

### Phase 5.0 — Production hardening

Items needed to graduate from "school project with real architecture"
to "actually deployed to a real lab":

- **Supabase Edge Function for admin invite** using the service role
  key — closes the open-signup-endpoint caveat in README, replaces
  the current `signUp`-from-the-browser path.
- **Custom SMTP** for password reset and notification email — the
  Supabase default has low daily caps and frequently lands in spam.
- **Electronic signatures** on result submission and amendments (21 CFR
  Part 11 § Electronic signatures). Re-auth + signed timestamp +
  signature-meaning declaration stored alongside the result row.
- **Monitoring / observability** (Sentry or equivalent) so production
  errors surface without tail-ing the browser console.
- **Separate staging + production Supabase projects** + environment-
  aware build so test changes don't touch real lab data.
- **Automated backup verification + disaster recovery runbook** so a
  Supabase outage is recoverable from a known state.

---

## Phase status at a glance

| Phase | Status | Where documented |
|-------|--------|------------------|
| 0 → 3.1 | Shipped | `CHANGELOG.md` |
| 3.2 | Planned | this file |
| 3.3 + 2.3.g | Planned | this file |
| 3.4 | Planned | this file |
| 3.5 | Planned | this file |
| 4.0 | Designed only | this file |
| 5.0 | Designed only | this file |
