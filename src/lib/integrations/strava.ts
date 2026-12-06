import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { uuidv5 } from "@/lib/import/ids";
import { DEDUPE_WINDOW_MS, findDuplicate, mapStravaActivity, mergeIntoExisting, type ExistingActivity, type StravaActivity } from "./strava-map";

/**
 * Server-only Strava client. Every database call here goes through the
 * service-role client and is ALWAYS filtered by an explicit user_id.
 */
const API = "https://www.strava.com/api/v3";
const OAUTH = "https://www.strava.com/oauth";
export const STRAVA_SCOPES = "read,activity:read_all";

export function stravaConfig() {
  const clientId = process.env.STRAVA_CLIENT_ID;
  const clientSecret = process.env.STRAVA_CLIENT_SECRET;
  const verifyToken = process.env.STRAVA_WEBHOOK_VERIFY_TOKEN;
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, verifyToken: verifyToken ?? null };
}

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// --------------------------------------------------------------- token encryption
function key(): Buffer {
  const cfg = stravaConfig();
  const material = process.env.INTEGRATION_TOKEN_KEY || cfg?.clientSecret;
  if (!material) throw new Error("Strava is not configured");
  return createHash("sha256").update(`whq-integration-tokens:${material}`).digest();
}
export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}
export function decryptToken(blob: string): string {
  const [v, iv, tag, data] = blob.split(".");
  if (v !== "v1") throw new Error("Unknown token format");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}

