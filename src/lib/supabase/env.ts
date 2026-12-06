/**
 * Public Supabase settings. Both values are browser-safe by design (the
 * publishable key only grants what RLS allows) and are shipped to every client
 * anyway. They are compiled in as defaults so a deployment works even before
 * the Vercel env vars are set; NEXT_PUBLIC_* env vars always take precedence
 * (local dev, e2e mock, a future dev project).
 * Never put the secret key here: it lives only in SUPABASE_SECRET_KEY.
 */
const DEFAULT_URL = "https://erhsmgnajzogbgxmwyza.supabase.co";
const DEFAULT_PUBLISHABLE_KEY = "sb_publishable_4wxowF6n6sD3pi26HCfxJg_LsTPc5j0"; // gitleaks:allow (public key)

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_URL;
export const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || DEFAULT_PUBLISHABLE_KEY;

export function assertPublicEnv() {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  }
}
