#!/usr/bin/env node
/**
 * Capture docs/images/*.png from a running local AutoMon stack.
 *
 * Prerequisites:
 *   - Stack up with demo seed (admin@automon.local / password123)
 *   - pnpm exec playwright install chromium  (if browsers missing)
 *
 * Usage:
 *   node scripts/capture-screenshots.mjs
 *
 * Env:
 *   WEB_URL          default http://localhost:3000
 *   API_URL          default http://localhost:4000
 *   SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD override demo login
 *
 * Never commits secrets into screenshots — API key reveal UI is avoided.
 * License: Apache-2.0
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "docs", "images");

const webUrl = (process.env.WEB_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const apiUrl = (process.env.API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const email = process.env.SEED_ADMIN_EMAIL ?? "admin@automon.local";
const password = process.env.SEED_ADMIN_PASSWORD ?? "password123";

const suffix = Date.now().toString(36);
const automationName = `Docs Screenshot ${suffix}`;
const automationSlug = `docs-screenshot-${suffix}`;

async function shot(page, name) {
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log(`wrote ${path.relative(root, file)}`);
}

async function signIn(page) {
  await page.goto(`${webUrl}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("heading", { name: "Dashboard" }).waitFor({ timeout: 30_000 });
}

async function createAutomationWithKey(page) {
  await page.goto(`${webUrl}/automations/new`);
  await page.getByLabel("Name").fill(automationName);
  await page.getByLabel("Slug").fill(automationSlug);
  await page.getByLabel("Category").selectOption("etl");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Environment").selectOption({ label: "Production (production)" });
  await page.getByLabel("Interval").fill("60");
  await page.getByLabel("Grace period (seconds)").fill("60");
  await page.getByLabel("Timezone").fill("UTC");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Create automation" }).click();
  await page.waitForURL(new RegExp(`/automations/${automationSlug}$`));

  await page.getByRole("link", { name: "Integration" }).click();
  await page.getByLabel("Key name").fill(`docs-key-${suffix}`);
  await page.getByRole("button", { name: "Generate API key" }).click();
  const keyLocator = page.getByTestId("revealed-api-key");
  await keyLocator.waitFor({ timeout: 15_000 });
  const fullKey = (await keyLocator.textContent())?.trim();
  if (!fullKey?.startsWith("am_live_")) {
    throw new Error("Failed to mint API key for screenshot fixture");
  }
  // Leave the reveal UI before any capture that might include this page.
  await page.getByRole("link", { name: "Overview" }).click();
  return fullKey;
}

async function postReport(apiKey) {
  const res = await fetch(`${apiUrl}/api/v1/reports`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      status: "success",
      message: "Docs screenshot fixture run",
      externalRunId: `docs-run-${suffix}`,
      metrics: { checked: 1 },
    }),
  });
  if (!res.ok) {
    throw new Error(`Report ingest failed: ${res.status} ${await res.text()}`);
  }
  const body = await res.json();
  return body.data;
}

async function main() {
  await mkdir(outDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });

  try {
    await signIn(page);

    await page.goto(`${webUrl}/`);
    await page.getByRole("heading", { name: "Dashboard" }).waitFor();
    await shot(page, "dashboard");

    await page.goto(`${webUrl}/automations`);
    await page.getByRole("heading", { name: "Automations" }).waitFor();
    await shot(page, "automations");

    const apiKey = await createAutomationWithKey(page);
    const report = await postReport(apiKey);

    await page.goto(`${webUrl}/automations/${automationSlug}`);
    await page.getByRole("heading", { name: automationName }).waitFor();
    await shot(page, "automation-detail");

    await page.goto(`${webUrl}/automations/${automationSlug}/runs/${report.runId}`);
    await page.getByText("Docs screenshot fixture run").waitFor({ timeout: 15_000 });
    await shot(page, "run-detail");

    await page.goto(`${webUrl}/missing`);
    await page.getByRole("heading", { name: "Missing reports" }).waitFor({ timeout: 15_000 });
    await shot(page, "missing-incident");

    await page.goto(`${webUrl}/settings/channels`);
    await page.getByRole("heading", { name: "Settings" }).waitFor({ timeout: 15_000 });
    await shot(page, "webhook-settings");

    console.log("Done. Review PNGs — ensure no API keys or webhook secrets are visible.");
    console.log(`Fixture automation slug (local only): ${automationSlug}`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
