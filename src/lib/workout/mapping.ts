import type { ActivityRow, ActivitySetRow, BlockKind, DraftBlock, DraftSet, SetType, WorkoutDraft } from "./types";
import { elapsedSeconds } from "./timer";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** Duration stored on the activity. Manual entries use the explicit value. */
export function draftDurationSeconds(d: WorkoutDraft, now = Date.now()): number | null {
  if (d.mode !== "live") return d.manualDurationS;
  return elapsedSeconds(d.startedAt, { now, pausedAt: d.pausedAt, pausedSeconds: d.pausedSeconds, endedAt: d.endedAt });
}

/** Swim distance: in live mode only completed reps count; manual/edit entries count all reps. */
export function swimDistanceM(d: WorkoutDraft): number {
  let m = 0;
  for (const b of d.blocks) {
    if (b.kind !== "swim") continue;
    for (const s of b.sets) if (d.mode !== "live" || s.completedAt) m += s.distanceM ?? 0;
  }
  return m;
}

export function draftToActivityRow(d: WorkoutDraft, now = Date.now()): ActivityRow {
  const completed = d.status === "finished";
  const derived: Record<string, unknown> = {};
  if (d.category === "Swimming") derived.total_distance_m = Math.round(swimDistanceM(d) * 100) / 100;
  return {
    id: d.id,
    user_id: d.userId,
    category: d.category,
    title: d.title.trim() || d.category,
    started_at: d.startedAt,
    duration_seconds: draftDurationSeconds(d, now),
    completed,
    notes: d.notes.trim(), // production column is NOT NULL DEFAULT ''
    metrics: {
      ...d.metrics,
      ...derived,
      schema_version: 1,
      source: (d.metrics.source as string | undefined) ?? "app",
      live_status: completed ? "completed" : d.status,
      paused_seconds: d.pausedSeconds,
      paused_at: d.pausedAt,
      ended_at: d.endedAt,
      planned_workout_id: d.plannedWorkoutId,
    },
  };
}

export function draftToSetRows(d: WorkoutDraft): ActivitySetRow[] {
  const rows: ActivitySetRow[] = [];
  let position = 0;
  for (const b of d.blocks) {
    for (const s of b.sets) {
      rows.push({
        id: s.id,
        user_id: d.userId,
        activity_id: d.id,
        exercise: b.name.trim() || "Untitled",
        position: position++,
        reps: s.reps ?? null,
        weight_kg: s.weightKg ?? null,
        duration_seconds: s.durationS ?? null,
        distance_m: s.distanceM ?? null,
        notes: s.notes ?? "",
        metrics: {
          block_id: b.id,
          block_kind: b.kind,
          block_meta: b.meta,
          block_notes: b.notes ?? null,
          superset_group: b.supersetGroup ?? null,
          set_type: s.type,
          is_warmup: s.type === "warmup",
          rpe: s.rpe ?? null,
          side: s.side ?? null,
          completed_at: s.completedAt ?? null,
        },
      });
    }
  }
  return rows;
}

/** Rebuild blocks from stored rows (consecutive rows sharing block_id). */
export function setRowsToBlocks(rows: ActivitySetRow[]): DraftBlock[] {
  const sorted = [...rows].sort((a, b) => a.position - b.position);
  const blocks: DraftBlock[] = [];
  for (const r of sorted) {
    const m = r.metrics ?? {};
    const blockId = str(m.block_id) ?? `legacy-${r.exercise}`;
    let block = blocks.at(-1);
    if (!block || block.id !== blockId) {
      block = {
        id: blockId,
        name: r.exercise,
        kind: (str(m.block_kind) as BlockKind | null) ?? inferKind(r),
        meta: (m.block_meta as Record<string, unknown>) ?? {},
        notes: str(m.block_notes),
        supersetGroup: str(m.superset_group),
        sets: [],
      };
      blocks.push(block);
    }
    const set: DraftSet = {
      id: r.id,
      type: (str(m.set_type) as SetType | null) ?? (m.is_warmup === true ? "warmup" : "working"),
      reps: r.reps,
      weightKg: r.weight_kg,
      durationS: r.duration_seconds,
      distanceM: r.distance_m,
      rpe: num(m.rpe),
      side: (str(m.side) as DraftSet["side"]) ?? null,
      completedAt: str(m.completed_at),
      notes: r.notes || null,
    };
    block.sets.push(set);
  }
  return blocks;
}

function inferKind(r: ActivitySetRow): BlockKind {
  if (r.weight_kg && r.weight_kg > 0) return "weighted";
  if (r.duration_seconds && !r.reps) return "timed";
  return "bodyweight";
}

export function activityToDraft(
  a: ActivityRow,
  sets: ActivitySetRow[],
  mode: "edit" | "live",
): WorkoutDraft {
  const m = a.metrics ?? {};
  const now = new Date().toISOString();
  const liveStatus = str(m.live_status);
  return {
    id: a.id,
    userId: a.user_id,
    category: a.category,
    title: a.title ?? a.category,
    mode,
    startedAt: a.started_at,
    status: a.completed ? "finished" : liveStatus === "paused" ? "paused" : "active",
    pausedAt: str(m.paused_at),
    pausedSeconds: num(m.paused_seconds) ?? 0,
    endedAt: str(m.ended_at),
    manualDurationS: a.duration_seconds,
    blocks: setRowsToBlocks(sets),
    metrics: Object.fromEntries(
      Object.entries(m).filter(([k]) => !["live_status", "paused_seconds", "paused_at", "ended_at"].includes(k)),
    ),
    notes: a.notes ?? "",
    plannedWorkoutId: str(m.planned_workout_id),
    rest: null,
    restDefaultS: 90,
    version: 0,
    syncedVersion: 0,
    lastSyncError: null,
    lastSyncedAt: now,
    updatedAt: now,
  };
}
