/**
 * Activity categories. Values match the existing `activities.category`
 * values in production (capitalised). `Unclassified` exists only for
 * historical rows that cannot be categorised reliably and is never offered
 * as a new-workout option.
 */
export const ACTIVITY_CATEGORIES = [
  "Strength",
  "Swimming",
  "Cycling",
  "Running",
  "Mobility",
  "Golf",
  "Sauna",
  "Steam",
] as const;

export const ALL_CATEGORIES = [...ACTIVITY_CATEGORIES, "Unclassified"] as const;

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];
export type AnyCategory = (typeof ALL_CATEGORIES)[number];

export const CATEGORY_SLUGS: Record<AnyCategory, string> = {
  Strength: "strength",
  Swimming: "swimming",
  Cycling: "cycling",
  Running: "running",
  Mobility: "mobility",
  Golf: "golf",
  Sauna: "sauna",
  Steam: "steam",
  Unclassified: "unclassified",
};

export function categoryFromSlug(slug: string): ActivityCategory | null {
  const hit = ACTIVITY_CATEGORIES.find((c) => CATEGORY_SLUGS[c] === slug);
  return hit ?? null;
}

export function isActivityCategory(v: unknown): v is ActivityCategory {
  return typeof v === "string" && (ACTIVITY_CATEGORIES as readonly string[]).includes(v);
}

export const CATEGORY_META: Record<
  AnyCategory,
  { label: string; blurb: string; color: string; timer: boolean }
> = {
  Strength: { label: "Strength", blurb: "Sets, reps & weight", color: "var(--cat-strength)", timer: false },
  Swimming: { label: "Swimming", blurb: "Structured pool sets", color: "var(--cat-swimming)", timer: false },
  Cycling: { label: "Cycling", blurb: "Indoor or outdoor rides", color: "var(--cat-cycling)", timer: false },
  Running: { label: "Running", blurb: "Runs, treadmill, intervals", color: "var(--cat-running)", timer: false },
  Mobility: { label: "Mobility", blurb: "Stretches & holds", color: "var(--cat-mobility)", timer: false },
  Golf: { label: "Golf", blurb: "Rounds, range & practice", color: "var(--cat-golf)", timer: false },
  Sauna: { label: "Sauna", blurb: "Timed heat sessions", color: "var(--cat-sauna)", timer: true },
  Steam: { label: "Steam room", blurb: "Timed steam sessions", color: "var(--cat-steam)", timer: true },
  Unclassified: { label: "Unclassified", blurb: "Historical, needs review", color: "var(--muted-foreground)", timer: false },
};
