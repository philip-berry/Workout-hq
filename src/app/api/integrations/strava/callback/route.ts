import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, safeEqual, saveConnection } from "@/lib/integrations/strava";
import { guard } from "@/lib/integrations/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const back = (q: string) => {
    const res = NextResponse.redirect(`${req.nextUrl.origin}/settings?strava=${q}#connected-apps`);
    res.cookies.delete({ name: "whq_strava_state", path: "/api/integrations/strava" });
    return res;
  };
  const g = await guard(req);
  if ("error" in g) return g.error;
  const p = req.nextUrl.searchParams;
  const state = req.cookies.get("whq_strava_state")?.value;
  if (!state || !safeEqual(state, p.get("state") ?? "")) return back("state_mismatch");
  if (p.get("error")) return back("denied");
  const scope = p.get("scope") ?? "";
  if (!scope.split(",").some((s) => s === "activity:read_all" || s === "activity:read")) return back("missing_scope");
  try {
    const t = await exchangeCode(p.get("code") ?? "");
    await saveConnection(g.db, g.user.id, t, scope);
    return back("connected");
  } catch (e) {
    console.error("strava callback", (e as Error).message);
    return back("error");
  }
}
