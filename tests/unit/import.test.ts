import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/import/csv";
import { parseHistoryCsv, parseHistoryRecords, parseSourceDate } from "@/lib/import/history";
import { measured, normalizeHistory } from "@/lib/import/normalize";
import { classifyExercise } from "@/lib/import/classify";
import { uuidv5 } from "@/lib/import/ids";

// Synthetic fixture for parser tests only. Not real workout history.
const HEADER = "index,Date,Exercise,Reps,Weight(kg),Duration(s),Distance(m),Incline,Resistance,isWarmup,Note,multiplier";
const CSV = [
  HEADER,
  '0,2024-03-01 07:15:00 -0500,Bench Press,10,40,,,,,1,,1',
  '1,2024-03-01 07:15:00 -0500,Bench Press,5,100,,,,,0,"felt good, strong",1',
  '2,2024-03-01 07:15:00 -0500,Swimming,,,1800,1500,,,0,,1',
  '3,2024-03-01 07:15:00 -0500,Treadmill,,,600,1000,2,,0,,1',
  '4,2024-03-03 18:00:00 -0500,Pull Up,8,,,,,,0,,1',
  '5,2024-03-03 18:00:00 -0500,,8,abc,,,,,0,,1',
].join("\r\n");

describe("csv", () => {
  it("parses quotes and CRLF", () => {
    const t = parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n');
    expect(t).toEqual([["a", "b"], ["x, y", 'he said "hi"']]);
  });
});

describe("history import", () => {
  it("validates rows and reports counts", () => {
    const { rows, report } = parseHistoryCsv(CSV);
    expect(report.totalRows).toBe(6);
    expect(report.rejectedRows).toBe(1);
    expect(report.distinctTimestamps).toBe(2);
    expect(report.warmupRows).toBe(1);
    expect(report.missingColumns).toEqual([]);
    expect(rows[1].note).toBe("felt good, strong");
    expect(rows[0].startedAt).toBe("2024-03-01T12:15:00.000Z");
    expect(rows[0].offset).toBe("-0500");
    expect(rows[0].raw["Weight(kg)"]).toBe("40");
  });

  it("does not invent timestamps without an offset unless a zone is given", () => {
    expect(parseSourceDate("2024-07-01 08:00:00").startedAt).toBeNull();
    expect(parseSourceDate("2024-07-01 08:00:00", "America/New_York").startedAt).toBe("2024-07-01T12:00:00.000Z");
    expect(parseSourceDate("2024-01-01 08:00:00", "America/New_York").startedAt).toBe("2024-01-01T13:00:00.000Z");
  });

  it("normalizes idempotently and splits categories per visit", async () => {
    const { rows } = parseHistoryCsv(CSV);
    const a = await normalizeHistory(rows, { userId: "u1", source: "test.csv" });
    const b = await normalizeHistory(rows, { userId: "u1", source: "test.csv" });
    expect(a.activities.map((x) => x.id)).toEqual(b.activities.map((x) => x.id));
    expect(a.sets.map((x) => x.id)).toEqual(b.sets.map((x) => x.id));
    expect(a.categoryCounts).toEqual({ Strength: 2, Swimming: 1, Unclassified: 1 });
    expect(a.unclassifiedExercises).toEqual(["Treadmill"]);
    expect(a.activities.every((x) => x.duration_seconds === null)).toBe(true);
    const bench = a.sets.filter((s) => s.exercise === "Bench Press");
    expect(bench[0].metrics?.set_type).toBe("warmup");
    expect(bench[0].metrics?.block_id).toBe(bench[1].metrics?.block_id);
    expect((a.sets[3].metrics?.source as { incline: number }).incline).toBe(2);
    expect(a.skipped).toEqual([{ rowNumber: 6, reason: "missing_date_or_exercise" }]);
  });

  it("classifies conservatively", () => {
    const base = { reps: null, weightKg: null, durationS: null, distanceM: null };
    expect(classifyExercise({ ...base, exercise: "Butterfly", reps: 12, weightKg: 30 }).category).toBe("Strength");
    expect(classifyExercise({ ...base, exercise: "Plank" }).category).toBe("Unclassified");
    expect(classifyExercise({ ...base, exercise: "Outdoor Run" }).category).toBe("Running");
    expect(classifyExercise({ ...base, exercise: "Plank" }, new Map([["plank", "Strength"]])).category).toBe("Strength");
  });

  it("generates valid v5 uuids", async () => {
    const id = await uuidv5("x");
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await uuidv5("x")).toBe(id);
  });

  it("accepts raw records without an index column, trims values, and nulls unused 0.0 fields", async () => {
    const raw = {
      Date: "2026-12-05 16:21:23 +0000", Exercise: "Dip", Reps: " 8", "Weight(kg)": "0.0", "Duration(s)": "0.0",
      "Distance(m)": "0.0", Incline: "0.0", Resistance: "0.0", isWarmup: "true", Note: "", multiplier: " 2.0",
    };
    const { rows, report } = parseHistoryRecords([{ rowNumber: 1, raw }]);
    expect(report.missingColumns).toEqual([]);
    expect(rows[0]).toMatchObject({ index: null, reps: 8, weightKg: 0, multiplier: 2, isWarmup: true, startedAt: "2026-12-05T16:21:23.000Z" });
    const out = await normalizeHistory(rows, { userId: "00000000-0000-4000-8000-000000000001", source: "WorkoutExport.csv" });
    const set = out.sets[0];
    expect([set.reps, set.weight_kg, set.duration_seconds, set.distance_m]).toEqual([8, null, null, null]);
    expect(set.metrics).toMatchObject({ set_type: "warmup", is_warmup: true, block_kind: "bodyweight" });
    expect(set.metrics?.source).toMatchObject({ index: null, incline: 0, multiplier: 2, is_warmup_raw: "true" });
    expect(measured(0)).toBeNull();
    expect(measured(2.5)).toBe(2.5);
    expect(measured(null)).toBeNull();
  });
});
