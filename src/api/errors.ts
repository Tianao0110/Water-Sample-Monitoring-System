// Phase 3.1 — typed errors for optimistic-concurrency rejections.
//
// updateTest / amendResult send `WHERE record_version = <expected>`;
// when the DB returns 0 rows, the API layer throws StaleWriteError
// instead of silently no-op-ing the user's submit.
//
// The reject_writes_on_final_coc trigger raises check_violation
// (SQLSTATE 23514) with a message containing "FINAL"; the API layer
// catches that signature and re-throws as FinalizedCocError so App.tsx
// can surface a clean "this COC is frozen" toast.

export class StaleWriteError extends Error {
  readonly table: 'test' | 'result';
  readonly recordId: string;
  constructor(table: 'test' | 'result', recordId: string) {
    super(
      `Another session modified this ${table} since you loaded it. ` +
        `Refresh and try again.`,
    );
    this.name = 'StaleWriteError';
    this.table = table;
    this.recordId = recordId;
  }
}

export class FinalizedCocError extends Error {
  constructor() {
    super('This COC is finalized — data writes are blocked.');
    this.name = 'FinalizedCocError';
  }
}

// Sniff a Supabase / Postgres error for the FINAL-COC trigger signature.
// Used in the catch block of every DB write that could land on a child
// of a finalized COC (result + test).
export function isFinalizedCocError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  // SQLSTATE 23514 = check_violation (the ERRCODE the trigger raises).
  // Match the message too in case Postgres ever changes the default
  // SQLSTATE for plain RAISE EXCEPTION in some future version.
  return e.code === '23514' || /COC is FINAL/i.test(e.message ?? '');
}

// Result inserts can collide on UNIQUE (test_id, param_name) when two
// stale dialogs each submit values for the same parameter (Phase 3.0
// force-release race). 23505 is unique_violation; we also require the
// constraint / column name to appear to avoid misattributing a future
// PK collision (gid() makes that vanishingly rare regardless).
export class DuplicateResultError extends Error {
  constructor() {
    super(
      'A result for one or more of these parameters already exists. ' +
        'Refresh to see the current values, then re-enter only what is missing.',
    );
    this.name = 'DuplicateResultError';
  }
}

export function isDuplicateResultError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  return e.code === '23505' && /uq_result_test_param|param_name/.test(e.message ?? '');
}

// Tag for any error that already carries a user-facing message — App.tsx
// can show err.message verbatim instead of its generic "Cloud save failed"
// fallback. Add new error classes to this check as they appear.
export function isFriendlyError(err: unknown): err is Error {
  return (
    err instanceof StaleWriteError ||
    err instanceof FinalizedCocError ||
    err instanceof DuplicateResultError
  );
}
