import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { authorizeUrl } from "@/lib/integrations/strava";
import { guard } from "@/lib/integrations/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Starts Strava OAuth. A random state bound to an httpOnly cookie prevents CSRF. */
export async function GET(req: NextRequest) {
  const g = await guard(req);
  if ("error" in g) return g.error;
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(`${req.nextUrl.origin}/api/integrations/strava/callback`, state));
  res.cookies.set("whq_strava_state", state, { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/api/integrations/strava", maxAge: 600 });
  return res;
}
