import { expect, test, type Page } from "@playwright/test";

const MOCK = "http://127.0.0.1:54399";

async function dump() {
  return (await (await fetch(`${MOCK}/__dump`)).json()) as Record<string, Array<Record<string, unknown>>>;
}

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("e2e@example.test");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/today/);
}

test.beforeEach(async () => {
  await fetch(`${MOCK}/__reset`);
});

test("unauthenticated users are redirected; PWA files are public; API requires auth", async ({ page, request }) => {
  await page.goto("/history");
  await expect(page).toHaveURL(/\/login\?next=%2Fhistory/);
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  expect((await manifest.json()).display).toBe("standalone");
  expect((await request.get("/sw.js")).ok()).toBe(true);
  const api = await request.get("/api/v1/profile");
  expect(api.status()).toBe(401);
  expect((await api.json()).error.code).toBe("unauthenticated");
  const bad = await request.get("/api/v1/activities", { headers: { Authorization: "Bearer nope" } });
  expect(bad.status()).toBe(401);
});

test("strength workout: log a set, survive refresh, finish and persist canonical kg", async ({ page }) => {
  await signIn(page);
  await page.goto("/train");
  await page.getByRole("button", { name: /Strength/ }).click();
  await page.getByRole("button", { name: "Start now" }).click();
  await expect(page).toHaveURL(/\/workout/);
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByPlaceholder("Search exercise, muscle or equipment").fill("bench press");
  await page.getByRole("button", { name: /^Bench Press Chest/ }).click();
  await page.getByLabel("lb", { exact: true }).first().fill("225");
  await page.getByLabel("Reps").first().fill("5");
  await page.getByRole("button", { name: "Complete set" }).first().click();
  await expect(page.getByText("Rest", { exact: true })).toBeVisible();

  // refresh: draft and elapsed clock survive
  await page.reload();
  await expect(page.getByLabel("Reps").first()).toHaveValue("5");
  await expect(page.getByRole("button", { name: "Mark set incomplete" })).toBeVisible();

  await page.getByRole("button", { name: "Finish workout" }).click();
  await expect(page).toHaveURL(/\/history\/.+\?done=1/);
  await expect(page.getByText("Workout saved")).toBeVisible();
  await expect(page.getByText(/225 lb × 5 reps/)).toBeVisible();

  const db = await dump();
  expect(db.activities).toHaveLength(1);
  expect(db.activities[0].completed).toBe(true);
  expect(db.activity_sets).toHaveLength(1);
  expect(Number(db.activity_sets[0].weight_kg)).toBeCloseTo(102.06, 1);
  expect((db.activity_sets[0].metrics as Record<string, unknown>).set_type).toBe("working");
});

test("swim structured set: 4 x 100 yd, two reps done", async ({ page }) => {
  await signIn(page);
  await page.goto("/train");
  await page.getByRole("button", { name: /Swimming/ }).click();
  await page.getByRole("button", { name: "Start now" }).click();
  await page.getByRole("button", { name: "Add set" }).click();
  await page.getByRole("button", { name: /Add 4 × 100 Freestyle/ }).click();
  await expect(page.getByText("4 × 100yd Freestyle")).toBeVisible();
  await page.getByRole("button", { name: "Complete rep" }).first().click();
  await page.getByRole("button", { name: "Complete rep" }).first().click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Finish workout" }).click();
  await expect(page).toHaveURL(/\/history\//);
  const db = await dump();
  const m = db.activities[0].metrics as Record<string, number>;
  expect(m.total_distance_m).toBeCloseTo(182.88, 1); // 200 yd
  expect(db.activity_sets).toHaveLength(4);
});

test("offline sauna session is kept on device and syncs on reconnect", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/train");
  await page.getByRole("button", { name: /Sauna/ }).click();
  await page.getByRole("button", { name: "Start now" }).click();
  await expect(page).toHaveURL(/\/workout/);
  await context.setOffline(true);
  await page.getByRole("button", { name: "Start round" }).click();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "End round" }).click();
  await page.getByRole("button", { name: "Finish workout" }).click();
  await expect(page.getByText(/You're offline/)).toBeVisible();
  expect((await dump()).activities.filter((a) => a.completed)).toHaveLength(0);
  await context.setOffline(false);
  await expect.poll(async () => (await dump()).activities.filter((a) => a.completed).length, { timeout: 15000 }).toBe(1);
  const db = await dump();
  expect(db.activities[0].category).toBe("Sauna");
  expect((db.activities[0].metrics as Record<string, number>).rounds).toBe(1);
});

