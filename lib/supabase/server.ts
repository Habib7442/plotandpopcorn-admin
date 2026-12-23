import "server-only";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";

/**
 * Supabase client bound to the signed-in user's session (cookies).
 * Every admin read and write goes through this client so RLS applies and
 * auth.uid() is recorded in the audit log. Never use the service role for
 * normal admin writes.
 */
export async function createClient() {
  const cookieStore = await cookies();
  // Supabase checks token expiry with Date.now(). With Partial Prefetching,
  // cookies() can resolve during prerender, so wait for a real request
  // before any time read (Next 16: blocking-prerender-current-time).
  await io();

  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}
