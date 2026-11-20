import { supabase } from '@/lib/supabase';
import { fetchAllPages } from './paginate';
import type { TestR, TestStatus } from './types';
import { StaleWriteError, FinalizedCocError, isFinalizedCocError } from './errors';

// Phase 3.0 — input claim lock. Mirrored from db/04_claim_lock.sql.
// The UI uses CLAIM_TTL_SECONDS to render "expires at HH:MM" countdowns
// without a server round-trip, and HEARTBEAT_MS to schedule its keep-alive
// refresh. Both numbers must stay in sync with the RPC default.
export const CLAIM_TTL_SECONDS = 180;
export const CLAIM_HEARTBEAT_MS = 30_000;

interface TestRow {
  id: string;
  sample_id: string;
  method_id: string | null;
  method_name_snapshot: string;
  method_version_snapshot: number;
  status: TestStatus;
  voided_by: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
  amount_used: number | null;
  claimed_by: string | null;
  claimed_at: string | null;
  record_version: number;
}

function fromRow(r: TestRow): TestR {
  return {
    id: r.id,
    sampleId: r.sample_id,
    testType: r.method_name_snapshot,
    status: r.status,
    methodId: r.method_id ?? undefined,
    methodNameSnapshot: r.method_name_snapshot,
    methodVersionSnapshot: r.method_version_snapshot,
    createdAt: r.created_at,
    voidedBy: r.voided_by ?? undefined,
    voidedAt: r.voided_at ?? undefined,
    voidReason: r.void_reason ?? undefined,
    amountUsed: r.amount_used ?? undefined,
    claimedBy: r.claimed_by ?? undefined,
    claimedAt: r.claimed_at ?? undefined,
    recordVersion: r.record_version,
  };
}

// Returned type intentionally drops claimed_by / claimed_at and record_version:
//   - claim_* columns belong exclusively to the Phase 3.0 RPC path
//     (try_claim_test / force_release_test_claim / refreshClaim /
//     releaseClaim). Including them here would let a stale full-row
//     UPDATE wipe a live claim.
//   - record_version is owned by the Phase 3.1 bump_test_version trigger.
//     Clients send WHERE record_version = <expected>, not SET. INSERT
//     leaves the column at its DEFAULT 1.
function toRow(
  t: TestR,
): Omit<TestRow, 'created_at' | 'claimed_by' | 'claimed_at' | 'record_version'> & { created_at?: string } {
  // Schema requires method_name_snapshot / method_version_snapshot NOT NULL.
  // Fall back to testType / 1 if the caller didn't populate the snapshot
  // fields explicitly (older mint sites in App.tsx omit them).
  //
  // method_id is deliberately nullable (see the migration in
  // db/06_seed_data.sql): canonical test identity is the snapshot pair
  // above, not the FK. The FK is NULL when the source method was
  // archived between the mint dialog opening and the submit click;
  // failing the insert there would lose the lab technician's whole
  // form for an operational decision they didn't make.
  return {
    id: t.id,
    sample_id: t.sampleId,
    method_id: t.methodId ?? null,
    method_name_snapshot: t.methodNameSnapshot ?? t.testType,
    method_version_snapshot: t.methodVersionSnapshot ?? 1,
    status: t.status,
    voided_by: t.voidedBy ?? null,
    voided_at: t.voidedAt ?? null,
    void_reason: t.voidReason ?? null,
    amount_used: t.amountUsed ?? null,
    ...(t.createdAt ? { created_at: t.createdAt } : {}),
  };
}

export async function listTests(): Promise<TestR[]> {
  const rows = await fetchAllPages<TestRow>((from, to) =>
    supabase
      .from('test')
      .select('*')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(fromRow);
}

// Bulk insert tests. Used by CocPg.onCreate, CocPg.onAddSamples, the
// "+ Add Method" button in ResultsPg, and the new-test creation step of
// onVoidTest. Phase 3.1: parent COC FINAL trigger may reject this — we
// re-throw as FinalizedCocError so callers can surface a clean message.
export async function insertTests(tests: TestR[]): Promise<void> {
  if (tests.length === 0) return;
  const { error } = await supabase.from('test').insert(tests.map(toRow));
  if (error) {
    if (isFinalizedCocError(error)) throw new FinalizedCocError();
    throw error;
  }
}

// Update mutable fields on an existing test row. Used for:
//  - status transitions (PENDING -> COMPLETED via result entry, in B3)
//  - voiding (COMPLETED -> VOIDED with voidedBy/voidedAt/voidReason)
//  - amount_used edits
// Immutable fields (id, sample_id, method_id, method_*_snapshot) are
// never re-sent here, so a stale client can't rewrite the snapshot of
// an existing test.
//
// Phase 3.1 — expectedVersion is required. The call sends
// `WHERE id = ? AND record_version = expectedVersion`; if 0 rows
// match (someone else updated first), we throw StaleWriteError so the
// caller can surface a clean "refresh and try again" message instead
// of silently no-op-ing. The bump_test_version trigger increments
// record_version on success for any data-column change.
//
// Parent COC FINAL is enforced by reject_writes_on_final_coc trigger;
// the resulting SQLSTATE 23514 is re-thrown as FinalizedCocError so
// the UI can distinguish it from a normal stale-write conflict.
export async function updateTest(
  testId: string,
  patch: {
    status?: TestStatus;
    voidedBy?: string | null;
    voidedAt?: string | null;
    voidReason?: string | null;
    amountUsed?: number | null;
  },
  expectedVersion: number,
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.voidedBy !== undefined) row.voided_by = patch.voidedBy;
  if (patch.voidedAt !== undefined) row.voided_at = patch.voidedAt;
  if (patch.voidReason !== undefined) row.void_reason = patch.voidReason;
  if (patch.amountUsed !== undefined) row.amount_used = patch.amountUsed;
  if (Object.keys(row).length === 0) return;
  const { data, error } = await supabase
    .from('test')
    .update(row)
    .eq('id', testId)
    .eq('record_version', expectedVersion)
    .select('id');
  if (error) {
    if (isFinalizedCocError(error)) throw new FinalizedCocError();
    throw error;
  }
  if (!data || data.length === 0) {
    throw new StaleWriteError('test', testId);
  }
}

