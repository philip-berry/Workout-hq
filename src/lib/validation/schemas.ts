import { z } from "zod";
import { ACTIVITY_CATEGORIES, ALL_CATEGORIES } from "@/lib/activities/categories";

export const categorySchema = z.enum(ACTIVITY_CATEGORIES);
export const anyCategorySchema = z.enum(ALL_CATEGORIES);

const finiteNonNeg = z.number().finite().min(0);

export const blockKindSchema = z.enum(["weighted", "bodyweight", "assisted", "timed", "swim", "mobility", "interval", "round"]);
export const setTypeSchema = z.enum(["warmup", "working", "drop", "failure"]);

export const setInputSchema = z.object({
  id: z.uuid().optional(),
  type: setTypeSchema.default("working"),
  reps: z.number().int().min(0).max(10000).nullish(),
  weight_kg: finiteNonNeg.max(2000).nullish(),
  duration_seconds: finiteNonNeg.max(86400).nullish(),
  distance_m: finiteNonNeg.max(1_000_000).nullish(),
  rpe: z.number().min(1).max(10).nullish(),
  side: z.enum(["left", "right", "both"]).nullish(),
  completed: z.boolean().default(true),
  notes: z.string().max(2000).nullish(),
});

export const blockInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: blockKindSchema.default("weighted"),
  meta: z.record(z.string(), z.unknown()).default({}),
  notes: z.string().max(2000).nullish(),
  sets: z.array(setInputSchema).max(200).default([]),
});

/** Activity-specific JSONB (`activities.metrics`). Unknown keys are rejected per category. */
/** Keys written by the system (import grouping, Strava/Garmin provenance), allowed on every category. */
const SYSTEM_METRICS = {
  activity_group: z.string().max(200).optional(),
  strava: z.record(z.string(), z.unknown()).optional(),
  garmin: z.record(z.string(), z.unknown()).optional(),
  imported: z.record(z.string(), z.unknown()).optional(),
};

export const metricsByCategory = {
  Strength: z.object({}).extend(SYSTEM_METRICS).strict(),
  Swimming: z
    .object({
      pool_length: z.number().positive().max(100).optional(),
      pool_unit: z.enum(["yd", "m"]).optional(),
      total_distance_m: finiteNonNeg.optional(),
      moving_time_s: finiteNonNeg.optional(),
      avg_hr: z.number().int().min(20).max(250).optional(),
      max_hr: z.number().int().min(20).max(250).optional(),
    })
    .extend(SYSTEM_METRICS)
    .strict(),
  Cycling: z
    .object({
      environment: z.enum(["indoor", "outdoor"]).optional(),
      distance_m: finiteNonNeg.optional(),
      avg_speed_mps: finiteNonNeg.optional(),
      max_speed_mps: finiteNonNeg.optional(),
      elevation_gain_m: finiteNonNeg.optional(),
      avg_power_w: finiteNonNeg.optional(),
      max_power_w: finiteNonNeg.optional(),
      avg_cadence_rpm: finiteNonNeg.optional(),
      avg_hr: z.number().int().min(20).max(250).optional(),
      max_hr: z.number().int().min(20).max(250).optional(),
    })
    .extend(SYSTEM_METRICS)
    .strict(),
  Running: z
    .object({
      environment: z.enum(["outdoor", "treadmill", "track", "trail"]).optional(),
      distance_m: finiteNonNeg.optional(),
      elevation_gain_m: finiteNonNeg.optional(),
      avg_cadence_spm: finiteNonNeg.optional(),
      avg_hr: z.number().int().min(20).max(250).optional(),
      max_hr: z.number().int().min(20).max(250).optional(),
    })
    .extend(SYSTEM_METRICS)
    .strict(),
  Mobility: z
    .object({
      context: z.enum(["standalone", "pre_workout", "post_workout"]).optional(),
      pre_stiffness: z.number().int().min(1).max(5).optional(),
      post_stiffness: z.number().int().min(1).max(5).optional(),
    })
    .extend(SYSTEM_METRICS)
    .strict(),
  Golf: z
    .object({
      session_type: z.enum(["round", "range", "practice"]).optional(),
      course: z.string().max(200).optional(),
      holes: z.union([z.literal(9), z.literal(18)]).optional(),
      score: z.number().int().min(18).max(200).optional(),
      par: z.number().int().min(27).max(80).optional(),
      transport: z.enum(["walking", "riding"]).optional(),
      distance_walked_m: finiteNonNeg.optional(),
      fairways_hit: z.number().int().min(0).max(18).optional(),
      fairways_possible: z.number().int().min(0).max(18).optional(),
      greens_in_regulation: z.number().int().min(0).max(18).optional(),
      putts: z.number().int().min(0).max(100).optional(),
      balls_hit: z.number().int().min(0).max(2000).optional(),
    })
    .extend(SYSTEM_METRICS)
    .strict(),
  Sauna: z
    .object({
      temperature_c: z.number().min(20).max(130).optional(),
      humidity_pct: z.number().min(0).max(100).optional(),
      rounds: z.number().int().min(0).max(20).optional(),
      timing: z.enum(["before_workout", "after_workout", "standalone"]).optional(),
      hydration_ml: finiteNonNeg.max(10000).optional(),
      feel_before: z.number().int().min(1).max(5).optional(),
      feel_after: z.number().int().min(1).max(5).optional(),
    })
    .extend(SYSTEM_METRICS)
    .strict(),
  Steam: z
    .object({
      temperature_c: z.number().min(20).max(70).optional(),
      humidity_pct: z.number().min(0).max(100).optional(),
      rounds: z.number().int().min(0).max(20).optional(),
      timing: z.enum(["before_workout", "after_workout", "standalone"]).optional(),
      hydration_ml: finiteNonNeg.max(10000).optional(),
      feel_before: z.number().int().min(1).max(5).optional(),
      feel_after: z.number().int().min(1).max(5).optional(),
    })
    .extend(SYSTEM_METRICS)
    .strict(),
} as const;

