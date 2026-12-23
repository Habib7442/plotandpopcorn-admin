import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Service-role client: bypasses RLS. Server only, and only for things the
 * user's session cannot do:
 *  - inviting users (auth admin API), after the caller is verified as admin
 *  - logging failed sign-ins (there is no session yet)
 *  - later: cron, preview-token lookups, the optional API
 * Returns null when the key is not configured.
 */
export function createServiceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient(publicEnv.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
