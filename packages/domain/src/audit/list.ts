import { and, count, desc, eq, gte, lte } from "drizzle-orm";
import { canManageOrganization } from "@automon/auth";
import type { ListAuditQuery } from "@automon/contracts";
import { auditLogs, type Database } from "@automon/database";
import type { Actor } from "../automations/service.js";
import { forbidden } from "../errors.js";

type Db = Database["db"];

export async function listAuditLogs(db: Db, actor: Actor, query: ListAuditQuery) {
  if (!canManageOrganization(actor.role)) throw forbidden("Admin role required");

  const filters = [eq(auditLogs.organizationId, actor.organizationId)];
  if (query.actorId) filters.push(eq(auditLogs.actorUserId, query.actorId));
  if (query.action) filters.push(eq(auditLogs.action, query.action));
  if (query.resourceType) filters.push(eq(auditLogs.resourceType, query.resourceType));
  if (query.from) filters.push(gte(auditLogs.createdAt, new Date(query.from)));
  if (query.to) filters.push(lte(auditLogs.createdAt, new Date(query.to)));

  const [totalRow] = await db
    .select({ value: count() })
    .from(auditLogs)
    .where(and(...filters));

  const rows = await db.query.auditLogs.findMany({
    where: and(...filters),
    orderBy: [desc(auditLogs.createdAt)],
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });

  return {
    items: rows.map((row) => ({
      id: row.id,
      actorUserId: row.actorUserId,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      metadata: row.metadata,
      createdAt: row.createdAt.toISOString(),
    })),
    total: totalRow?.value ?? 0,
    page: query.page,
    pageSize: query.pageSize,
  };
}