export const activityCreateSchema = z
  .object({
    id: z.uuid().optional(),
    category: categorySchema,
    title: z.string().trim().min(1).max(160),
    started_at: z.iso.datetime({ offset: true }),
    duration_seconds: finiteNonNeg.max(86400).nullish(),
    completed: z.boolean().default(true),
    notes: z.string().max(5000).nullish(),
    metrics: z.record(z.string(), z.unknown()).default({}),
    blocks: z.array(blockInputSchema).max(100).default([]),
    external_id: z.string().max(200).optional(),
  })
  .superRefine((v, ctx) => {
    const r = metricsByCategory[v.category].safeParse(v.metrics);
    if (!r.success) {
      for (const issue of r.error.issues) ctx.addIssue({ ...issue, path: ["metrics", ...issue.path] } as never);
    }
  });

export const activityPatchSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  started_at: z.iso.datetime({ offset: true }).optional(),
  duration_seconds: finiteNonNeg.max(86400).nullish(),
  completed: z.boolean().optional(),
  notes: z.string().max(5000).nullish(),
  metrics: z.record(z.string(), z.unknown()).optional(),
});

const rating = z.number().int().min(1).max(5);
export const recoveryCreateSchema = z.object({
  date: z.iso.date(),
  energy: rating,
  soreness: rating,
  hips: rating,
  back: rating,
  shoulders: rating,
  sleep_hours: z.number().min(0).max(24).nullish(),
  sleep_quality: rating.nullish(),
  stress: rating.nullish(),
  notes: z.string().max(2000).nullish(),
});

export const templateStructureSchema = z.object({
  blocks: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        kind: blockKindSchema.default("weighted"),
        meta: z.record(z.string(), z.unknown()).default({}),
        notes: z.string().max(2000).nullish(),
        target_sets: z
          .array(
            z.object({
              type: setTypeSchema.default("working"),
              reps: z.number().int().min(0).max(1000).nullish(),
              weight_kg: finiteNonNeg.max(2000).nullish(),
              duration_seconds: finiteNonNeg.max(86400).nullish(),
              distance_m: finiteNonNeg.max(1_000_000).nullish(),
              rest_seconds: finiteNonNeg.max(3600).nullish(),
              target_pace_s_per_100: finiteNonNeg.max(3600).nullish(),
            }),
          )
          .max(100)
          .default([]),
      }),
    )
    .max(60),
});

export const templateCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: categorySchema,
  structure: templateStructureSchema,
  notes: z.string().max(5000).nullish(),
});

export const plannedWorkoutCreateSchema = z.object({
  scheduled_on: z.iso.date(),
  category: categorySchema,
  title: z.string().trim().min(1).max(160),
  objective: z.string().max(2000).nullish(),
  estimated_minutes: z.number().int().min(0).max(1440).nullish(),
  structure: templateStructureSchema.default({ blocks: [] }),
  instructions: z.string().max(5000).nullish(),
  warmup: z.string().max(2000).nullish(),
  cooldown: z.string().max(2000).nullish(),
  mobility: z.string().max(2000).nullish(),
  recovery: z.string().max(2000).nullish(),
  training_plan_id: z.uuid().nullish(),
});

export const importRowsSchema = z.object({
  source: z.string().trim().min(1).max(200),
  dry_run: z.boolean().default(true),
  batch_id: z.uuid().optional(),
  source_row_count: z.number().int().min(0).optional(),
  rows: z
    .array(z.object({ row_number: z.number().int().min(1), raw_record: z.record(z.string(), z.string()) }))
    .min(1)
    .max(1000),
});

export type ActivityCreate = z.infer<typeof activityCreateSchema>;
