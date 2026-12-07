"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

type Module = "architect" | "contractor" | "catalogue" | "planner";

const modules: Record<Module, { name: string; caption: string; href: string; mark: string; links: { href: string; label: string; icon: string; aliases?: string[] }[] }> = {
  architect: {
    name: "Architect studio", caption: "Design & portfolio", href: "/dashboard", mark: "A",
    links: [
      { href: "/dashboard", label: "Overview", icon: "⌂" },
      { href: "/projects", label: "Projects", icon: "▤" },
      { href: "/sheets", label: "Option sheets", icon: "▧" },
      { href: "/profile/edit", label: "My profile", icon: "◉", aliases: ["/onboarding"] },
    ],
  },
  contractor: {
    name: "Contractor workspace", caption: "Craft & delivery", href: "/contractor", mark: "C",
    links: [
      { href: "/contractor", label: "Overview", icon: "⌂" },
      { href: "/jobs", label: "Past jobs", icon: "▤" },
      { href: "/quotes", label: "Quotes", icon: "▧" },
      { href: "/contractor/profile", label: "My profile", icon: "◉", aliases: ["/contractor/onboarding"] },
    ],
  },
  catalogue: {
    name: "Material catalogue", caption: "Materials & pricing", href: "/catalogue", mark: "M",
    links: [
      { href: "/catalogue", label: "Overview", icon: "⌂" },
      { href: "/variants", label: "All variants", icon: "▦" },
      { href: "/prices/new", label: "Add prices", icon: "＋" },
      { href: "/coverage", label: "Coverage", icon: "◎" },
    ],
  },
  planner: {
    name: "Home cost planner", caption: "Plan & discover", href: "/home-cost", mark: "H",
    links: [
      { href: "/home-cost", label: "Overview", icon: "⌂" },
      { href: "/explore", label: "Explore materials", icon: "◈", aliases: ["/looks", "/v"] },
      { href: "/estimate", label: "Quick estimate", icon: "▦" },
      { href: "/plan", label: "My plan", icon: "▧" },
      { href: "/my-plans", label: "Saved plans", icon: "▤", aliases: ["/p"] },
    ],
  },
};

function matches(pathname: string, route: string) {
  return pathname === route || pathname.startsWith(`${route}/`);
}

export function WorkspaceSidebar({ module, children }: { module: Module; children?: ReactNode }) {
  const pathname = usePathname();
  const current = modules[module];
  const otherWorkspaces = (Object.keys(modules) as Module[]).filter((key) => key !== module);
  const navigationRef = useRef<HTMLElement>(null);

  useEffect(() => {
    function revealActiveLink() {
      const navigation = navigationRef.current;
      const active = navigation?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!navigation || !active || navigation.scrollWidth <= navigation.clientWidth) return;
      const bounds = navigation.getBoundingClientRect();
      const activeBounds = active.getBoundingClientRect();
      if (activeBounds.left < bounds.left) navigation.scrollLeft += activeBounds.left - bounds.left;
      else if (activeBounds.right > bounds.right) navigation.scrollLeft += activeBounds.right - bounds.right;
    }

    revealActiveLink();
    window.addEventListener("resize", revealActiveLink);
    return () => window.removeEventListener("resize", revealActiveLink);
  }, [pathname, module]);
  return (
    <aside className="dashboard-sidebar">
      <Link href="/" className="wordmark sidebar-brand"><span className="brand-mark">A</span><span>archfolio</span></Link>
      <div className="workspace-identity"><span className="workspace-mark">{current.mark}</span><div><strong>{current.name}</strong><span>{current.caption}</span></div></div>
      <p className="sidebar-section-label">WORKSPACE</p>
      <nav ref={navigationRef} className="sidebar-nav" aria-label={`${current.name} navigation`}>
        {current.links.map((link) => {
          const active = (link.href === current.href ? pathname === link.href : matches(pathname, link.href)) ||
            link.aliases?.some((alias) => matches(pathname, alias));
          return <Link key={link.href} href={link.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}><span aria-hidden="true">{link.icon}</span>{link.label}</Link>;
        })}
      </nav>
      <p className="sidebar-section-label sidebar-switch-label">OTHER WORKSPACES</p>
      <nav className="sidebar-nav sidebar-switch sidebar-switch-desktop" aria-label="Switch workspace">
        {otherWorkspaces.map((key) => (
          <Link href={modules[key].href} key={key}><span aria-hidden="true">{modules[key].mark}</span>{modules[key].name}</Link>
        ))}
      </nav>
      <details className="sidebar-switch-mobile">
        <summary>Other workspaces</summary>
        <nav className="sidebar-nav" aria-label="Switch workspace">
          {otherWorkspaces.map((key) => (
            <Link href={modules[key].href} key={key}><span aria-hidden="true">{modules[key].mark}</span>{modules[key].name}</Link>
          ))}
        </nav>
      </details>
      {children && <div className="sidebar-bottom">{children}</div>}
    </aside>
  );
}

export function WorkspaceHeader({ module, title, children }: { module: Module; title: string; children?: ReactNode }) {
  const pathname = usePathname();
  const current = modules[module];
  const section = current.links.find((link) => link.href !== current.href && matches(pathname, link.href));
  const parent = section && pathname !== section.href ? section :
    module === "planner" && (matches(pathname, "/looks") || matches(pathname, "/v")) ? current.links[1] : null;
  const back = pathname === current.href ? null : parent ?? { href: current.href, label: "Overview" };
  return (
    <header className="dashboard-topbar">
      <div className="workspace-trail">
        {back && <Link className="workspace-back" href={back.href} aria-label={`Back to ${back.label}`}>← <span>Back</span></Link>}
        <span className="breadcrumb"><Link href={current.href}>{current.name}</Link><span aria-hidden="true"> / </span><strong>{title}</strong></span>
      </div>
      {children}
    </header>
  );
}
