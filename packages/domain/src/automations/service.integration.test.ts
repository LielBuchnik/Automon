import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { loadEnv } from "@automon/config";
import {
  createDb,
  environments,
  organizationMemberships,
  organizations,
  tags,
  teams,
  user,
  type Database,
} from "@automon/database";
import {
  createAutomation,
  DomainError,
  getAutomationBySlug,
  listAutomations,
  softDeleteAutomation,
  updateAutomation,
  type Actor,
} from "../index.js";

function canConnectToDatabase(): boolean {
  try {
    loadEnv();
    return true;
  } catch {
    return false;
  }
}

const hasDatabase = canConnectToDatabase();

describe.skipIf(!hasDatabase)("automation service integration", () => {
  let database: Database;
  let orgA: { id: string };
  let orgB: { id: string };
  let adminA: Actor;
  let memberA: Actor;
  let viewerA: Actor;
  let memberB: Actor;
  let envAProd: { id: string };
  let envB: { id: string };
  let teamA: { id: string };
  let teamB: { id: string };

  beforeAll(async () => {
    const env = loadEnv();
    database = createDb(env.DATABASE_URL);
    const db = database.db;
    const suffix = randomUUID().slice(0, 8);

    const [createdOrgA] = await db
      .insert(organizations)
      .values({ name: `Org A ${suffix}`, slug: `org-a-${suffix}` })
      .returning();
    const [createdOrgB] = await db
      .insert(organizations)
      .values({ name: `Org B ${suffix}`, slug: `org-b-${suffix}` })
      .returning();
    orgA = createdOrgA!;
    orgB = createdOrgB!;

    async function createUser(name: string, email: string) {
      const [created] = await db
        .insert(user)
        .values({
          id: randomUUID(),
          name,
          email,
          emailVerified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();
      return created!;
    }

    const adminUser = await createUser("Admin A", `admin-a-${suffix}@test.local`);
    const memberUser = await createUser("Member A", `member-a-${suffix}@test.local`);
    const viewerUser = await createUser("Viewer A", `viewer-a-${suffix}@test.local`);
    const otherMember = await createUser("Member B", `member-b-${suffix}@test.local`);

    await db.insert(organizationMemberships).values([
      { organizationId: orgA.id, userId: adminUser.id, role: "admin" },
      { organizationId: orgA.id, userId: memberUser.id, role: "member" },
      { organizationId: orgA.id, userId: viewerUser.id, role: "viewer" },
      { organizationId: orgB.id, userId: otherMember.id, role: "admin" },
    ]);

    const [prod] = await db
      .insert(environments)
      .values({
        organizationId: orgA.id,
        name: "Production",
        slug: "production",
        isProduction: true,
      })
      .returning();
    const [foreignEnv] = await db
      .insert(environments)
      .values({
        organizationId: orgB.id,
        name: "Production",
        slug: "production",
        isProduction: true,
      })
      .returning();
    envAProd = prod!;
    envB = foreignEnv!;

    const [tA] = await db
      .insert(teams)
      .values({ organizationId: orgA.id, name: "Platform", slug: "platform" })
      .returning();
    const [tB] = await db
      .insert(teams)
      .values({ organizationId: orgB.id, name: "Platform", slug: "platform" })
      .returning();
    teamA = tA!;
    teamB = tB!;

    adminA = { userId: adminUser.id, organizationId: orgA.id, role: "admin" };
    memberA = { userId: memberUser.id, organizationId: orgA.id, role: "member" };
    viewerA = { userId: viewerUser.id, organizationId: orgA.id, role: "viewer" };
    memberB = { userId: otherMember.id, organizationId: orgB.id, role: "admin" };
  });

  afterAll(async () => {
    await database.close();
  });

  function baseInput(overrides: Record<string, unknown> = {}) {
    return {
      name: "Nightly Billing",
      slug: `nightly-billing-${randomUUID().slice(0, 8)}`,
      description: "Checks billing reconciliation",
      category: "billing" as const,
      primaryOwnerId: adminA.userId,
      teamId: teamA.id,
      tags: ["Billing QA"],
      enabled: true,
      environmentId: envAProd.id,
      monitoringEnabled: true,
      intervalValue: 60,
      intervalUnit: "minutes" as const,
      gracePeriodSeconds: 300,
      timezone: "UTC",
      monitoringStartsAt: null,
      maxRuntimeSeconds: null,
      ...overrides,
    };
  }

  it("admin creates automation with unknown first-report state", async () => {
    const created = await createAutomation(database.db, adminA, baseInput());
    expect(created.currentHealth).toBe("unknown");
    expect(created.waitingForFirstReport).toBe(true);
    expect(created.nextExpectedAt).toBeNull();
    expect(created.missingAt).toBeNull();
    expect(created.latestReportLabel).toBe("Never");
    expect(created.statusMessage).toBe("Waiting for first report");
  });

  it("member creates an owned automation", async () => {
    const created = await createAutomation(
      database.db,
      memberA,
      baseInput({
        primaryOwnerId: memberA.userId,
        name: "Member Owned",
        slug: `member-${randomUUID().slice(0, 8)}`,
      }),
    );
    expect(created.primaryOwner.id).toBe(memberA.userId);
  });

  it("viewer cannot create", async () => {
    await expect(createAutomation(database.db, viewerA, baseInput())).rejects.toMatchObject({
      status: 403,
    } satisfies Partial<DomainError>);
  });

  it("member cannot edit another member’s automation", async () => {
    const created = await createAutomation(
      database.db,
      adminA,
      baseInput({
        primaryOwnerId: adminA.userId,
        slug: `admin-owned-${randomUUID().slice(0, 8)}`,
      }),
    );
    await expect(
      updateAutomation(database.db, memberA, created.slug, { description: "hacked" }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("rejects primary owner outside organization", async () => {
    await expect(
      createAutomation(database.db, adminA, baseInput({ primaryOwnerId: memberB.userId })),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects cross-organization environment/team", async () => {
    await expect(
      createAutomation(database.db, adminA, baseInput({ environmentId: envB.id })),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      createAutomation(database.db, adminA, baseInput({ teamId: teamB.id })),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("reuses duplicate normalized tags", async () => {
    const slug = `tag-reuse-${randomUUID().slice(0, 8)}`;
    await createAutomation(database.db, adminA, baseInput({ slug, tags: ["Nightly"] }));
    await createAutomation(
      database.db,
      adminA,
      baseInput({ slug: `${slug}-2`, tags: [" nightly "] }),
    );
    const tagRows = await database.db.query.tags.findMany({
      where: eq(tags.organizationId, orgA.id),
    });
    const nightly = tagRows.filter((tag) => tag.slug === "nightly");
    expect(nightly).toHaveLength(1);
  });

  it("rejects duplicate automation slug", async () => {
    const slug = `dup-slug-${randomUUID().slice(0, 8)}`;
    await createAutomation(database.db, adminA, baseInput({ slug }));
    await expect(createAutomation(database.db, adminA, baseInput({ slug }))).rejects.toMatchObject({
      status: 409,
    });
  });

  it("rolls back transaction when a tag is invalid after parent inserts", async () => {
    const slug = `rollback-${randomUUID().slice(0, 8)}`;
    await expect(
      createAutomation(
        database.db,
        adminA,
        baseInput({
          slug,
          tags: ["!!"],
        }),
      ),
    ).rejects.toMatchObject({ status: 400 });

    await expect(getAutomationBySlug(database.db, adminA, slug)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("hides soft-deleted and supports disabled filter/pagination", async () => {
    const prefix = `list-${randomUUID().slice(0, 6)}`;
    const a = await createAutomation(
      database.db,
      adminA,
      baseInput({ name: `${prefix}-A`, slug: `${prefix}-a`, enabled: true }),
    );
    await createAutomation(
      database.db,
      adminA,
      baseInput({ name: `${prefix}-B`, slug: `${prefix}-b`, enabled: false }),
    );
    await softDeleteAutomation(database.db, adminA, a.slug);

    const listed = await listAutomations(database.db, adminA, {
      q: prefix,
      sort: "name_asc",
      page: 1,
      pageSize: 10,
    });
    expect(listed.items.map((item) => item.slug)).toEqual([`${prefix}-b`]);

    const disabledOnly = await listAutomations(database.db, adminA, {
      q: prefix,
      enabled: false,
      sort: "name_desc",
      page: 1,
      pageSize: 10,
    });
    expect(disabledOnly.items).toHaveLength(1);
    expect(disabledOnly.items[0]?.enabled).toBe(false);

    const page = await listAutomations(database.db, adminA, {
      q: prefix,
      sort: "name_asc",
      page: 1,
      pageSize: 1,
    });
    expect(page.pageSize).toBe(1);
    expect(page.total).toBe(1);
  });
});
