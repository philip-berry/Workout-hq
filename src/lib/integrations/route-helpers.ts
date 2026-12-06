import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { stravaConfig } from "./strava";

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

/** Signed-in user from the session cookie (RLS client), or null. */
export async function sessionUser() {
  const sb = await createSupabaseServer();
  const { data } = await sb.auth.getUser();
  return data.user ?? null;
}

/** Reject cross-site POSTs to cookie-authenticated endpoints. */
export function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  return !origin || origin === req.nextUrl.origin;
}

/** Common guard for user-initiated integration endpoints. */
export async function guard(req: NextRequest) {
  if (req.method !== "GET" && !sameOrigin(req)) return { error: json({ error: "Cross-site request refused" }, 403) } as const;
  const user = await sessionUser();
  if (!user) return { error: json({ error: "Sign in first" }, 401) } as const;
  if (!stravaConfig()) return { error: json({ error: "Strava is not configured on the server (STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET)." }, 503) } as const;
  const db = getAdminClient();
  if (!db) return { error: json({ error: "Server is missing SUPABASE_SECRET_KEY" }, 503) } as const;
  return { user, db } as const;
}
