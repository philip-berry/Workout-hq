"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { getSupabase } from "@/lib/supabase/client";

const STALE_MS = 3 * 3600_000;

/**
 * Safety net beside the webhook: when the app opens and Strava hasn't synced
 * for 3 hours, pull recent activities in the background. Silent on failure.
 */
export function StravaAutoSync() {
  const qc = useQueryClient();
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await getSupabase().from("integration_connections").select("status,last_sync_at").eq("provider", "strava").maybeSingle();
      if (cancelled || r.error || !r.data || r.data.status === "revoked") return;
      if (r.data.last_sync_at && Date.now() - Date.parse(r.data.last_sync_at) < STALE_MS) return;
      const res = await fetch("/api/integrations/strava/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "recent" }) });
      if (!res.ok || cancelled) return;
      const j = await res.json().catch(() => null);
      if (j && (j.created || j.merged || j.updated)) void qc.invalidateQueries();
    })().catch(() => {});
    return () => { cancelled = true; };
  }, [qc]);
  return null;
}
