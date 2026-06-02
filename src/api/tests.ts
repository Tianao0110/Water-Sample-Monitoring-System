import { supabase } from '@/lib/supabase';
import type { TestR, TestStatus } from './types';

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
  };
}

function toRow(t: TestR): Omit<TestRow, 'created_at'> & { created_at?: string } {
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
