import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3175";

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 100_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  use: { baseURL },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3175",
    url: baseURL,
    timeout: 120_000,
    env: {
      APP_ORIGIN: baseURL,
      APP_TEST_MODE: "1",
      APP_TEST_STORE: join(tmpdir(), `kaam-kundali-test-${randomUUID()}.json`),
      GEMINI_ENABLED: "0",
    },
  },
});
