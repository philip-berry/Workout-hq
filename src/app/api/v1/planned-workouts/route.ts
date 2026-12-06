import { dbError, parseBody, pagination, v1 } from "@/lib/api/handler";
import { plannedWorkoutCreateSchema } from "@/lib/validation/schemas";

export const GET = v1("plans:read", async ({ db, userId, req }) => {
  const { limit, offset } = pagination(req);
  const sp = req.nextUrl.searchParams;
  let q = db.from("planned_workouts").select("*").eq("user_id", userId).order("scheduled_on").order("id").range(offset, offset + limit - 1);
  if (sp.get("from")) q = q.gte("scheduled_on", sp.get("from")!);
  if (sp.get("to")) q = q.lte("scheduled_on", sp.get("to")!);
  if (sp.get("status")) q = q.eq("status", sp.get("status")!);
  const r = await q;
  dbError(r.error);
  return { data: r.data, pagination: { limit, offset } };
});

export const POST = v1(
  "plans:write",
  async ({ db, userId, credentialId, req }) => {
    const input = await parseBody(req, plannedWorkoutCreateSchema);
    const r = await db.from("planned_workouts").insert({ ...input, user_id: userId, source: credentialId ? "api" : "user" }).select("*").single();
    dbError(r.error);
    return { data: r.data };
  },
  { write: true, action: "planned_workout.create" },
);
