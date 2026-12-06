"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActivityCategory, AnyCategory } from "@/lib/activities/categories";
import { draftToActivityRow, draftToSetRows } from "./mapping";
import type { DraftBlock, WorkoutDraft } from "./types";

/**
 * Offline-first draft store. The active workout lives in localStorage (keyed by
 * user) and is synced to Supabase opportunistically. Rows use client-generated
 * ids so retries are idempotent and cannot create duplicates.
 */
const KEY = (userId: string) => `whq:draft:v1:${userId}`;
const PREFIX = "whq:";

type Listener = () => void;
const listeners = new Set<Listener>();
let cache: { userId: string; draft: WorkoutDraft | null } | null = null;

export function uid(): string {
  return crypto.randomUUID();
}

function read(userId: string): WorkoutDraft | null {
  if (cache?.userId === userId) return cache.draft;
  let draft: WorkoutDraft | null = null;
  try {
    const raw = localStorage.getItem(KEY(userId));
    draft = raw ? (JSON.parse(raw) as WorkoutDraft) : null;
  } catch {
    draft = null;
  }
  cache = { userId, draft };
  return draft;
}

function write(userId: string, draft: WorkoutDraft | null) {
  cache = { userId, draft };
  try {
    if (draft) localStorage.setItem(KEY(userId), JSON.stringify(draft));
    else localStorage.removeItem(KEY(userId));
  } catch {
    // storage full or unavailable; keep in-memory copy
  }
  listeners.forEach((l) => l());
}

export const draftStore = {
  subscribe(l: Listener) {
    listeners.add(l);
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith(PREFIX)) {
        cache = null;
        l();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  },
  get: read,
  set(userId: string, draft: WorkoutDraft | null) {
    write(userId, draft);
  },
  update(userId: string, fn: (d: WorkoutDraft) => WorkoutDraft) {
    const cur = read(userId);
    if (!cur) return;
    const next = fn(structuredClone(cur));
    next.version = cur.version + 1;
    next.updatedAt = new Date().toISOString();
    write(userId, next);
  },
  clear(userId: string) {
    write(userId, null);
  },
};

/** Remove all Workout HQ local data (on sign-out). */
export function clearLocalUserData() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {}
  cache = null;
  listeners.forEach((l) => l());
}

export function newDraft(opts: {
  userId: string;
  category: ActivityCategory | AnyCategory;
  title?: string;
  mode?: WorkoutDraft["mode"];
  blocks?: DraftBlock[];
  metrics?: Record<string, unknown>;
  plannedWorkoutId?: string | null;
  startedAt?: string;
  restDefaultS?: number;
}): WorkoutDraft {
  const now = new Date().toISOString();
  return {
    id: uid(),
    userId: opts.userId,
    category: opts.category,
    title: opts.title ?? opts.category,
    mode: opts.mode ?? "live",
    startedAt: opts.startedAt ?? now,
    status: "active",
    pausedAt: null,
    pausedSeconds: 0,
    endedAt: null,
    manualDurationS: null,
    blocks: opts.blocks ?? [],
    metrics: opts.metrics ?? {},
    notes: "",
    plannedWorkoutId: opts.plannedWorkoutId ?? null,
    rest: null,
    restDefaultS: opts.restDefaultS ?? 90,
    version: 1,
    syncedVersion: 0,
    lastSyncError: null,
    lastSyncedAt: null,
    updatedAt: now,
  };
}

let syncing: Promise<void> | null = null;

/**
 * Push the draft to Supabase: upsert activity, replace its sets.
 * Concurrent calls are serialised; failure leaves the draft pending.
 */
export async function syncDraft(db: SupabaseClient, userId: string): Promise<{ ok: boolean; error?: string }> {
  if (syncing) await syncing.catch(() => {});
  const d = read(userId);
  if (!d) return { ok: true };
  if (d.syncedVersion >= d.version) return { ok: true };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ok: false, error: "offline" };
  }
  const version = d.version;
  let result: { ok: boolean; error?: string } = { ok: true };
  syncing = (async () => {
    try {
      const act = draftToActivityRow(d);
      const { error: aErr } = await db.from("activities").upsert(act, { onConflict: "id" });
      if (aErr) throw aErr;
      const rows = draftToSetRows(d);
      const { error: dErr } = await db.from("activity_sets").delete().eq("activity_id", d.id).eq("user_id", userId);
      if (dErr) throw dErr;
      if (rows.length) {
        const { error: sErr } = await db.from("activity_sets").insert(rows);
        if (sErr) throw sErr;
      }
      const cur = read(userId);
      if (cur && cur.id === d.id) {
        write(userId, { ...cur, syncedVersion: Math.max(cur.syncedVersion, version), lastSyncError: null, lastSyncedAt: new Date().toISOString() });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "Sync failed";
      const cur = read(userId);
      if (cur && cur.id === d.id) write(userId, { ...cur, lastSyncError: msg });
      result = { ok: false, error: msg };
    }
  })();
  await syncing;
  syncing = null;
  return result;
}
