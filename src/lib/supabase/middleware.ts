import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) return response;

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
  const protectedPath = ["/onboarding", "/dashboard", "/profile", "/projects", "/sheets"]
    .some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const authPages = ["/login", "/signup", "/reset"].includes(pathname);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) console.error("Could not verify the Supabase session", authError);
  if (protectedPath && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }
  if (authPages && user) {
    const dashboardUrl = request.nextUrl.clone();
    dashboardUrl.pathname = "/dashboard";
    dashboardUrl.search = "";
    return NextResponse.redirect(dashboardUrl);
  }
  if (user && protectedPath && pathname !== "/onboarding") {
    const { data: profile, error: profileError } = await supabase
      .from("architects")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) {
      console.error("Could not verify the architect profile", profileError);
      return response;
    }
    if (!profile) {
      const onboardingUrl = request.nextUrl.clone();
      onboardingUrl.pathname = "/onboarding";
      onboardingUrl.search = "";
      return NextResponse.redirect(onboardingUrl);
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
      return response;
    }
    if (profile) {
      const dashboardUrl = request.nextUrl.clone();
      dashboardUrl.pathname = "/dashboard";
      dashboardUrl.search = "";
      return NextResponse.redirect(dashboardUrl);
    }
  }
  return response;
}
