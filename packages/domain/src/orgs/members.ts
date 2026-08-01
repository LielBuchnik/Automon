import { and, asc, count, eq } from "drizzle-orm";
import { canManageOrganization } from "@automon/auth";
import type { OrganizationRole } from "@automon/database";
import { organizationMemberships, user, type Database } from "@automon/database";
import type { Actor } from "../automations/service.js";
import { writeAuditLog } from "../audit/write.js";
import { badRequest, forbidden, notFound } from "../errors.js";

type Db = Database["db"];

function assertAdmin(actor: Actor) {
  if (!canManageOrganization(actor.role)) throw forbidden("Admin role required");
}

async function adminCount(db: Db, organizationId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(organizationMemberships)
    .where(
      and(
        eq(organizationMemberships.organizationId, organizationId),
        eq(organizationMemberships.role, "admin"),
      ),
    );
  return Number(row?.value ?? 0);
}

export async function listMembers(db: Db, actor: Actor) {
  assertAdmin(actor);
  const rows = await db.query.organizationMemberships.findMany({
    where: eq(organizationMemberships.organizationId, actor.organizationId),
    with: { user: true },
    orderBy: [asc(organizationMemberships.createdAt)],
  });
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    role: row.role,
    name: row.user.name,
    email: row.user.email,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function addMemberByEmail(
  db: Db,
  actor: Actor,
  args: { email: string; role: OrganizationRole },
) {
  assertAdmin(actor);
  const existingUser = await db.query.user.findFirst({
    where: eq(user.email, args.email.toLowerCase()),
  });
  if (!existingUser) {
    throw badRequest("No local user exists with that email. Create the user account first.");
  }

  const existing = await db.query.organizationMemberships.findFirst({
    where: and(
      eq(organizationMemberships.organizationId, actor.organizationId),
      eq(organizationMemberships.userId, existingUser.id),
    ),
  });
  if (existing) throw badRequest("User is already a member of this organization");

  const [created] = await db
    .insert(organizationMemberships)
    .values({
      organizationId: actor.organizationId,
      userId: existingUser.id,
      role: args.role,
    })
    .returning();

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: "member.added",
    resourceType: "membership",
    resourceId: created!.id,
    metadata: { userId: existingUser.id, email: existingUser.email, role: args.role },
  });

  return {
    id: created!.id,
    userId: existingUser.id,
    email: existingUser.email,
    role: args.role,
  };
}

export async function updateMemberRole(
  db: Db,
  actor: Actor,
  membershipId: string,
  role: OrganizationRole,
) {
  assertAdmin(actor);
  const membership = await db.query.organizationMemberships.findFirst({
    where: and(
      eq(organizationMemberships.id, membershipId),
      eq(organizationMemberships.organizationId, actor.organizationId),
    ),
  });
  if (!membership) throw notFound("Membership not found");

  if (membership.role === "admin" && role !== "admin") {
    const admins = await adminCount(db, actor.organizationId);
    if (admins <= 1) {
      throw forbidden("Cannot demote the last admin");
    }
  }

  const [updated] = await db
    .update(organizationMemberships)
    .set({ role })
    .where(eq(organizationMemberships.id, membership.id))
    .returning();

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: "member.role_changed",
    resourceType: "membership",
    resourceId: membership.id,
    metadata: {
      userId: membership.userId,
      before: membership.role,
      after: role,
    },
  });

  return updated!;
}

export async function removeMember(db: Db, actor: Actor, membershipId: string) {
  assertAdmin(actor);
  const membership = await db.query.organizationMemberships.findFirst({
    where: and(
      eq(organizationMemberships.id, membershipId),
      eq(organizationMemberships.organizationId, actor.organizationId),
    ),
  });
  if (!membership) throw notFound("Membership not found");

  if (membership.role === "admin") {
    const admins = await adminCount(db, actor.organizationId);
    if (admins <= 1) {
      throw forbidden("Cannot remove the last admin");
    }
  }

  await db.delete(organizationMemberships).where(eq(organizationMemberships.id, membership.id));

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: "member.removed",
    resourceType: "membership",
    resourceId: membership.id,
    metadata: { userId: membership.userId, role: membership.role },
  });
}
