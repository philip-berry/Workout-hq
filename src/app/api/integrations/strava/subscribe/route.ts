import type { NextRequest } from "next/server";
import { createSubscription, getConnection, listSubscriptions } from "@/lib/integrations/strava";
import { guard, json } from "@/lib/integrations/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const callback = (req: NextRequest) => `${req.nextUrl.origin}/api/integrations/strava/webhook`;

/** Whether Strava push updates (webhook) are active for this app. */
export async function GET(req: NextRequest) {
  const g = await guard(req);
  if ("error" in g) return g.error;
  try {
    const subs = await listSubscriptions();
    const sub = subs.find((s) => s.callback_url === callback(req)) ?? null;
    return json({ active: !!sub, other: subs.filter((s) => s !== sub).map((s) => s.callback_url) });
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
}

/** Creates the app's single webhook subscription (Strava allows one per app) and remembers its id. */
export async function POST(req: NextRequest) {
  const g = await guard(req);
  if ("error" in g) return g.error;
  const c = await getConnection(g.db, { userId: g.user.id });
  if (!c) return json({ error: "Connect Strava first" }, 409);
  try {
    const subs = await listSubscriptions();
    const existing = subs.find((s) => s.callback_url === callback(req));
    const id = existing?.id ?? (await createSubscription(callback(req))).id;
    await g.db.from("integration_connections").update({ webhook_subscription_id: String(id) }).eq("id", c.id).eq("user_id", g.user.id);
    return json({ active: true });
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
}
