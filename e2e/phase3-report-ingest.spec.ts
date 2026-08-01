import { expect, test } from "@playwright/test";

const apiUrl = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:4010";

test("admin generates key, submits report, sees healthy state", async ({ page, request }) => {
  test.setTimeout(120_000);
  const suffix = Date.now().toString(36);
  const name = `Phase 3 Ingest ${suffix}`;
  const slug = `phase-3-ingest-${suffix}`;

  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@automon.local");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({
    timeout: 30_000,
  });

  await page.goto("/automations/new");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Slug").fill(slug);
  await page.getByLabel("Category").selectOption("etl");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Environment").selectOption({ label: "Production (production)" });
  await page.getByLabel("Interval").fill("60");
  await page.getByLabel("Grace period (seconds)").fill("300");
  await page.getByLabel("Timezone").fill("UTC");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Create automation" }).click();
  await expect(page).toHaveURL(new RegExp(`/automations/${slug}$`));
  await expect(page.getByText("Waiting for first report")).toBeVisible();

  await page.getByRole("link", { name: "Integration" }).click();
  await page.getByLabel("Key name").fill(`e2e-key-${suffix}`);
  await page.getByRole("button", { name: "Generate API key" }).click();
  const keyLocator = page.getByTestId("revealed-api-key");
  await expect(keyLocator).toBeVisible();
  const fullKey = (await keyLocator.textContent())?.trim();
  expect(fullKey?.startsWith("am_live_")).toBeTruthy();

  const response = await request.post(`${apiUrl}/api/v1/reports`, {
    headers: {
      Authorization: `Bearer ${fullKey}`,
      "Content-Type": "application/json",
    },
    data: {
      externalRunId: `e2e-${suffix}`,
      status: "success",
      message: "Validation completed",
      metrics: { checked: 1000, failed: 0 },
    },
  });
  expect(response.status()).toBe(201);
  const body = await response.json();
  expect(body.data.health).toBe("healthy");
  expect(body.data.duplicate).toBe(false);

  await page.goto(`/automations/${slug}`);
  await expect(page.getByText("Waiting for first report")).toHaveCount(0);
  await expect(page.getByText("Healthy").first()).toBeVisible();
  await expect(page.getByTestId("latest-report-status")).toHaveText("success");
  await expect(page.getByTestId("next-expected")).not.toHaveText("—");
  await expect(page.getByTestId("missing-at")).not.toHaveText("—");
  await page.getByRole("link", { name: "View latest run" }).click();
  await expect(page.getByRole("heading", { name: "Run details" })).toBeVisible();
  await expect(page.getByText("Validation completed")).toBeVisible();
});
