"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { draftStore, syncDraft } from "@/lib/workout/store";
import type { WorkoutDraft } from "@/lib/workout/types";

export function useDraft(userId: string) {
  const draft = useSyncExternalStore(
    draftStore.subscribe,
    () => draftStore.get(userId),
    () => null,
  );
  const update = useCallback((fn: (d: WorkoutDraft) => WorkoutDraft) => draftStore.update(userId, fn), [userId]);
  return { draft, update };
}

/** Debounced background sync + retry on reconnect/visibility. */
export function useDraftSync(userId: string, draft: WorkoutDraft | null, delayMs = 1500) {
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const pending = !!draft && draft.syncedVersion < draft.version;

  const flush = useCallback(async () => {
    setSyncing(true);
    const r = await syncDraft(getSupabase(), userId);
    setSyncing(false);
    return r;
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync with browser state
    setOnline(navigator.onLine);
    const on = () => {
      setOnline(true);
      void flush();
    };
    const off = () => setOnline(false);
    const vis = () => document.visibilityState === "visible" && void flush();
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [flush]);

  useEffect(() => {
    if (!pending || !draft || draft.mode === "manual" || draft.mode === "edit") return;
    const t = setTimeout(() => void flush(), delayMs);
    return () => clearTimeout(t);
  }, [pending, draft, delayMs, flush]);

  // retry failed syncs periodically
  useEffect(() => {
    if (!draft?.lastSyncError || draft.mode !== "live") return;
    const t = setInterval(() => void flush(), 15000);
    return () => clearInterval(t);
  }, [draft?.lastSyncError, draft?.mode, flush]);

  return { online, syncing, pending, flush, error: draft?.lastSyncError ?? null };
}

/** Re-render every `ms` (timer display only; values come from timestamps). */
export function useTick(ms = 1000, enabled = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms, enabled]);
  return now;
}
