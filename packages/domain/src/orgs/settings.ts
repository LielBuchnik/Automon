import { eq } from "drizzle-orm";
import { canManageOrganization, canViewOrganization } from "@automon/auth";
import type { UpdateOrganizationSettingsInput } from "@automon/contracts";
import { organizations, type Database } from "@automon/database";
import type { Actor } from "../automations/service.js";
import { writeAuditLog } from "../audit/write.js";
import { badRequest, forbidden, notFound } from "../errors.js";
import { isValidIanaTimezone } from "../validation.js";

type Db = Database["db"];

export async function getOrganizationSettings(db: Db, actor: Actor) {
  if (!canViewOrganization(actor.role)) throw forbidden();
  const org = await db.query.organizations.findFirst({
    where: eq(organizations.id, actor.organizationId),
  });
  if (!org) throw notFound("Organization not found");
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    timezone: org.timezone,
    runRetentionDays: org.runRetentionDays,
  };
}

export async function updateOrganizationSettings(
  db: Db,
  actor: Actor,
  input: UpdateOrganizationSettingsInput,
) {
  if (!canManageOrganization(actor.role)) throw forbidden("Admin role required");
  const org = await db.query.organizations.findFirst({
    where: eq(organizations.id, actor.organizationId),
  });
  if (!org) throw notFound("Organization not found");

  if (input.timezone && !isValidIanaTimezone(input.timezone)) {
    throw badRequest("Invalid timezone");
  }

  const [updated] = await db
    .update(organizations)
    .set({
      name: input.name?.trim() ?? org.name,
      timezone: input.timezone ?? org.timezone,
      runRetentionDays: input.runRetentionDays ?? org.runRetentionDays,
      updatedAt: new Date(),
    })
    .where(eq(organizations.id, org.id))
    .returning();

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action:
      input.runRetentionDays !== undefined && input.runRetentionDays !== org.runRetentionDays
        ? "organization.retention_changed"
        : "organization.settings_changed",
    resourceType: "organization",
    resourceId: org.id,
    metadata: {
      before: {
        name: org.name,
        timezone: org.timezone,
        runRetentionDays: org.runRetentionDays,
      },
      after: {
        name: updated!.name,
        timezone: updated!.timezone,
        runRetentionDays: updated!.runRetentionDays,
      },
    },
  });

  return {
    id: updated!.id,
    name: updated!.name,
    slug: updated!.slug,
    timezone: updated!.timezone,
    runRetentionDays: updated!.runRetentionDays,
  };
}

export function retentionCutoff(now: Date, runRetentionDays: number): Date {
  return new Date(now.getTime() - runRetentionDays * 24 * 60 * 60 * 1000);
}
