import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { getAdminClient } from "@/lib/supabase/admin";
import { accessToken, getConnection, importActivityById, markStravaDeleted, revoke, safeEqual, stravaConfig } from "@/lib/integrations/strava";
import { json } from "@/lib/integrations/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Strava's subscription validation handshake. */
export function GET(req: NextRequest) {
  const cfg = stravaConfig();
  const p = req.nextUrl.searchParams;
  const token = p.get("hub.verify_token") ?? "";
  if (!cfg?.verifyToken || p.get("hub.mode") !== "subscribe" || !safeEqual(token, cfg.verifyToken)) return json({ error: "forbidden" }, 403);
  return json({ "hub.challenge": p.get("hub.challenge") ?? "" });
}

const event = z.object({
  object_type: z.enum(["activity", "athlete"]),
  object_id: z.union([z.number(), z.string()]).transform(String).pipe(z.string().regex(/^\d{1,20}$/)),
  aspect_type: z.enum(["create", "update", "delete"]),
  owner_id: z.union([z.number(), z.string()]).transform(String).pipe(z.string().regex(/^\d{1,20}$/)),
  subscription_id: z.union([z.number(), z.string()]).transform(String),
  updates: z.record(z.string(), z.unknown()).optional(),
  event_time: z.number().optional(),
});

/**
 * Event receiver. Strava does not sign events, so an event is treated only as a hint:
 * - it must name a connected athlete and our stored subscription id;
 * - creates/updates are re-fetched from Strava with the athlete's own token;
 * - deletes are confirmed by Strava returning 404, and only mark the activity (never delete);
 * - deauthorizations are confirmed by the token no longer working.
 * Always answers 200 quickly; work runs after the response.
 */
export async function POST(req: NextRequest) {
  const parsed = event.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ ok: true });
  const e = parsed.data;
  after(() => handle(e).catch((err) => console.error("strava webhook", (err as Error).message)));
  return json({ ok: true });
}

async function handle(e: z.infer<typeof event>) {
  const db = getAdminClient();
  if (!db || !stravaConfig()) return;
  const c = await getConnection(db, { athleteId: e.owner_id });
  if (!c || c.status === "revoked") return;
  const sub = await db.from("integration_connections").select("webhook_subscription_id").eq("id", c.id).eq("user_id", c.user_id).single();
  if (!sub.data?.webhook_subscription_id || sub.data.webhook_subscription_id !== e.subscription_id) return;

  const log = await db
    .from("integration_events")
    .insert({ provider: "strava", user_id: c.user_id, object_type: e.object_type, object_id: e.object_id, aspect_type: e.aspect_type, payload: e })
    .select("id")
    .single();
  const finish = (result: string, error?: string) =>
    log.data && db.from("integration_events").update({ processed_at: new Date().toISOString(), result, error: error ?? null }).eq("id", log.data.id).eq("user_id", c.user_id);

  try {
    if (e.object_type === "athlete") {
      if (e.updates?.authorized === "false" || e.updates?.authorized === false) {
        const stillValid = await accessToken(db, c).then(
          (t) => fetch("https://www.strava.com/api/v3/athlete", { headers: { authorization: `Bearer ${t}` } }).then((r) => r.ok),
          () => false,
        );
        if (stillValid) return void (await finish("ignored: token still valid"));
        await revoke(db, c, false);
        return void (await finish("revoked"));
      }
      return void (await finish("ignored"));
    }
    if (e.aspect_type === "delete") {
      const gone = await importActivityById(db, c, e.object_id).then(() => false, (err: Error) => /\(404\)/.test(err.message));
      if (!gone) return void (await finish("ignored: still exists"));
      const n = await markStravaDeleted(db, c.user_id, e.object_id);
      return void (await finish(`marked deleted (${n})`));
    }
    const r = await importActivityById(db, c, e.object_id);
    await finish(r);
  } catch (err) {
    await finish("error", (err as Error).message.slice(0, 500));
  }
}
