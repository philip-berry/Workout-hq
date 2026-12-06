import { z } from "zod";
import { ApiError, parseBody, v1 } from "@/lib/api/handler";
import { createActivity } from "@/lib/api/activities";
import { forgetKnownExercises, knownExercises } from "@/lib/api/known-exercises";
import { sha256Hex } from "@/lib/api/tokens";
import { uuidv5 } from "@/lib/import/ids";
import { parseWorkoutText, summarize, toActivityInputs } from "@/lib/nl/parse-workout";
import { prefsFromMetadata } from "@/lib/prefs";
import { getAdminClient } from "@/lib/supabase/admin";
import { kgToDisplay, metersToDisplay } from "@/lib/units";
import { activityCreateSchema } from "@/lib/validation/schemas";

const body = z.object({
  text: z.string().trim().min(1).max(5000),
  /** Preview only: parse and return what would be saved. */
  dry_run: z.boolean().default(false),
  /** IANA zone used for "today"/"yesterday"; defaults to the user's preference. */
  timezone: z.string().max(64).optional(),
});

/**
 * Log a workout written in plain language, e.g.
 *   "today\nstairstepper 10 min 467 steps\nBench press 3x10 @ 135\nfoam roller - back, glutes".
 * Weights without a unit use the user's unit preference. The same text for the same day is
 * idempotent (deterministic ids), so a retried request never creates a duplicate.
 */
export const POST = v1(
  "activities:write",
  async ({ db, userId, credentialId, req }) => {
    const input = await parseBody(req, body);
    const admin = credentialId ? getAdminClient() : null;
    const user = admin ? (await admin.auth.admin.getUserById(userId)).data.user : (await db.auth.getUser()).data.user;
    const prefs = prefsFromMetadata(user?.user_metadata);
    let timeZone = prefs.timezone;
    if (input.timezone) {
      try { new Intl.DateTimeFormat("en-US", { timeZone: input.timezone }); timeZone = input.timezone; } catch { throw new ApiError(422, "validation_failed", "Unknown timezone"); }
    }
    const now = new Date();
    const parsed = parseWorkoutText(input.text, { now, timeZone, units: prefs.units, known: await knownExercises(db, userId) });
    if (!parsed.entries.length) throw new ApiError(422, "nothing_recognised", parsed.warnings[0] ?? "No exercises recognised", { unparsed: parsed.unparsed });

    const fingerprint = await sha256Hex(input.text.toLowerCase().replace(/\s+/g, " ").trim());
    const groupId = await uuidv5(`text|${userId}|${parsed.date}|${fingerprint}`);
    const acts = toActivityInputs(parsed, { timeZone, now, groupId });
    const summary = summarize(parsed, (kg) => `${kgToDisplay(kg, prefs.units.weight)} ${prefs.units.weight}`, (m) => `${metersToDisplay(m, prefs.units.distance)} ${prefs.units.distance}`);
    const base = {
      date: parsed.date,
      summary,
      unparsed: parsed.unparsed,
      warnings: parsed.warnings,
      new_exercises: parsed.entries.filter((e) => e.match === "new").map((e) => e.name),
      entries: parsed.entries,
    };

    if (input.dry_run) {
      return { data: { ...base, dry_run: true, activities: acts.map((a) => ({ category: a.category, title: a.title, started_at: a.started_at, blocks: a.blocks.length })) } };
    }

    const saved = [];
    let anyCreated = false;
    for (const a of acts) {
      const id = await uuidv5(`${groupId}|${a.category}`);
      const valid = activityCreateSchema.parse({ ...a, id });
      const { activity, created } = await createActivity(db, userId, valid, { source: credentialId ? "api_text" : "app_text" });
      anyCreated ||= created;
      if (!activity) throw new ApiError(500, "database_error", "Activity was not saved");
      saved.push({ id: activity.id, category: activity.category, title: activity.title, started_at: activity.started_at, created });
    }
    forgetKnownExercises(userId);
    const out = { data: { ...base, dry_run: false, activities: saved } };
    return anyCreated ? out : Response.json({ ...out, replay: true }, { status: 200 });
  },
  { write: true, action: "activity.create_from_text" },
);
