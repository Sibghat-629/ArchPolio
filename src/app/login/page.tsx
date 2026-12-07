import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";
import { SetupNotice } from "@/components/setup-notice";
import { isSupabaseConfigured } from "@/lib/utils";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  if (!isSupabaseConfigured()) {
    return <SetupNotice />;
  }
  const params = await searchParams;
  return <AuthForm mode="login" plannerLogin={params.next?.startsWith("/plan") || params.next?.startsWith("/my-plans")} initialError={params.error} requestedNext={params.next} />;
}
