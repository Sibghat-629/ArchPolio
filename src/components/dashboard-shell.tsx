"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import type { Architect } from "@/lib/database.types";
import { createClient, getVerifiedUser } from "@/lib/supabase/client";
import { getPublicImageUrl, isSupabaseConfigured } from "@/lib/utils";
import { SetupNotice } from "@/components/setup-notice";
import { WorkspaceHeader, WorkspaceSidebar } from "@/components/workspace-navigation";

type ProfileSummary = Pick<Architect, "full_name" | "username" | "photo_path"> | null;

export function DashboardShell({
  children,
  title,
  profile,
}: {
  children: ReactNode;
  title: string;
  profile: ProfileSummary;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const [authState, setAuthState] = useState<"checking" | "signed-in" | "signed-out" | "unconfigured">(configured ? "checking" : "unconfigured");
  const [architect, setArchitect] = useState<ProfileSummary>(profile);
  const [shellError, setShellError] = useState("");

  useEffect(() => {
    if (!configured) return;
    const supabase = createClient();
    let active = true;
    void getVerifiedUser().then(async ({ data, error }) => {
      if (!active) return;
      if (error || !data.user) {
        setAuthState("signed-out");
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      setAuthState("signed-in");
      const { data: currentProfile, error: profileError } = await supabase
        .from("architects")
        .select("full_name, username, photo_path")
        .eq("id", data.user.id)
        .maybeSingle();
      if (!active) return;
      if (profileError) {
        console.error("Could not load architect profile", profileError);
        setShellError(`Could not load your profile: ${profileError.message}`);
      } else if (currentProfile) {
        setArchitect(currentProfile);
      }
      if (!profileError && !currentProfile && pathname !== "/onboarding" && pathname !== "/dashboard") router.replace("/onboarding");
    });
    return () => { active = false; };
  }, [configured, pathname, router]);

  if (authState === "unconfigured") return <SetupNotice />;
  if (authState !== "signed-in") return <main className="loading-screen">Opening your studio…</main>;

  async function signOut() {
    const { error } = await createClient().auth.signOut();
    if (error) {
      console.error("Could not sign out", error);
      setShellError(`Could not sign out: ${error.message}`);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  const image = getPublicImageUrl(architect?.photo_path ?? null);
  return (
    <div className="dashboard-layout workspace-architect">
      <WorkspaceSidebar module="architect">
          {architect?.username && <Link className="topbar-link" href={`/a/${architect.username}`} target="_blank">View public profile ↗</Link>}
          <div className="sidebar-profile">
            {image ? <Image className="profile-avatar" src={image} width={30} height={30} unoptimized alt="" /> : <span className="profile-avatar">{architect?.full_name?.charAt(0) ?? "A"}</span>}
            <div><strong>{architect?.full_name ?? "Your studio"}</strong><span>{architect?.username ? `@${architect.username}` : "Complete your profile"}</span></div>
          </div>
          <button className="signout-button" type="button" onClick={signOut}>Log out</button>
      </WorkspaceSidebar>
      <main className="dashboard-main">
        <WorkspaceHeader module="architect" title={title}>
          {architect?.username && <Link className="topbar-link" href={`/a/${architect.username}`} target="_blank">Your public page&nbsp; ↗</Link>}
        </WorkspaceHeader>
        {shellError && <p className="form-error" role="alert">{shellError}</p>}
        {children}
      </main>
    </div>
  );
}
