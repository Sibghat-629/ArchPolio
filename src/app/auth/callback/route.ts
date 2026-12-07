import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/utils";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));
  function loginError(message: string) {
    const login = new URL("/login", request.url);
    login.searchParams.set("error", message);
    login.searchParams.set("next", next);
    return NextResponse.redirect(login);
  }
  const providerError = request.nextUrl.searchParams.get("error_description");
  if (providerError) return loginError(providerError);
  if (!code) return loginError("Sign-in link is invalid or has expired. Please request a new one.");
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return loginError(error.message);
  if (next.startsWith("/plan") || next.startsWith("/my-plans")) {
    const { error: profileError } = await supabase.rpc("initialize_homeowner", {
      referral_code: request.cookies.get("home_planner_ref")?.value ?? null,
    });
    if (profileError) {
      return loginError(profileError.message);
    }
  }
  return NextResponse.redirect(new URL(next, request.url));
}
