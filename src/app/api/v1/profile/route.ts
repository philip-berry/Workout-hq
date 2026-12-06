import { v1 } from "@/lib/api/handler";
import { prefsFromMetadata } from "@/lib/prefs";
import { getAdminClient } from "@/lib/supabase/admin";

export const GET = v1("activities:read", async ({ db, userId, credentialId }) => {
  const admin = credentialId ? getAdminClient() : null;
  const u = admin ? (await admin.auth.admin.getUserById(userId)).data.user : (await db.auth.getUser()).data.user;
  const prefs = prefsFromMetadata(u?.user_metadata);
  return { data: { user_id: userId, timezone: prefs.timezone, units: prefs.units, default_rest_seconds: prefs.restDefaultS, canonical_units: { weight: "kg", distance: "m", temperature: "C", duration: "s" } } };
});
