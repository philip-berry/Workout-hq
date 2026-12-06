import type { NextRequest } from "next/server";
import { z } from "zod";
import { getConnection, syncPass } from "@/lib/integrations/strava";
import { guard, json } from "@/lib/integrations/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.object({ mode: z.enum(["recent", "backfill"]).default("recent"), before: z.number().int().positive().optional() });

/**
 * recent: everything since the last sync (minus a 2-day overlap), or the last 30 days on first sync.
 * backfill: one bounded page-walk back in time from `before`; call again with the returned cursor.
 */
export async function POST(req: NextRequest) {
  const g = await guard(req);
  if ("error" in g) return g.error;
  const parsed = body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ error: "Invalid request" }, 400);
  const c = await getConnection(g.db, { userId: g.user.id });
  if (!c || c.status === "revoked") return json({ error: "Strava is not connected" }, 409);
  try {
    if (parsed.data.mode === "recent") {
      const since = c.last_sync_at ? Date.parse(c.last_sync_at) - 2 * 86400_000 : Date.now() - 30 * 86400_000;
      const r = await syncPass(g.db, c, { after: since / 1000, pages: 3 });
      return json(r);
    }
    const r = await syncPass(g.db, c, { before: parsed.data.before ?? Date.now() / 1000, pages: 2 });
    return json({ ...r, next: r.done || r.oldest == null ? null : r.oldest });
  } catch (e) {
    const msg = (e as Error).message;
    await g.db.from("integration_connections").update({ last_error: msg.slice(0, 500) }).eq("id", c.id).eq("user_id", g.user.id);
    return json({ error: msg }, 502);
  }
}
