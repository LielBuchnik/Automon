import { expect, test } from "@playwright/test";

const apiUrl = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:4010";

test("Phase 4 lifecycle: delayed → missing → notify → recover", async ({ page, request }) => {
  test.setTimeout(180_000);
  const suffix = Date.now().toString(36);
  const name = `Phase 4 Monitor ${suffix}`;
  const slug = `phase-4-monitor-${suffix}`;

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
  await page.getByLabel("Interval").fill("1");
  await page.getByLabel("Grace period (seconds)").fill("60");
  await page.getByLabel("Timezone").fill("UTC");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Create automation" }).click();
  await expect(page).toHaveURL(new RegExp(`/automations/${slug}$`));

  await page.getByRole("link", { name: "Integration" }).click();
  await page.getByLabel("Key name").fill(`e2e-key-${suffix}`);
  await page.getByRole("button", { name: "Generate API key" }).click();
  const keyLocator = page.getByTestId("revealed-api-key");
  await expect(keyLocator).toBeVisible();
  const fullKey = (await keyLocator.textContent())?.trim();
  expect(fullKey?.startsWith("am_live_")).toBeTruthy();

  const t0 = new Date("2026-08-01T18:00:00.000Z");
  const success = await request.post(`${apiUrl}/api/v1/reports`, {
    headers: {
      Authorization: `Bearer ${fullKey}`,
      "Content-Type": "application/json",
    },
    data: {
      externalRunId: `e2e-ok-${suffix}`,
      status: "success",
      message: "Phase 4 baseline",
      finishedAt: t0.toISOString(),
      metrics: { checked: 1 },
    },
  });
  expect(success.status()).toBe(201);
  expect((await success.json()).data.health).toBe("healthy");

  await page.reload();
  await expect(page.getByText("Healthy").first()).toBeVisible();

  const delayedNow = new Date(t0.getTime() + 61_000).toISOString();
  const delayedEval = await page.request.post("/api/monitoring/evaluate", {
    data: { now: delayedNow },
  });
  expect(delayedEval.ok()).toBeTruthy();
  expect((await delayedEval.json()).data.delayed).toBeGreaterThanOrEqual(1);

  await page.reload();
  await expect(page.getByText("Delayed").first()).toBeVisible();

  const missingNow = new Date(t0.getTime() + 121_000).toISOString();
  const missingEval = await page.request.post("/api/monitoring/evaluate", {
    data: { now: missingNow },
  });
  expect(missingEval.ok()).toBeTruthy();
  expect((await missingEval.json()).data.missing).toBeGreaterThanOrEqual(1);

  await page.reload();
  await expect(page.getByText("Missing").first()).toBeVisible();
  await expect(page.getByTestId("active-missing-incident")).toBeVisible();

  const dispatch = await page.request.post("/api/outbox/dispatch");
  expect(dispatch.ok()).toBeTruthy();
  expect((await dispatch.json()).data.published).toBeGreaterThanOrEqual(1);

  await page.goto("/missing");
  await expect(page.getByRole("link", { name })).toBeVisible();

  await page.goto("/incidents?scope=active&sort=newest_opened&pageSize=100");
  await expect(page.getByText(name).first()).toBeVisible({ timeout: 15_000 });
  const incidentCard = page
    .locator("div.rounded-2xl")
    .filter({ hasText: name })
    .filter({
      has: page.getByRole("link", { name: "Automation report missing" }),
    });
  await expect(incidentCard.first()).toBeVisible({ timeout: 15_000 });
  await incidentCard.getByRole("link", { name: "Automation report missing" }).first().click();
  await expect(page.getByTestId("incident-event-type").first()).toBeVisible();

  const recover = await request.post(`${apiUrl}/api/v1/reports`, {
    headers: {
      Authorization: `Bearer ${fullKey}`,
      "Content-Type": "application/json",
    },
    data: {
      externalRunId: `e2e-recover-${suffix}`,
      status: "success",
      message: "Back online",
      finishedAt: new Date(t0.getTime() + 180_000).toISOString(),
      metrics: { checked: 2 },
    },
  });
  expect(recover.status()).toBe(201);
  expect((await recover.json()).data.health).toBe("healthy");

  const recoverDispatch = await page.request.post("/api/outbox/dispatch");
  expect(recoverDispatch.ok()).toBeTruthy();

  await page.goto(`/automations/${slug}`);
  await expect(page.getByText("Healthy").first()).toBeVisible();
  await expect(page.getByTestId("active-missing-incident")).toHaveCount(0);

  await page.goto("/incidents");
  await expect(page.getByText(name)).toHaveCount(0);

  await page.goto(`/incidents`);
  // Recovery event is on the resolved incident detail — reopen via direct history not required;
  // verify missing list no longer includes this automation.
  await page.goto("/missing");
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});
