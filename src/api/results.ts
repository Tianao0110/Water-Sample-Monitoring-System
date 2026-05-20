import { supabase } from '@/lib/supabase';
import type { Result } from './types';

interface ResultRow {
  id: string;
  test_id: string;
  param_name: string;
  value: string;
  unit: string;
  guideline_value_snapshot: number | null;
  guideline_op_snapshot: string | null;
  original_value: string | null;
  amended_by: string | null;
  amended_at: string | null;
  amendment_reason: string | null;
  created_at: string;
}

function fromRow(r: ResultRow): Result {
  return {
    id: r.id,
    testId: r.test_id,
    paramName: r.param_name,
    value: r.value,
    unit: r.unit,
    guidelineValueSnapshot: r.guideline_value_snapshot ?? undefined,
    guidelineOpSnapshot: r.guideline_op_snapshot ?? undefined,
    originalValue: r.original_value ?? undefined,
    amendedBy: r.amended_by ?? undefined,
    amendedAt: r.amended_at ?? undefined,
    amendmentReason: r.amendment_reason ?? undefined,
    createdAt: r.created_at,
  };
}

function toRow(r: Result): Omit<ResultRow, 'created_at'> & { created_at?: string } {
  return {
    id: r.id,
    test_id: r.testId,
    param_name: r.paramName,
    value: r.value,
    unit: r.unit,
    guideline_value_snapshot: r.guidelineValueSnapshot ?? null,
    guideline_op_snapshot: r.guidelineOpSnapshot ?? null,
    original_value: r.originalValue ?? null,
    amended_by: r.amendedBy ?? null,
    amended_at: r.amendedAt ?? null,
    amendment_reason: r.amendmentReason ?? null,
    ...(r.createdAt ? { created_at: r.createdAt } : {}),
  };
}

export async function listResults(): Promise<Result[]> {
  const { data, error } = await supabase
    .from('result')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as ResultRow[] | null ?? []).map(fromRow);
}

// Bulk insert results for a test's result-entry submission. Append-only
// by design — no UPDATE/DELETE on result rows other than amendment
// (see amendResult below). Used by TestPg.onInput.
export async function insertResults(results: Result[]): Promise<void> {
  if (results.length === 0) return;
  const { error } = await supabase.from('result').insert(results.map(toRow));
  if (error) throw error;
}

// Apply an amendment to a single result row. The schema preserves the
// pre-amendment number in result.original_value the FIRST time a value
// is amended; subsequent amendments keep the same original_value (so
// the "what was the first measurement?" answer is stable across multi-
// step corrections). Caller is responsible for computing original_value
// = (existing.originalValue ?? existing.value) before calling.
//
// Immutable fields (id, test_id, param_name, unit, guideline_*_snapshot,
// created_at) are never re-sent here, so a stale client cannot rewrite
// the snapshot of an existing result.
//
// TODO(phase 3.1): The current "always send original_value" approach
// works because the caller computes (existing.originalValue ?? value),
// which is a no-op on subsequent amends. A truly stale local cache
// could still send a wrong value here; optimistic-concurrency via the
// version column (Phase 3.1) is the proper guard.
export async function amendResult(
  resultId: string,
  patch: {
    value: string;
    originalValue: string;
    amendedBy: string;
    amendedAt: string;
    amendmentReason: string;
  },
): Promise<void> {
  const { error } = await supabase
    .from('result')
    .update({
      value: patch.value,
      original_value: patch.originalValue,
      amended_by: patch.amendedBy,
      amended_at: patch.amendedAt,
      amendment_reason: patch.amendmentReason,
    })
    .eq('id', resultId);
  if (error) throw error;
}
