import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./env";

/**
 * Privileged client for server routes ONLY: the external API (/api/v1, filtered by
 * the credential's user_id) and integrations (/api/integrations, filtered by the
 * signed-in user's id or the webhook's connected athlete).
 * Never import from client components. Never expose the key.
 */
export function getAdminClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key || !SUPABASE_URL) return null;
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
