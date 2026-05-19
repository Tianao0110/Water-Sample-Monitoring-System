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
