"use client";

import Link from "next/link";
import { useState } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { pageRange, pageRecords, useWorkspacePage, WorkspacePagination } from "@/components/workspace-pagination";
import type { OptionSheet } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";

type SheetSummary = Pick<OptionSheet, "id" | "project_name" | "client_name" | "updated_at">;

async function loadSheets(supabase: ReturnType<typeof createClient>, userId: string, page: number) {
  const [profile, sheets] = await Promise.all([
    supabase.from("architects").select("full_name, username, photo_path").eq("id", userId).maybeSingle(),
    supabase.from("option_sheets").select("id, project_name, client_name, updated_at").eq("architect_id", userId).order("updated_at", { ascending: false }).order("id", { ascending: false }).range(...pageRange(page)),
  ]);
  if (profile.error) throw new Error(profile.error.message);
  if (sheets.error) throw new Error(sheets.error.message);
  return { ...pageRecords<SheetSummary>(sheets.data ?? []), meta: profile.data };
}

export default function SheetsPage() {
  const { result, error, setError, loading, page, previous, next, refresh } = useWorkspacePage(loadSheets);
  const [deleting, setDeleting] = useState("");
  const sheets = result?.items ?? [];

  async function deleteSheet(sheet: SheetSummary) {
    if (!window.confirm(`Delete the option sheet for ${sheet.project_name}? This can’t be undone.`)) return;
    setDeleting(sheet.id);
    setError("");
    const { error: deleteError } = await createClient().from("option_sheets").delete().eq("id", sheet.id);
    setDeleting("");
    if (deleteError) { setError(deleteError.message); return; }
    refresh();
  }

  return (
    <DashboardShell title="Option sheets" profile={result?.meta ?? null}>
      <div className="page-heading"><div><p className="eyebrow">MAKE GOOD DECISIONS FEEL SIMPLE</p><h1>Option sheets</h1><p>Thoughtful material choices, with the costs to compare.</p></div><Link className="button button-dark" href="/sheets/new">Create a sheet&nbsp; +</Link></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <div className="loading-screen" role="status">Gathering your sheets…</div> : !result ? <button className="button button-quiet" type="button" onClick={refresh}>Try again</button> : sheets.length === 0 ? <div className="empty-state">A clear comparison can make all the difference.<br /><Link href="/sheets/new">Create your first option sheet →</Link></div> : (
        <section className="panel"><div className="list">{sheets.map((sheet) => <div className="list-row workspace-record-row" key={sheet.id}>
          <div><strong>{sheet.project_name}</strong><small>For {sheet.client_name} · Updated {new Date(sheet.updated_at).toLocaleDateString("en-PK")}</small></div>
          <div className="project-card-actions"><Link className="small-link" href={`/sheets/${sheet.id}`}>Open sheet</Link><button className="small-link danger-link" type="button" disabled={!!deleting} onClick={() => void deleteSheet(sheet)}>{deleting === sheet.id ? "Deleting…" : "Delete"}</button></div>
        </div>)}</div></section>
      )}
      <WorkspacePagination page={page} hasMore={result?.hasMore ?? false} loading={loading || !!deleting} previous={previous} next={next} />
    </DashboardShell>
  );
}
