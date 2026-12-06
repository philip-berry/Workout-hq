"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, CloudOff, CloudUpload, Loader2, Pause, Play } from "lucide-react";
import { useUser } from "@/components/providers";
import { useDraft, useDraftSync, useTick } from "@/hooks/use-draft";
import { StrengthEditor } from "@/components/workouts/strength-editor";
import { SwimEditor } from "@/components/workouts/swim-editor";
import { MobilityEditor } from "@/components/workouts/mobility-editor";
import { IntervalEditor } from "@/components/workouts/interval-editor";
import { SessionTimer } from "@/components/workouts/session-timer";
import { MetricsForm } from "@/components/workouts/metrics-form";
import { RestTimer } from "@/components/workouts/rest-timer";
import { DurationInput, NumInput } from "@/components/workouts/num-input";
import { CategoryDot } from "@/components/common/ui-bits";
import { isActivityCategory } from "@/lib/activities/categories";
import { draftStore } from "@/lib/workout/store";
import { elapsedSeconds } from "@/lib/workout/timer";
import { formatDuration } from "@/lib/units";
import { cn } from "@/lib/utils";

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function WorkoutPage() {
  const { user, prefs } = useUser();
  const router = useRouter();
  const qc = useQueryClient();
  const { draft, update } = useDraft(user.id);
  const { online, syncing, pending, flush, error } = useDraftSync(user.id, draft, 999_999_999);
  const live = draft?.mode === "live";
  const now = useTick(1000, !!draft && live && draft.status === "active");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!draft) {
    return (
      <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 text-center">
        <p className="text-muted-foreground">No workout in progress.</p>
        <Link href="/train" className="rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground">Start a workout</Link>
      </div>
    );
  }

  const cat = draft.category;
  const elapsed = elapsedSeconds(draft.startedAt, { now, pausedAt: draft.pausedAt, pausedSeconds: draft.pausedSeconds, endedAt: draft.endedAt });
  const incomplete = draft.blocks.reduce((a, b) => a + b.sets.filter((s) => !s.completedAt).length, 0);

  async function finish() {
    if (!draft) return;
    if (live && incomplete > 0 && !confirm(`${incomplete} set${incomplete > 1 ? "s are" : " is"} not marked complete. Finish anyway? (Incomplete sets are kept as planned.)`)) return;
    setBusy(true);
    setMsg(null);
    const id = draft.id;
    update((d) => {
      if (d.mode === "live") {
        const end = d.pausedAt ?? new Date().toISOString();
        d.endedAt = end;
        d.pausedAt = null;
        d.rest = null;
        delete d.metrics.round_started_at;
      }
      d.status = "finished";
      return d;
    });
    const r = await flush();
    setBusy(false);
    if (r.ok) {
      draftStore.clear(user.id);
      await qc.invalidateQueries();
      router.replace(`/history/${id}?done=1`);
    } else {
      setMsg(r.error === "offline" ? "You're offline. The workout is saved on this device and will sync automatically when you reconnect." : `Couldn't sync yet (${r.error}). It's saved on this device and will retry.`);
    }
  }

  function discard() {
    if (!draft) return;
    const msgText = draft.mode === "edit" ? "Discard your changes?" : draft.syncedVersion > 0 ? "Discard this workout? Anything already synced stays in History as an incomplete activity — delete it there if needed." : "Discard this workout?";
    if (!confirm(msgText)) return;
    draftStore.clear(user.id);
    router.replace(draft.mode === "edit" ? `/history/${draft.id}` : "/train");
  }

  const togglePause = () =>
    update((d) => {
      if (d.status === "paused" && d.pausedAt) {
        d.pausedSeconds += Math.round((Date.now() - Date.parse(d.pausedAt)) / 1000);
        d.pausedAt = null;
        d.status = "active";
        if (d.rest) d.rest = null;
      } else {
        d.pausedAt = new Date().toISOString();
        d.status = "paused";
      }
      return d;
    });

  const setMetric = (k: string, v: unknown) => update((d) => { if (v === undefined) delete d.metrics[k]; else d.metrics[k] = v; return d; });

  return (
    <div className="pb-28">
      <div className="sticky top-0 z-30 -mx-4 border-b bg-background/90 px-4 pb-3 pt-3 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <Link href="/today" aria-label="Minimise workout" className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <ChevronDown className="size-5" />
          </Link>
          <CategoryDot category={cat} />
          <input
            aria-label="Workout title"
            value={draft.title}
            onChange={(e) => update((d) => { d.title = e.target.value; return d; })}
            className="min-w-0 flex-1 bg-transparent text-xl font-bold outline-none"
          />
          <SyncPill online={online} syncing={syncing} pending={pending} error={error} live={live} />
        </div>
        {live ? (
          <div className="mt-2 flex items-center justify-between">
            <p className={cn("font-mono text-4xl font-bold tabular", draft.status === "paused" && "text-muted-foreground")}>{formatDuration(elapsed)}</p>
            <button type="button" onClick={togglePause} className="flex h-11 items-center gap-2 rounded-xl bg-secondary px-4 font-semibold">
              {draft.status === "paused" ? <><Play className="size-4" /> Resume</> : <><Pause className="size-4" /> Pause</>}
            </button>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Started</span>
              <input
                type="datetime-local"
                value={toLocalInput(draft.startedAt)}
                onChange={(e) => e.target.value && update((d) => { d.startedAt = new Date(e.target.value).toISOString(); return d; })}
                className="h-11 w-full rounded-xl border border-input bg-transparent px-2"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Duration</span>
              <DurationInput ariaLabel="Duration" placeholder="h:mm:ss" value={draft.manualDurationS} onChange={(v) => update((d) => { d.manualDurationS = v; return d; })} />
            </label>
          </div>
        )}
      </div>

      <div className="mt-4 space-y-4">
        {live && cat === "Strength" && (
          <div className="flex items-center justify-between rounded-xl bg-card px-3 py-2 text-sm">
            <span className="text-muted-foreground">Rest timer after each set</span>
            <div className="flex items-center gap-1">
              <DurationInput ariaLabel="Default rest" value={draft.restDefaultS} onChange={(v) => update((d) => { d.restDefaultS = v ?? 0; return d; })} className="h-9 w-20" />
            </div>
          </div>
        )}

        {cat === "Strength" && <StrengthEditor draft={draft} update={update} units={prefs.units} />}
        {cat === "Swimming" && <SwimEditor draft={draft} update={update} defaultUnit={prefs.units.swim} />}
        {cat === "Mobility" && <MobilityEditor draft={draft} update={update} />}
        {(cat === "Sauna" || cat === "Steam") && <SessionTimer draft={draft} update={update} />}
        {(cat === "Running" || cat === "Cycling") && (
          <IntervalEditor draft={draft} update={update} unit={prefs.units.distance} label={cat === "Running" ? "Splits & intervals" : "Intervals"} />
        )}

        {isActivityCategory(cat) && cat !== "Strength" && (
          <div className="rounded-2xl bg-card p-4">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Details</h3>
            <MetricsForm category={cat} metrics={draft.metrics} units={prefs.units} onChange={setMetric} />
            {(cat === "Sauna" || cat === "Steam") && !live && (
              <label className="mt-3 block">
                <span className="mb-1 block text-sm font-medium">Rounds</span>
                <NumInput ariaLabel="Rounds" integer value={(draft.metrics.rounds as number) ?? null} onChange={(v) => setMetric("rounds", v ?? undefined)} />
              </label>
            )}
            {cat === "Golf" && typeof draft.metrics.score === "number" && typeof draft.metrics.par === "number" && (
              <p className="mt-3 text-sm text-muted-foreground">
                Score to par: <span className="font-semibold text-foreground">{fmtToPar(draft.metrics.score - draft.metrics.par)}</span>
              </p>
            )}
          </div>
        )}

        <textarea
          aria-label="Workout notes"
          placeholder="Workout notes"
          value={draft.notes}
          onChange={(e) => update((d) => { d.notes = e.target.value; return d; })}
          rows={3}
          className="w-full rounded-2xl bg-card p-4 outline-none placeholder:text-muted-foreground/60"
        />
        {msg && <p role="status" className="rounded-xl bg-amber-500/15 p-3 text-sm text-amber-200">{msg}</p>}
      </div>

      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 border-t bg-background/95 px-4 py-3 backdrop-blur-xl">
        {live && <div className="mx-auto mb-2 max-w-2xl"><RestTimer draft={draft} update={update} /></div>}
        <div className="mx-auto flex max-w-2xl gap-2">
          <button type="button" onClick={discard} className="h-14 rounded-2xl bg-secondary px-5 font-semibold text-destructive">
            {draft.mode === "edit" ? "Cancel" : "Discard"}
          </button>
          <button type="button" onClick={finish} disabled={busy || draft.status === "finished"} className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-lg font-semibold text-primary-foreground disabled:opacity-60">
            {busy && <Loader2 className="size-5 animate-spin" />}
            {draft.status === "finished" ? "Waiting to sync…" : live ? "Finish workout" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

function fmtToPar(n: number) {
  return n === 0 ? "E" : n > 0 ? `+${n}` : String(n);
}

function SyncPill({ online, syncing, pending, error, live }: { online: boolean; syncing: boolean; pending: boolean; error: string | null; live: boolean }) {
  if (!live) return <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-muted-foreground">Unsaved</span>;
  if (!online) return <span className="flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-300"><CloudOff className="size-3.5" /> Offline</span>;
  if (syncing) return <span className="flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium"><Loader2 className="size-3.5 animate-spin" /> Saving</span>;
  if (error) return <span title={error} className="flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-300"><CloudOff className="size-3.5" /> Retrying</span>;
  if (pending) return <span className="flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-muted-foreground"><CloudUpload className="size-3.5" /> On device</span>;
  return <span className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary">Saved</span>;
}
