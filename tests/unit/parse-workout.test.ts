import { describe, expect, it } from "vitest";
import { parseWorkoutText, toActivityInputs, zonedIso, type KnownExercise } from "@/lib/nl/parse-workout";
import { activityCreateSchema } from "@/lib/validation/schemas";

const known: KnownExercise[] = [
  { name: "Stair Stepper", count: 180 }, { name: "Barbell Bench Press", count: 120 }, { name: "Dumbbell Bench Press", count: 40 },
  { name: "Machine Leg Press", count: 90 }, { name: "Leg Press", count: 150 }, { name: "Foam Roll Upper Back", count: 327 },
  { name: "Foam Roll Glutes", count: 263 }, { name: "Foam Roll Hamstrings", count: 250 }, { name: "Foam Roll Quadriceps", count: 260 },
  { name: "Lat Pulldown", count: 100 }, { name: "Plank", count: 20 }, { name: "Pull Up", count: 50 }, { name: "Running", count: 30 },
];
const now = new Date("2026-12-06T20:00:00Z"); // Sunday, 3pm New York
const opts = { now, timeZone: "America/New_York", units: { weight: "lb" as const, distance: "mi" as const, swim: "yd" as const }, known };
const LB = 0.45359237;

describe("parseWorkoutText — the owner's example", () => {
  const text = `today
I did stairstepper 10 min 467 steps
Bench press - 3x10 @ 135
foam roller circuit  - back, glutes, hamstrings, quads, calfs
leg press machine 1 set at 270 25 reps`;
  const p = parseWorkoutText(text, opts);

  it("understands every line", () => {
    expect(p.date).toBe("2026-12-06");
    expect(p.unparsed).toEqual([]);
    expect(p.entries.map((e) => e.name)).toEqual([
      "Stair Stepper", "Barbell Bench Press", "Foam Roll Upper Back", "Foam Roll Glutes", "Foam Roll Hamstrings", "Foam Roll Quadriceps", "Foam Roll Calves", "Machine Leg Press",
    ]);
  });
  it("stair stepper: 10 min timed, steps kept", () => {
    const e = p.entries[0];
    expect(e.kind).toBe("timed");
    expect(e.sets).toEqual([{ reps: null, weight_kg: null, duration_seconds: 600, distance_m: null }]);
    expect(e.meta.steps).toBe(467);
    expect(e.notes).toBe("467 steps");
  });
  it("bench: 3 sets of 10 at 135 lb stored in kg", () => {
    const e = p.entries[1];
    expect(e.kind).toBe("weighted");
    expect(e.sets).toHaveLength(3);
    expect(e.sets[0].reps).toBe(10);
    expect(e.sets[0].weight_kg).toBeCloseTo(135 * LB, 1);
  });
  it("foam rolling becomes mobility areas", () => {
    expect(p.entries.slice(2, 7).every((e) => e.category === "Mobility" && e.kind === "mobility")).toBe(true);
    expect(p.entries[6].match).toBe("new");
  });
  it("leg press: 1 set of 25 at 270 lb", () => {
    const e = p.entries[7];
    expect(e.sets).toHaveLength(1);
    expect(e.sets[0].reps).toBe(25);
    expect(e.sets[0].weight_kg).toBeCloseTo(270 * LB, 1);
  });
  it("groups into one visit: Strength + Mobility, valid API payloads", () => {
    const acts = toActivityInputs(p, { timeZone: opts.timeZone, now, groupId: "g1" });
    expect(acts.map((a) => a.category)).toEqual(["Strength", "Mobility"]);
    expect(acts[0].blocks.map((b) => b.name)).toEqual(["Stair Stepper", "Barbell Bench Press", "Machine Leg Press"]);
    expect(acts[0].title).toBe("Barbell Bench Press, Machine Leg Press");
    expect(acts[1].title).toBe("Foam rolling");
    expect(acts.every((a) => a.metrics.activity_group === "g1")).toBe(true);
    for (const a of acts) expect(activityCreateSchema.safeParse(a).success).toBe(true);
    expect(Date.parse(acts[0].started_at)).toBeLessThan(now.getTime());
  });
});

