import { supabase } from '@/lib/supabase';
import type { TestR, TestStatus } from './types';

// Phase 3.0 — input claim lock. Mirrored from phase3_0_claim_lock.sql.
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
  };
}

// Returned type intentionally drops claimed_by / claimed_at: those columns
// belong exclusively to the Phase 3.0 RPC path (try_claim_test /
// force_release_test_claim / refreshClaim / releaseClaim). Including them
// here would let a stale full-row UPDATE wipe a live claim.
function toRow(
  t: TestR,
): Omit<TestRow, 'created_at' | 'claimed_by' | 'claimed_at'> & { created_at?: string } {
  // Schema requires method_name_snapshot / method_version_snapshot NOT NULL.
  // Fall back to testType / 1 if the caller didn't populate the snapshot
  // fields explicitly (older mint sites in App.tsx omit them).
  //
  // method_id is deliberately nullable (see the migration in
  // seed_demo_data.sql): canonical test identity is the snapshot pair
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
  const { data, error } = await supabase
    .from('test')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as TestRow[] | null ?? []).map(fromRow);
}

// Bulk insert tests. Used by CocPg.onCreate, CocPg.onAddSamples, the
// "+ Add Method" button in ResultsPg, and the new-test creation step of
// onVoidTest.
export async function insertTests(tests: TestR[]): Promise<void> {
  if (tests.length === 0) return;
  const { error } = await supabase.from('test').insert(tests.map(toRow));
  if (error) throw error;
}

// Update mutable fields on an existing test row. Used for:
//  - status transitions (PENDING -> COMPLETED via result entry, in B3)
//  - voiding (COMPLETED -> VOIDED with voidedBy/voidedAt/voidReason)
//  - amount_used edits
// Immutable fields (id, sample_id, method_id, method_*_snapshot) are
// never re-sent here, so a stale client can't rewrite the snapshot of
// an existing test.
export async function updateTest(
  testId: string,
  patch: {
    status?: TestStatus;
    voidedBy?: string | null;
    voidedAt?: string | null;
    voidReason?: string | null;
    amountUsed?: number | null;
  },
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.voidedBy !== undefined) row.voided_by = patch.voidedBy;
  if (patch.voidedAt !== undefined) row.voided_at = patch.voidedAt;
  if (patch.voidReason !== undefined) row.void_reason = patch.voidReason;
  if (patch.amountUsed !== undefined) row.amount_used = patch.amountUsed;
  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from('test').update(row).eq('id', testId);
  if (error) throw error;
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
// The four functions below front the SQL in phase3_0_claim_lock.sql. They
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
// before a competitor preempts via TTL. The .eq('claimed_by', userId)
// filter makes this a no-op if the claim was already force-released or
// preempted, so we never accidentally re-claim a row we don't own.
export async function refreshClaim(testId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('test')
    .update({ claimed_at: new Date().toISOString() })
    .eq('id', testId)
    .eq('claimed_by', userId);
  if (error) throw error;
}

// Release our own claim. Same .eq guard as refreshClaim: if we no longer
// hold the claim this is a 0-row UPDATE, not an error.
export async function releaseClaim(testId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('test')
    .update({ claimed_by: null, claimed_at: null })
    .eq('id', testId)
    .eq('claimed_by', userId);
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
