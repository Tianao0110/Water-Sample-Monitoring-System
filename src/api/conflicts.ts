import { supabase } from '@/lib/supabase';
import { fetchAllPages } from './paginate';
import type { Conflict, ConflictResolution } from './types';

// Phase 3.3 — conflict resolution queue. Backs db/08_conflict_queue.sql.
// A row is filed by the client whose result amendment lost the
// optimistic-concurrency race (StaleWriteError); an ADMIN later resolves
// it (Keep Mine / Keep Server / New Value) from the Pending Reviews tab.

interface ConflictRow {
  id: string;
  table_name: string;
  record_id: string;
  param_name: string | null;
  attempted_value: string;
  attempted_reason: string | null;
  base_version: number;
  attempted_by: string;
  attempted_at: string;
  server_value: string;
  server_version: number;
  server_amended_by: string | null;
  status: 'OPEN' | 'RESOLVED';
  resolution: ConflictResolution | null;
  resolved_value: string | null;
  resolved_by: string | null;
  resolved_reason: string | null;
  resolved_at: string | null;
  created_at: string;
}

function fromRow(r: ConflictRow): Conflict {
  return {
    id: r.id,
    tableName: r.table_name,
    recordId: r.record_id,
    paramName: r.param_name ?? undefined,
    attemptedValue: r.attempted_value,
    attemptedReason: r.attempted_reason ?? undefined,
    baseVersion: r.base_version,
    attemptedBy: r.attempted_by,
    attemptedAt: r.attempted_at,
    serverValue: r.server_value,
    serverVersion: r.server_version,
    serverAmendedBy: r.server_amended_by ?? undefined,
    status: r.status,
    resolution: r.resolution ?? undefined,
    resolvedValue: r.resolved_value ?? undefined,
    resolvedBy: r.resolved_by ?? undefined,
    resolvedReason: r.resolved_reason ?? undefined,
    resolvedAt: r.resolved_at ?? undefined,
    createdAt: r.created_at,
  };
}

function toRow(c: Conflict): Omit<ConflictRow, 'created_at'> & { created_at?: string } {
  return {
    id: c.id,
    table_name: c.tableName,
    record_id: c.recordId,
    param_name: c.paramName ?? null,
    attempted_value: c.attemptedValue,
    attempted_reason: c.attemptedReason ?? null,
    base_version: c.baseVersion,
    attempted_by: c.attemptedBy,
    attempted_at: c.attemptedAt,
    server_value: c.serverValue,
    server_version: c.serverVersion,
    server_amended_by: c.serverAmendedBy ?? null,
    status: c.status,
    resolution: c.resolution ?? null,
    resolved_value: c.resolvedValue ?? null,
    resolved_by: c.resolvedBy ?? null,
    resolved_reason: c.resolvedReason ?? null,
    resolved_at: c.resolvedAt ?? null,
    ...(c.createdAt ? { created_at: c.createdAt } : {}),
  };
}

// RLS (conflict_select) scopes this: ADMIN+ get the whole queue, STAFF
// get only the conflicts they filed. Newest first so the review tab
// shows the freshest conflicts on top.
export async function listConflicts(): Promise<Conflict[]> {
  const rows = await fetchAllPages<ConflictRow>((from, to) =>
    supabase
      .from('conflict_queue')
      .select('*')
      .order('attempted_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(fromRow);
}

// File a conflict. Called from the amend handler's StaleWriteError branch.
export async function insertConflict(c: Conflict): Promise<void> {
  const { error } = await supabase.from('conflict_queue').insert(toRow(c));
  if (error) throw error;
}

// Mark a conflict resolved. ADMIN+ only (conflict_update policy). The
// actual result amendment (for KEEP_MINE / NEW_VALUE) is a separate
// amendResult call in the App handler — this only closes the queue row
// and records who/what/why for the audit trail.
export async function resolveConflict(
  conflictId: string,
  patch: {
    resolution: ConflictResolution;
    resolvedValue?: string;
    resolvedBy: string;
    resolvedReason?: string;
    resolvedAt: string;
  },
): Promise<void> {
  const { error } = await supabase
    .from('conflict_queue')
    .update({
      status: 'RESOLVED',
      resolution: patch.resolution,
      resolved_value: patch.resolvedValue ?? null,
      resolved_by: patch.resolvedBy,
      resolved_reason: patch.resolvedReason ?? null,
      resolved_at: patch.resolvedAt,
    })
    .eq('id', conflictId);
  if (error) throw error;
}
