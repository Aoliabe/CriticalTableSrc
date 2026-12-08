// useLoad.ts — data that comes from the backend: loaded when the page shows, and again when asked.
import { useCallback, useEffect, useRef, useState, type DependencyList } from "react";

/** The newest request wins; what was shown stays until the new data is there. */
export function useLoad<T>(load: () => Promise<T>, deps: DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const turn = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller says what it depends on
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const d = await load();
      if (mine === turn.current) { setData(d); setError(null); }
    } catch (err) {
      if (mine === turn.current) setError(err as Error);
    }
  }, deps);

  useEffect(() => { void reload(); return () => { turn.current++; }; }, [reload]);
  return { data, setData, error, reload };
}

export type ListPage<T> = { rows: T[]; totalPages: number; total?: number };

/** A list in pages; it loads again when the page or anything in `deps` (a search, say) changes. */
export function useList<T>(load: (page: number) => Promise<ListPage<T>>, deps: DependencyList = []) {
  const [page, setPage] = useState(1);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller says what it depends on
  const { data, error, reload } = useLoad(() => load(page), [page, ...deps]);

  // the last row of the last page went away
  const last = Math.max(1, data?.totalPages ?? page);
  useEffect(() => { if (data && page > last) setPage(last); }, [data, page, last]);

  return {
    /** null until the first answer */
    rows: data?.rows ?? null,
    total: data?.total ?? data?.rows.length ?? 0,
    page, totalPages: data?.totalPages ?? 1, setPage, error, reload,
  };
}
export type List<T> = ReturnType<typeof useList<T>>;
