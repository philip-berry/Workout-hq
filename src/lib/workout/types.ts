import type { ActivityCategory, AnyCategory } from "@/lib/activities/categories";

/**
 * A "block" is a group of consecutive activity_sets rows:
 *  - strength: one exercise, each set a row
 *  - swimming: one structured segment (e.g. 4 x 100 free), each repetition a row
 *  - mobility: one stretch / drill, each set a row
 *  - cycling/running: an interval or split block
 *  - sauna/steam: rounds, each round a row
 */
export type BlockKind =
  | "weighted"
  | "bodyweight"
  | "assisted"
  | "timed"
  | "swim"
  | "mobility"
  | "interval"
  | "round";

export type SetType = "warmup" | "working" | "drop" | "failure";

export interface DraftSet {
  id: string;
  type: SetType;
  reps?: number | null;
  /** Canonical kg. For assisted exercises this is the assistance amount. */
  weightKg?: number | null;
  durationS?: number | null;
  distanceM?: number | null;
  rpe?: number | null;
  side?: "left" | "right" | "both" | null;
  completedAt?: string | null;
  notes?: string | null;
}

export interface DraftBlock {
  id: string;
  name: string;
  kind: BlockKind;
  /** Block-level attributes, e.g. stroke, phase, interval_s, area, pool unit. */
  meta: Record<string, unknown>;
  notes?: string | null;
  supersetGroup?: string | null;
  sets: DraftSet[];
}

export type DraftMode = "live" | "manual" | "edit";

export interface WorkoutDraft {
  /** Activity id (uuid generated on the client; also the idempotency key). */
  id: string;
  userId: string;
  category: ActivityCategory | AnyCategory;
  title: string;
  mode: DraftMode;
  startedAt: string;
  status: "active" | "paused" | "finished";
  pausedAt: string | null;
  pausedSeconds: number;
  endedAt: string | null;
  /** For manual entries: explicit duration in seconds. */
  manualDurationS: number | null;
  blocks: DraftBlock[];
  metrics: Record<string, unknown>;
  notes: string;
  plannedWorkoutId: string | null;
  rest: { startedAt: string; durationS: number } | null;
  restDefaultS: number;
  /** Increments on every local mutation; used to avoid redundant syncs. */
  version: number;
  syncedVersion: number;
  lastSyncError: string | null;
  lastSyncedAt: string | null;
  /** Set ids that existed on the server and were removed locally. */
  updatedAt: string;
}

export interface ActivityRow {
  id: string;
  user_id: string;
  category: AnyCategory;
  title: string | null;
  started_at: string;
  duration_seconds: number | null;
  completed: boolean;
  metrics: Record<string, unknown> | null;
  notes: string | null;
}

export interface ActivitySetRow {
  id: string;
  user_id: string;
  activity_id: string;
  exercise: string;
  position: number;
  reps: number | null;
  weight_kg: number | null;
  duration_seconds: number | null;
  distance_m: number | null;
  metrics: Record<string, unknown> | null;
  notes: string | null;
}
