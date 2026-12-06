"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BookmarkPlus, Pencil, Repeat, Trash2, Trophy } from "lucide-react";
import { Suspense, useMemo, useState } from "react";
import { CategoryDot, Stat, fmt } from "@/components/common/ui-bits";
import { useUser } from "@/components/providers";
import { useStartWorkout } from "@/hooks/use-start-workout";
import { METRIC_FIELDS } from "@/lib/activities/fields";
import { isActivityCategory } from "@/lib/activities/categories";
import { deleteActivity, fetchActivity, fetchExerciseHistory, hasFoundationMigration } from "@/lib/data/queries";
import { computeRecords, detectPrs } from "@/lib/analytics/strength";
import { activityDistanceM, strengthVolumeKg } from "@/lib/analytics/summary";
import { pacePer100, swimTotals } from "@/lib/analytics/swim";
import { formatDay, formatTime } from "@/lib/dates";
import { getSupabase } from "@/lib/supabase/client";
import { formatDuration, kgToDisplay, metersToDisplay, metersToSwim, type SwimUnit } from "@/lib/units";
import { quantityUnit, toDisplay } from "@/lib/units/quantity";
import { activityToDraft, setRowsToBlocks } from "@/lib/workout/mapping";
import { blocksForRepeat, structureFromBlocks } from "@/lib/workout/start";
import { draftStore } from "@/lib/workout/store";
import type { DraftBlock, SetType } from "@/lib/workout/types";

export default function Page() {
  return (
    <Suspense fallback={<p className="pt-6 text-muted-foreground">Loading…</p>}>
      <ActivityDetail />
    </Suspense>
  );
}

