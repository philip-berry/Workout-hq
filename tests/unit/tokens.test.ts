import { describe, expect, it } from "vitest";
import { generateToken, hasScope, looksLikeToken, sha256Hex } from "@/lib/api/tokens";
import { activityCreateSchema, importRowsSchema } from "@/lib/validation/schemas";

describe("api tokens", () => {
  it("generates well-formed unique tokens and stable hashes", async () => {
    const a = generateToken();
    expect(looksLikeToken(a)).toBe(true);
    expect(generateToken()).not.toBe(a);
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hasScope(["activities:read"], "activities:write")).toBe(false);
  });
});

describe("validation", () => {
  it("validates category-specific metrics", () => {
    const base = { category: "Swimming", title: "Swim", started_at: "2026-12-06T07:00:00-05:00" };
    expect(activityCreateSchema.safeParse({ ...base, metrics: { pool_unit: "yd", pool_length: 25 } }).success).toBe(true);
    expect(activityCreateSchema.safeParse({ ...base, metrics: { score: 80 } }).success).toBe(false);
    expect(activityCreateSchema.safeParse({ ...base, category: "Unclassified" }).success).toBe(false);
  });
  it("caps import batch size", () => {
    const rows = Array.from({ length: 1001 }, (_, i) => ({ row_number: i + 1, raw_record: {} }));
    expect(importRowsSchema.safeParse({ source: "x", rows }).success).toBe(false);
  });
});
