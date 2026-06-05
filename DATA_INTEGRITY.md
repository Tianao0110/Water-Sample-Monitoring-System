# LIMS v3.0 — Data Integrity & Laboratory Compliance

This document describes how the LIMS system protects scientific data integrity, handles network failures, resolves data conflicts, meets laboratory regulatory requirements, and establishes clear accountability boundaries.

---

## Table of Contents

1. [Core Principle](#core-principle-append-only-scientific-data)
2. [Currently Implemented Protections](#currently-implemented-protections)
3. [Data Persistence & Storage](#data-persistence--storage)
4. [Offline Security: Temporary Pass Mechanism](#offline-security-temporary-pass-mechanism)
5. [Data Conflict Resolution: Atomic Records & Versioning](#data-conflict-resolution-atomic-records--versioning)
6. [Phase 3.0: Input Claim Lock (Pessimistic UI Layer)](#phase-30-input-claim-lock-pessimistic-ui-layer)
7. [Lightweight Local Persistence: The Data Safety Net](#lightweight-local-persistence-the-data-safety-net)
8. [Accountability Boundary: Sync Audit Log](#accountability-boundary-sync-audit-log)
9. [Planned Enhancements for Production](#planned-enhancements-for-production)
10. [Regulatory Alignment](#regulatory-alignment)
11. [Risk Matrix](#risk-matrix)

---

## Core Principle: Append-Only Scientific Data

> **You can ADD new data. You can NEVER delete, overwrite, or retroactively change historical scientific data.**

This means:
- Results are permanent records the moment they are entered
- Corrections create amendment rows; originals are never overwritten
- Method changes create new versions; old versions remain frozen
- Deleted parameters do not delete existing results
- Archived methods do not archive existing tests
- Reports always reflect the state at the time of testing

---

## Currently Implemented Protections

### 1. Result Immutability

| Protection | How It Works |
|-----------|--------------|
| No result deletion | Once entered, there is no delete button. The UI physically cannot remove result data. |
| Amendment preserves original | Corrections store the original in `originalValue`. Both values exist permanently. |
| Amendment attribution | Every amendment records `amendedBy` (who) and `amendedAt` (when). |
| Reports show both values | Original (struck through) and corrected value on separate rows with attribution. |

### 2. Snapshot-Based Evaluation

| What Is Snapshotted | When | Why |
|--------------------|------|-----|
| Parameter name | At result entry | "Al TM" stays "Al TM" even if renamed to "Aluminum Total Metal" later. |
| Guideline value | At result entry | If guideline changes from 200 to 100 ppb, old results that passed at 185 still show PASS. |
| Guideline operator | At result entry | The <= or >= is frozen. |
| Method name | At test creation | Stored as `methodNameSnapshot`. |
| Method version | At test creation | Stored as `methodVersionSnapshot`. Old tests use old versions. |

### 3. Versioned Method Management

- Every edit creates a new version (v1 → v2 → v3). Old versions never modified or deleted.
- New tests use latest version; existing tests use their creation-time version.
- Method archiving is a soft delete (flag only). All historical data remains accessible.

### 4. Full Audit Trail

Every data modification logged with: timestamp, user ID, action (INSERT/UPDATE/DELETE), affected table, old value, new value. The audit log is append-only and cannot be edited or deleted.

### 5. Destructive Operation Protection

- Random 4-digit verification code required for all destructive operations
- Only empty tests (no results) can be removed
- Only ADMIN/SUPER_ADMIN can perform destructive operations
- All removals logged in audit trail

### 6. Role-Based Access Control

Three-tier permission system: STAFF (enter/amend data), ADMIN (manage methods/tests/users), SUPER_ADMIN (full system control). ADMIN cannot see or escalate to SUPER_ADMIN.

### 7. Supplementary Input

COMPLETED tests with missing parameters show a "+ Add (N)" button. Only un-entered parameters are shown. No parameter can be accidentally double-entered.

---

## Data Persistence & Storage

### Current Implementation (v3.0 Demo)

| Layer | Technology | Survives |
|-------|-----------|----------|
| Live data | React state (memory) | While page is open |
| Automatic backup | localStorage | Refresh, browser close, restart |
| Export snapshots | CSV / Excel / PDF | Indefinitely (file system) |

Every state change triggers automatic localStorage save. On page load, data restores from localStorage if available, otherwise falls back to seed data.

### Production Architecture (Planned)

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Primary database | PostgreSQL | Authoritative source of truth |
| Local cache | IndexedDB | Offline read/write capability |
| Operation queue | Service Worker + queue | Network resilience |
| Backups | Automated DB snapshots | Disaster recovery |
| File exports | SHA-256 signed PDF/Excel | Tamper-evident reports |

---

## Offline Security: Temporary Pass Mechanism

**Challenge:** If users can operate offline, what prevents a suspended account from continuing to submit data?

**Solution:** Offline access is a time-limited temporary pass, not a permanent privilege.

### Design

```
User_Cache (stored locally on device)
├── user_id          — UUID
├── email            — string
├── role             — STAFF | ADMIN | SUPER_ADMIN
├── auth_token       — JWT with expiration
├── offline_deadline — timestamp (last server auth + 4 hours)
├── permissions      — cached RBAC snapshot
└── device_id        — unique device identifier
```

### Rules

| Condition | Behavior |
|-----------|----------|
| Online | Full access. `offline_deadline` refreshed on every server heartbeat. |
| Offline < 4 hours | Normal operation. All actions queued for sync. |
| Offline > 4 hours | System locks to **read-only mode**. Banner: "Offline too long — connect to network to continue." |
| Account suspended on server | Next sync attempt returns 403. Local session terminated immediately. Queued data preserved but flagged for admin review. |

### Operation Tiers During Offline

| Operation | Offline Allowed | Rationale |
|-----------|----------------|-----------|
| View COCs, results, reports | Yes | Read-only, no risk |
| Enter test results | Yes (within deadline) | Core lab workflow, must not block |
| Amend results | Yes (within deadline) | Corrections are time-sensitive |
| Approve/finalize COC | **No — online only** | High-authority action requires live verification |
| Change user roles | **No — online only** | Privilege escalation must be server-verified |
| Archive/delete methods | **No — online only** | Destructive operations require live auth |
| Send notifications | **No — online only** | Broadcasts require server distribution |

### Schema Addition

```sql
CREATE TABLE user_session (
    id              VARCHAR(36) PRIMARY KEY,
    user_id         VARCHAR(36) NOT NULL REFERENCES users(id),
    device_id       VARCHAR(100) NOT NULL,
    auth_token      TEXT NOT NULL,
    offline_deadline TIMESTAMP NOT NULL,
    last_heartbeat  TIMESTAMP NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_session_user ON user_session(user_id);
CREATE INDEX idx_session_device ON user_session(device_id);
```

---

## Data Conflict Resolution: Atomic Records & Versioning

**Challenge:** Two users edit the same record while one is offline. Whose data wins?

**Solution:** Nobody "wins." Both versions are preserved. A human makes the final call.

### Principle: No Silent Overwrites

Traditional "last write wins" is unacceptable for scientific data. A measurement value of 420 ppb is not "more correct" than 385 ppb just because it arrived at the server later. Both are real observations that need human review.

### How Conflicts Are Prevented and Detected

#### Layer 1: UUID Primary Keys

Every record created anywhere (online or offline) gets a UUID generated locally. Two users entering results for the same test create records with different UUIDs. They never collide at the primary key level — both are stored.

```
User A (offline): result { id: "a1b2c3", testId: "t1", paramName: "Fe TM", value: "420" }
User B (online):  result { id: "x7y8z9", testId: "t1", paramName: "Fe TM", value: "385" }
```

Both records are valid. Both are stored. The conflict is that test "t1" now has two values for "Fe TM."

#### Layer 2: Record Versioning

Every record carries a version counter. When syncing, the server checks:

```
IF incoming.version != server.current_version THEN
    -- Someone else modified this record while you were offline
    mark as CONFLICT
    store both versions
    notify admin
END IF
```

#### Layer 3: Human Resolution

Admin sees a "Resolve Conflicts" queue:

```
┌─────────────────────────────────────────────────────┐
│  CONFLICT: Fe TM — Sample CWQ-001                   │
│                                                      │
│  Version A (User A, offline, 09:15)                  │
│  Value: 420 ppb    Device: LAB-PC-03                 │
│                                                      │
│  Version B (User B, online, 09:20)                   │
│  Value: 385 ppb    Device: LAB-PC-01                 │
│                                                      │
│  [ Keep A ]  [ Keep B ]  [ Enter New Value ]         │
│                                                      │
│  Reason: ________________________________________    │
│                                                      │
└─────────────────────────────────────────────────────┘
```

Resolution is itself an audit event: who resolved it, when, which version was kept, and why.

### Schema Additions

```sql
ALTER TABLE result ADD COLUMN record_version INT NOT NULL DEFAULT 1;
ALTER TABLE result ADD COLUMN sync_status VARCHAR(20) NOT NULL DEFAULT 'SYNCED';
    -- SYNCED | PENDING | CONFLICT | RESOLVED
ALTER TABLE result ADD COLUMN client_device_id VARCHAR(100);
ALTER TABLE result ADD COLUMN local_created_at TIMESTAMP;

CREATE TABLE conflict_resolution (
    id              VARCHAR(36) PRIMARY KEY,
    table_name      VARCHAR(50) NOT NULL,
    record_id_a     VARCHAR(36) NOT NULL,
    record_id_b     VARCHAR(36) NOT NULL,
    resolution      VARCHAR(20) NOT NULL,  -- KEEP_A | KEEP_B | MERGED | NEW_VALUE
    resolved_by     VARCHAR(36) NOT NULL REFERENCES users(id),
    reason          TEXT NOT NULL,
    resolved_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

---

## Phase 3.0: Input Claim Lock (Pessimistic UI Layer)

> **Status: Implemented (2026-06).** Shipped as designed — atomic claim RPC, 30s heartbeat, beforeunload release, 3-minute TTL, SUPER_ADMIN force-release with audit log. Live "Locked by X" indicator on the test card itself is still deferred to Phase 3.2 (Supabase Realtime).

**Challenge:** The atomic-record + versioning model above is *correct* — no data is ever lost — but it is *reactive*. Two technicians can each spend ten minutes typing 62 ICP values into the same PENDING test, and only at submit time does the system tell one of them "your work is now in the CONFLICT queue." That is a poor experience even though the data is safe.

**Solution:** Add a UI-layer mitigation that *prevents most concurrent edits from happening in the first place*. When a technician opens the result-entry dialog for a test, the test row is claimed for them; any second technician who tries to open the same dialog is shown "James Wilson is editing this — expires at 14:23." The append-only conflict path remains, but is now reserved for the genuinely unavoidable cases (offline → reconnect, expired lock, etc.).

This is the **first** of four defensive layers; the others are documented elsewhere in this file:

1. **Phase 3.0 — Input claim lock** (this section): pessimistic UI hint, ~99% of in-person collisions handled here.
2. **Phase 3.2 — Realtime broadcast**: pushes the claim status to other open sessions so the "Locked by X" indicator appears live, not just on next click.
3. **Phase 3.1 — Optimistic concurrency**: version column + 409 on stale write, catches the case where Phase 3.0's lock expired or was bypassed.
4. **Phase 3.3 — Conflict queue**: append-only fallback for the offline → reconnect case where no layer above could fire.

### Design Overview

The claim is **scoped to the test row** (one in-flight result-entry session per test). It is NOT scoped to the result row, because results don't exist yet at the moment of claim — the user is about to create them.

```
User clicks "Input" on a PENDING test
              │
              ▼
   ┌──────────────────────┐
   │ ATOMIC CLAIM ATTEMPT │   UPDATE test
   │  (server-side)        │   SET claimed_by = me, claimed_at = now()
   │                       │   WHERE id = ?
   │                       │     AND (claimed_by IS NULL
   │                       │          OR claimed_by = me
   │                       │          OR claimed_at < now() - TTL)
   └──────┬────────────────┘
          │
   ┌──────┴───────────┐
   │                  │
0 rows affected   1 row affected
   │                  │
   ▼                  ▼
"Locked by X        Dialog opens.
 — expires HH:MM"   setInterval starts.
   │                Heartbeat fires
   │                every HEARTBEAT_MS.
   │                  │
   │                  ▼
   │           User submits / cancels /
   │           closes tab (beforeunload):
   │              UPDATE test
   │              SET claimed_by = NULL,
   │                  claimed_at = NULL
   │              WHERE id = ? AND claimed_by = me
   ▼
Show countdown.
Optional: "Ask James to release" sends a notification.
```

### Schema Additions

```sql
ALTER TABLE test ADD COLUMN claimed_by VARCHAR(36) REFERENCES users(id);
ALTER TABLE test ADD COLUMN claimed_at TIMESTAMP;

CREATE INDEX idx_test_claim ON test(claimed_by, claimed_at);
```

Two columns, one index. The index supports the "find stale locks" cleanup query if the app ever wants to surface them.

### Parameters

| Parameter | Value | Rationale |
|---|---|---|
| `TTL` | **3 minutes** | Long enough that a brief distraction (phone call, hallway question) does not lose the claim. Short enough that a crashed browser frees the lock quickly. |
| `HEARTBEAT_MS` | **30 seconds** | While the dialog is open, the client `UPDATE test SET claimed_at = now() WHERE id = ? AND claimed_by = me`. With TTL = 3 min, a session can drop 5 heartbeats in a row before another user can preempt — generous. |
| Network cost | ~6,000 requests / month for ~10 sessions/day × 10 min/session | Well under Supabase free-tier 100K function-invocations / month. |
| Release on close | **immediate** | `beforeunload` fires a synchronous `navigator.sendBeacon()` clearing the claim, so other users do not have to wait for TTL when the prior user just closes the tab. |
| Self re-acquire | **silent** | If `claimed_by = me` already, the claim UPDATE simply refreshes `claimed_at`; the UI shows no warning. This handles the user reopening the dialog after an accidental close, or a second tab on the same machine. |

### Edge Cases

| Scenario | Behaviour |
|---|---|
| User A claims, network blip 20s, recovers | Heartbeats resume; `claimed_at` is fresh; no UI change. |
| User A claims, leaves laptop open all day idle | Heartbeats keep refreshing as long as dialog is open. Acceptable for a single-tenant lab; if it becomes a problem, add an "idle for N minutes" detector that closes the dialog. |
| User A claims, browser crashes | No more heartbeats. After `TTL` (3 min) elapses, the row is preemptible by anyone. |
| User B tries to open while A holds the claim | Atomic UPDATE returns 0 rows. Dialog does not open; B sees "Locked by Sarah Chen until 14:23 (refreshes every 30s)" with a "Notify Sarah" button that sends an in-app notification. |
| User A in lab, User B offline elsewhere | B never had a chance to claim (no network). B writes locally, then reconnects. Phase 3.3 conflict queue catches it. **Locking is a UI courtesy, not a correctness guarantee** — append-only handles the rest. |
| Admin override | A SUPER_ADMIN can force-clear the claim with a confirmation dialog. The override is itself logged into `audit_log` with the original `claimed_by` user and the override reason; this is a safety-net escape valve and must be visible after the fact. |

### What Phase 3.0 Does NOT Solve

This layer is intentionally optimistic-friendly. It does *not* try to solve:

- **The offline-reconnect race.** A user without a network connection cannot grab the lock, period. They write locally and the conflict queue (Phase 3.3) resolves at sync time.
- **Long-lived disagreement.** If A and B both submit different values within the same test row over the course of weeks (e.g., a re-test), that is intentional dual data, not a conflict — both rows exist by design.
- **Authorship security.** The `claimed_by` field is whatever the localStorage user.id is until Phase 2.3 introduces real `auth.uid()`. Before then the lock is a coordination tool, not a security primitive.
- **The force-release stale-dialog race.** SUPER_ADMIN force-releases A's claim, takes over, types values, submits. A's React dialog is still open with its T0 form state; heartbeats silently 0-row (no error surfaced to A); A hits Submit. The `submit()` handler never re-checks the claim or the test state, so both sets of values land — same parameter, two `result` rows with different ids. Reports render both. Phase 3.1 (optimistic concurrency via a version column + 409 on stale write) is the proper fix; until then the operational mitigation is "the SUPER_ADMIN tells the displaced user before force-releasing."
- **The post-finalize submit race.** SUPER_ADMIN force-releases, submits, and flips parent COC to FINAL. A's stale dialog has no signal — the FINAL state is a UI gate (Input button hidden, Edit disabled), not a DB constraint. RLS `result_insert WITH CHECK (true)` allows the write regardless of parent COC status. A's Submit lands data on an already-finalized COC, silently breaking the FINAL = immutable promise. Proper fix is the same Phase 3.1 work plus a DB-level CHECK / trigger that rejects inserts when the parent COC is FINAL.

Phase 3.0 buys the project a clean, predictable in-person workflow where two technicians can never accidentally double-enter the same result. The correctness story is still owned by Phases 3.1 + 3.3.

---

## Lightweight Local Persistence: The Data Safety Net

**Challenge:** "Adding offline capability is too complex — 200% more work for a 1% edge case."

**Solution:** It is not a rewrite. It is a safety net that costs less than 10% additional code but provides orders-of-magnitude improvement in resilience.

### Architecture: Three Lines of Defense

```
User Action
    │
    ▼
┌──────────────────┐
│  1. React State   │  ← Live working data (in-memory)
│     (instant)     │
└────────┬─────────┘
         │ auto-save on every change
         ▼
┌──────────────────┐
│  2. localStorage  │  ← Survives refresh, close, restart
│     (automatic)   │     ~5MB capacity, synchronous
└────────┬─────────┘
         │ background sync (when online)
         ▼
┌──────────────────┐
│  3. Server DB     │  ← Authoritative source of truth
│     (PostgreSQL)  │     Unlimited capacity, backed up
└──────────────────┘
```

### What Happens on Network Failure

```
Normal flow:   User types → React state → localStorage → Server ✓

Network down:  User types → React state → localStorage → Server ✗
                                                          │
                                                    Queue retry
                                                          │
               Network restored → Drain queue → Server ✓
```

### Implementation Cost

| Component | Complexity | Lines of Code | Already Done? |
|-----------|-----------|---------------|---------------|
| localStorage auto-save | Trivial | ~15 lines | Yes (v3.0) |
| Save on every state change | Trivial | 1 useEffect | Yes (v3.0) |
| Restore on page load | Trivial | ~10 lines | Yes (v3.0) |
| Service Worker intercept | Low | ~50 lines | Planned |
| Sync queue (IndexedDB) | Medium | ~100 lines | Planned |
| Conflict detection UI | Medium | ~200 lines | Planned |
| **Total additional code** | | **~375 lines** | |

For context, the current App.tsx is ~1,270 lines. The offline capability adds less than 30% code for a massive resilience improvement.

---

## Accountability Boundary: Sync Audit Log

**Challenge:** "If the network fails, that is an infrastructure problem, not a software problem. The program should not be responsible."

**Solution:** The program cannot fix the network. But it can prove that it tried to save the data, document exactly what happened, and ensure nothing is silently lost.

### Sync Log: Proving the Program Did Its Job

Every sync attempt is logged, whether it succeeds or fails:

```sql
CREATE TABLE sync_log (
    id              VARCHAR(36) PRIMARY KEY,
    device_id       VARCHAR(100) NOT NULL,
    user_id         VARCHAR(36) NOT NULL REFERENCES users(id),
    operation_type  VARCHAR(20) NOT NULL,   -- INSERT | UPDATE | DELETE
    table_name      VARCHAR(50) NOT NULL,
    record_id       VARCHAR(36) NOT NULL,
    payload_hash    VARCHAR(64) NOT NULL,   -- SHA-256 of the data
    sync_status     VARCHAR(20) NOT NULL,   -- SUCCESS | FAILED | QUEUED | RETRYING
    attempt_count   INT NOT NULL DEFAULT 1,
    error_code      VARCHAR(50),            -- HTTP status or network error
    error_message   TEXT,
    local_timestamp TIMESTAMP NOT NULL,     -- When user performed the action
    sync_timestamp  TIMESTAMP,              -- When sync succeeded (NULL if pending)
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_sync_device ON sync_log(device_id);
CREATE INDEX idx_sync_status ON sync_log(sync_status);
CREATE INDEX idx_sync_time ON sync_log(created_at);
```

### What This Proves

| Scenario | What the log shows | Conclusion |
|----------|-------------------|------------|
| User entered data, network was fine | `SUCCESS` with matching timestamps | Normal operation |
| User entered data, network failed | `FAILED` → `QUEUED` → `RETRYING` → `SUCCESS` | Program saved data despite network issue |
| User entered data, network never recovered | `FAILED` → `QUEUED` (data in localStorage) | Data preserved locally, awaiting sync |
| User claims data was lost | Sync log shows no record of that operation | User never submitted it — not a program fault |
| Two users entered conflicting data | Both `SUCCESS` entries visible with different `device_id` | Conflict detected, admin notified |

### Status Bar UI (Planned)

The application footer will show real-time sync status:

```
Online scenarios:
  ✓ All changes saved                          [Last sync: 2 seconds ago]
  ⟳ Syncing 3 changes...                       [Last sync: 10 seconds ago]

Offline scenarios:
  ⚠ Offline · 5 changes queued                 [Last sync: 15 minutes ago]
  🔒 Offline too long · Read-only mode          [Last sync: 4+ hours ago]

Error scenarios:
  ✗ Sync failed · Retrying in 30s (attempt 3)  [Last sync: 2 minutes ago]
```

---

## Planned Enhancements for Production

### Priority 1: Amendment Reason (Required Field)

Add a required "Reason for amendment" text field. Without a reason, the amend button is disabled.

```sql
ALTER TABLE result ADD COLUMN amendment_reason TEXT;
```

### Priority 2: Completeness Indicator

Each test card shows "9/64 params" with colored indicator. Dashboard flags incomplete tests.

### Priority 3: COC Status Workflow

```
DRAFT → IN_PROGRESS → UNDER_REVIEW → FINAL → ARCHIVED
```

| Status | Who can set | What is allowed |
|--------|-----------|----------------|
| DRAFT | Any | Full editing |
| IN_PROGRESS | Any | Result entry and amendments |
| UNDER_REVIEW | ADMIN+ | Amendments with reason only |
| FINAL | SUPER_ADMIN | No data changes. Read-only. |
| ARCHIVED | SUPER_ADMIN | No data changes. Hidden from default views. |

### Priority 4: Digital Signatures on Exports

- SHA-256 hash of data content printed on PDF footer and stored in audit trail
- Re-generate report and compare hashes to verify integrity
- Optional GPG/PGP signing

### Priority 5: Input Validation Rules

- Numeric-only validation for measurement fields
- Configurable acceptable ranges per parameter (pH: 0-14)
- Out-of-range warnings (soft) vs. rejection (hard)
- Duplicate value detection

### Priority 6: Electronic Signatures (21 CFR Part 11)

- Two-factor authentication for result submission
- Electronic signature = user ID + password + timestamp
- Signed records require new signature to modify
- Signature meaning declaration

---

## Regulatory Alignment

### ISO/IEC 17025 (Laboratory Competence)

| Requirement | LIMS Implementation |
|------------|-------------------|
| 7.5 Technical records traceable | Full audit trail with user, timestamp, old/new values |
| 7.5 Corrections must not obscure original | Amendment rows preserve originals; reports show both |
| 7.5 Records identify who performed actions | Every operation linked to authenticated user ID |
| 7.7 Data integrity of electronic records | Append-only design; no deletion of scientific data |
| 7.8 Results reference methods used | Method name and version snapshotted at test creation |
| 7.11 Control of data | RBAC; offline deadline; operation tiering |

### CCME (Canadian Water Quality Guidelines)

| Requirement | LIMS Implementation |
|------------|-------------------|
| Results evaluated against guidelines | Automatic pass/fail based on CCME values |
| Guideline values documented | Guideline snapshots stored per result at input time |
| Guideline changes do not affect history | Old results retain original guideline evaluation |

### General Good Laboratory Practice (GLP)

| Principle | LIMS Implementation |
|----------|-------------------|
| Raw data recorded promptly | Real-time entry with timestamps |
| Corrections dated and signed | amendedBy + amendedAt + reason (planned) |
| Original data remains readable | originalValue preserved; reports show struck-through original |
| Authorized personnel only | RBAC with three tiers + offline operation tiering |
| Equipment/method traceability | Method version tracking with full history |
| Secure data storage | localStorage auto-save → server DB → automated backups |
| Reconstruction of activities | Audit trail + sync log = complete timeline |

### ALCOA+ Principles (Data Integrity Framework)

| Principle | Meaning | LIMS Implementation |
|-----------|---------|-------------------|
| **A**ttributable | Who performed the action? | User ID on every record, audit trail, sync log with device_id |
| **L**egible | Can the data be read? | Structured digital format; PDF/Excel exports |
| **C**ontemporaneous | Recorded at the time? | Timestamps on entry; local_created_at for offline |
| **O**riginal | Is it the first recording? | originalValue preserved; append-only design |
| **A**ccurate | Is it correct? | Guideline-based validation; range checking (planned) |
| +**C**omplete | All data present? | Completeness indicators; "+ Add (N)" for missing params |
| +**C**onsistent | Same format throughout? | Method-defined parameter templates; version snapshots |
| +**E**nduring | Available long-term? | localStorage + server DB + backups + file exports |
| +**A**vailable | Accessible when needed? | Offline capability; multi-format exports |

---

## Risk Matrix

| Risk | Likelihood | Impact | Current Mitigation | Production Mitigation |
|------|-----------|--------|-------------------|-------------------|
| Accidental data deletion | Low | Critical | No delete for results; 4-digit confirm | COC status locking (FINAL) |
| Unauthorized modification | Low | Critical | RBAC; audit trail | Electronic signatures; 2FA |
| Data loss (browser) | Medium | High | localStorage auto-save | Server DB + automated backups |
| Data loss (server) | N/A | N/A | N/A | DB snapshots; point-in-time recovery |
| Incorrect result entry | Medium | High | Pass/fail alerts | Input validation; range checking |
| Concurrent edit conflict | Low | Critical | Single-user demo | UUID keys + version + conflict resolution UI |
| Tampering with exports | Low | High | Not addressed | SHA-256 hashes; digital signatures |
| Method change affects old data | None | Critical | **Fully mitigated:** version snapshots | Complete |
| Network failure during entry | Low | Medium | All data local | Offline queue + sync log + retry |
| Guideline change affects old results | None | Critical | **Fully mitigated:** guideline snapshots | Complete |
| Suspended account operates offline | Low | High | N/A (demo) | Offline deadline (4h); read-only lockout |
| Lost amendment context | Medium | Medium | Not addressed | Required reason field |
| Incomplete test data unnoticed | Medium | Medium | "+ Add (N)" shows count | Completeness dashboard |
| Network blamed for data loss | Low | Medium | N/A | Sync audit log proves program tried |
| Silent data overwrite | None | Critical | **Fully mitigated:** append-only design | UUID + version + no-overwrite policy |
