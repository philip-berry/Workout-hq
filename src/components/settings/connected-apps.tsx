"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Apple, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";

interface Conn { status: string; display_name: string | null; last_sync_at: string | null; last_error: string | null; webhook_subscription_id: string | null; connected_at: string }

const MESSAGES: Record<string, string> = {
  connected: "Strava connected. Syncing your recent activities…",
  denied: "Strava access was not granted.",
  missing_scope: "Please allow access to your activities (including private ones) so they can sync.",
  state_mismatch: "That sign-in link expired. Please try again.",
  error: "Strava connection failed. Please try again.",
};

async function post(path: string, body?: unknown) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j;
}

export function ConnectedApps() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const conn = useQuery({
    queryKey: ["strava-connection"],
    queryFn: async () => {
      const r = await getSupabase().from("integration_connections").select("status,display_name,last_sync_at,last_error,webhook_subscription_id,connected_at").eq("provider", "strava").maybeSingle();
      if (r.error) return { missingTable: true as const, conn: null };
      return { missingTable: false as const, conn: r.data as Conn | null };
    },
  });
  const c = conn.data?.conn && conn.data.conn.status !== "revoked" ? conn.data.conn : null;

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(label);
    setMsg(null);
    try { setMsg(await fn()); } catch (e) { setMsg((e as Error).message); }
    setBusy(null);
    void qc.invalidateQueries({ queryKey: ["strava-connection"] });
    void qc.invalidateQueries({ queryKey: ["history-all-acts"] });
  }
  const syncRecent = () => run("sync", async () => {
    const r = await post("/api/integrations/strava/sync", { mode: "recent" });
    return `Synced ${r.fetched} activities: ${r.created} new, ${r.merged} matched to existing workouts, ${r.updated} updated.`;
  });
  const backfill = () => run("backfill", async () => {
    let before: number | undefined, total = { fetched: 0, created: 0, merged: 0 };
    for (let i = 0; i < 30; i++) {
      const r = await post("/api/integrations/strava/sync", { mode: "backfill", before });
      total = { fetched: total.fetched + r.fetched, created: total.created + r.created, merged: total.merged + r.merged };
      setMsg(`Importing history… ${total.fetched} activities so far`);
      if (!r.next) break;
      before = r.next;
    }
    return `History imported: ${total.fetched} activities (${total.created} new, ${total.merged} matched to existing workouts).`;
  });
  const enablePush = () => run("push", async () => { await post("/api/integrations/strava/subscribe"); return "Automatic updates are on. New, edited and deleted Strava activities will update the app within a minute."; });
  const disconnect = () => {
    if (!confirm("Disconnect Strava? Activities already synced stay in Workout HQ.")) return;
    void run("disconnect", async () => { await post("/api/integrations/strava/disconnect"); return "Strava disconnected."; });
  };

  // After returning from Strava: show the result and run a first sync.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("strava");
    if (!p) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time message from the OAuth redirect
    setMsg(MESSAGES[p] ?? null);
    if (p === "connected") void syncRecent().then(() => enablePush());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (conn.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="space-y-3" id="connected-apps">
      <div className="rounded-2xl bg-card p-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl" style={{ background: "color-mix(in oklch, #fc4c02 18%, transparent)", color: "#fc4c02" }}><Activity className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Strava</p>
            <p className="truncate text-xs text-muted-foreground">
              {conn.data?.missingTable ? "Needs the integrations database migration" : c ? `Connected${c.display_name ? ` as ${c.display_name}` : ""} · ${c.last_sync_at ? `last sync ${new Date(c.last_sync_at).toLocaleString()}` : "not synced yet"}` : "Runs, rides, swims and workouts"}
            </p>
          </div>
        </div>
        {c?.last_error && <p className="mt-2 text-xs text-destructive">Last error: {c.last_error}</p>}
        {!conn.data?.missingTable && (
          c ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={syncRecent} disabled={!!busy} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-secondary text-sm font-semibold disabled:opacity-60"><RefreshCw className={busy === "sync" ? "size-4 animate-spin" : "size-4"} />Sync now</button>
              <button type="button" onClick={backfill} disabled={!!busy} className="h-11 rounded-xl bg-secondary text-sm font-semibold disabled:opacity-60">Import full history</button>
              {!c.webhook_subscription_id && <button type="button" onClick={enablePush} disabled={!!busy} className="col-span-2 h-11 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-60">Turn on automatic updates</button>}
              <button type="button" onClick={disconnect} disabled={!!busy} className="col-span-2 h-10 text-sm text-destructive">Disconnect</button>
            </div>
          ) : (
            <a href="/api/integrations/strava/connect" className="mt-3 flex h-12 items-center justify-center rounded-xl text-sm font-semibold text-white" style={{ background: "#fc4c02" }}>Connect with Strava</a>
          )
        )}
        {c?.webhook_subscription_id && <p className="mt-2 text-xs text-muted-foreground">Automatic updates on: changes in Strava appear here within about a minute.</p>}
        {msg && <p role="status" className="mt-2 text-sm text-muted-foreground">{msg}</p>}
      </div>

      <div className="rounded-2xl bg-card p-4 text-sm">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-secondary"><Apple className="size-5" /></span>
          <p className="font-semibold">Apple Health</p>
        </div>
        <p className="mt-2 text-muted-foreground">
          iPhone web apps can’t read Apple Health directly. To bring Health workouts in, open the Strava app → Settings → Applications, Services and Devices → Health, and turn on workout import. Workouts then flow Apple Health → Strava → Workout HQ automatically, and are matched to sessions you already logged here instead of being duplicated.
        </p>
      </div>
    </div>
  );
}
