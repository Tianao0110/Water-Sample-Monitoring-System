import { supabase } from '@/lib/supabase';
import { fetchAllPages } from './paginate';
import type { COC, CocStatus } from './types';

interface CocRow {
  id: string;
  coc_number: string;
  project_name: string;
  report_to_name: string | null;
  report_to_email: string | null;
  coc_date: string;
  special_instructions: string | null;
  coc_status: CocStatus;
  created_by: string;
  created_at: string;
}

function fromRow(r: CocRow): COC {
  return {
    id: r.id,
    cocNumber: r.coc_number,
    projectName: r.project_name,
    reportToName: r.report_to_name ?? '',
    reportToEmail: r.report_to_email ?? '',
    cocDate: r.coc_date,
    specialInstructions: r.special_instructions ?? '',
    cocStatus: r.coc_status,
    createdBy: r.created_by,
    createdAt: r.created_at,
  };
}

function toRow(c: COC): CocRow {
  return {
    id: c.id,
    coc_number: c.cocNumber,
    project_name: c.projectName,
    report_to_name: c.reportToName || null,
    report_to_email: c.reportToEmail || null,
    coc_date: c.cocDate,
    special_instructions: c.specialInstructions || null,
    coc_status: c.cocStatus,
    created_by: c.createdBy,
    created_at: c.createdAt,
  };
}

export async function listCocs(): Promise<COC[]> {
  const rows = await fetchAllPages<CocRow>((from, to) =>
    supabase
      .from('coc')
      .select('*')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(fromRow);
}

export async function createCoc(c: COC): Promise<void> {
  const { error } = await supabase.from('coc').insert(toRow(c));
  if (error) throw error;
}

// Patch a subset of fields on an existing COC. Used by CocPg's "Edit" dialog
// (project / reporting / instructions / date) and by the COC status change
// dropdown. Only the supplied camelCase fields are translated and sent;
// immutable columns (id, created_by, created_at) are never touched.
export async function updateCoc(
  cocId: string,
  patch: Partial<Omit<COC, 'id' | 'createdBy' | 'createdAt'>>,
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.cocNumber !== undefined) row.coc_number = patch.cocNumber;
  if (patch.projectName !== undefined) row.project_name = patch.projectName;
  if (patch.reportToName !== undefined) row.report_to_name = patch.reportToName || null;
  if (patch.reportToEmail !== undefined) row.report_to_email = patch.reportToEmail || null;
  if (patch.cocDate !== undefined) row.coc_date = patch.cocDate;
  if (patch.specialInstructions !== undefined) row.special_instructions = patch.specialInstructions || null;
  if (patch.cocStatus !== undefined) row.coc_status = patch.cocStatus;
  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from('coc').update(row).eq('id', cocId);
  if (error) throw error;
}
