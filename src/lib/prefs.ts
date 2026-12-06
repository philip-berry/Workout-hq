import { DEFAULT_UNITS, type UnitPrefs } from "@/lib/units";

export interface Prefs {
  units: UnitPrefs;
  timezone: string;
  restDefaultS: number;
  theme: "dark" | "light";
  /** Google My Maps id shown on the Golf tab (the owner's own map of courses played). */
  golfMapId: string | null;
}

export function defaultPrefs(): Prefs {
  let tz = "America/New_York";
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz;
  } catch {}
  return { units: DEFAULT_UNITS, timezone: tz, restDefaultS: 90, theme: "dark", golfMapId: null };
}

/** Preferences live in Supabase auth user_metadata.whq_prefs (no migration required). */
export function prefsFromMetadata(meta: Record<string, unknown> | undefined): Prefs {
  const base = defaultPrefs();
  const p = (meta?.whq_prefs ?? {}) as Partial<Prefs>;
  return {
    units: { ...base.units, ...(p.units ?? {}) },
    timezone: typeof p.timezone === "string" ? p.timezone : base.timezone,
    restDefaultS: typeof p.restDefaultS === "number" ? p.restDefaultS : base.restDefaultS,
    theme: p.theme === "light" ? "light" : "dark",
    golfMapId: typeof p.golfMapId === "string" && /^[\w-]{10,100}$/.test(p.golfMapId) ? p.golfMapId : null,
  };
}