describe("parseWorkoutText — other phrasings", () => {
  const one = (t: string) => parseWorkoutText(t, opts).entries[0];
  it("sets of reps with weight lists and kg", () => {
    expect(one("lat pulldown 3 sets of 12 at 100/110/120").sets.map((s) => Math.round(s.weight_kg! / LB))).toEqual([100, 110, 120]);
    expect(one("squat 5x5 @ 100kg").sets[0].weight_kg).toBe(100);
    expect(one("deadlift 225x5").sets).toEqual([{ reps: 5, weight_kg: Math.round(225 * LB * 100) / 100, duration_seconds: null, distance_m: null }]);
    expect(one("curls 12 reps at 30").sets).toHaveLength(1);
    expect(one("rows 4x8,8,6,6 @ 95").sets.map((s) => s.reps)).toEqual([8, 8, 6, 6]);
  });
  it("bodyweight and timed holds", () => {
    const pu = one("pull ups 3x8");
    expect(pu.name).toBe("Pull Up");
    expect(pu.kind).toBe("bodyweight");
    const pl = one("plank 3x60s");
    expect(pl.kind).toBe("timed");
    expect(pl.sets.map((s) => s.duration_seconds)).toEqual([60, 60, 60]);
  });
  it("cardio activities with distance and time", () => {
    const p = parseWorkoutText("yesterday at 6am\nran 3.1 miles in 28:30", opts);
    expect(p.date).toBe("2026-12-05");
    expect(p.time).toBe("06:00");
    expect(p.entries[0]).toMatchObject({ name: "Running", category: "Running" });
    expect(p.entries[0].sets[0].duration_seconds).toBe(1710);
    expect(p.entries[0].sets[0].distance_m).toBeCloseTo(4988.97, 0);
    const [a] = toActivityInputs(p, { timeZone: opts.timeZone, now, groupId: "g" });
    expect(a.started_at).toBe("2026-12-05T11:00:00.000Z");
    expect(a.duration_seconds).toBe(1710);
    expect(a.metrics).toEqual({ distance_m: 4989 });
    expect(activityCreateSchema.safeParse(a).success).toBe(true);
  });
  it("swim, sauna and dates", () => {
    const sw = parseWorkoutText("Dec 3: swam 1000 yards 25 min", opts);
    expect(sw.date).toBe("2026-12-03");
    expect(sw.entries[0].sets[0].distance_m).toBeCloseTo(914.4);
    const sa = toActivityInputs(parseWorkoutText("sauna 20 min 180F", opts), { timeZone: opts.timeZone, now, groupId: "g" })[0];
    expect(sa).toMatchObject({ category: "Sauna", duration_seconds: 1200, metrics: { temperature_c: 82 } });
    expect(activityCreateSchema.safeParse(sa).success).toBe(true);
    expect(parseWorkoutText("monday\nbench 3x5 @ 185", opts).date).toBe("2026-11-30");
    expect(parseWorkoutText("Monster walk 2x20", opts).date).toBe("2026-12-06");
  });
  it("reports nothing recognised instead of guessing", () => {
    const p = parseWorkoutText("today", opts);
    expect(p.entries).toEqual([]);
    expect(p.warnings.length).toBe(1);
  });
});

describe("zonedIso", () => {
  it("converts local wall time to UTC across DST", () => {
    expect(zonedIso("2026-07-01", "06:00", "America/New_York")).toBe("2026-07-01T10:00:00.000Z");
    expect(zonedIso("2026-12-01", "06:00", "America/New_York")).toBe("2026-12-01T11:00:00.000Z");
  });
});

describe("parseWorkoutText — multiple set groups on one line", () => {
  it("weight x reps lists and 'then' groups", () => {
    const sq = parseWorkoutText("squats 135x8, 185x6, 225x4", opts).entries[0];
    expect(sq.sets.map((s) => [s.reps, Math.round(s.weight_kg! / LB)])).toEqual([[8, 135], [6, 185], [4, 225]]);
    const ht = parseWorkoutText("hip thrust 3x12 @ 185 lbs, then 1x20 @ 135", opts).entries[0];
    expect(ht.sets.map((s) => [s.reps, Math.round(s.weight_kg! / LB)])).toEqual([[12, 185], [12, 185], [12, 185], [20, 135]]);
    expect(ht.notes).toBeNull();
    const db = parseWorkoutText("incline db press 3x10 at 50s, felt strong", opts).entries[0];
    expect(db.name).toBe("Incline Dumbbell Press");
    expect(Math.round(db.sets[0].weight_kg! / LB)).toBe(50);
    expect(db.notes).toBe("felt strong");
    expect(parseWorkoutText("stretched hamstrings 5 min", opts).entries[0].name).toBe("Hamstring Stretch");
  });
});

describe("parseWorkoutText — loaded carries", () => {
  it("sets x distance with weight", () => {
    const e = parseWorkoutText("farmers walk 3x40 yds @ 50s", opts).entries[0];
    expect(e.sets).toHaveLength(3);
    expect(e.sets[0].distance_m).toBeCloseTo(36.6, 1);
    expect(e.sets[0].reps).toBeNull();
    expect(Math.round(e.sets[0].weight_kg! / LB)).toBe(50);
    expect(e.notes).toBeNull();
  });
});
