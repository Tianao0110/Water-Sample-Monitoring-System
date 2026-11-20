import type { PostgrestError } from '@supabase/supabase-js';

// PostgREST caps every response at the project's "Max rows" setting
// (Supabase default: 1000) and returns the first N rows WITHOUT an error.
// A plain `.select('*')` therefore silently drops everything past row
// 1000 — on a lab with a few dozen ICP tests (62 parameters each) the
// result table crosses that within weeks, and results would quietly
// vanish from the UI.
//
// fetchAllPages walks the table in PAGE_SIZE windows with `.range()`
// until a short page comes back. PAGE_SIZE must not exceed the
// project's Max rows setting, or a capped page would look like the last
// page. Callers must order by a unique key (append `.order('id')`) so
// rows can't shift between pages.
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
