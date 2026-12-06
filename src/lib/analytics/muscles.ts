import type { ActivityRow, ActivitySetRow } from "@/lib/workout/types";
import { STRENGTH_LIBRARY } from "@/lib/exercises/library";
import { setType } from "@/lib/analytics/summary";

/**
 * Muscle-level training load and recovery.
 * Pure functions; the body map and Today card render these results.
 * This is a training-load ESTIMATE, not a medical measurement.
 */
export const MUSCLES = [
  "chest", "shoulders", "biceps", "triceps", "forearms", "abs", "obliques",
  "traps", "upper_back", "lats", "lower_back", "glutes", "quads", "hamstrings",
  "adductors", "abductors", "calves",
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: "Chest", shoulders: "Shoulders", biceps: "Biceps", triceps: "Triceps", forearms: "Forearms",
  abs: "Abs", obliques: "Obliques", traps: "Traps", upper_back: "Upper back", lats: "Lats",
  lower_back: "Lower back", glutes: "Glutes", quads: "Quads", hamstrings: "Hamstrings",
  adductors: "Adductors", abductors: "Abductors", calves: "Calves",
};

export type MuscleWeights = Partial<Record<Muscle, number>>;

/** Ordered rules: first match wins. Weight 1 = primary mover, <1 = secondary. */
const RULES: Array<[RegExp, MuscleWeights]> = [
  // non-loading work: no muscle fatigue
  [/foam roll|stretch|pose\b|cat cow|child'?s|downward dog$|up dog|figure four|forward bend|chest expansion|head tilt|chin drop|reach behind|heel press|shin box|hip flow|open book|airplane/i, {}],
  // cardio and conditioning
  [/\bswim/i, { lats: 0.6, shoulders: 0.6, triceps: 0.3 }],
  [/\brun(ning)?\b|\bjog|walking - treadmill|treadmill/i, { quads: 0.5, calves: 0.5, hamstrings: 0.3, glutes: 0.3 }],
  [/cycl|\bbike\b|spin/i, { quads: 0.6, glutes: 0.3, calves: 0.2 }],
  [/stair/i, { quads: 0.5, glutes: 0.5, calves: 0.3 }],
  [/rowing|rower/i, { upper_back: 0.5, lats: 0.4, quads: 0.3 }],
  [/elliptical/i, { quads: 0.4, glutes: 0.3 }],
  [/racquetball|tennis|squash/i, { shoulders: 0.3, quads: 0.3, calves: 0.3 }],
  // carries / grip
  [/farmer|carry|dead hang/i, { forearms: 1, traps: 0.6, obliques: 0.3 }],
  // sleds
  [/sled push/i, { quads: 1, glutes: 0.6, calves: 0.4 }],
  [/sled (drag|pull)/i, { hamstrings: 0.6, quads: 0.6, upper_back: 0.4, forearms: 0.3 }],
  // posterior chain
  [/kettlebell swing|kettlebell.*swing/i, { glutes: 1, hamstrings: 0.7, lower_back: 0.4 }],
  [/back extension|superman|hyperextension/i, { lower_back: 1, glutes: 0.5, hamstrings: 0.4 }],
  [/deadlift|good morning|hip hinge|hang clean|\bclean\b/i, { hamstrings: 1, glutes: 0.8, lower_back: 0.7, forearms: 0.3 }],
  [/hip thrust|glute bridge|hip raise|hip bridge|floor bridge|kickback|hip extension|pull through|leg drive/i, { glutes: 1, hamstrings: 0.4 }],
  [/leg curl|hamstring|stability ball leg curl/i, { hamstrings: 1 }],
  // legs
  [/leg extension/i, { quads: 1 }],
  [/calf/i, { calves: 1 }],
  [/abduct|side step|lateral walk|side leg raise|hip circle/i, { abductors: 1, glutes: 0.4 }],
  [/adduct/i, { adductors: 1 }],
  [/hip flexion|knee drive/i, { abs: 0.6, quads: 0.4 }],
  [/squat|leg press|lunge|step up|step down|thruster|wall sit|box jump|split/i, { quads: 1, glutes: 0.7, adductors: 0.3, hamstrings: 0.2 }],
  // core
  [/twist|oblique|wood ?chop|side bend|pallof|windmill|suitcase|side iso|windshield|around the world/i, { obliques: 1, abs: 0.4 }],
  [/crunch|sit ?up|leg raise|knee raise|rollout|plank|mountain climber|bear crawl|inchworm|crab|hollow|dead bug|halo|reverse leg crossover/i, { abs: 1, obliques: 0.3 }],
  // shoulders (before chest/back so "shoulder press" wins)
  [/rotation|scapular|shoulder squeeze|archer/i, { shoulders: 0.5, upper_back: 0.5 }],
  [/rear delt|reverse fly|back fly|face pull|t deltoid/i, { shoulders: 0.7, upper_back: 0.7 }],
  [/upright row/i, { shoulders: 1, traps: 0.7 }],
  [/shrug/i, { traps: 1, forearms: 0.3 }],
  [/lateral raise|front raise|forward raise|plate raise|overhead fly|deltoid/i, { shoulders: 1 }],
  [/shoulder press|overhead press|military|pike push|curl to shoulder press/i, { shoulders: 1, triceps: 0.5 }],
  // arms
  [/curl/i, { biceps: 1, forearms: 0.4 }],
  [/tricep|triceps|skullcrusher|pushdown|overhead.*extension|side extension|tricep dip/i, { triceps: 1 }],
  // chest
  [/fly|pec|svend|crossover/i, { chest: 1, shoulders: 0.3 }],
  [/bench|chest press|push ?up|\bdip\b|press$/i, { chest: 1, triceps: 0.5, shoulders: 0.4 }],
  // back
  [/pull ?up|chin ?up|pull ?down|pulldown|pullover|straight-arm/i, { lats: 1, biceps: 0.5, upper_back: 0.3 }],
  [/row/i, { upper_back: 1, lats: 0.7, biceps: 0.3, shoulders: 0.2 }],
];

const LIBRARY_GROUP: Record<string, Muscle[]> = {
  Chest: ["chest"], Shoulders: ["shoulders"], Triceps: ["triceps"], Biceps: ["biceps"], Back: ["lats", "upper_back"],
  "Upper Back": ["upper_back"], Hamstrings: ["hamstrings"], Glutes: ["glutes"], Quads: ["quads"], Calves: ["calves"],
  Core: ["abs"], Abs: ["abs"], Obliques: ["obliques"], Forearms: ["forearms"], "Lower Back": ["lower_back"],
};

const cache = new Map<string, MuscleWeights>();

/** Muscles an exercise trains, with weights. Unknown exercises return {} (no guess). */
export function musclesFor(exercise: string): MuscleWeights {
  const key = exercise.trim().toLowerCase();
  const hit = cache.get(key);
  if (hit) return hit;
  let out: MuscleWeights | undefined;
  for (const [re, w] of RULES) {
    if (re.test(exercise)) { out = w; break; }
  }
  if (!out) {
    const lib = STRENGTH_LIBRARY.find((e) => e.name.toLowerCase() === key);
    if (lib) {
      out = {};
      lib.muscles.forEach((m, i) => (LIBRARY_GROUP[m] ?? []).forEach((g) => (out![g] = Math.max(out![g] ?? 0, i === 0 ? 1 : 0.5))));
    }
  }
  cache.set(key, out ?? {});
  return out ?? {};
}

export interface MuscleState {
  muscle: Muscle;
  /** 0 (fresh) .. 1 (heavily loaded), decayed to `now`. */
  fatigue: number;
  /** 0..100 */
  recoveryPct: number;
  /** Hours until ~90% recovered, 0 when already fresh. */
  hoursToFresh: number;
  lastTrainedAt: string | null;
  /** Effective hard sets in the last 7 days. */
  sets7d: number;
}

export interface RecoveryModel {
  muscles: Record<Muscle, MuscleState>;
  freshCount: number;
  lastWorkoutAt: string | null;
  daysSinceLastWorkout: number | null;
  /** Muscles most loaded right now, highest first. */
  mostLoaded: Muscle[];
  /** Fresh muscles that have not been trained for longest, best to train next. */
  suggested: Muscle[];
}

/** Recovery time constant (hours). Fatigue decays exp(-t/TAU). */
export const TAU_H = 30;
/** Effective sets at which a muscle reads as fully loaded. */
export const FULL_LOAD_SETS = 8;
export const FRESH_PCT = 90;
const MAJOR = new Set<Muscle>(["chest", "shoulders", "upper_back", "lats", "quads", "hamstrings", "glutes", "biceps", "triceps", "abs"]);

function setStimulus(s: ActivitySetRow): number {
  const type = setType(s);
  if (type === "warmup") return 0.3;
  if (type === "failure") return 1.2;
  return 1;
}

/** Cardio-type activities: stimulus from duration (30 min ≈ 3 hard sets), else 2 sets. */
const CARDIO = new Set(["Running", "Cycling", "Swimming"]);
/** Heat sessions are recovery, not workouts. */
export const NOT_WORKOUT = new Set(["Sauna", "Steam"]);

export function recoveryModel(
  acts: ActivityRow[],
  setsByAct: Map<string, ActivitySetRow[]>,
  now: Date = new Date(),
): RecoveryModel {
  const t = now.getTime();
  const load: Record<Muscle, number> = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;
  const sets7: Record<Muscle, number> = { ...load };
  const last: Record<Muscle, string | null> = Object.fromEntries(MUSCLES.map((m) => [m, null])) as Record<Muscle, string | null>;
  let lastWorkoutAt: string | null = null;

  const add = (w: MuscleWeights, amount: number, at: string) => {
    const ageH = (t - Date.parse(at)) / 3600000;
    if (ageH < 0) return;
    const decay = Math.exp(-ageH / TAU_H);
    for (const [mm, weight] of Object.entries(w) as Array<[Muscle, number]>) {
      if (!weight) continue;
      load[mm] += weight * amount * decay;
      if (ageH <= 168) sets7[mm] += weight * amount;
      if (!last[mm] || at > last[mm]!) last[mm] = at;
    }
  };

  for (const a of acts) {
    if (!a.completed || Date.parse(a.started_at) > t) continue;
    if (!NOT_WORKOUT.has(a.category) && (!lastWorkoutAt || a.started_at > lastWorkoutAt)) lastWorkoutAt = a.started_at;
    const sets = setsByAct.get(a.id) ?? [];
    if (CARDIO.has(a.category) && sets.length === 0) {
      const w = musclesFor(a.category);
      add(w, a.duration_seconds != null ? Math.min(6, (a.duration_seconds / 60 / 30) * 3) : 2, a.started_at);
      continue;
    }
    for (const s of sets) {
      const at = ((s.metrics as Record<string, unknown> | null)?.completed_at as string | undefined) ?? a.started_at;
      const w = musclesFor(s.exercise);
      let amount = setStimulus(s);
      if (CARDIO.has(a.category) || /run|cycl|stair|rowing|elliptical|walking/i.test(s.exercise)) {
        amount = s.duration_seconds != null ? Math.min(6, (s.duration_seconds / 60 / 30) * 3) : 1;
      }
      add(w, amount, at);
    }
  }

  const muscles = {} as Record<Muscle, MuscleState>;
  for (const m of MUSCLES) {
    const fatigue = Math.min(1, load[m] / FULL_LOAD_SETS);
    const recoveryPct = Math.round((1 - fatigue) * 100);
    // hours until load decays to (1-FRESH_PCT/100)*FULL_LOAD_SETS
    const target = (1 - FRESH_PCT / 100) * FULL_LOAD_SETS;
    const hoursToFresh = load[m] > target ? Math.ceil(TAU_H * Math.log(load[m] / target)) : 0;
    muscles[m] = { muscle: m, fatigue, recoveryPct, hoursToFresh, lastTrainedAt: last[m], sets7d: Math.round(sets7[m] * 10) / 10 };
  }
  const list = Object.values(muscles);
  const mostLoaded = list.filter((x) => x.recoveryPct < FRESH_PCT).sort((a, b) => b.fatigue - a.fatigue).map((x) => x.muscle);
  const suggested = list
    .filter((x) => x.recoveryPct >= FRESH_PCT && MAJOR.has(x.muscle))
    .sort((a, b) => (a.lastTrainedAt ?? "").localeCompare(b.lastTrainedAt ?? ""))
    .map((x) => x.muscle);
  return {
    muscles,
    freshCount: list.filter((x) => x.recoveryPct >= FRESH_PCT).length,
    lastWorkoutAt,
    daysSinceLastWorkout: lastWorkoutAt ? Math.floor((t - Date.parse(lastWorkoutAt)) / 86400000) : null,
    mostLoaded,
    suggested,
  };
}

/** Weekly effective sets per muscle (for analytics). */
export function setsByMuscle(sets: ActivitySetRow[]): Record<Muscle, number> {
  const out = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;
  for (const s of sets) {
    const st = setStimulus(s);
    if (st < 1) continue; // working sets only
    for (const [m, w] of Object.entries(musclesFor(s.exercise)) as Array<[Muscle, number]>) out[m] += w;
  }
  return out;
}
