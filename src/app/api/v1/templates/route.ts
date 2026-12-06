import { dbError, parseBody, v1 } from "@/lib/api/handler";
import { templateCreateSchema } from "@/lib/validation/schemas";

export const POST = v1(
  "plans:write",
  async ({ db, userId, req }) => {
    const input = await parseBody(req, templateCreateSchema);
    const r = await db.from("workout_templates").insert({ ...input, user_id: userId }).select("*").single();
    dbError(r.error);
    return { data: r.data };
  },
  { write: true, action: "template.create" },
);
