import type { NextRequest } from "next/server";
import { getConnection, revoke } from "@/lib/integrations/strava";
import { guard, json } from "@/lib/integrations/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Revokes access on Strava and forgets the tokens. Synced activities are kept. */
export async function POST(req: NextRequest) {
  const g = await guard(req);
  if ("error" in g) return g.error;
  const c = await getConnection(g.db, { userId: g.user.id });
  if (!c) return json({ ok: true });
  await revoke(g.db, c, true);
  return json({ ok: true });
}
