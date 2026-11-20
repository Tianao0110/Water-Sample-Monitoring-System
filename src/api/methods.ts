import { supabase } from '@/lib/supabase';
import { fetchAllPages } from './paginate';
import type { AnalyticalMethod, MethodParam } from './types';

interface MethodRow {
  id: string;
  name: string;
  description: string | null;
  version: number;
  is_archived: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface MethodParamRow {
  id: string;
  method_id: string;
  method_version: number;
  name: string;
  unit: string;
  guideline_value: number | null;
  guideline_op: string | null;
  sort_order: number;
}

function methodFromRow(r: MethodRow): AnalyticalMethod {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? '',
    version: r.version,
    isArchived: r.is_archived,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function paramFromRow(r: MethodParamRow): MethodParam {
  return {
    id: r.id,
    methodId: r.method_id,
    methodVersion: r.method_version,
    name: r.name,
    unit: r.unit,
    guidelineValue: r.guideline_value ?? undefined,
    guidelineOp: r.guideline_op ?? undefined,
    sortOrder: r.sort_order,
  };
}

export async function listMethods(): Promise<AnalyticalMethod[]> {
  const rows = await fetchAllPages<MethodRow>((from, to) =>
    supabase
      .from('analytical_method')
      .select('*')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(methodFromRow);
}

export async function listMethodParams(): Promise<MethodParam[]> {
  const rows = await fetchAllPages<MethodParamRow>((from, to) =>
    supabase
      .from('method_parameter')
      .select('*')
      .order('method_id', { ascending: true })
      .order('method_version', { ascending: true })
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(paramFromRow);
}

// Write side — translate camelCase back to snake_case row shape.
function methodToRow(m: AnalyticalMethod): MethodRow {
  return {
    id: m.id,
    name: m.name,
    description: m.description || null,
    version: m.version,
    is_archived: m.isArchived,
    created_by: m.createdBy,
    created_at: m.createdAt,
    updated_at: m.updatedAt,
  };
}

function paramToRow(p: MethodParam): MethodParamRow {
  return {
    id: p.id,
    method_id: p.methodId,
    method_version: p.methodVersion,
    name: p.name,
    unit: p.unit,
    guideline_value: p.guidelineValue ?? null,
    guideline_op: p.guidelineOp ?? null,
    sort_order: p.sortOrder,
  };
}

// ----- Method sync ---------------------------------------------------------
//
// MethodsPg gives us the FULL new methods array on every save. We diff it
// against the caller-supplied current array so we can:
//   - INSERT only brand-new rows (with all fields including created_by /
//     created_at sourced from the client; the DB also has CURRENT_TIMESTAMP
//     defaults so missing values fall back sanely).
//   - UPDATE existing rows with ONLY the mutable columns. created_by /
//     created_at are never re-sent on update, so a stale client can't
//     overwrite the authorship snapshot of an existing method. This
//     mitigates PR review #4 (forgeable immutable fields).
//
// Note on versioning: MethodsPg edits a method by bumping the `version`
// integer on the SAME analytical_method row (id stays the same). Historical
// state is preserved by the matching method_parameter rows — each version
// has its own param ids, and old params are never deleted. So this function
// updating analytical_method in place is correct; immutability lives in
// method_parameter.
//
// TODO(phase 3.1): The combined methods + params write is NOT atomic — if
//   syncMethods succeeds but syncMethodParams fails (rare, but possible on
//   a flaky network), the DB ends up with a bumped method.version that has
//   no matching params for that version. Phase 3.1 will wrap both writes in
//   a single Postgres RPC function for transactional safety, alongside the
//   version-column optimistic-concurrency work.
export async function syncMethods(
  methods: AnalyticalMethod[],
  current: AnalyticalMethod[],
): Promise<void> {
  if (methods.length === 0) return;
  const currentIds = new Set(current.map(m => m.id));
  const inserts = methods.filter(m => !currentIds.has(m.id));
  const updates = methods.filter(m => currentIds.has(m.id));

  if (inserts.length) {
    const { error } = await supabase
      .from('analytical_method')
      .insert(inserts.map(methodToRow));
    if (error) throw error;
  }

  // Only send the mutable columns on update. created_by/created_at stay.
  for (const m of updates) {
    const { error } = await supabase
      .from('analytical_method')
      .update({
        name: m.name,
        description: m.description || null,
        version: m.version,
        is_archived: m.isArchived,
        updated_at: m.updatedAt,
      })
      .eq('id', m.id);
    if (error) throw error;
  }
}

// method_parameter is append-only by design: a method edit produces new
// rows with new gid()s for the new version. Existing rows for older
// versions are NEVER modified (that's how snapshots are preserved). So
// this function only INSERTs rows whose ids the caller hasn't seen yet.
// This both avoids the wasted write traffic of re-upserting hundreds of
// unchanged rows AND eliminates the "stale client clobbers a row it
// didn't change" hazard flagged in PR review #5.
//
// TODO(phase 3.1): Even with insert-only writes, the broader lost-update
//   class of bugs still applies to method_parameter once schemas evolve
//   (e.g. if guideline editing ever changes existing rows in place).
//   Phase 3.1's version-column optimistic-concurrency design will be the
//   general fix.
export async function syncMethodParams(
  params: MethodParam[],
  current: MethodParam[],
): Promise<void> {
  const currentIds = new Set(current.map(p => p.id));
  const inserts = params.filter(p => !currentIds.has(p.id));
  if (inserts.length === 0) return;
  const { error } = await supabase
    .from('method_parameter')
    .insert(inserts.map(paramToRow));
  if (error) throw error;
}
