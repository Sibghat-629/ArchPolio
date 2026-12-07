"use client";

import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import type { Account } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/utils";
import { SetupNotice } from "@/components/setup-notice";
import { WorkspaceHeader, WorkspaceSidebar } from "@/components/workspace-navigation";

export function CatalogueShell({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const [account, setAccount] = useState<Account | null>(null);
  const [userEmail, setUserEmail] = useState<string>("");
  const [userId, setUserId] = useState<string>("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [accountLookupFailed, setAccountLookupFailed] = useState(false);
  const [joining, setJoining] = useState(false);
  const [actionNotice, setActionNotice] = useState("");

  useEffect(() => {
    if (!configured) return;
    let active = true;

    void (async () => {
      const supabase = createClient();
      const { data: auth, error: authError } = await supabase.auth.getUser();

      if (authError || !auth.user) {
        router.replace(`/login?next=${encodeURIComponent(pathname + window.location.search)}`);
        return;
      }

      setUserId(auth.user.id);
      setUserEmail(auth.user.email ?? "");

      const { data: acc, error: accError } = await supabase
        .from("accounts")
        .select("*")
        .eq("id", auth.user.id)
        .maybeSingle();

      if (!active) return;
      if (accError) {
        setError(accError.message);
        setAccountLookupFailed(true);
      }
      setAccount(acc);
      setReady(true);
    })();

    return () => {
      active = false;
    };
  }, [configured, pathname, router]);

  if (!configured) return <SetupNotice />;
  if (!ready) {
    return <main className="loading-screen">Opening Material Catalogue…</main>;
  }

  async function joinAsCollector() {
    const supabase = createClient();
    setJoining(true);
    setError("");
    setActionNotice("");
    const query = account?.role === "homeowner"
      ? supabase.from("accounts").update({ role: "collector" }).eq("id", userId)
      : supabase.from("accounts").insert({ id: userId, role: "collector" });
    const { data, error: insertError } = await query.select().single();
    setJoining(false);

    if (insertError) {
      setError(insertError.message);
    } else {
      setAccount(data);
      setActionNotice("Assigned role: collector");
    }
  }

  async function signOut() {
    const { error: signOutError } = await createClient().auth.signOut();
    if (signOutError) {
      setError(signOutError.message);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  const hasAccess = account?.role === "admin" || account?.role === "collector";

  return (
    <div className="dashboard-layout workspace-catalogue">
      <WorkspaceSidebar module="catalogue">
          <div className="sidebar-profile">
            <span className="profile-avatar">
              {account?.role === "admin" ? "A" : "C"}
            </span>
            <div>
              <strong>{userEmail || "Team member"}</strong>
              <span>
                {account?.role
                  ? `Role: ${account.role}`
                  : "Role pending setup"}
              </span>
            </div>
          </div>
          <button className="signout-button" type="button" onClick={signOut}>
            Log out
          </button>
      </WorkspaceSidebar>
      <main className="dashboard-main">
        <WorkspaceHeader module="catalogue" title={title}>
          <span className="topbar-link">Region: Islamabad & Rawalpindi (isb-rwp)</span>
        </WorkspaceHeader>

        {error && <p className="form-error" role="alert">{error}</p>}
        {actionNotice && <p className="form-success" role="status">{actionNotice}</p>}

        {!hasAccess && !accountLookupFailed ? (
          <section className="profile-progress" style={{ marginTop: "24px" }}>
            <h2>Catalogue Team Access Required</h2>
            <p>
              Your account (<code>{userEmail}</code>) is signed in, but has not yet
              been assigned an <strong>admin</strong> or <strong>collector</strong> role
              in the <code>accounts</code> table. You can join as a collector; an
              administrator must assign admin access.
            </p>
            <div style={{ display: "flex", gap: "10px", marginTop: "16px" }}>
              <button
                type="button"
                className="button button-dark"
                disabled={joining}
                onClick={joinAsCollector}
              >
                {joining ? "Joining…" : "Join as Collector"}
              </button>
            </div>
          </section>
        ) : hasAccess ? (
          children
        ) : null}
      </main>
    </div>
  );
}
