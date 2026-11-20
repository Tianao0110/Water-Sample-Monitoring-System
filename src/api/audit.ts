import { supabase } from '@/lib/supabase';
import { fetchAllPages } from './paginate';
import type { AuditLog } from './types';

interface AuditRow {
  id: string;
  user_id: string;
  action: string;
  table_name: string;
  record_id: string;
  old_value: string | null;
  new_value: string;
  created_at: string;
}

function fromRow(r: AuditRow): AuditLog {
  return {
    id: r.id,
    userId: r.user_id,
    action: r.action,
    tableName: r.table_name,
    recordId: r.record_id,
    oldValue: r.old_value ?? '',
    newValue: r.new_value,
    createdAt: r.created_at,
  };
}

function toRow(a: AuditLog): Omit<AuditRow, 'created_at'> & { created_at?: string } {
  return {
    id: a.id,
    user_id: a.userId,
    action: a.action,
    table_name: a.tableName,
    record_id: a.recordId,
    old_value: a.oldValue || null,
    new_value: a.newValue,
    ...(a.createdAt ? { created_at: a.createdAt } : {}),
  };
}

export async function listAuditLogs(): Promise<AuditLog[]> {
  const rows = await fetchAllPages<AuditRow>((from, to) =>
    supabase
      .from('audit_log')
      .select('*')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(fromRow);
}

// Append a single audit entry. Append-only; never updated, never deleted.
// Called lenient-style from App.tsx's log() helper — a failure here MUST
// NOT roll back the user's primary action, because then a transient
// audit-table outage would silently undo lab work. The caller catches
// + console.error()s and otherwise keeps going. We lose at most one
// row of audit trail on the affected client (the row is still in the
// in-memory + localStorage audit array as a recovery breadcrumb).
//
// TODO(phase 3.3): A real deployment would queue failed audit rows in
// localStorage and retry on reconnect, so the trail is never broken
// even across network blips. Out of scope for the demo.
export async function insertAuditLog(entry: AuditLog): Promise<void> {
  const { error } = await supabase.from('audit_log').insert(toRow(entry));
  if (error) throw error;
}
