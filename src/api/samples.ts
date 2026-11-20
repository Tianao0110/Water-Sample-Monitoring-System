import { supabase } from '@/lib/supabase';
import { fetchAllPages } from './paginate';
import type { Sample } from './types';

interface SampleRow {
  id: string;
  coc_id: string;
  sample_id: string;
  sampling_point: string | null;
  matrix: string;
  sampled_time: string | null;
  initial_amount: number | null;
  amount_unit: string | null;
}

function fromRow(r: SampleRow): Sample {
  return {
    id: r.id,
    cocId: r.coc_id,
    sampleId: r.sample_id,
    samplingPoint: r.sampling_point ?? '',
    matrix: r.matrix,
    sampledTime: r.sampled_time ?? '',
    initialAmount: r.initial_amount ?? undefined,
    amountUnit: r.amount_unit ?? undefined,
  };
}

function toRow(s: Sample): SampleRow {
  return {
    id: s.id,
    coc_id: s.cocId,
    sample_id: s.sampleId,
    sampling_point: s.samplingPoint || null,
    matrix: s.matrix || 'Water',
    sampled_time: s.sampledTime || null,
    initial_amount: s.initialAmount ?? null,
    amount_unit: s.amountUnit ?? null,
  };
}

export async function listSamples(): Promise<Sample[]> {
  const rows = await fetchAllPages<SampleRow>((from, to) =>
    supabase
      .from('sample')
      .select('*')
      .order('coc_id', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(fromRow);
}

// Bulk insert samples. Used by CocPg.onCreate and CocPg.onAddSamples.
// Samples are append-only — once created, only the amount fields can be
// edited (via updateSampleAmount). The sample row itself is otherwise
// immutable as part of the data integrity model.
export async function insertSamples(samples: Sample[]): Promise<void> {
  if (samples.length === 0) return;
  const { error } = await supabase.from('sample').insert(samples.map(toRow));
  if (error) throw error;
}

// Update only the amount fields on an existing sample. These are the only
// columns the UI allows editing post-creation.
export async function updateSampleAmount(
  sampleId: string,
  initialAmount: number,
  amountUnit: string,
): Promise<void> {
  const { error } = await supabase
    .from('sample')
    .update({ initial_amount: initialAmount, amount_unit: amountUnit })
    .eq('id', sampleId);
  if (error) throw error;
}
