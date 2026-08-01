import { defineConfig, devices } from "@playwright/test";

const webPort = process.env.PLAYWRIGHT_WEB_PORT ?? "3010";
const apiPort = process.env.PLAYWRIGHT_API_PORT ?? "4010";
const webUrl = process.env.PLAYWRIGHT_WEB_URL ?? `http://localhost:${webPort}`;
const apiUrl = process.env.PLAYWRIGHT_API_URL ?? `http://localhost:${apiPort}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: webUrl,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: `pnpm --filter @automon/api exec tsx src/index.ts`,
      url: `${apiUrl}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...process.env,
        API_HOST: "127.0.0.1",
        API_PORT: apiPort,
        API_URL: apiUrl,
        WEB_URL: webUrl,
        BETTER_AUTH_URL: webUrl,
        ENABLE_TEST_CLOCK_ENDPOINTS: "true",
      },
    },
    {
      command: `pnpm --filter @automon/web exec next dev --port ${webPort}`,
      url: webUrl,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...process.env,
        WEB_URL: webUrl,
        BETTER_AUTH_URL: webUrl,
        NEXT_PUBLIC_BETTER_AUTH_URL: webUrl,
        API_URL: apiUrl,
        ENABLE_TEST_CLOCK_ENDPOINTS: "true",
      },
    },
  ],
});
