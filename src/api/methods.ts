import { supabase } from '@/lib/supabase';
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
  const { data, error } = await supabase
    .from('analytical_method')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as MethodRow[] | null ?? []).map(methodFromRow);
}

export async function listMethodParams(): Promise<MethodParam[]> {
  const { data, error } = await supabase
    .from('method_parameter')
    .select('*')
    .order('method_id', { ascending: true })
    .order('method_version', { ascending: true })
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return (data as MethodParamRow[] | null ?? []).map(paramFromRow);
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

// Upsert all method rows. New rows insert; existing rows (by id) update.
// Used by MethodsPg's "save edits" / "archive" / "create new method" flows.
// Old versions are never deleted — versioning is the editing model.
export async function syncMethods(methods: AnalyticalMethod[]): Promise<void> {
  if (methods.length === 0) return;
  const { error } = await supabase
    .from('analytical_method')
    .upsert(methods.map(methodToRow));
  if (error) throw error;
}

// Upsert all method_parameter rows. Same pattern as syncMethods.
// When MethodsPg saves a new version it appends new rows with new IDs;
// previous versions' rows stay intact so old tests keep their snapshots.
export async function syncMethodParams(params: MethodParam[]): Promise<void> {
  if (params.length === 0) return;
  const { error } = await supabase
    .from('method_parameter')
    .upsert(params.map(paramToRow));
  if (error) throw error;
}
