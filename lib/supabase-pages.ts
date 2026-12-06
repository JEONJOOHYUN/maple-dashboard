// Reading a whole table through PostgREST, which answers at most 1,000 rows a call: page after page until a page
// comes back short. Only the paging lives here; each caller keeps its own key, columns and what a failure means.

/** Rows PostgREST answers in one call. */
export const PAGE_ROWS = 1000;

type Page<T, E> = { data: T[] | null; error: E | null };

/**
 * Every row `fetchPage(from, to)` gives (inclusive range, as `.range`), page by page: stops after the first page
 * shorter than `pageSize`, or once `max` rows were asked for. The first page with an error ends it: `rows` is then
 * null and `error` that error (the rows read before it are dropped).
 */
export async function readAllPages<T, E>(
  fetchPage: (from: number, to: number) => PromiseLike<Page<T, E>>,
  { pageSize = PAGE_ROWS, max }: { pageSize?: number; max: number },
): Promise<{ rows: T[]; error: null } | { rows: null; error: E }> {
  const rows: T[] = [];
  for (let from = 0; from < max; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) return { rows: null, error };
    if (data) rows.push(...data);
    if (!data || data.length < pageSize) break;
  }
  return { rows, error: null };
}
