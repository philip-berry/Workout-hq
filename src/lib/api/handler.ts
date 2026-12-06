import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { getAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServer } from "@/lib/supabase/server";
import { hasScope, looksLikeToken, sha256Hex, type ApiScope } from "./tokens";

export interface ApiContext {
  db: SupabaseClient;
  userId: string;
  credentialId: string | null;
  scopes: readonly string[];
  req: NextRequest;
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export function jsonError(status: number, code: string, message: string, details?: unknown) {
  return NextResponse.json({ error: { code, message, ...(details ? { details } : {}) } }, { status, headers: { "Cache-Control": "no-store" } });
}

// ---- rate limiting (per credential/user, per server instance) -------------
// Vercel may run several instances, so this is a best-effort guard, not a
// global quota. See docs/integration.md.
const WINDOW_MS = 60_000;
const LIMIT = 120;
const hits = new Map<string, { start: number; n: number }>();
function rateLimited(key: string): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || now - h.start > WINDOW_MS) {
    hits.set(key, { start: now, n: 1 });
    return false;
  }
  h.n++;
  return h.n > LIMIT;
}

async function authenticate(req: NextRequest): Promise<Omit<ApiContext, "req">> {
  const auth = req.headers.get("authorization") ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (!looksLikeToken(token)) throw new ApiError(401, "invalid_token", "Malformed API credential");
    const admin = getAdminClient();
    if (!admin) throw new ApiError(503, "integration_unavailable", "External API is not configured on this deployment");
    const { data, error } = await admin
      .from("api_credentials")
      .select("id,user_id,scopes,revoked_at,expires_at")
      .eq("token_hash", await sha256Hex(token))
      .maybeSingle();
    if (error) throw new ApiError(503, "integration_unavailable", "Credential store unavailable");
    if (!data || data.revoked_at || (data.expires_at && Date.parse(data.expires_at) < Date.now())) {
      throw new ApiError(401, "invalid_token", "Credential is invalid, revoked or expired");
    }
    void admin.from("api_credentials").update({ last_used_at: new Date().toISOString() }).eq("id", data.id).then(() => {});
    return { db: admin, userId: data.user_id, credentialId: data.id, scopes: data.scopes ?? [] };
  }
  // First-party: the signed-in browser session (RLS-enforced client, all scopes).
  const db = await createSupabaseServer();
  const { data } = await db.auth.getUser();
  if (!data.user) throw new ApiError(401, "unauthenticated", "Sign in or provide a Bearer API credential");
  return { db, userId: data.user.id, credentialId: null, scopes: ["*"] };
}

export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "invalid_json", "Request body must be valid JSON");
  }
  return schema.parse(raw);
}

export function pagination(req: NextRequest, max = 100) {
  const sp = req.nextUrl.searchParams;
  const limit = Math.min(max, Math.max(1, Number(sp.get("limit") ?? 25) || 25));
  const offset = Math.max(0, Number(sp.get("offset") ?? 0) || 0);
  return { limit, offset };
}

type Handler = (ctx: ApiContext) => Promise<unknown>;

/**
 * Wraps a v1 handler: authentication, scope check, rate limit, idempotency
 * (for writes with Idempotency-Key), audit logging and consistent errors.
 * Every query in a handler MUST filter by ctx.userId (the admin client
 * bypasses RLS).
 */
export function v1(scope: ApiScope, handler: Handler, opts: { write?: boolean; action?: string } = {}) {
  return async (req: NextRequest): Promise<Response> => {
    let ctx: ApiContext | null = null;
    let status = 200;
    try {
      const a = await authenticate(req);
      ctx = { ...a, req };
      if (!(a.scopes.includes("*") || hasScope(a.scopes, scope))) throw new ApiError(403, "insufficient_scope", `Requires scope ${scope}`);
      if (rateLimited(a.credentialId ?? a.userId)) throw new ApiError(429, "rate_limited", "Too many requests; retry in a minute");

      const idemKey = opts.write ? req.headers.get("idempotency-key") : null;
      const admin = idemKey ? getAdminClient() : null;
      let reqHash = "";
      if (idemKey && admin) {
        if (idemKey.length > 200) throw new ApiError(400, "invalid_idempotency_key", "Idempotency-Key too long");
        const bodyText = await req.clone().text();
        reqHash = await sha256Hex(`${req.method} ${req.nextUrl.pathname} ${bodyText}`);
        const prior = await admin.from("api_idempotency_keys").select("request_hash,status,response").eq("user_id", a.userId).eq("key", idemKey).maybeSingle();
        if (prior.data) {
          if (prior.data.request_hash !== reqHash) throw new ApiError(409, "idempotency_conflict", "Idempotency-Key reused with a different request");
          return NextResponse.json(prior.data.response, { status: prior.data.status, headers: { "Idempotent-Replay": "true", "Cache-Control": "no-store" } });
        }
      }

      const out = await handler(ctx);
      status = out instanceof Response ? out.status : opts.write ? 201 : 200;
      if (out instanceof Response) return out;
      if (idemKey && admin) {
        await admin.from("api_idempotency_keys").insert({ user_id: a.userId, key: idemKey, request_hash: reqHash, status, response: out });
      }
      return NextResponse.json(out, { status, headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      if (e instanceof ApiError) {
        status = e.status;
        return jsonError(e.status, e.code, e.message, e.details);
      }
      if (e instanceof ZodError) {
        status = 422;
        return jsonError(422, "validation_failed", "Request validation failed", e.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
      }
      status = 500;
      console.error("api_v1_error", req.method, req.nextUrl.pathname, e instanceof Error ? e.message : e);
      return jsonError(500, "internal_error", "Unexpected error");
    } finally {
      if (ctx?.credentialId) {
        const admin = getAdminClient();
        void admin
          ?.from("audit_events")
          .insert({
            user_id: ctx.userId,
            credential_id: ctx.credentialId,
            action: opts.action ?? `${req.method} ${scope}`,
            resource: req.nextUrl.pathname,
            status,
            ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
          })
          .then(() => {});
      }
    }
  };
}

export function dbError(e: { message: string; code?: string } | null): never | void {
  if (!e) return;
  if (e.code === "PGRST205" || e.code === "42P01") throw new ApiError(501, "not_migrated", "This feature requires the foundation database migration");
  throw new ApiError(500, "database_error", "Database error");
}
