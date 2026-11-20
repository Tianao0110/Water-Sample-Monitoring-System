import { supabase } from '@/lib/supabase';
import { fetchAllPages } from './paginate';
import type { Result } from './types';
import {
  StaleWriteError,
  FinalizedCocError,
  DuplicateResultError,
  isFinalizedCocError,
  isDuplicateResultError,
} from './errors';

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
  record_version: number;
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
    recordVersion: r.record_version,
  };
}

// record_version is owned by the bump_result_version trigger; clients
// never SET it. INSERT leaves it at DEFAULT 1.
function toRow(
  r: Result,
): Omit<ResultRow, 'created_at' | 'record_version'> & { created_at?: string } {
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
  const rows = await fetchAllPages<ResultRow>((from, to) =>
    supabase
      .from('result')
      .select('*')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(fromRow);
}

// Fetch a single fresh result row by id. Phase 3.3 uses this after a
// StaleWriteError on amend to snapshot the current server value (the
// "theirs" side of the conflict) before filing it into conflict_queue —
// the local copy is by definition stale at that point. maybeSingle()
// returns null if the row is gone (deleted test), which the caller
// surfaces rather than crashing.
export async function getResultById(resultId: string): Promise<Result | null> {
  const { data, error } = await supabase
    .from('result')
    .select('*')
    .eq('id', resultId)
    .maybeSingle();
  if (error) throw error;
  return data ? fromRow(data as ResultRow) : null;
}

// Bulk insert results for a test's result-entry submission. Append-only
// by design — no UPDATE/DELETE on result rows other than amendment
// (see amendResult below). Used by TestPg.onInput.
//
// Phase 3.1 — two trigger / constraint failures get re-typed for the UI:
//   - reject_writes_on_final_coc → FinalizedCocError
//   - uq_result_test_param violation → DuplicateResultError (the
//     force-release stale-dialog race: two sessions each tried to
//     INSERT a value for the same parameter; the second one loses).
export async function insertResults(results: Result[]): Promise<void> {
  if (results.length === 0) return;
  const { error } = await supabase.from('result').insert(results.map(toRow));
  if (error) {
    if (isFinalizedCocError(error)) throw new FinalizedCocError();
    if (isDuplicateResultError(error)) throw new DuplicateResultError();
    throw error;
  }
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
// Phase 3.1 — expectedVersion gates the UPDATE through optimistic
// concurrency: WHERE record_version = expected; 0-row response
// (someone amended first) becomes StaleWriteError. The
// bump_result_version trigger bumps the column on success.
// reject_writes_on_final_coc raises check_violation if the parent
// COC is FINAL → re-thrown as FinalizedCocError.
export async function amendResult(
  resultId: string,
  patch: {
    value: string;
    originalValue: string;
    amendedBy: string;
    amendedAt: string;
    amendmentReason: string;
  },
  expectedVersion: number,
): Promise<void> {
  const { data, error } = await supabase
    .from('result')
    .update({
      value: patch.value,
      original_value: patch.originalValue,
      amended_by: patch.amendedBy,
      amended_at: patch.amendedAt,
      amendment_reason: patch.amendmentReason,
    })
    .eq('id', resultId)
    .eq('record_version', expectedVersion)
    .select('id');
  if (error) {
    if (isFinalizedCocError(error)) throw new FinalizedCocError();
    throw error;
  }
  if (!data || data.length === 0) {
    throw new StaleWriteError('result', resultId);
  }
}