test("recovery check-in saves to the existing table", async ({ page }) => {
  await signIn(page);
  await page.goto("/recovery");
  for (const label of ["Energy", "Overall soreness", "Hip stiffness", "Lower-back stiffness", "Shoulder stiffness"]) {
    await page.getByRole("radiogroup", { name: label }).getByRole("radio", { name: "3" }).click();
  }
  await page.getByRole("button", { name: "Save check-in" }).click();
  await expect(page.getByText("Check-in saved.")).toBeVisible();
  const db = await dump();
  expect(db.recovery_checkins).toHaveLength(1);
  expect(db.recovery_checkins[0].energy).toBe(3);
});

async function seedStrength() {
  const H = { "content-type": "application/json", authorization: "Bearer e2e-access-token", apikey: "x" };
  const user_id = "11111111-1111-4111-8111-111111111111";
  const id = "22222222-2222-4222-8222-222222222222";
  await fetch(`${MOCK}/rest/v1/activities`, { method: "POST", headers: H, body: JSON.stringify({ id, user_id, category: "Strength", title: "Legs", started_at: new Date(Date.now() - 3600_000).toISOString(), duration_seconds: null, completed: true, metrics: {}, notes: "" }) });
  const sets = Array.from({ length: 6 }, (_, i) => ({ id: `33333333-3333-4333-8333-33333333333${i}`, user_id, activity_id: id, exercise: "Back Squat", position: i, reps: 5, weight_kg: 100, duration_seconds: null, distance_m: null, metrics: { set_type: "working", block_kind: "weighted" }, notes: "" }));
  await fetch(`${MOCK}/rest/v1/activity_sets`, { method: "POST", headers: H, body: JSON.stringify(sets) });
}

test("recovery body map reflects logged sets; history overview and Today card render", async ({ page }) => {
  await seedStrength();
  await signIn(page);
  await expect(page.getByText("Muscle recovery")).toBeVisible();
  await page.goto("/recovery");
  await expect(page.getByText("Days since last workout")).toBeVisible();
  const quadsRow = page.getByRole("row", { name: /Quads/ });
  await expect(quadsRow).toBeVisible();
  const pct = Number((await quadsRow.locator("td").last().innerText()).replace("%", ""));
  expect(pct).toBeLessThan(90);
  await page.getByRole("button", { name: "Quads" }).first().click({ force: true });
  await expect(page.getByText("Fully fresh in")).toBeVisible();

  await page.goto("/history");
  await expect(page.getByText("Sessions by year")).toBeVisible();
  await expect(page.getByRole("heading", { name: /by month/ })).toBeVisible();
  await page.getByRole("tab", { name: "Hours" }).click();
  await expect(page.getByText("Hours by year")).toBeVisible();
  await page.getByRole("tab", { name: "List" }).click();
  await expect(page.getByText("Legs")).toBeVisible();
});

test("history shows the yearly log and dashed log-only years when yearly_totals exists", async ({ page }) => {
  await seedStrength();
  await fetch(`${MOCK}/__enable/yearly_totals`);
  const H = { "content-type": "application/json", authorization: "Bearer e2e-access-token", apikey: "x" };
  const user_id = "11111111-1111-4111-8111-111111111111";
  await fetch(`${MOCK}/rest/v1/yearly_totals`, { method: "POST", headers: H, body: JSON.stringify([
    { user_id, year: 2015, category: "Running", distance_m: 83685.9, duration_seconds: 27720, source: "sports_spreadsheet" },
    { user_id, year: 2015, category: "Strength", distance_m: null, duration_seconds: 473400, source: "sports_spreadsheet" },
  ]) });
  await signIn(page);
  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "Yearly log" })).toBeVisible();
  const row = page.getByRole("row", { name: /2015/ });
  await expect(row).toContainText("52 mi");
  await expect(row).toContainText("132 h"); // strength
  await expect(row).toContainText("139 h"); // total
  await page.getByRole("tab", { name: "Hours" }).click();
  await expect(page.getByText(/Dashed bars are totals from your yearly log/)).toBeVisible();
});

test("strava webhook handshake is refused without configuration; settings degrades gracefully", async ({ page, request }) => {
  const r = await request.get("/api/integrations/strava/webhook?hub.mode=subscribe&hub.verify_token=x&hub.challenge=abc");
  expect(r.status()).toBe(403);
  const sync = await request.post("/api/integrations/strava/sync", { data: {} });
  expect(sync.status()).toBe(401);
  await signIn(page);
  await page.goto("/settings");
  await expect(page.getByText("Needs the integrations database migration")).toBeVisible();
});

