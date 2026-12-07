"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import type { Contractor } from "@/lib/database.types";
import { createClient, getVerifiedUser } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/utils";
import { SetupNotice } from "@/components/setup-notice";
import { WorkspaceHeader, WorkspaceSidebar } from "@/components/workspace-navigation";

export function ContractorShell({ children, title }: { children: ReactNode; title: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const [profile, setProfile] = useState<Contractor | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!configured) return;
    let active = true;
    void (async () => {
      const supabase = createClient();
      const { data: auth, error: authError } = await getVerifiedUser();
      if (authError || !auth.user) {
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      const { data, error: profileError } = await supabase
        .from("contractors").select("*").eq("id", auth.user.id).maybeSingle();
      if (!active) return;
      if (profileError) setError(profileError.message);
      setProfile(data);
      setReady(true);
      if (!profileError && !data && pathname !== "/contractor/onboarding") router.replace("/contractor/onboarding");
      if (!profileError && data && pathname === "/contractor/onboarding") router.replace("/contractor");
    })();
    return () => { active = false; };
  }, [configured, pathname, router]);

  if (!configured) return <SetupNotice />;
  if (!ready) return <main className="loading-screen">Opening your contractor workspace…</main>;

  async function signOut() {
    const { error: signOutError } = await createClient().auth.signOut();
    if (signOutError) { setError(signOutError.message); return; }
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="dashboard-layout workspace-contractor">
      <WorkspaceSidebar module="contractor">
          {profile?.username && <Link className="topbar-link" href={`/c/${profile.username}`} target="_blank">View public profile ↗</Link>}
          <div className="sidebar-profile">
            <span className="profile-avatar">{profile?.full_name?.charAt(0) ?? "C"}</span>
            <div><strong>{profile?.full_name ?? "Set up your profile"}</strong><span>{profile?.username ? `@${profile.username}` : "Contractor profile"}</span></div>
          </div>
          <button className="signout-button" type="button" onClick={signOut}>Log out</button>
      </WorkspaceSidebar>
      <main className="dashboard-main">
        <WorkspaceHeader module="contractor" title={title}>{profile?.username && <Link className="topbar-link" href={`/c/${profile.username}`} target="_blank">Your public page&nbsp; ↗</Link>}</WorkspaceHeader>
        {error && <p className="form-error" role="alert">{error}</p>}
        {children}
      </main>
    </div>
  );
}
