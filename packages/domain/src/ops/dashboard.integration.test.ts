import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { loadEnv } from "@automon/config";
import {
  automationEnvironments,
  createDb,
  environments,
  organizationMemberships,
  organizations,
  user,
  type Database,
} from "@automon/database";
import { createAutomation, getDashboardSummary, listAutomations, type Actor } from "../index.js";

function canConnectToDatabase(): boolean {
  try {
    loadEnv();
    return true;
  } catch {
    return false;
  }
}

const hasDatabase = canConnectToDatabase();

describe.skipIf(!hasDatabase)("dashboard ops integration", () => {
  let database: Database;
  let adminA: Actor;
  let adminB: Actor;
  let envA: { id: string };
  let envB: { id: string };

  beforeAll(async () => {
    const env = loadEnv();
    database = createDb(env.DATABASE_URL);
    const db = database.db;
    const suffix = randomUUID().slice(0, 8);

    const [orgA] = await db
      .insert(organizations)
      .values({ name: `Dash A ${suffix}`, slug: `dash-a-${suffix}` })
      .returning();
    const [orgB] = await db
      .insert(organizations)
      .values({ name: `Dash B ${suffix}`, slug: `dash-b-${suffix}` })
      .returning();

    const [userA] = await db
      .insert(user)
      .values({
        id: randomUUID(),
        name: "Dash Admin A",
        email: `dash-a-${suffix}@example.com`,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    const [userB] = await db
      .insert(user)
      .values({
        id: randomUUID(),
        name: "Dash Admin B",
        email: `dash-b-${suffix}@example.com`,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    await db.insert(organizationMemberships).values([
      { organizationId: orgA!.id, userId: userA!.id, role: "admin" },
      { organizationId: orgB!.id, userId: userB!.id, role: "admin" },
    ]);

    const [prodA] = await db
      .insert(environments)
      .values({
        organizationId: orgA!.id,
        name: "Production",
        slug: "production",
        isProduction: true,
      })
      .returning();
    const [prodB] = await db
      .insert(environments)
      .values({
        organizationId: orgB!.id,
        name: "Production",
        slug: "production",
        isProduction: true,
      })
      .returning();
    envA = prodA!;
    envB = prodB!;

    adminA = { userId: userA!.id, organizationId: orgA!.id, role: "admin" };
    adminB = { userId: userB!.id, organizationId: orgB!.id, role: "admin" };

    await createAutomation(db, adminA, {
      name: `Healthy ${suffix}`,
      slug: `healthy-${suffix}`,
      description: "",
      category: "etl",
      primaryOwnerId: adminA.userId,
      tags: ["ops"],
      enabled: true,
      environmentId: envA.id,
      monitoringEnabled: true,
      intervalValue: 60,
      intervalUnit: "minutes",
      gracePeriodSeconds: 300,
      timezone: "UTC",
    });

    await createAutomation(db, adminB, {
      name: `Other org ${suffix}`,
      slug: `other-${suffix}`,
      description: "",
      category: "etl",
      primaryOwnerId: adminB.userId,
      tags: [],
      enabled: true,
      environmentId: envB.id,
      monitoringEnabled: true,
      intervalValue: 60,
      intervalUnit: "minutes",
      gracePeriodSeconds: 300,
      timezone: "UTC",
    });
  });

  afterAll(async () => {
    await database.close();
  });

  it("scopes dashboard counts and filters by health/tag", async () => {
    const db = database.db;
    const slug = `missing-count-${randomUUID().slice(0, 8)}`;
    const created = await createAutomation(db, adminA, {
      name: `Missing count ${slug}`,
      slug,
      description: "",
      category: "etl",
      primaryOwnerId: adminA.userId,
      tags: ["billing"],
      enabled: true,
      environmentId: envA.id,
      monitoringEnabled: true,
      intervalValue: 1,
      intervalUnit: "minutes",
      gracePeriodSeconds: 30,
      timezone: "UTC",
    });

    await db
      .update(automationEnvironments)
      .set({ currentHealth: "missing" })
      .where(eq(automationEnvironments.id, created.automationEnvironmentId));

    const summary = await getDashboardSummary(db, adminA);
    expect(summary.counts.total).toBeGreaterThanOrEqual(2);
    expect(summary.counts.missing).toBeGreaterThanOrEqual(1);
    expect(summary.requiresAttention.some((row) => row.slug === created.slug)).toBe(true);

    const other = await getDashboardSummary(db, adminB);
    expect(other.requiresAttention.some((row) => row.slug === created.slug)).toBe(false);

    const listB = await listAutomations(db, adminB, { quick: "missing", page: 1, pageSize: 100 });
    expect(listB.items.some((item) => item.slug === created.slug)).toBe(false);

    const listA = await listAutomations(db, adminA, {
      health: "missing",
      sort: "attention",
      page: 1,
      pageSize: 100,
    });
    expect(listA.items.some((item) => item.slug === created.slug)).toBe(true);

    const tagged = await listAutomations(db, adminA, {
      tag: "billing",
      page: 1,
      pageSize: 100,
    });
    expect(tagged.items.some((item) => item.slug === created.slug)).toBe(true);
  });
});
