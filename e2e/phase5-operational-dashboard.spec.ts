import { expect, test } from "@playwright/test";

const apiUrl = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:4010";

async function signIn(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@automon.local");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({
    timeout: 30_000,
  });
}

async function createAutomationWithKey(
  page: import("@playwright/test").Page,
  name: string,
  slug: string,
  interval = "60",
) {
  await page.goto("/automations/new");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Slug").fill(slug);
  await page.getByLabel("Category").selectOption("etl");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Environment").selectOption({ label: "Production (production)" });
  await page.getByLabel("Interval").fill(interval);
  await page.getByLabel("Grace period (seconds)").fill("60");
  await page.getByLabel("Timezone").fill("UTC");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Create automation" }).click();
  await expect(page).toHaveURL(new RegExp(`/automations/${slug}$`));

  await page.getByRole("link", { name: "Integration" }).click();
  await page.getByLabel("Key name").fill(`e2e-key-${slug}`);
  await page.getByRole("button", { name: "Generate API key" }).click();
  const keyLocator = page.getByTestId("revealed-api-key");
  await expect(keyLocator).toBeVisible();
  const fullKey = (await keyLocator.textContent())?.trim();
  expect(fullKey?.startsWith("am_live_")).toBeTruthy();
  return fullKey!;
}

test("Phase 5 operational dashboard and filter persistence", async ({ page, request }) => {
  test.setTimeout(240_000);
  const suffix = Date.now().toString(36);
  await signIn(page);

  // Evaluate missing first with a synthetic clock so later wall-clock reports
  // are not incorrectly advanced into missing by the same evaluate batch.
  const missingName = `P5 Missing ${suffix}`;
  const missingSlug = `p5-missing-${suffix}`;
  const missingKey = await createAutomationWithKey(page, missingName, missingSlug, "1");

  const t0 = new Date("2026-08-01T18:00:00.000Z");
  const okMissing = await request.post(`${apiUrl}/api/v1/reports`, {
    headers: { Authorization: `Bearer ${missingKey}`, "Content-Type": "application/json" },
    data: {
      externalRunId: `p5-ok-${suffix}`,
      status: "success",
      message: "baseline",
      finishedAt: t0.toISOString(),
      metrics: { checked: 1 },
    },
  });
  expect(okMissing.status()).toBe(201);

  const missingNow = new Date(t0.getTime() + 130_000).toISOString();
  const missingEval = await page.request.post("/api/monitoring/evaluate", {
    data: { now: missingNow },
  });
  expect(missingEval.ok()).toBeTruthy();

  const warningName = `P5 Warning ${suffix}`;
  const warningSlug = `p5-warning-${suffix}`;
  const warningKey = await createAutomationWithKey(page, warningName, warningSlug);

  const failingName = `P5 Failing ${suffix}`;
  const failingSlug = `p5-failing-${suffix}`;
  const failingKey = await createAutomationWithKey(page, failingName, failingSlug);

  const warn = await request.post(`${apiUrl}/api/v1/reports`, {
    headers: { Authorization: `Bearer ${warningKey}`, "Content-Type": "application/json" },
    data: {
      externalRunId: `p5-warn-${suffix}`,
      status: "warning",
      message: "soft issue",
      severity: "medium",
      warnings: [{ message: "row skew" }],
      metrics: { checked: 10, failed: 1 },
    },
  });
  expect(warn.status()).toBe(201);
  expect((await warn.json()).data.health).toBe("warning");

  const fail = await request.post(`${apiUrl}/api/v1/reports`, {
    headers: { Authorization: `Bearer ${failingKey}`, "Content-Type": "application/json" },
    data: {
      externalRunId: `p5-fail-${suffix}`,
      status: "failure",
      message: "hard fail",
      severity: "high",
      errors: [{ code: "E1", message: "boom" }],
      artifacts: [{ name: "log", type: "url", url: "https://example.com/log.txt" }],
      metadata: { password: "secret-value", region: "eu" },
      payload: { token: "should-redact", ok: true },
    },
  });
  expect(fail.status()).toBe(201);
  expect((await fail.json()).data.health).toBe("failing");

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByLabel("Summary counts").getByText("Missing")).toBeVisible();

  await page
    .getByLabel("Summary counts")
    .getByRole("link", { name: /Missing/i })
    .click();
  await expect(page).toHaveURL(/health=missing|quick=missing/);
  await expect(page.getByRole("link", { name: missingName })).toBeVisible();

  await page.getByRole("link", { name: missingName }).click();
  await expect(page.getByText("Missing").first()).toBeVisible();
  await expect(page.getByTestId("active-missing-incident")).toBeVisible();
  await page.getByLabel("Automation sections").getByRole("link", { name: "Incidents" }).click();
  await expect(page.getByRole("link", { name: /missing/i }).first()).toBeVisible();

  // Filter persistence
  await page.goto(`/automations?health=failing&tag=&page=1&sort=attention`);
  await expect(page).toHaveURL(/health=failing/);
  await expect(page.getByRole("link", { name: failingName })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/health=failing/);
  await expect(page.getByRole("link", { name: failingName })).toBeVisible();
});

test("Phase 5 run inspection with safe JSON", async ({ page, request }) => {
  test.setTimeout(180_000);
  const suffix = Date.now().toString(36);
  await signIn(page);

  const name = `P5 Run Inspect ${suffix}`;
  const slug = `p5-run-${suffix}`;
  const key = await createAutomationWithKey(page, name, slug);

  const report = await request.post(`${apiUrl}/api/v1/reports`, {
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    data: {
      externalRunId: `inspect-${suffix}`,
      status: "warning",
      message: "inspect me",
      severity: "medium",
      durationMs: 1200,
      errors: [{ code: "E2", message: "partial" }],
      warnings: [{ message: "slow" }],
      metrics: { latency_ms: 1200, rows: 42 },
      artifacts: [{ name: "report", type: "url", url: "https://example.com/a.json" }],
      metadata: { password: "super-secret", team: "ops" },
      payload: { apiKey: "am_live_secret", nested: { token: "abc" } },
      source: { type: "manual", url: "https://example.com" },
      git: { branch: "main", sha: "abcdef1234567890" },
    },
  });
  expect(report.status()).toBe(201);

  await page.goto(`/automations/${slug}?tab=runs`);
  await expect(page.locator("table tbody tr").first()).toBeVisible({ timeout: 30_000 });
  await page.locator("table tbody tr").first().getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Run details" })).toBeVisible();
  await expect(page.getByText("inspect me")).toBeVisible();
  await expect(page.getByText("latency_ms")).toBeVisible();
  await expect(page.getByText("partial")).toBeVisible();
  await expect(page.getByTestId("safe-json").first()).toBeVisible();
  await expect(page.getByText(/\[REDACTED\]|redacted/i).first()).toBeVisible();
  await page.getByRole("button", { name: "Copy JSON" }).first().click();
  await page.getByRole("button", { name: "Download JSON" }).first().click();
});
