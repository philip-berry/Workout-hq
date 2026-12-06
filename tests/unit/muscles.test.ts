import { describe, expect, it } from "vitest";
import { FRESH_PCT, musclesFor, recoveryModel, setsByMuscle } from "@/lib/analytics/muscles";
import { setsByActivity } from "@/lib/analytics/summary";
import type { ActivityRow, ActivitySetRow } from "@/lib/workout/types";

const act = (p: Partial<ActivityRow>): ActivityRow => ({
  id: "a", user_id: "u", category: "Strength", title: "t", started_at: "2026-12-05T15:00:00Z", duration_seconds: null, completed: true, metrics: {}, notes: null, ...p,
});
let n = 0;
const set = (p: Partial<ActivitySetRow>): ActivitySetRow => ({
  id: `s${n++}`, user_id: "u", activity_id: "a", exercise: "Back Squat", position: 0, reps: 5, weight_kg: 100, duration_seconds: null, distance_m: null, metrics: { set_type: "working" }, notes: null, ...p,
});
const NOW = new Date("2026-12-06T15:00:00Z");

describe("musclesFor", () => {
  it("maps common exercises to primary and secondary muscles", () => {
    expect(musclesFor("Barbell Bench Press")).toMatchObject({ chest: 1, triceps: 0.5 });
    expect(musclesFor("Seated Leg Curl")).toEqual({ hamstrings: 1 });
    expect(musclesFor("Leg Press")).toMatchObject({ quads: 1, glutes: 0.7 });
    expect(musclesFor("Dumbbell Shoulder Press")).toMatchObject({ shoulders: 1 });
    expect(musclesFor("Lat Pulldown")).toMatchObject({ lats: 1 });
    expect(musclesFor("Cable Row")).toMatchObject({ upper_back: 1 });
    expect(musclesFor("Hammer Curls")).toMatchObject({ biceps: 1 });
    expect(musclesFor("Romanian Deadlift")).toMatchObject({ hamstrings: 1, lower_back: 0.7 });
    expect(musclesFor("Russian Twist")).toMatchObject({ obliques: 1 });
    expect(musclesFor("Heels Up Goblet Squat (Pregnancy)")).toMatchObject({ quads: 1 });
  });
  it("does not guess for stretches or unknown names", () => {
    expect(musclesFor("Foam Roll Quadriceps")).toEqual({});
    expect(musclesFor("Pigeon Pose")).toEqual({});
    expect(musclesFor("Zzzz")).toEqual({});
  });
});

describe("recoveryModel", () => {
  it("everything is fresh with no history, and days-since is null", () => {
    const m = recoveryModel([], new Map(), NOW);
    expect(m.freshCount).toBe(17);
    expect(m.daysSinceLastWorkout).toBeNull();
    expect(m.lastWorkoutAt).toBeNull();
  });

  it("loads trained muscles and recovers them over time", () => {
    const sets = Array.from({ length: 6 }, () => set({}));
    const acts = [act({ started_at: "2026-12-06T13:00:00Z" })];
    const fresh = recoveryModel(acts, setsByActivity(sets), NOW);
    expect(fresh.muscles.quads.recoveryPct).toBeLessThan(50);
    expect(fresh.muscles.quads.hoursToFresh).toBeGreaterThan(24);
    expect(fresh.muscles.chest.recoveryPct).toBe(100);
    expect(fresh.mostLoaded[0]).toBe("quads");
    expect(fresh.daysSinceLastWorkout).toBe(0);
    const later = recoveryModel(acts, setsByActivity(sets), new Date("2026-12-10T13:00:00Z"));
    expect(later.muscles.quads.recoveryPct).toBeGreaterThanOrEqual(FRESH_PCT);
    expect(later.daysSinceLastWorkout).toBe(4);
  });

  it("warm-ups count less than working sets", () => {
    const acts = [act({ started_at: "2026-12-06T13:00:00Z" })];
    const w = recoveryModel(acts, setsByActivity([set({ metrics: { set_type: "warmup" } })]), NOW);
    const h = recoveryModel(acts, setsByActivity([set({})]), NOW);
    expect(w.muscles.quads.fatigue).toBeLessThan(h.muscles.quads.fatigue);
    const legacy = recoveryModel(acts, setsByActivity([set({ metrics: { is_warmup: true } })]), NOW);
    expect(legacy.muscles.quads.fatigue).toBeCloseTo(w.muscles.quads.fatigue);
  });

  it("ignores incomplete, future and heat sessions for days-since", () => {
    const acts = [
      act({ id: "x", completed: false, started_at: "2026-12-06T12:00:00Z" }),
      act({ id: "y", started_at: "2026-12-07T12:00:00Z" }),
      act({ id: "z", category: "Sauna", started_at: "2026-12-06T12:00:00Z" }),
      act({ id: "a", started_at: "2026-12-03T12:00:00Z" }),
    ];
    const m = recoveryModel(acts, setsByActivity([set({ activity_id: "x" }), set({ activity_id: "y" })]), NOW);
    expect(m.daysSinceLastWorkout).toBe(3);
    expect(m.muscles.quads.recoveryPct).toBe(100);
  });

  it("uses duration for cardio without sets", () => {
    const m = recoveryModel([act({ category: "Running", duration_seconds: 3600, started_at: "2026-12-06T12:00:00Z" })], new Map(), NOW);
    expect(m.muscles.calves.recoveryPct).toBeLessThan(100);
    expect(m.muscles.chest.recoveryPct).toBe(100);
  });
});

describe("setsByMuscle", () => {
  it("counts working sets weighted by involvement", () => {
    const r = setsByMuscle([set({ exercise: "Bench Press" }), set({ exercise: "Bench Press", metrics: { set_type: "warmup" } })]);
    expect(r.chest).toBe(1);
    expect(r.triceps).toBe(0.5);
  });
});
