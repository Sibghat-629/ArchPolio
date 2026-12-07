import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";
import { SetupNotice } from "@/components/setup-notice";
import { isSupabaseConfigured } from "@/lib/utils";

export const metadata: Metadata = { title: "Reset your password" };

export default function ResetPage() {
  if (!isSupabaseConfigured()) {
    return <SetupNotice />;
  }
  return <AuthForm mode="reset" />;
}
