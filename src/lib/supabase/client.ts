"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";
import { getSupabasePublicKey } from "@/lib/utils";
import { shareInFlight } from "@/lib/in-flight";

let client: ReturnType<typeof createBrowserClient<Database>> | undefined;

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = getSupabasePublicKey();
  if (!url || !key) {
    throw new Error("Supabase is not configured. Add the required variables to .env.local.");
  }
  client ??= createBrowserClient<Database>(url, key);
  return client;
}

export const getVerifiedUser = shareInFlight(() => createClient().auth.getUser());
