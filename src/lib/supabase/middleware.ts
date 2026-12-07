import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";
import { getSupabasePublicKey, safeNextPath } from "@/lib/utils";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const referral = request.nextUrl.searchParams.get("ref")?.trim().slice(0, 100);
  const finish = (result: NextResponse) => {
    if (result !== response) {
      response.cookies.getAll().forEach((cookie) => result.cookies.set(cookie));
    }
    if (referral && !request.cookies.has("home_planner_ref")) {
      result.cookies.set("home_planner_ref", referral, {
        maxAge: 30 * 24 * 60 * 60, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/",
      });
    }
    return result;
  };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = getSupabasePublicKey();

  if (!url || !key) return finish(response);

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const pathname = request.nextUrl.pathname;
  const protectedPath = ["/onboarding", "/dashboard", "/profile", "/projects", "/sheets", "/contractor", "/jobs", "/quotes", "/my-plans", "/catalogue", "/prices", "/coverage", "/variants"]
    .some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const architectPath = ["/profile", "/projects", "/sheets"]
    .some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const authPages = ["/login", "/signup", "/reset"].includes(pathname);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) console.error("Could not verify the Supabase session", authError);
  if (protectedPath && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return finish(NextResponse.redirect(loginUrl));
  }
  if (authPages && user && !request.nextUrl.searchParams.has("error")) {
    const dashboardUrl = request.nextUrl.clone();
    const next = safeNextPath(request.nextUrl.searchParams.get("next"));
    return finish(NextResponse.redirect(new URL(next, dashboardUrl)));
  }
  if (user && architectPath) {
    const { data: profile, error: profileError } = await supabase
      .from("architects")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) {
      console.error("Could not verify the architect profile", profileError);
      return finish(response);
    }
    if (!profile) {
      const onboardingUrl = request.nextUrl.clone();
      onboardingUrl.pathname = "/onboarding";
      onboardingUrl.search = "";
      return finish(NextResponse.redirect(onboardingUrl));
    }
  }
  if (user && pathname === "/onboarding") {
    const { data: profile, error: profileError } = await supabase
      .from("architects")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) {
      console.error("Could not verify the architect profile", profileError);
      return finish(response);
    }
    if (profile) {
      const dashboardUrl = request.nextUrl.clone();
      dashboardUrl.pathname = "/dashboard";
      dashboardUrl.search = "";
      return finish(NextResponse.redirect(dashboardUrl));
    }
  }
  return finish(response);
}
