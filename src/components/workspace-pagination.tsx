"use client";

import { useEffect, useState } from "react";
import { createClient, getVerifiedUser } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/utils";

export const WORKSPACE_PAGE_SIZE = 20;

export function pageRange(page: number) {
  const start = page * WORKSPACE_PAGE_SIZE;
  return [start, start + WORKSPACE_PAGE_SIZE] as const;
}

export function pageRecords<T>(records: T[]) {
  return { items: records.slice(0, WORKSPACE_PAGE_SIZE), hasMore: records.length > WORKSPACE_PAGE_SIZE };
}

type PageResult<T, M> = { items: T[]; hasMore: boolean; meta: M };
type Loader<T, M> = (client: ReturnType<typeof createClient>, userId: string, page: number) => Promise<PageResult<T, M>>;

export function useWorkspacePage<T, M>(load: Loader<T, M>) {
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<PageResult<T, M> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    void (async () => {
      try {
        const { data: auth, error: authError } = await getVerifiedUser();
        if (authError || !auth.user) throw new Error(authError?.message ?? "Please log in again.");
        const next = await load(createClient(), auth.user.id, page);
        if (!active) return;
        if (page > 0 && next.items.length === 0) {
          setPage((current) => current - 1);
          return;
        }
        setResult(next);
        setError("");
        setLoading(false);
      } catch (cause: unknown) {
        if (!active) return;
        setResult(null);
        setError(cause instanceof Error ? cause.message : "Could not load records.");
        setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [load, page, version]);

  function changePage(nextPage: number) {
    setLoading(true);
    setError("");
    setPage(nextPage);
  }

  function refresh() {
    setLoading(true);
    setError("");
    setVersion((current) => current + 1);
  }

  return {
    result, loading, error, setError, page, refresh,
    previous: () => changePage(page - 1),
    next: () => changePage(page + 1),
  };
}

export function WorkspacePagination({ page, hasMore, loading, previous, next }: {
  page: number;
  hasMore: boolean;
  loading: boolean;
  previous: () => void;
  next: () => void;
}) {
  if (page === 0 && !hasMore) return null;
  return <nav className="workspace-pagination" aria-label="List pages">
    <button className="button button-quiet" type="button" disabled={loading || page === 0} onClick={previous}>Previous</button>
    <span>Page {page + 1}</span>
    <button className="button button-quiet" type="button" disabled={loading || !hasMore} onClick={next}>Next</button>
  </nav>;
}