test("log a workout from plain text: preview, save, idempotent", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: /Log from text/ }).click();
  await expect(page).toHaveURL(/\/log/);
  await page.getByLabel("Workout description").fill(`today
I did stairstepper 10 min 467 steps
Bench press - 3x10 @ 135
foam roller circuit  - back, glutes, hamstrings, quads, calfs
leg press machine 1 set at 270 25 reps`);
  await expect(page.getByText("What I understood")).toBeVisible();
  await expect(page.getByText("Stair Stepper", { exact: true })).toBeVisible();
  await expect(page.getByText("Foam Roll Calves", { exact: true })).toBeVisible();
  await expect(page.getByText(/3×10 @ 135 lb/)).toBeVisible();
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  const db = await dump();
  expect(db.activities.map((a) => a.category).sort()).toEqual(["Mobility", "Strength"]);
  const strength = db.activities.find((a) => a.category === "Strength")!;
  const group = (strength.metrics as Record<string, string>).activity_group;
  expect(group).toBeTruthy();
  expect(db.activities.every((a) => (a.metrics as Record<string, string>).activity_group === group && a.completed && a.notes === "")).toBe(true);
  const sets = db.activity_sets.filter((s) => s.activity_id === strength.id);
  expect(sets.map((s) => s.exercise)).toEqual(["Stair Stepper", "Bench Press", "Bench Press", "Bench Press", "Leg Press"]);
  expect(sets[0].duration_seconds).toBe(600);
  expect(Number(sets[1].weight_kg)).toBeCloseTo(61.23, 1);
  expect(Number(sets[4].reps)).toBe(25);
  expect(db.activity_sets.filter((s) => s.activity_id !== strength.id)).toHaveLength(5);

  // same text again: no duplicates
  await page.getByLabel("Workout description").fill(`today
I did stairstepper 10 min 467 steps
Bench press - 3x10 @ 135
foam roller circuit  - back, glutes, hamstrings, quads, calfs
leg press machine 1 set at 270 25 reps`);
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page.getByText(/nothing duplicated/)).toBeVisible();
  expect((await dump()).activities).toHaveLength(2);
});

test("golf tab: courses matched to rounds, unlisted courses, map link form", async ({ page }) => {
  await fetch(`${MOCK}/__enable/golf_courses`);
  const H = { "content-type": "application/json", authorization: "Bearer e2e-access-token", apikey: "x" };
  const user_id = "11111111-1111-4111-8111-111111111111";
  await fetch(`${MOCK}/rest/v1/golf_courses`, { method: "POST", headers: H, body: JSON.stringify([
    { id: "c1111111-1111-4111-8111-111111111111", user_id, name: "Kinloch Golf Club", country: "United States of America", region: "Virginia", aliases: [] },
    { id: "c2222222-2222-4222-8222-222222222222", user_id, name: "Cinnamon Hill Golf Course", country: "Jamaica", region: null, aliases: [] },
  ]) });
  await fetch(`${MOCK}/rest/v1/activities`, { method: "POST", headers: H, body: JSON.stringify([
    { id: "a1111111-1111-4111-8111-111111111111", user_id, category: "Golf", title: "Golf · Kinloch Golf Club", started_at: "2024-11-26T17:00:00Z", duration_seconds: 14400, completed: true, metrics: { session_type: "round", course: "Kinloch Golf Club", score: 94, par: 72, holes: 18 }, notes: "" },
    { id: "a2222222-2222-4222-8222-222222222222", user_id, category: "Golf", title: "Golf · Hanover Country Club", started_at: "2026-04-04T16:00:00Z", duration_seconds: 14400, completed: true, metrics: { session_type: "round", course: "Hanover Country Club", score: 95, par: 71, holes: 18 }, notes: "" },
  ]) });
  await signIn(page);
  await page.getByRole("link", { name: "Golf" }).click();
  await expect(page).toHaveURL(/\/golf/);
  await expect(page.getByText("1 round in the app · best 94")).toBeVisible();
  await expect(page.getByText("Jamaica", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "In your rounds, not on your list" })).toBeVisible();
  await expect(page.getByText("Hanover Country Club", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Kinloch Golf Club on Google Maps" })).toHaveAttribute("href", /google\.com\/maps\/search/);
  await page.getByLabel("Google My Maps link or embed code").fill("https://example.com/not-a-map");
  await page.getByRole("button", { name: "Save map" }).click();
  await expect(page.getByText(/doesn't look like a Google My Maps link or embed code/)).toBeVisible();
});
