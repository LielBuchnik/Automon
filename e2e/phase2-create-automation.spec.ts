import { expect, test } from "@playwright/test";

test("admin creates automation and sees waiting for first report", async ({ page }) => {
  test.setTimeout(90_000);
  const suffix = Date.now().toString(36);
  const name = `Phase 2 Billing ${suffix}`;
  const slug = `phase-2-billing-${suffix}`;

  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@automon.local");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({
    timeout: 30_000,
  });

  await page.goto("/automations");
  await expect(page.getByRole("heading", { name: "Automations" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Create automation" }).first().click();
  await expect(page).toHaveURL(/\/automations\/new$/);

  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Slug").fill(slug);
  await page.getByLabel("Description").fill("Phase 2 playwright automation");
  await page.getByLabel("Category").selectOption("billing");
  await page.getByLabel("Tags (comma-separated)").fill("playwright, billing");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel("Environment").selectOption({ label: "Production (production)" });
  await page.getByLabel("Interval").fill("60");
  await page.getByLabel("Grace period (seconds)").fill("300");
  await page.getByLabel("Timezone").fill("UTC");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByText(name)).toBeVisible();
  await page.getByRole("button", { name: "Create automation" }).click();

  await expect(page).toHaveURL(new RegExp(`/automations/${slug}$`), { timeout: 45_000 });
  await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Waiting for first report")).toBeVisible();
  await expect(page.getByText("Unknown").first()).toBeVisible();
  await expect(page.getByText("Not scheduled until first report")).toBeVisible();
  await expect(page.getByText("Never").first()).toBeVisible();

  await page.goto("/automations");
  await page.getByLabel("Search").fill(name);
  await page.getByRole("button", { name: "Apply filters" }).click();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toBeVisible();
  await expect(row.getByText("Unknown")).toBeVisible();
});
