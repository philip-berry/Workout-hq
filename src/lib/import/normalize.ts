import type { AnyCategory } from "../activities/categories";
import type { ActivityRow, ActivitySetRow, BlockKind } from "../workout/types";
import { classifyExercise } from "./classify";
import type { ParsedHistoryRow } from "./history";
import { uuidv5 } from "./ids";

export interface NormalizeResult {
  activities: ActivityRow[];
  sets: ActivitySetRow[];
  skipped: Array<{ rowNumber: number; reason: string }>;
  categoryCounts: Record<string, number>;
  unclassifiedExercises: string[];
}

/**
 * The export writes "0.0" for every measurement an exercise does not use, so 0
 * means "not recorded", not a measured zero. Typed columns get null; the
 * original value stays in workout_import_rows.raw_record.
 */
export function measured(v: number | null): number | null {
  return v === 0 ? null : v;
}

function inferBlockKind(r: ParsedHistoryRow): BlockKind {
  if ((r.weightKg ?? 0) > 0) return "weighted";
  if ((r.reps ?? 0) > 0) return "bodyweight";
  if ((r.distanceM ?? 0) > 0) return "interval";
  if ((r.durationS ?? 0) > 0) return "timed";
  return "weighted";
}

/**
 * Raw rows -> activities + activity_sets.
 *  - One "visit" per distinct source Date string; one activity per (visit, category).
 *  - Activity duration is left null: summed exercise durations are not workout duration.
 *  - Unused "0.0" measurements become null (see `measured`); incline, resistance,
 *    multiplier and the raw warm-up flag are preserved under set.metrics.source.
 *  - Mirrored exactly by supabase/scripts/normalize_workout_export.sql (same ids).
 *  - Rows without a resolvable timestamp are skipped (raw rows remain stored).
 *  - Ids are deterministic (uuid v5), so re-running is idempotent.
 */
export async function normalizeHistory(
  rows: ParsedHistoryRow[],
  opts: { userId: string; source: string; aliases?: Map<string, AnyCategory> },
): Promise<NormalizeResult> {
  const activities = new Map<string, ActivityRow>();
  const sets: ActivitySetRow[] = [];
  const skipped: NormalizeResult["skipped"] = [];
  const categoryCounts: Record<string, number> = {};
  const unclassified = new Set<string>();
  const positions = new Map<string, number>();
  const lastBlock = new Map<string, { name: string; id: string }>();

  for (const r of rows) {
    if (!r.exercise || !r.dateRaw) {
      skipped.push({ rowNumber: r.rowNumber, reason: "missing_date_or_exercise" });
      continue;
    }
    if (!r.startedAt) {
      skipped.push({ rowNumber: r.rowNumber, reason: "unresolved_timestamp" });
      continue;
    }
    const { category, reason } = classifyExercise(r, opts.aliases);
    if (category === "Unclassified") unclassified.add(r.exercise);
    const visitKey = `${opts.userId}|${opts.source}|${r.dateRaw}`;
    const actKey = `${visitKey}|${category}`;
    let act = activities.get(actKey);
    if (!act) {
      act = {
        id: await uuidv5(`activity|${actKey}`),
        user_id: opts.userId,
        category,
        title: category === "Unclassified" ? "Imported activity" : `${category} (imported)`,
        started_at: r.startedAt,
        duration_seconds: null,
        completed: true,
        notes: "",
        metrics: {
          schema_version: 1,
          source: "import",
          import_source: opts.source,
          source_date: r.dateRaw,
          source_offset: r.offset,
          activity_group: await uuidv5(`visit|${visitKey}`),
          classification_reason: reason,
          source_row_numbers: [] as number[],
        },
      };
      activities.set(actKey, act);
      categoryCounts[category] = (categoryCounts[category] ?? 0) + 1;
    }
    (act.metrics!.source_row_numbers as number[]).push(r.rowNumber);
    const pos = positions.get(actKey) ?? 0;
    positions.set(actKey, pos + 1);
    const prev = lastBlock.get(actKey);
    const block = prev && prev.name === r.exercise ? prev : { name: r.exercise, id: await uuidv5(`block|${actKey}|${pos}|${r.exercise}`) };
    lastBlock.set(actKey, block);
    sets.push({
      id: await uuidv5(`set|${opts.userId}|${opts.source}|${r.rowNumber}`),
      user_id: opts.userId,
      activity_id: act.id,
      exercise: r.exercise,
      position: pos,
      reps: measured(r.reps),
      weight_kg: measured(r.weightKg),
      duration_seconds: measured(r.durationS),
      distance_m: measured(r.distanceM),
      notes: r.note ?? "",
      metrics: {
        block_id: block.id,
        block_kind: inferBlockKind(r),
        block_meta: {},
        set_type: r.isWarmup ? "warmup" : "working",
        is_warmup: r.isWarmup === true,
        completed_at: r.startedAt,
        source: {
          source: opts.source,
          row_number: r.rowNumber,
          index: r.index,
          raw_date: r.dateRaw,
          incline: r.incline,
          resistance: r.resistance,
          multiplier: r.multiplier,
          is_warmup_raw: r.raw["isWarmup"] ?? null,
        },
      },
    });
  }
  return {
    activities: [...activities.values()],
    sets,
    skipped,
    categoryCounts,
    unclassifiedExercises: [...unclassified].sort(),
  };
}
