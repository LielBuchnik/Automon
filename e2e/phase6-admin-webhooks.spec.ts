import { createServer, type IncomingMessage, type Server } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { expect, test } from "@playwright/test";

const apiUrl = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:4010";

function verifySignature(secret: string, timestamp: string, rawBody: string, header: string) {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const expected = Buffer.from(`v1=${digest}`);
  const provided = Buffer.from(header.trim());
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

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
  interval = "1",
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

test("Phase 6 webhook flow, key lifecycle, and members", async ({ page, request }) => {
  test.setTimeout(300_000);
  const suffix = Date.now().toString(36);
  const captured: Array<{ headers: IncomingMessage["headers"]; body: string }> = [];

  const receiver: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => {
      captured.push({ headers: req.headers, body: Buffer.concat(chunks).toString("utf8") });
      res.statusCode = 200;
      res.end("ok");
    });
  });
  await new Promise<void>((resolve) => receiver.listen(0, "127.0.0.1", () => resolve()));
  const port = (receiver.address() as { port: number }).port;
  const hookUrl = `http://127.0.0.1:${port}/hook`;

  try {
    await signIn(page);

    // --- Webhook channel + test ---
    await page.goto("/settings/channels");
    await page.getByLabel("Name").fill(`E2E Hook ${suffix}`);
    await page.getByLabel("Target URL").fill(hookUrl);
    await page.getByRole("button", { name: "Create channel" }).click();
    const secretLocator = page.getByTestId("webhook-signing-secret");
    await expect(secretLocator).toBeVisible({ timeout: 30_000 });
    const signingSecret = (await secretLocator.textContent())?.trim();
    expect(signingSecret?.length).toBeGreaterThan(16);

    await expect(page.getByRole("heading", { name: `E2E Hook ${suffix}` })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("button", { name: "Send test webhook" }).first().click();
    await expect(page.getByText(/Test delivered/i).first()).toBeVisible({ timeout: 30_000 });
    expect(captured.length).toBeGreaterThanOrEqual(1);
    const testHit = captured[captured.length - 1]!;
    expect(
      verifySignature(
        signingSecret!,
        String(testHit.headers["x-automon-timestamp"]),
        testHit.body,
        String(testHit.headers["x-automon-signature"]),
      ),
    ).toBe(true);

    await page.goto("/settings/deliveries");
    await expect(page.getByText("channel.test").first()).toBeVisible();

    // --- Alert rule + missing incident ---
    await page.goto("/settings/alert-rules");
    await page.getByLabel("Name").fill(`E2E Rule ${suffix}`);
    await page.getByLabel("Channel").selectOption({ label: `E2E Hook ${suffix}` });
    await page.locator('input[type="checkbox"][value="incident.opened"]').check();
    await page.locator('input[type="checkbox"][value="reporting.recovered"]').check();
    await page.getByRole("button", { name: "Create rule" }).click();
    await expect(page.getByText(`E2E Rule ${suffix}`).first()).toBeVisible({ timeout: 30_000 });

    const autoName = `P6 Missing ${suffix}`;
    const autoSlug = `p6-missing-${suffix}`;
    const apiKey = await createAutomationWithKey(page, autoName, autoSlug, "1");

    const t0 = new Date("2026-08-01T20:00:00.000Z");
    const baseline = await request.post(`${apiUrl}/api/v1/reports`, {
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      data: {
        externalRunId: `p6-ok-${suffix}`,
        status: "success",
        message: "baseline",
        finishedAt: t0.toISOString(),
        metrics: { checked: 1 },
      },
    });
    expect(baseline.status()).toBe(201);

    const missingNow = new Date(t0.getTime() + 130_000).toISOString();
    const beforeIncident = captured.length;
    const missingEval = await page.request.post("/api/monitoring/evaluate", {
      data: { now: missingNow },
    });
    expect(missingEval.ok()).toBeTruthy();

    // Dispatch may need a few passes when older stale outbox events exist.
    for (let attempt = 0; attempt < 5 && captured.length <= beforeIncident; attempt += 1) {
      const dispatch = await page.request.post("/api/outbox/dispatch");
      expect(dispatch.ok()).toBeTruthy();
      await page.waitForTimeout(500);
    }

    await expect.poll(() => captured.length, { timeout: 30_000 }).toBeGreaterThan(beforeIncident);

    const incidentHit = captured
      .slice()
      .reverse()
      .find((hit) => hit.body.includes("incident.opened"));
    expect(incidentHit).toBeTruthy();
    expect(
      verifySignature(
        signingSecret!,
        String(incidentHit!.headers["x-automon-timestamp"]),
        incidentHit!.body,
        String(incidentHit!.headers["x-automon-signature"]),
      ),
    ).toBe(true);

    const recover = await request.post(`${apiUrl}/api/v1/reports`, {
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      data: {
        externalRunId: `p6-recover-${suffix}`,
        status: "success",
        message: "recovered",
        finishedAt: new Date(t0.getTime() + 200_000).toISOString(),
        metrics: { checked: 1 },
      },
    });
    expect(recover.status()).toBe(201);
    const beforeRecover = captured.length;
    for (let attempt = 0; attempt < 5 && captured.length <= beforeRecover; attempt += 1) {
      const recoverDispatch = await page.request.post("/api/outbox/dispatch");
      expect(recoverDispatch.ok()).toBeTruthy();
      await page.waitForTimeout(500);
    }
    await expect.poll(() => captured.length, { timeout: 30_000 }).toBeGreaterThan(beforeRecover);

    // --- API key rotate / revoke ---
    await page.goto("/settings/api-keys");
    const keyCard = page.getByTestId(`api-key-card-e2e-key-${autoSlug}`);
    await expect(keyCard).toBeVisible({ timeout: 30_000 });
    await keyCard.getByRole("button", { name: "Rotate" }).click();
    const rotated = page.getByTestId("rotated-api-key");
    await expect(rotated).toBeVisible({ timeout: 30_000 });
    const newKey = (await rotated.textContent())?.trim();
    expect(newKey?.startsWith("am_live_")).toBeTruthy();

    const oldStillWorks = await request.post(`${apiUrl}/api/v1/reports`, {
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      data: {
        externalRunId: `p6-old-overlap-${suffix}`,
        status: "success",
        message: "overlap",
        finishedAt: new Date().toISOString(),
      },
    });
    expect(oldStillWorks.status()).toBe(201);

    const newWorks = await request.post(`${apiUrl}/api/v1/reports`, {
      headers: { Authorization: `Bearer ${newKey}`, "Content-Type": "application/json" },
      data: {
        externalRunId: `p6-new-overlap-${suffix}`,
        status: "success",
        message: "overlap-new",
        finishedAt: new Date().toISOString(),
      },
    });
    expect(newWorks.status()).toBe(201);

    page.once("dialog", (dialog) => dialog.accept());
    await page.goto("/settings/api-keys");
    const rotatedCard = page.getByTestId(`api-key-card-e2e-key-${autoSlug} (rotated)`);
    await expect(rotatedCard).toBeVisible({ timeout: 30_000 });
    await rotatedCard.getByRole("button", { name: "Revoke" }).click();
    await page.waitForTimeout(800);

    const revokedCheck = await request.post(`${apiUrl}/api/v1/reports`, {
      headers: { Authorization: `Bearer ${newKey}`, "Content-Type": "application/json" },
      data: {
        externalRunId: `p6-revoked-${suffix}`,
        status: "success",
        message: "should fail",
        finishedAt: new Date().toISOString(),
      },
    });
    expect(revokedCheck.status()).toBe(401);

    // --- Members + audit ---
    await page.goto("/settings/members");
    await expect(page.getByText("admin@automon.local", { exact: true }).first()).toBeVisible();
    await page.goto("/settings/audit");
    await expect(
      page.getByText(/notification_channel\.created|api_key\.rotated|member\./).first(),
    ).toBeVisible({
      timeout: 30_000,
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      receiver.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