// --------------------------------------------------------------- OAuth
interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  scope?: string;
  athlete?: { id: number; firstname?: string; lastname?: string };
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const cfg = stravaConfig();
  if (!cfg) throw new Error("Strava is not configured");
  const r = await fetch(`${OAUTH}/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...body }),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`Strava token request failed (${r.status})`);
  return (await r.json()) as TokenResponse;
}

export function authorizeUrl(redirectUri: string, state: string) {
  const cfg = stravaConfig();
  if (!cfg) throw new Error("Strava is not configured");
  const u = new URL(`${OAUTH}/authorize`);
  u.search = new URLSearchParams({ client_id: cfg.clientId, response_type: "code", redirect_uri: redirectUri, approval_prompt: "auto", scope: STRAVA_SCOPES, state }).toString();
  return u.toString();
}

export const exchangeCode = (code: string) => tokenRequest({ code, grant_type: "authorization_code" });

export interface Connection {
  id: string;
  user_id: string;
  external_user_id: string;
  status: string;
  last_sync_at: string | null;
}

export async function saveConnection(db: SupabaseClient, userId: string, t: TokenResponse, scope: string): Promise<Connection> {
  if (!t.athlete?.id) throw new Error("Strava did not return an athlete");
  const name = [t.athlete.firstname, t.athlete.lastname].filter(Boolean).join(" ") || null;
  // A Strava athlete can be linked to only one account.
  const other = await db.from("integration_connections").select("user_id").eq("provider", "strava").eq("external_user_id", String(t.athlete.id)).maybeSingle();
  if (other.data && other.data.user_id !== userId) throw new Error("This Strava account is already linked to another user");
  const c = await db
    .from("integration_connections")
    .upsert({ user_id: userId, provider: "strava", external_user_id: String(t.athlete.id), display_name: name, scopes: scope, status: "active", last_error: null, connected_at: new Date().toISOString() }, { onConflict: "user_id,provider" })
    .select("id,user_id,external_user_id,status,last_sync_at")
    .single();
  if (c.error) throw new Error(c.error.message);
  await storeTokens(db, c.data as Connection, t);
  return c.data as Connection;
}

async function storeTokens(db: SupabaseClient, c: Connection, t: TokenResponse) {
  const r = await db.from("integration_tokens").upsert({
    connection_id: c.id,
    user_id: c.user_id,
    access_token: encryptToken(t.access_token),
    refresh_token: encryptToken(t.refresh_token),
    expires_at: new Date(t.expires_at * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  });
  if (r.error) throw new Error(r.error.message);
}

export async function getConnection(db: SupabaseClient, by: { userId: string } | { athleteId: string }): Promise<Connection | null> {
  let q = db.from("integration_connections").select("id,user_id,external_user_id,status,last_sync_at").eq("provider", "strava");
  q = "userId" in by ? q.eq("user_id", by.userId) : q.eq("external_user_id", by.athleteId);
  const r = await q.maybeSingle();
  if (r.error) throw new Error(r.error.message);
  return (r.data as Connection | null) ?? null;
}

/** A valid access token, refreshed when it expires within 5 minutes. */
export async function accessToken(db: SupabaseClient, c: Connection): Promise<string> {
  const r = await db.from("integration_tokens").select("access_token,refresh_token,expires_at").eq("connection_id", c.id).eq("user_id", c.user_id).maybeSingle();
  if (r.error) throw new Error(r.error.message);
  if (!r.data) throw new Error("Strava is not connected");
  if (Date.parse(r.data.expires_at) - Date.now() > 5 * 60_000) return decryptToken(r.data.access_token);
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: decryptToken(r.data.refresh_token) });
  await storeTokens(db, c, t);
  return t.access_token;
}

export async function revoke(db: SupabaseClient, c: Connection, deauthorize: boolean) {
  if (deauthorize) {
    try {
      const token = await accessToken(db, c);
      await fetch(`${OAUTH}/deauthorize`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
    } catch {
      // token may already be invalid; we still forget it locally
    }
  }
  await db.from("integration_tokens").delete().eq("connection_id", c.id).eq("user_id", c.user_id);
  await db.from("integration_connections").update({ status: "revoked" }).eq("id", c.id).eq("user_id", c.user_id);
}

async function stravaGet<T>(path: string, token: string): Promise<T> {
  const r = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  if (r.status === 429) throw new Error("Strava rate limit reached; try again in 15 minutes");
  if (!r.ok) throw new Error(`Strava request failed (${r.status})`);
  return (await r.json()) as T;
}

// --------------------------------------------------------------- activity sync
export type UpsertResult = "created" | "merged" | "updated";

const ACT_COLS = "id,category,started_at,duration_seconds,metrics,source,title";

export async function upsertStravaActivity(db: SupabaseClient, userId: string, a: StravaActivity): Promise<UpsertResult> {
  const m = mapStravaActivity(a);
  const id = await uuidv5(`strava|${userId}|${a.id}`);
  const sid = m.external_id;

  // Already linked: our own Strava row, or an imported row we enriched earlier.
  const linked = await db.from("activities").select(ACT_COLS).eq("user_id", userId).or(`id.eq.${id},metrics->strava->>id.eq.${sid}`).limit(1);
  if (linked.error) throw new Error(linked.error.message);
  const cur = linked.data?.[0] as (ExistingActivity & { title: string }) | undefined;
  if (cur) {
    const patch = cur.source === "strava"
      ? { category: m.category, title: m.title, started_at: m.started_at, duration_seconds: m.duration_seconds, metrics: m.metrics }
      : mergeIntoExisting(cur, m);
    const u = await db.from("activities").update(patch).eq("id", cur.id).eq("user_id", userId);
    if (u.error) throw new Error(u.error.message);
    return "updated";
  }

  // Same session already logged (e.g. imported or recorded in this app): enrich it instead of duplicating.
  const t = Date.parse(m.started_at);
  const near = await db
    .from("activities")
    .select(ACT_COLS)
    .eq("user_id", userId)
    .eq("category", m.category)
    .gte("started_at", new Date(t - DEDUPE_WINDOW_MS).toISOString())
    .lte("started_at", new Date(t + DEDUPE_WINDOW_MS).toISOString());
  if (near.error) throw new Error(near.error.message);
  const dup = findDuplicate(m, (near.data ?? []) as ExistingActivity[]);
  if (dup) {
    const u = await db.from("activities").update(mergeIntoExisting(dup, m)).eq("id", dup.id).eq("user_id", userId);
    if (u.error) throw new Error(u.error.message);
    return "merged";
  }

  const ins = await db.from("activities").upsert(
    { id, user_id: userId, category: m.category, title: m.title, started_at: m.started_at, duration_seconds: m.duration_seconds, completed: true, metrics: m.metrics, notes: "", source: "strava", external_id: sid },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (ins.error) throw new Error(ins.error.message);
  return "created";
}

/** Deleted on Strava: keep the row (never delete data), mark it in metrics. */
export async function markStravaDeleted(db: SupabaseClient, userId: string, stravaId: string) {
  const r = await db.from("activities").select("id,metrics").eq("user_id", userId).eq("metrics->strava->>id", stravaId);
  if (r.error) throw new Error(r.error.message);
  for (const row of r.data ?? []) {
    const metrics = { ...(row.metrics ?? {}), strava: { ...((row.metrics?.strava as object) ?? {}), deleted_at: new Date().toISOString() } };
    await db.from("activities").update({ metrics }).eq("id", row.id).eq("user_id", userId);
  }
  return (r.data ?? []).length;
}

export async function importActivityById(db: SupabaseClient, c: Connection, stravaId: string) {
  const token = await accessToken(db, c);
  const a = await stravaGet<StravaActivity>(`/activities/${encodeURIComponent(stravaId)}?include_all_efforts=false`, token);
  return upsertStravaActivity(db, c.user_id, a);
}

export interface SyncResult { fetched: number; created: number; merged: number; updated: number; oldest: number | null; done: boolean }

/**
 * One bounded sync pass (stays within serverless time limits):
 * - mode "recent": activities after `after` (epoch s), up to `pages` pages.
 * - mode "backfill": activities before `before` (epoch s), walking back in time.
 */
export async function syncPass(db: SupabaseClient, c: Connection, opts: { after?: number; before?: number; pages?: number }): Promise<SyncResult> {
  const token = await accessToken(db, c);
  const res: SyncResult = { fetched: 0, created: 0, merged: 0, updated: 0, oldest: null, done: false };
  const pages = Math.min(opts.pages ?? 2, 4);
  for (let page = 1; page <= pages; page++) {
    const q = new URLSearchParams({ per_page: "100", page: String(page) });
    if (opts.after != null) q.set("after", String(Math.floor(opts.after)));
    if (opts.before != null) q.set("before", String(Math.floor(opts.before)));
    const list = await stravaGet<StravaActivity[]>(`/athlete/activities?${q}`, token);
    for (const a of list) {
      res[await upsertStravaActivity(db, c.user_id, a)]++;
      const s = Math.floor(Date.parse(a.start_date) / 1000);
      res.oldest = res.oldest == null ? s : Math.min(res.oldest, s);
    }
    res.fetched += list.length;
    if (list.length < 100) { res.done = true; break; }
  }
  await db.from("integration_connections").update({ last_sync_at: new Date().toISOString(), last_error: null, status: "active" }).eq("id", c.id).eq("user_id", c.user_id);
  return res;
}

// --------------------------------------------------------------- webhook subscription
export async function listSubscriptions() {
  const cfg = stravaConfig();
  if (!cfg) throw new Error("Strava is not configured");
  const r = await fetch(`${API}/push_subscriptions?${new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret })}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`Strava subscription lookup failed (${r.status})`);
  return (await r.json()) as Array<{ id: number; callback_url: string }>;
}

export async function createSubscription(callbackUrl: string) {
  const cfg = stravaConfig();
  if (!cfg?.verifyToken) throw new Error("STRAVA_WEBHOOK_VERIFY_TOKEN is not set");
  const r = await fetch(`${API}/push_subscriptions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret, callback_url: callbackUrl, verify_token: cfg.verifyToken }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Strava subscription failed (${r.status}): ${JSON.stringify(body).slice(0, 300)}`);
  return body as { id: number };
}
