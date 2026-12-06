import { dbError, v1 } from "@/lib/api/handler";

/** Distinct exercise names with set counts. Use the name (URL-encoded) as the id for /history. */
export const GET = v1("activities:read", async ({ db, userId, req }) => {
  const q = req.nextUrl.searchParams.get("q")?.toLowerCase() ?? "";
  const counts = new Map<string, number>();
  for (let off = 0; off < 50000; off += 1000) {
    const r = await db.from("activity_sets").select("exercise").eq("user_id", userId).order("id").range(off, off + 999);
    dbError(r.error);
    for (const x of r.data ?? []) counts.set(x.exercise, (counts.get(x.exercise) ?? 0) + 1);
    if ((r.data?.length ?? 0) < 1000) break;
  }
  const data = [...counts.entries()]
    .filter(([n]) => !q || n.toLowerCase().includes(q))
    .sort((a, b) => b[1] - a[1])
    .map(([name, set_count]) => ({ id: encodeURIComponent(name), name, set_count }));
  return { data };
});
