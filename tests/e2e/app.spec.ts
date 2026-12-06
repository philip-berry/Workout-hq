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
