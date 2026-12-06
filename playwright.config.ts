import { defineConfig, devices } from "@playwright/test";

const MOCK = "http://127.0.0.1:54399";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: 0,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3100", ...devices["iPhone 15"], browserName: "chromium" },
  webServer: [
    { command: "node tests/e2e/mock-supabase.mjs", url: `${MOCK}/__dump`, reuseExistingServer: false },
    {
      command: "npx next dev -p 3100 -H 127.0.0.1",
      url: "http://127.0.0.1:3100/login",
      timeout: 180_000,
      reuseExistingServer: false,
      env: { NEXT_PUBLIC_SUPABASE_URL: MOCK, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e" },
    },
  ],
});
