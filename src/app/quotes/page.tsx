"use client";

import Link from "next/link";
import { useState } from "react";
import { ContractorShell } from "@/components/contractor-shell";
import { pageRange, pageRecords, useWorkspacePage, WorkspacePagination } from "@/components/workspace-pagination";
import type { ContractorQuote } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { loadAllRows } from "@/lib/paged-rows";
import { formatPKR } from "@/lib/utils";

type QuoteSummary = Pick<ContractorQuote, "id" | "number" | "project_name" | "client_name" | "status" | "updated_at">;

async function loadQuotes(supabase: ReturnType<typeof createClient>, userId: string, page: number) {
  const { data, error } = await supabase.from("quotes").select("id, number, project_name, client_name, status, updated_at").eq("contractor_id", userId).order("updated_at", { ascending: false }).order("id", { ascending: false }).range(...pageRange(page));
  if (error) throw new Error(error.message);
  const records = pageRecords<QuoteSummary>(data ?? []);
  const values: Record<string, number> = {};
  if (records.items.length) {
    try {
      const lines = await loadAllRows((start, end) => supabase.from("quote_lines").select("quote_id, quantity, rate_pkr", { count: "exact" }).in("quote_id", records.items.map((quote) => quote.id)).order("id").range(start, end));
      for (const line of lines) values[line.quote_id] = (values[line.quote_id] ?? 0) + Number(line.quantity) * Number(line.rate_pkr);
    } catch (cause: unknown) {
      const message = cause instanceof Error ? cause.message : "Unknown error.";
      return { ...records, meta: { totals: null, error: `Could not load quote totals: ${message}` } };
    }
  }
  return { ...records, meta: { totals: values, error: "" } };
}

export default function QuotesPage() {
  const { result, loading, error, setError, page, previous, next, refresh } = useWorkspacePage<QuoteSummary, { totals: Record<string, number> | null; error: string }>(loadQuotes);
  const [deleting, setDeleting] = useState("");
  const quotes = result?.items ?? [];
  const totals = result?.meta.totals ?? null;

  async function remove(quote: QuoteSummary) {
    if (quote.status === "final") return;
    if (!window.confirm(`Delete draft ${quote.number}?`)) return;
    setDeleting(quote.id);
    setError("");
    const { error: deleteError } = await createClient().from("quotes").delete().eq("id", quote.id);
    setDeleting("");
    if (deleteError) { setError(deleteError.message); return; }
    refresh();
  }

  return <ContractorShell title="Quotes">
    <div className="page-heading"><div><p className="eyebrow">A CLEARER WAY TO AGREE THE WORK</p><h1>Quotes</h1><p>Drafts are private; final quotes are locked and ready to share.</p></div><Link className="button button-dark" href="/quotes/new">New quote&nbsp; +</Link></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {result?.meta.error && <p className="form-error" role="alert">{result.meta.error}</p>}
    {loading ? <div className="loading-screen" role="status">Loading quotes…</div> : !result ? <button className="button button-quiet" type="button" onClick={refresh}>Try again</button> : quotes.length === 0 ? <div className="empty-state">No quotes yet.<br /><Link href="/quotes/new">Create your first quote →</Link></div> : <section className="panel"><div className="list">{quotes.map((quote) => <div className="list-row workspace-record-row" key={quote.id}><div><strong>{quote.number} · {quote.project_name}</strong><small>For {quote.client_name} · {totals === null ? "Total unavailable" : formatPKR(totals[quote.id] ?? 0)} · Updated {new Date(quote.updated_at).toLocaleDateString("en-PK")}</small></div><span className={`status-pill ${quote.status === "draft" ? "status-draft" : ""}`}>{quote.status}</span><div className="project-card-actions"><Link className="small-link" href={`/quotes/${quote.id}`}>{quote.status === "final" ? "View / print" : "Edit"}</Link>{quote.status === "draft" && <button className="small-link danger-link" type="button" disabled={!!deleting} onClick={() => void remove(quote)}>{deleting === quote.id ? "Deleting…" : "Delete"}</button>}</div></div>)}</div></section>}
    <WorkspacePagination page={page} hasMore={result?.hasMore ?? false} loading={loading || !!deleting} previous={previous} next={next} />
  </ContractorShell>;
}
