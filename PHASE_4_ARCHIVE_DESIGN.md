# Phase 4 — Data Archive (Design Only)

## Status

**Designed, not scheduled.** This document is the design conversation captured before the original author wrapped the project. Implementation is left to a future maintainer; the architecture, schema additions, and UX flow are pre-decided here so that work can start from "build" rather than "decide what to build."

## Why this exists

Supabase's free tier caps the operational database at 500 MB. With typical LIMS write volume (~300 KB per fully-populated COC counting result + audit rows), that boundary is reached at roughly 1,600 COCs — about one to two years of moderately active lab use. After that, the project's options are:

1. **Pay for Supabase Pro** ($25 / month, 8 GB) — zero code change, all problems solved.
2. **Implement an archive layer** that moves cold data out of hot Postgres tables and serves it on demand.

Path 1 is recommended for any lab going production. Path 2 is what this document describes — relevant when the project must stay free-tier-only, or when the lab wants explicit lab-side data sovereignty in addition to the cloud copy.

## Goals

- Keep the operational Postgres footprint bounded as the lab grows.
- Maintain regulatory access to old data through the legally required retention period (GLP / 21 CFR Part 11: typically 7–10 years).
- Preserve scientific data integrity across the archive transition: an archived row is a byte-for-byte snapshot of what was queryable on the day it was archived.
- Don't impose archive complexity on day-to-day STAFF flows. The archive UI is admin-only, opt-in, and lazy-loaded so it ships zero bytes to users who never open it.

## Non-goals

- This is not a backup story. Backups are a separate concern; Supabase already provides point-in-time recovery on the Pro tier, and lab-side offsite backups are an orthogonal procedure.
- This is not a deletion story. Archived data remains accessible; it merely moves to a colder, cheaper tier with a slightly higher access latency.
- This is not a search-across-archives story. Each archive year is loaded one at a time; cross-year search is left as a follow-up.

## Architecture: three storage tiers

```
Tier              Storage                 Latency           Who sees it
----              -------                 -------           ------------
Hot     (0-1 y)   Postgres tables         ms                every authenticated user, every page
Warm    (1-7 y)   Supabase Storage        hundreds of ms    SUPER_ADMIN, via the archive viewer
Cold    (7 y+)    Lab-side PDF + offsite  N/A               regulatory inquiry only
```

The boundary between Hot and Warm is the **annual archive event**. The boundary between Warm and Cold is the **retention-period expiry + finalize event**.

## Hot → Warm migration ("Archive Year N")

Annual procedure, performed by SUPER_ADMIN.

1. **UI trigger.** "Archive year YYYY" button on the Users page (or a separate Settings page). The year defaults to the current year minus 2, so live data is never accidentally archived.

2. **Server-side build, in a Supabase Edge Function with the service role key:**
   - Fetch every COC row with `coc_date` in `[YYYY-01-01, YYYY-12-31]`.
   - Fetch every child row in dependency order: `sample`, `test`, `result`, plus the `audit_log` and `notification` rows whose `record_id` / `link_to` references those COCs.
   - Bundle into a single JSON document with a versioned envelope:
     ```json
     { "schema": "lims-archive-v1",
       "year": 2025,
       "exported_at": "...",
       "sha256": "..." (computed over the rest of the document),
       "data": { "coc": [...], "sample": [...], ... } }
     ```
   - Upload to a Supabase Storage bucket named `lims-archive`, path `archive-YYYY.json`.
   - INSERT a tombstone row into `archive_index` (see Schema below).
   - DELETE the original rows from Postgres in dependency order: `result` → `test` → `sample` → `coc` → matching `audit_log` / `notification`.

3. **Client offers a same-bundle download** so the lab can keep a copy on its own offsite media. The SHA-256 is identical, so a future integrity check can use either copy.

The Storage upload must succeed before any DELETE runs. The Edge Function wraps both phases so a failed upload does not corrupt the hot tables.

## Warm → archive viewer (lazy-loaded React module)

The archive viewer ships as its own dynamically-imported React module:

