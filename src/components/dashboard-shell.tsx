"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import type { Architect } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { getPublicImageUrl } from "@/lib/utils";
import { SetupNotice } from "@/components/setup-notice";

const navItems = [
  { href: "/dashboard", label: "Overview", glyph: "⌂" },
  { href: "/projects", label: "Projects", glyph: "▤" },
  { href: "/sheets", label: "Option sheets", glyph: "▧" },
  { href: "/profile/edit", label: "My profile", glyph: "◉" },
];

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
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const [authState, setAuthState] = useState<"checking" | "signed-in" | "signed-out" | "unconfigured">(configured ? "checking" : "unconfigured");
  const [architect, setArchitect] = useState<ProfileSummary>(profile);
  const [shellError, setShellError] = useState("");

  useEffect(() => {
    if (!configured) return;
    const supabase = createClient();
    let active = true;
    void supabase.auth.getUser().then(async ({ data, error }) => {
      if (!active) return;
      if (error || !data.user) {
        setAuthState("signed-out");
        router.replace("/login");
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
      if (!profileError && !currentProfile && pathname !== "/onboarding") router.replace("/onboarding");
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
    <div className="dashboard-layout">
      <aside className="dashboard-sidebar">
        <Link href="/" className="wordmark sidebar-brand"><span className="brand-mark">A</span><span>archfolio</span></Link>
        <p className="sidebar-section-label">YOUR WORKSPACE</p>
        <nav className="sidebar-nav" aria-label="Workspace navigation">
          {navItems.map((item) => (
            <Link key={item.href} href={item.href} className={pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href)) ? "active" : ""}>
              <span aria-hidden="true">{item.glyph}</span>{item.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {architect?.username && <Link className="topbar-link" href={`/a/${architect.username}`} target="_blank">View public profile ↗</Link>}
          <div className="sidebar-profile">
            {image ? <Image className="profile-avatar" src={image} width={30} height={30} unoptimized alt="" /> : <span className="profile-avatar">{architect?.full_name?.charAt(0) ?? "A"}</span>}
            <div><strong>{architect?.full_name ?? "Your studio"}</strong><span>{architect?.username ? `@${architect.username}` : "Complete your profile"}</span></div>
          </div>
          <button className="signout-button" type="button" onClick={signOut}>Log out</button>
        </div>
      </aside>
      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <span className="breadcrumb">Workspace&nbsp; / &nbsp;<strong>{title}</strong></span>
          {architect?.username && <Link className="topbar-link" href={`/a/${architect.username}`} target="_blank">Your public page&nbsp; ↗</Link>}
        </header>
        {shellError && <p className="form-error" role="alert">{shellError}</p>}
        {children}
      </main>
    </div>
  );
}
