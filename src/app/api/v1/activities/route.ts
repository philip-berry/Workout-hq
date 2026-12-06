import { dbError, parseBody, pagination, v1 } from "@/lib/api/handler";
import { ACT_COLS, createActivity } from "@/lib/api/activities";
import { anyCategorySchema, activityCreateSchema } from "@/lib/validation/schemas";

export const GET = v1("activities:read", async ({ db, userId, req }) => {
  const { limit, offset } = pagination(req);
  const sp = req.nextUrl.searchParams;
  let q = db.from("activities").select(ACT_COLS, { count: "exact" }).eq("user_id", userId).order("started_at", { ascending: false }).order("id").range(offset, offset + limit - 1);
  const cat = sp.get("category");
  if (cat) q = q.eq("category", anyCategorySchema.parse(cat));
  if (sp.get("from")) q = q.gte("started_at", new Date(sp.get("from")!).toISOString());
  if (sp.get("to")) q = q.lt("started_at", new Date(sp.get("to")!).toISOString());
  if (sp.get("completed")) q = q.eq("completed", sp.get("completed") === "true");
  const r = await q;
  dbError(r.error);
  const total = r.count ?? 0;
  return { data: r.data, pagination: { limit, offset, total, next_offset: offset + limit < total ? offset + limit : null } };
});

export const POST = v1(
  "activities:write",
  async ({ db, userId, req }) => {
    const input = await parseBody(req, activityCreateSchema);
    const { activity, created } = await createActivity(db, userId, input);
    return created ? { data: activity } : Response.json({ data: activity, replay: true }, { status: 200 });
  },
  { write: true, action: "activity.create" },
);