```ts
const ArchiveViewer = lazy(() => import('@/archive/ArchiveViewer'));
```

The main bundle stays small — STAFF users never download archive code. SUPER_ADMIN clicking "Open Archive" pays a one-time chunk download (estimated 50–100 KB gzipped) when they open it.

Viewer flow:
1. Pick a year from `archive_index` (one row per archived year).
2. Fetch the bundle from Supabase Storage.
3. Verify the SHA-256 matches the index row before rendering anything.
4. Render the bundle through read-only versions of the existing Dashboard / COC list / Results / Reports components. Buttons that mutate data are hidden or disabled; everything else looks identical.

## Cold → offline storage (Finalize)

When archived data reaches the end of its retention period, SUPER_ADMIN runs a "Finalize" procedure on the relevant `archive_index` row:
- Downloads the bundle locally one last time.
- Records the offsite location in `archive_index.finalized_to` (NAS path, archive box number, regulatory submission ID — free-form text the lab decides).
- Deletes the Storage object.
- Keeps the `archive_index` row forever as a tombstone of what existed and where it went.

A finalized row in `archive_index` still answers the "did this year of data ever exist?" question, even after the actual data has left the system.

## Schema additions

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

`row_counts` is a JSONB summary so the viewer can show "2025 archive: 412 COCs, 1,180 samples, 28,500 results" without loading the bundle.

## Edge Function deployment

```
supabase/functions/archive-year/index.ts
```

Triggered via the Supabase JS client from the admin UI:

```ts
await supabase.functions.invoke('archive-year', { body: { year: 2025 } });
```

Service role key is in the Edge Function's environment, never in the browser bundle. The function is the only path that has DELETE permission on the archived data tables (RLS denies admin-side bulk delete).

## Risks and mitigations

| Risk | Mitigation |
|------|-----------|
| Archive bundle becomes the canonical record after delete; loss = irrecoverable | Supabase Storage redundancy + lab-side download copy + SHA-256 tamper check on every read |
| Schema evolution post-archive (new column added to `result`) | Bundle carries `schema: lims-archive-v1`; viewer dispatches per-version renderers; older bundles continue working forever |
| Concurrency during archive (user editing a row about to be deleted) | Archive a year at least 30 days old (no live editing realistic); Edge Function holds a brief whole-table lock during the dependency-ordered delete |
| Integrity check fails (SHA mismatch) | Viewer refuses to render and surfaces an alert; admin can re-upload from the lab's offsite copy |
| Storage hits quota | `archive_index.byte_count` makes growth visible; admin can finalize the oldest year manually |

## Out of scope

- Per-COC archive granularity (annual is simpler and matches regulatory reporting periods).
- Bundle-level encryption beyond what Supabase Storage already does at rest.
- Cross-year search. The viewer loads one year at a time; a future "Search archives" feature would require either indexing the bundles or keeping a summary table in Postgres.
- UI for editing inside the archive. Archived data is read-only forever; corrections to old data must be made via a new amended COC in the hot tables that references the archived original.

## Estimated effort

For a competent React + Supabase engineer picking this up cold:

| Piece | Effort |
|------|--------|
| `archive_index` schema migration + RLS policies | 1 hour |
| Edge Function (build + upload + delete) | 1 day |
| Admin trigger UI + "year picker" | 1 day |
| Lazy-loaded ArchiveViewer module (read-only Dashboard/COC/Results) | 2–3 days |
| Finalize flow + tombstone UI | 0.5 day |
| Integrity check (SHA-256 on download) | 0.5 day |
| End-to-end testing with a 50-COC sample year | 1 day |
| **Total** | **~1 week of focused work** |

## Connections to other phases

- Builds on **Phase 2.3.d** (RLS): the archive function uses the service role key to bypass policies for the bulk delete; the admin UI uses normal authenticated calls.
- Independent of **Phase 3.0–3.3** (concurrency / Realtime): archived data is read-only, so it doesn't participate in any locking or conflict story.
- Sees but does not change **Phase 2.2** seed data: archive happens on real lab data, not on the demo seed.
