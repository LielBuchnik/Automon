import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { assertDemoSeedAllowed, loadEnv } from "@automon/config";
import { createLogger } from "@automon/logger";
import { createDb } from "./client.js";
import {
  account,
  environments,
  organizationMemberships,
  organizations,
  teams,
  user,
} from "./schema/index.js";
import { seedDemoScenarios } from "./seed-demo-scenarios.js";

const env = loadEnv();
assertDemoSeedAllowed(env);
const logger = createLogger({ name: "database-seed", level: env.LOG_LEVEL });
logger.warn(
  "Running development demo seed. Credentials are local-only and must never be used in production.",
);

type SeedUser = {
  email: string;
  password: string;
  name: string;
  role: "admin" | "member" | "viewer";
};

async function ensureUser(
  db: ReturnType<typeof createDb>["db"],
  seedUser: SeedUser,
): Promise<{ id: string }> {
  const existing = await db.query.user.findFirst({
    where: eq(user.email, seedUser.email),
  });

  if (existing) {
    return existing;
  }

  const userId = randomUUID();
  const now = new Date();
  const passwordHash = await hashPassword(seedUser.password);

  await db.insert(user).values({
    id: userId,
    name: seedUser.name,
    email: seedUser.email,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(account).values({
    id: randomUUID(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: passwordHash,
    createdAt: now,
    updatedAt: now,
  });

  return { id: userId };
}

async function main() {
  const { db, close } = createDb(env.DATABASE_URL);

  try {
    let org = await db.query.organizations.findFirst({
      where: eq(organizations.slug, env.SEED_ORG_SLUG),
    });

    if (!org) {
      const [created] = await db
        .insert(organizations)
        .values({
          name: env.SEED_ORG_NAME,
          slug: env.SEED_ORG_SLUG,
          timezone: "UTC",
        })
        .returning();
      org = created;
      logger.info({ slug: env.SEED_ORG_SLUG }, "Created seed organization");
    } else {
      logger.info({ slug: env.SEED_ORG_SLUG }, "Seed organization already exists");
    }

    if (!org) {
      throw new Error("Failed to resolve seed organization");
    }

    const seedUsers: SeedUser[] = [
      {
        email: env.SEED_ADMIN_EMAIL,
        password: env.SEED_ADMIN_PASSWORD,
        name: "AutoMon Admin",
        role: "admin",
      },
      {
        email: env.SEED_MEMBER_EMAIL,
        password: env.SEED_MEMBER_PASSWORD,
        name: "AutoMon Member",
        role: "member",
      },
      {
        email: env.SEED_VIEWER_EMAIL,
        password: env.SEED_VIEWER_PASSWORD,
        name: "AutoMon Viewer",
        role: "viewer",
      },
    ];

    for (const seedUser of seedUsers) {
      const createdUser = await ensureUser(db, seedUser);

      const existingMembership = await db.query.organizationMemberships.findFirst({
        where: and(
          eq(organizationMemberships.organizationId, org.id),
          eq(organizationMemberships.userId, createdUser.id),
        ),
      });

      if (!existingMembership) {
        await db.insert(organizationMemberships).values({
          organizationId: org.id,
          userId: createdUser.id,
          role: seedUser.role,
        });
        logger.info({ email: seedUser.email, role: seedUser.role }, "Created membership");
      } else {
        logger.info({ email: seedUser.email, role: seedUser.role }, "Membership already exists");
      }
    }

    const defaultEnvironments = [
      { name: "Development", slug: "development", isProduction: false },
      { name: "Staging", slug: "staging", isProduction: false },
      { name: "Production", slug: "production", isProduction: true },
    ] as const;

    for (const environment of defaultEnvironments) {
      const existing = await db.query.environments.findFirst({
        where: and(
          eq(environments.organizationId, org.id),
          eq(environments.slug, environment.slug),
        ),
      });
      if (!existing) {
        await db.insert(environments).values({
          organizationId: org.id,
          name: environment.name,
          slug: environment.slug,
          isProduction: environment.isProduction,
        });
        logger.info({ slug: environment.slug }, "Created seed environment");
      }
    }

    let team = await db.query.teams.findFirst({
      where: and(eq(teams.organizationId, org.id), eq(teams.slug, "platform")),
    });
    if (!team) {
      const [createdTeam] = await db
        .insert(teams)
        .values({
          organizationId: org.id,
          name: "Platform",
          slug: "platform",
        })
        .returning();
      team = createdTeam!;
      logger.info({ slug: "platform" }, "Created seed team");
    }

    const adminUser = await db.query.user.findFirst({
      where: eq(user.email, env.SEED_ADMIN_EMAIL),
    });
    const production = await db.query.environments.findFirst({
      where: and(eq(environments.organizationId, org.id), eq(environments.slug, "production")),
    });
    if (adminUser && production) {
      await seedDemoScenarios(db, {
        organizationId: org.id,
        adminUserId: adminUser.id,
        productionEnvironmentId: production.id,
        teamId: team.id,
        apiKeyPepper: env.API_KEY_PEPPER,
        notificationEncryptionKey: env.NOTIFICATION_ENCRYPTION_KEY,
      });
      logger.info("Seeded demo automation scenarios");
    }

    logger.info("Seed complete");
  } finally {
    await close();
  }
}

main().catch((error) => {
  logger.error({ err: error }, "Seed failed");
  process.exit(1);
});