function ActivityDetail() {
  const { id } = useParams<{ id: string }>();
  const done = useSearchParams().get("done") === "1";
  const { user, prefs } = useUser();
  const router = useRouter();
  const qc = useQueryClient();
  const start = useStartWorkout();
  const [savedTemplate, setSavedTemplate] = useState(false);
  const q = useQuery({ queryKey: ["activity", id], queryFn: () => fetchActivity(id) });
  const migrated = useQuery({ queryKey: ["migrated"], queryFn: hasFoundationMigration, staleTime: Infinity });

  if (q.isLoading) return <p className="pt-6 text-muted-foreground">Loading…</p>;
  if (q.error) return <p className="pt-6 text-destructive">{(q.error as Error).message}</p>;
  const a = q.data?.activity;
  if (!a) return <p className="pt-6 text-muted-foreground">Activity not found.</p>;
  const sets = q.data!.sets;
  const blocks = setRowsToBlocks(sets);
  const units = prefs.units;
  const tz = prefs.timezone;
  const m = a.metrics ?? {};

  async function onDelete() {
    if (!confirm("Delete this activity permanently? This cannot be undone.")) return;
    try {
      await deleteActivity(a!.id, user.id);
      await qc.invalidateQueries();
      router.replace("/history");
    } catch (e) {
      alert((e as Error).message);
    }
  }

  function onEdit() {
    if (draftStore.get(user.id) && !confirm("Another workout is open on this device. Replace it with this edit?")) return;
    draftStore.set(user.id, activityToDraft(a!, sets, a!.completed ? "edit" : "live"));
    router.push("/workout");
  }

  async function saveTemplate() {
    if (!isActivityCategory(a!.category)) return;
    const name = prompt("Template name", a!.title ?? a!.category);
    if (!name) return;
    const r = await getSupabase().from("workout_templates").insert({ user_id: user.id, name, category: a!.category, structure: structureFromBlocks(blocks) });
    if (r.error) alert(r.error.message);
    else { setSavedTemplate(true); void qc.invalidateQueries({ queryKey: ["templates"] }); }
  }

  const vol = a.category === "Strength" ? strengthVolumeKg(sets) : null;
  const dist = activityDistanceM(a, sets);
  const poolUnit = ((m.pool_unit as SwimUnit) ?? units.swim) as SwimUnit;
  const swim = a.category === "Swimming" ? swimTotals(sets.map((s) => ({ distanceM: s.distance_m, durationS: s.duration_seconds }))) : null;
  const pace = swim ? pacePer100(swim.timedS, swim.timedDistanceM, poolUnit) : null;
  const fields = isActivityCategory(a.category) ? METRIC_FIELDS[a.category] : [];
  const imported = m.source === "import";

  return (
    <div className="pt-3">
      <div className="flex items-center justify-between">
        <Link href="/history" aria-label="Back" className="flex size-10 items-center justify-center rounded-full bg-secondary"><ArrowLeft className="size-5" /></Link>
        <div className="flex gap-2">
          <button type="button" onClick={onEdit} aria-label="Edit" className="flex size-10 items-center justify-center rounded-full bg-secondary"><Pencil className="size-4" /></button>
          <button type="button" onClick={onDelete} aria-label="Delete" className="flex size-10 items-center justify-center rounded-full bg-secondary text-destructive"><Trash2 className="size-4" /></button>
        </div>
      </div>
      {done && <p className="mt-4 rounded-2xl bg-primary/15 p-3 font-semibold text-primary">Workout saved. Nice work.</p>}
      <div className="mt-4 flex items-center gap-3">
        <CategoryDot category={a.category} className="size-12" />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold">{a.title ?? a.category}</h1>
          <p className="text-sm text-muted-foreground">{formatDay(a.started_at, tz, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · {formatTime(a.started_at, tz)}{!a.completed && " · in progress"}{imported && " · imported"}</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Stat label="Duration" value={formatDuration(a.duration_seconds)} />
        {a.category === "Strength" && <Stat label="Volume" value={vol != null ? fmt(kgToDisplay(vol, units.weight, 0)) : "—"} unit={vol != null ? units.weight : undefined} />}
        {a.category === "Strength" && <Stat label="Sets" value={sets.filter((s) => s.metrics?.set_type !== "warmup" && !s.metrics?.is_warmup).length} sub="working" />}
        {a.category === "Swimming" && <Stat label="Distance" value={dist != null ? fmt(metersToSwim(dist, poolUnit)) : "—"} unit={dist != null ? poolUnit : undefined} />}
        {a.category === "Swimming" && <Stat label={`Pace /100${poolUnit}`} value={pace ? formatDuration(pace) : "—"} />}
        {(a.category === "Running" || a.category === "Cycling") && <Stat label="Distance" value={dist != null ? fmt(metersToDisplay(dist, units.distance), 2) : "—"} unit={dist != null ? units.distance : undefined} />}
        {a.category === "Running" && dist && a.duration_seconds ? <Stat label="Pace" value={formatDuration(a.duration_seconds / metersToDisplay(dist, units.distance, 6))} unit={`/${units.distance}`} /> : null}
        {a.category === "Golf" && typeof m.score === "number" && <Stat label="Score" value={m.score} sub={typeof m.par === "number" ? `${m.score - m.par > 0 ? "+" : ""}${m.score - m.par === 0 ? "E" : m.score - m.par} to par` : undefined} />}
        {(a.category === "Sauna" || a.category === "Steam") && <Stat label="Rounds" value={typeof m.rounds === "number" ? m.rounds : "—"} />}
      </div>

      {fields.some((f) => m[f.key] != null) && (
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl bg-card p-4 text-sm">
          {fields.filter((f) => m[f.key] != null).map((f) => {
            const v = m[f.key];
            const shown =
              f.type === "number" && typeof v === "number" ? `${fmt(toDisplay(f.quantity, v, units), 2)} ${f.quantity ? quantityUnit(f.quantity, units) : (f.unitLabel ?? "")}` :
              f.type === "select" ? (f.options.find((o) => o.value === v)?.label ?? String(v)) :
              f.type === "rating" ? `${v} / 5` : String(v);
            return (
              <div key={f.key}>
                <dt className="text-xs text-muted-foreground">{f.label}</dt>
                <dd className="font-medium">{shown}</dd>
              </div>
            );
          })}
        </dl>
      )}

      <div className="mt-4 space-y-3">
        {blocks.map((b) => <BlockView key={b.id} block={b} category={a.category} activityId={a.id} startedAt={a.started_at} poolUnit={poolUnit} />)}
      </div>

      {a.notes && <p className="mt-4 whitespace-pre-wrap rounded-2xl bg-card p-4 text-sm">{a.notes}</p>}

      <div className="mt-6 grid gap-2">
        {isActivityCategory(a.category) && (
          <button type="button" onClick={() => start({ category: a.category as never, title: a.title ?? a.category, blocks: blocksForRepeat(sets), metrics: Object.fromEntries(Object.entries(m).filter(([k]) => ["pool_length", "pool_unit", "environment", "course", "holes", "par", "transport", "session_type", "timing", "context"].includes(k))) })} className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-primary font-semibold text-primary-foreground">
            <Repeat className="size-5" /> Repeat this workout
          </button>
        )}
        {migrated.data && isActivityCategory(a.category) && blocks.length > 0 && (
          <button type="button" onClick={saveTemplate} disabled={savedTemplate} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-secondary font-semibold disabled:opacity-60">
            <BookmarkPlus className="size-5" /> {savedTemplate ? "Saved as template" : "Save as template"}
          </button>
        )}
      </div>
    </div>
  );
}

function BlockView({ block, category, activityId, startedAt, poolUnit }: { block: DraftBlock; category: string; activityId: string; startedAt: string; poolUnit: SwimUnit }) {
  const { prefs } = useUser();
  const units = prefs.units;
  const isStrength = category === "Strength" && block.kind === "weighted";
  const hist = useQuery({
    queryKey: ["exercise-history", block.name.toLowerCase(), "before", activityId],
    enabled: isStrength,
    queryFn: () => fetchExerciseHistory(block.name, { excludeActivityId: activityId }),
    staleTime: 600_000,
  });
  const prior = useMemo(
    () =>
      computeRecords(
        (hist.data ?? [])
          .filter((h) => h.started_at < startedAt)
          .map((h) => ({ weightKg: h.weight_kg, reps: h.reps, type: (h.metrics?.set_type as SetType) ?? "working", date: h.started_at })),
      ),
    [hist.data, startedAt],
  );
  const m = block.meta as Record<string, unknown>;
  return (
    <div className="rounded-2xl bg-card p-3">
      <p className="font-semibold">
        {block.kind === "swim" ? `${block.sets.length} × ${m.distance_display ?? fmt(metersToSwim(block.sets[0]?.distanceM ?? 0, poolUnit))} ${block.name}` : block.name}
        {block.kind === "swim" && typeof m.phase === "string" && <span className="ml-2 text-xs font-normal text-muted-foreground">{m.phase}{typeof m.interval_s === "number" && ` · on ${formatDuration(m.interval_s)}`}</span>}
        {block.kind === "mobility" && typeof m.area === "string" && <span className="ml-2 text-xs font-normal text-muted-foreground">{m.area}</span>}
      </p>
      <ol className="mt-1 space-y-0.5 text-sm">
        {block.sets.map((s, i) => {
          const prs = isStrength && hist.isSuccess ? detectPrs({ ...s, kind: block.kind }, prior) : [];
          const parts: string[] = [];
          if (s.weightKg != null) parts.push(`${kgToDisplay(s.weightKg, units.weight)} ${units.weight}${block.kind === "assisted" ? " assist" : ""}`);
          if (s.reps != null) parts.push(`${s.reps} reps`);
          if (s.distanceM != null) parts.push(block.kind === "swim" ? `${fmt(metersToSwim(s.distanceM, poolUnit))} ${poolUnit}` : `${fmt(metersToDisplay(s.distanceM, units.distance), 2)} ${units.distance}`);
          if (s.durationS != null) parts.push(formatDuration(s.durationS));
          if (s.side && s.side !== "both") parts.push(s.side);
          return (
            <li key={s.id} className="flex items-center gap-2">
              <span className={`w-6 text-xs font-bold ${s.type === "warmup" ? "text-amber-400" : "text-muted-foreground"}`}>{s.type === "warmup" ? "W" : i + 1}</span>
              <span className="tabular">{parts.join(" × ") || "—"}</span>
              {prs.length > 0 && <span className="inline-flex items-center gap-0.5 rounded bg-amber-400/20 px-1 text-[10px] font-bold text-amber-300"><Trophy className="size-3" /> {prs.join(", ").replace("e1rm", "e1RM")}</span>}
            </li>
          );
        })}
      </ol>
      {block.notes && <p className="mt-1 text-xs text-muted-foreground">{block.notes}</p>}
    </div>
  );
}
