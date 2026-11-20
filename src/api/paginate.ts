import type { PostgrestError } from '@supabase/supabase-js';

// PostgREST caps every response at the project's "Max rows" setting
// (Supabase default: 1000) and returns the first N rows without an error.
// fetchAllPages reads a table in PAGE_SIZE windows with `.range()` until
// a short page comes back.
//
// Requires: PAGE_SIZE <= the project's Max rows setting, and callers
// order by a unique key (`.order('id')`) so rows keep their position
// between pages.
export const PAGE_SIZE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: PostgrestError | null }>;

export async function fetchAllPages<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const rows = data ?? [];
    for (const r of rows) all.push(r);
    if (rows.length < PAGE_SIZE) return all;
  }
}