// Hard-delete a test row. Only permitted by the UI when the test has zero
// result rows attached (the "remove empty test" / wrong-method-assigned
// flow). Once results exist, a test must be voided instead.
export async function deleteTest(testId: string): Promise<void> {
  const { error } = await supabase.from('test').delete().eq('id', testId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Phase 3.0 — input claim lock
//
// The four functions below front the SQL in db/04_claim_lock.sql. They
// are the ONLY supported path for mutating test.claimed_by / claimed_at;
// updateTest() above and the toRow() mapper deliberately skip both columns
// so a stale full-row write can't blow away a live claim.
// ---------------------------------------------------------------------------

export type ClaimResult =
  | { ok: true; claimedAt: string }
  | { ok: false; claimedBy: string; claimedAt: string };

// test.claimed_at is a TIMESTAMP column (no tz), so PostgREST serializes
// it without a Z / offset marker — e.g. "2026-06-05T05:41:52.216". JS's
// `new Date(s)` then treats a no-tz string as LOCAL time, which would
// mis-render our "expires at HH:MM" countdown by the user's UTC offset
// (claim at 11pm MDT shows as 5am next day). Supabase stores UTC wall
// clock by default, so we append Z to force correct UTC parsing. No-op
// if the string already has a tz designator.
export function parseClaimTimestamp(s: string | null | undefined): Date | null {
  if (!s) return null;
  const hasTz = s.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(s);
  return new Date(hasTz ? s : s + 'Z');
}

// Attempt to claim a test for the current user. Wraps try_claim_test().
// On success the dialog opens; on failure the caller renders the "Locked
// by X" modal using the returned owner/timestamp.
export async function claimTest(
  testId: string,
  ttlSeconds: number = CLAIM_TTL_SECONDS,
): Promise<ClaimResult> {
  const { data, error } = await supabase.rpc('try_claim_test', {
    p_test_id: testId,
    p_ttl_seconds: ttlSeconds,
  });
  if (error) throw error;
  const row = (data as Array<{
    success: boolean;
    claimed_by: string | null;
    claimed_at: string | null;
  }> | null)?.[0];
  if (!row) throw new Error('try_claim_test returned no row (test id unknown?)');
  if (row.success) return { ok: true, claimedAt: row.claimed_at ?? '' };
  return {
    ok: false,
    claimedBy: row.claimed_by ?? '',
    claimedAt: row.claimed_at ?? '',
  };
}

// Heartbeat. While the input dialog is open the client fires this every
// CLAIM_HEARTBEAT_MS to push claimed_at forward — five heartbeats can drop
// before a competitor preempts via TTL. The RPC derives the holder from
// the JWT (current_user_id()) and silently no-ops if we no longer own the
// lock — earlier client-side versions took a userId argument that anyone
// could spoof from DevTools to extend (or steal) someone else's claim.
export async function refreshClaim(testId: string): Promise<void> {
  const { error } = await supabase.rpc('refresh_test_claim', {
    p_test_id: testId,
  });
  if (error) throw error;
}

// Release our own claim. JWT-gated like refreshClaim — the previous
// client-side version with a userId parameter was a lock-bypass vector
// (anyone authenticated could pass the victim's id and release them).
export async function releaseClaim(testId: string): Promise<void> {
  const { error } = await supabase.rpc('release_test_claim', {
    p_test_id: testId,
  });
  if (error) throw error;
}

// SUPER_ADMIN-only override. The RPC enforces the role check server-side;
// returning the previous owner lets the caller write a meaningful audit
// row attributing the override.
export async function forceReleaseClaim(
  testId: string,
): Promise<{ previousOwner: string | null }> {
  const { data, error } = await supabase.rpc('force_release_test_claim', {
    p_test_id: testId,
  });
  if (error) throw error;
  const row = (data as Array<{ previous_owner: string | null }> | null)?.[0];
  return { previousOwner: row?.previous_owner ?? null };
}
