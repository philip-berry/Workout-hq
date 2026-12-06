// Minimal in-memory stand-in for Supabase Auth + PostgREST, for E2E tests only.
// Simulates the CURRENT production schema (foundation migration NOT applied).
import http from "node:http";

const PORT = Number(process.env.MOCK_SUPABASE_PORT ?? 54399);
const USER = { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "e2e@example.test", user_metadata: {}, app_metadata: {}, created_at: new Date().toISOString() };
const TOKEN = "e2e-access-token";
const TABLES = { activities: [], activity_sets: [], recovery_checkins: [], workout_sessions: [], workout_import_rows: [] };
const BASE_TABLES = Object.keys(TABLES);
const PK = { workout_import_rows: ["user_id", "source", "row_number"], recovery_checkins: ["user_id", "date"] };

function session() {
  const now = Math.floor(Date.now() / 1000);
  return { access_token: TOKEN, refresh_token: "e2e-refresh", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user: USER };
}
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range", ...headers });
  res.end(body === undefined ? "" : JSON.stringify(body));
};
const authed = (req) => (req.headers.authorization ?? "") === `Bearer ${TOKEN}`;

function matches(row, key, expr) {
  const [op, ...rest] = expr.split(".");
  const val = rest.join(".");
  const v = row[key];
  switch (op) {
    case "eq": return String(v) === val;
    case "neq": return String(v) !== val;
    case "gte": return String(v) >= val;
    case "gt": return String(v) > val;
    case "lt": return String(v) < val;
    case "lte": return String(v) <= val;
    case "in": return val.replace(/^\(|\)$/g, "").split(",").map((x) => x.replace(/^"|"$/g, "")).includes(String(v));
    case "ilike": {
      const re = new RegExp("^" + val.replace(/[.+?^${}()|[\]]/g, "\\$&").replace(/\\\\([%_\\])/g, "$1").replace(/(?<!\\)%/g, ".*").replace(/\*/g, ".*") + "$", "i");
      return re.test(String(v ?? ""));
    }
    default: return true;
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204);
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let body = "";
  for await (const c of req) body += c;
  const json = body ? JSON.parse(body) : null;

  if (url.pathname === "/__reset") { for (const k of Object.keys(TABLES)) { if (BASE_TABLES.includes(k)) TABLES[k] = []; else delete TABLES[k]; } USER.user_metadata = {}; return send(res, 200, { ok: true }); }
  if (url.pathname === "/__dump") return send(res, 200, TABLES);
  // Opt-in tables from later migrations (the default mock mirrors the pre-migration schema).
  if (url.pathname.startsWith("/__enable/")) { const t = url.pathname.slice(10); if (/^\w+$/.test(t) && !(t in TABLES)) TABLES[t] = []; return send(res, 200, { ok: true }); }
  if (url.pathname === "/auth/v1/token") return send(res, 200, session());
  if (url.pathname === "/auth/v1/logout") return send(res, 204);
  if (url.pathname === "/auth/v1/user") {
    if (!authed(req)) return send(res, 401, { message: "invalid JWT" });
    if (req.method === "PUT") USER.user_metadata = { ...USER.user_metadata, ...(json?.data ?? {}) };
    return send(res, 200, USER);
  }
  const m = url.pathname.match(/^\/rest\/v1\/(\w+)$/);
  if (!m) return send(res, 404, { message: "not found" });
  const table = m[1];
  if (!(table in TABLES)) return send(res, 404, { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` });
  if (!authed(req)) return send(res, 401, { message: "no auth" });

  const filters = [...url.searchParams.entries()].filter(([k]) => !["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k));
  const filtered = () => TABLES[table].filter((r) => r.user_id === USER.id && filters.every(([k, v]) => matches(r, k, v)));
  const prefer = req.headers.prefer ?? "";
  const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");

  if (req.method === "GET" || req.method === "HEAD") {
    let rows = filtered();
    const order = url.searchParams.get("order");
    if (order) {
      const [col, dir] = order.split(",")[0].split(".");
      rows = [...rows].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (dir === "desc" ? -1 : 1));
    }
    const total = rows.length;
    const off = Number(url.searchParams.get("offset") ?? 0);
    const lim = url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : undefined;
    rows = rows.slice(off, lim != null ? off + lim : undefined);
    const headers = { "content-range": `${off}-${off + rows.length - 1}/${prefer.includes("count") ? total : "*"}` };
    if (req.method === "HEAD") return send(res, 200, undefined, headers);
    if (single) return rows.length === 1 ? send(res, 200, rows[0], headers) : send(res, 406, { code: "PGRST116", message: "no rows" });
    return send(res, 200, rows, headers);
  }
  if (req.method === "POST") {
    const items = Array.isArray(json) ? json : [json];
    const keyCols = url.searchParams.get("on_conflict")?.split(",") ?? PK[table] ?? ["id"];
    const out = [];
    for (const it of items) {
      if (it.user_id !== USER.id) return send(res, 403, { code: "42501", message: "new row violates row-level security policy" });
      // mirror production: notes is NOT NULL DEFAULT '' on activities / activity_sets
      if ((table === "activities" || table === "activity_sets") && it.notes === null) return send(res, 400, { code: "23502", message: `null value in column "notes" of relation "${table}" violates not-null constraint` });
      const row = { id: it.id ?? crypto.randomUUID(), ...(table === "activities" || table === "activity_sets" ? { notes: "" } : {}), ...it };
      const idx = TABLES[table].findIndex((r) => keyCols.every((k) => String(r[k]) === String(row[k])));
      if (idx >= 0) {
        if (prefer.includes("ignore-duplicates")) continue;
        if (prefer.includes("merge-duplicates")) { TABLES[table][idx] = { ...TABLES[table][idx], ...row }; out.push(TABLES[table][idx]); continue; }
        return send(res, 409, { code: "23505", message: "duplicate key value violates unique constraint" });
      }
      TABLES[table].push(row);
      out.push(row);
    }
    if (prefer.includes("return=representation")) return single ? send(res, 201, out[0]) : send(res, 201, out);
    return send(res, 201);
  }
  if (req.method === "PATCH") {
    const rows = filtered();
    rows.forEach((r) => Object.assign(r, json));
    return single ? send(res, 200, rows[0]) : send(res, 200, rows);
  }
  if (req.method === "DELETE") {
    const del = new Set(filtered());
    TABLES[table] = TABLES[table].filter((r) => !del.has(r));
    return send(res, 204);
  }
  send(res, 405, { message: "method" });
});
server.listen(PORT, "127.0.0.1", () => console.log(`mock supabase on ${PORT}`));
