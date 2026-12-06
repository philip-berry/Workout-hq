import type { ActivityCategory } from "./categories";

/** Quantity kinds drive unit conversion between canonical storage and display. */
export type Quantity = "distance" | "speed" | "elevation" | "temperature" | "swimDistance" | "none";

export type FieldDef =
  | { key: string; label: string; type: "number"; quantity?: Quantity; unitLabel?: string; step?: number; integer?: boolean; min?: number; max?: number }
  | { key: string; label: string; type: "select"; options: Array<{ value: string | number; label: string }> }
  | { key: string; label: string; type: "text" }
  | { key: string; label: string; type: "rating"; hint: string };

const hr: FieldDef[] = [
  { key: "avg_hr", label: "Avg heart rate", type: "number", unitLabel: "bpm", integer: true },
  { key: "max_hr", label: "Max heart rate", type: "number", unitLabel: "bpm", integer: true },
];

const feel: FieldDef[] = [
  { key: "feel_before", label: "Feeling before", type: "rating", hint: "1 = drained · 5 = great" },
  { key: "feel_after", label: "Feeling after", type: "rating", hint: "1 = drained · 5 = great" },
];

const timing: FieldDef = {
  key: "timing",
  label: "When",
  type: "select",
  options: [
    { value: "after_workout", label: "After workout" },
    { value: "before_workout", label: "Before workout" },
    { value: "standalone", label: "Standalone" },
  ],
};

/** Fields stored in activities.metrics, per category. All optional. */
export const METRIC_FIELDS: Record<ActivityCategory, FieldDef[]> = {
  Strength: [],
  Swimming: [{ key: "moving_time_s", label: "Moving time (sec)", type: "number", integer: true }, ...hr],
  Cycling: [
    { key: "environment", label: "Setting", type: "select", options: [{ value: "outdoor", label: "Outdoor" }, { value: "indoor", label: "Indoor" }] },
    { key: "distance_m", label: "Distance", type: "number", quantity: "distance", step: 0.01 },
    { key: "avg_speed_mps", label: "Avg speed", type: "number", quantity: "speed", step: 0.1 },
    { key: "max_speed_mps", label: "Max speed", type: "number", quantity: "speed", step: 0.1 },
    { key: "elevation_gain_m", label: "Elevation gain", type: "number", quantity: "elevation" },
    { key: "avg_power_w", label: "Avg power", type: "number", unitLabel: "W", integer: true },
    { key: "max_power_w", label: "Max power", type: "number", unitLabel: "W", integer: true },
    { key: "avg_cadence_rpm", label: "Cadence", type: "number", unitLabel: "rpm", integer: true },
    ...hr,
  ],
  Running: [
    {
      key: "environment",
      label: "Setting",
      type: "select",
      options: [
        { value: "outdoor", label: "Outdoor" },
        { value: "treadmill", label: "Treadmill" },
        { value: "track", label: "Track" },
        { value: "trail", label: "Trail" },
      ],
    },
    { key: "distance_m", label: "Distance", type: "number", quantity: "distance", step: 0.01 },
    { key: "elevation_gain_m", label: "Elevation gain", type: "number", quantity: "elevation" },
    { key: "avg_cadence_spm", label: "Cadence", type: "number", unitLabel: "spm", integer: true },
    ...hr,
  ],
  Mobility: [
    {
      key: "context",
      label: "Session",
      type: "select",
      options: [
        { value: "standalone", label: "Mobility only" },
        { value: "pre_workout", label: "Before a workout" },
        { value: "post_workout", label: "After a workout" },
      ],
    },
    { key: "pre_stiffness", label: "Stiffness before", type: "rating", hint: "1 = loose · 5 = very stiff" },
    { key: "post_stiffness", label: "Stiffness after", type: "rating", hint: "1 = loose · 5 = very stiff" },
  ],
  Golf: [
    {
      key: "session_type",
      label: "Type",
      type: "select",
      options: [
        { value: "round", label: "Round" },
        { value: "range", label: "Driving range" },
        { value: "practice", label: "Practice" },
      ],
    },
    { key: "course", label: "Course", type: "text" },
    { key: "holes", label: "Holes", type: "select", options: [{ value: 18, label: "18 holes" }, { value: 9, label: "9 holes" }] },
    { key: "score", label: "Total score", type: "number", integer: true },
    { key: "par", label: "Course par", type: "number", integer: true },
    { key: "transport", label: "Walking or riding", type: "select", options: [{ value: "walking", label: "Walking" }, { value: "riding", label: "Riding" }] },
    { key: "distance_walked_m", label: "Distance walked", type: "number", quantity: "distance", step: 0.01 },
    { key: "fairways_hit", label: "Fairways hit", type: "number", integer: true },
    { key: "fairways_possible", label: "Fairways possible", type: "number", integer: true },
    { key: "greens_in_regulation", label: "Greens in regulation", type: "number", integer: true },
    { key: "putts", label: "Putts", type: "number", integer: true },
    { key: "balls_hit", label: "Balls hit (range)", type: "number", integer: true },
  ],
  Sauna: [
    { key: "temperature_c", label: "Temperature", type: "number", quantity: "temperature" },
    { key: "humidity_pct", label: "Humidity", type: "number", unitLabel: "%" },
    timing,
    { key: "hydration_ml", label: "Water", type: "number", unitLabel: "ml", integer: true },
    ...feel,
  ],
  Steam: [
    { key: "temperature_c", label: "Temperature", type: "number", quantity: "temperature" },
    { key: "humidity_pct", label: "Humidity", type: "number", unitLabel: "%" },
    timing,
    { key: "hydration_ml", label: "Water", type: "number", unitLabel: "ml", integer: true },
    ...feel,
  ],
};
