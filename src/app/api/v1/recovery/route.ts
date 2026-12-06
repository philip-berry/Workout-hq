import { dbError, parseBody, pagination, v1 } from "@/lib/api/handler";
import { recoveryCreateSchema } from "@/lib/validation/schemas";

export const GET = v1("recovery:read", async ({ db, userId, req }) => {
  const { limit, offset } = pagination(req);
  const r = await db.from("recovery_checkins").select("*").eq("user_id", userId).order("date", { ascending: false }).order("id").range(offset, offset + limit - 1);
  dbError(r.error);
  return { data: r.data, pagination: { limit, offset }, scale: "1–5. energy: higher is better; soreness/hips/back/shoulders/stress: higher is worse; sleep_quality: higher is better." };
});

export const POST = v1(
  "recovery:write",
  async ({ db, userId, req }) => {
    const input = await parseBody(req, recoveryCreateSchema);
    const row: Record<string, unknown> = { user_id: userId, date: input.date, energy: input.energy, soreness: input.soreness, hips: input.hips, back: input.back, shoulders: input.shoulders };
    for (const k of ["sleep_hours", "sleep_quality", "stress", "notes"] as const) if (input[k] != null) row[k] = input[k];
    const r = await db.from("recovery_checkins").upsert(row, { onConflict: "user_id,date" }).select("*").single();
    dbError(r.error);
    return { data: r.data };
  },
  { write: true, action: "recovery.upsert" },
);
