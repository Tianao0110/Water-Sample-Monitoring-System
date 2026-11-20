import { supabase } from '@/lib/supabase';
import { fetchAllPages } from './paginate';
import type { ExceedanceReview, ReviewOutcome } from './types';

// Phase 3.7 — exceedance review. Backs db/12_exceedance_review.sql.
// Opened by whoever submits exceeding results; closed by a reviewer
// (ADMIN / SUPER_ADMIN) once the values are confirmed or corrected.

interface ReviewRow {
  id: string;
  test_id: string;
  status: 'OPEN' | 'CLOSED';
  flagged_params: string;
  opened_by: string;
  opened_at: string;
  outcome: ReviewOutcome | null;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
}

function fromRow(r: ReviewRow): ExceedanceReview {
  return {
    id: r.id,
    testId: r.test_id,
    status: r.status,
    flaggedParams: r.flagged_params,
    openedBy: r.opened_by,
    openedAt: r.opened_at,
    outcome: r.outcome ?? undefined,
    reviewNote: r.review_note ?? undefined,
    reviewedBy: r.reviewed_by ?? undefined,
    reviewedAt: r.reviewed_at ?? undefined,
  };
}

export async function listReviews(): Promise<ExceedanceReview[]> {
  const rows = await fetchAllPages<ReviewRow>((from, to) =>
    supabase
      .from('exceedance_review')
      .select('*')
      .order('opened_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(fromRow);
}

// Open a review. Throws if the test already has an OPEN one
// (uq_review_open_per_test) — callers check local state first.
export async function insertReview(r: ExceedanceReview): Promise<void> {
  const { error } = await supabase.from('exceedance_review').insert({
    id: r.id,
    test_id: r.testId,
    status: 'OPEN',
    flagged_params: r.flaggedParams,
    opened_by: r.openedBy,
    opened_at: r.openedAt,
  });
  if (error) throw error;
}

// Close a review. Returns false when it was no longer OPEN — another
// reviewer got there first — so the caller can say so instead of
// sending a second round of notifications.
export async function completeReview(
  reviewId: string,
  patch: { outcome: ReviewOutcome; reviewNote?: string; reviewedBy: string; reviewedAt: string },
): Promise<boolean> {
  const { data, error } = await supabase
    .from('exceedance_review')
    .update({
      status: 'CLOSED',
      outcome: patch.outcome,
      review_note: patch.reviewNote ?? null,
      reviewed_by: patch.reviewedBy,
      reviewed_at: patch.reviewedAt,
    })
    .eq('id', reviewId)
    .eq('status', 'OPEN')
    .select('id');
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}
