"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import type { Architect, OptionSheet } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";

export default function SheetsPage() {
  const [profile, setProfile] = useState<Architect | null>(null);
  const [sheets, setSheets] = useState<OptionSheet[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return;
    const supabase = createClient();
    let active = true;
    void (async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { if (active) { setError(authError?.message ?? "Please log in again."); setLoading(false); } return; }
      const [profileResult, sheetsResult] = await Promise.all([
        supabase.from("architects").select("*").eq("id", auth.user.id).maybeSingle(),
        supabase.from("option_sheets").select("*").eq("architect_id", auth.user.id).order("updated_at", { ascending: false }),
      ]);
      if (!active) return;
      if (profileResult.error || sheetsResult.error) setError((profileResult.error ?? sheetsResult.error)?.message ?? "");
      setProfile(profileResult.data);
      setSheets(sheetsResult.data ?? []);
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  async function deleteSheet(sheet: OptionSheet) {
    if (!window.confirm(`Delete the option sheet for ${sheet.project_name}? This can’t be undone.`)) return;
    const { error: deleteError } = await createClient().from("option_sheets").delete().eq("id", sheet.id);
    if (deleteError) { setError(deleteError.message); return; }
    setSheets((current) => current.filter((item) => item.id !== sheet.id));
  }

  return (
    <DashboardShell title="Option sheets" profile={profile}>
      <div className="page-heading"><div><p className="eyebrow">MAKE GOOD DECISIONS FEEL SIMPLE</p><h1>Option sheets</h1><p>Thoughtful material choices, with the costs to compare.</p></div><Link className="button button-dark" href="/sheets/new">Create a sheet&nbsp; +</Link></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <div className="loading-screen">Gathering your sheets…</div> : sheets.length === 0 ? <div className="empty-state">A clear comparison can make all the difference.<br /><Link href="/sheets/new">Create your first option sheet →</Link></div> : (
        <section className="panel"><div className="list">{sheets.map((sheet) => <div className="list-row" key={sheet.id}>
          <div><strong>{sheet.project_name}</strong><small>For {sheet.client_name} · Updated {new Date(sheet.updated_at).toLocaleDateString("en-PK")}</small></div>
          <div className="project-card-actions"><Link className="small-link" href={`/sheets/${sheet.id}`}>Open sheet</Link><button className="small-link danger-link" type="button" onClick={() => void deleteSheet(sheet)}>Delete</button></div>
        </div>)}</div></section>
      )}
    </DashboardShell>
  );
}
