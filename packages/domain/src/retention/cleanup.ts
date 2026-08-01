import { and, eq, inArray, lt } from "drizzle-orm";
import { organizations, runs, type Database } from "@automon/database";
import { retentionCutoff } from "../orgs/settings.js";

type Db = Database["db"];

export type RetentionStats = {
  organizationsScanned: number;
  runsDeleted: number;
  batches: number;
  durationMs: number;
};

/**
 * Batched run retention cleanup.
 * - Uses each organization's run_retention_days
 * - Deletes oldest eligible runs in batches (cascade removes children)
 * - Incident opening/resolution run FKs are ON DELETE SET NULL
 * - Does not wrap the whole table in one transaction
 */
export async function runRetentionCleanup(
  db: Db,
  options: { batchSize?: number; now?: Date; organizationId?: string } = {},
): Promise<RetentionStats> {
  const batchSize = Math.min(Math.max(options.batchSize ?? 100, 1), 1000);
  const now = options.now ?? new Date();
  const started = Date.now();
  const stats: RetentionStats = {
    organizationsScanned: 0,
    runsDeleted: 0,
    batches: 0,
    durationMs: 0,
  };

  const orgs = options.organizationId
    ? await db.query.organizations.findMany({
        where: eq(organizations.id, options.organizationId),
      })
    : await db.query.organizations.findMany();

  for (const org of orgs) {
    stats.organizationsScanned += 1;
    const cutoff = retentionCutoff(now, org.runRetentionDays);

    while (true) {
      const batch = await db
        .select({ id: runs.id })
        .from(runs)
        .where(and(eq(runs.organizationId, org.id), lt(runs.receivedAt, cutoff)))
        .orderBy(runs.receivedAt)
        .limit(batchSize);

      if (batch.length === 0) break;

      const ids = batch.map((row) => row.id);
      await db.delete(runs).where(inArray(runs.id, ids));
      stats.runsDeleted += ids.length;
      stats.batches += 1;

      if (batch.length < batchSize) break;
    }
  }

  stats.durationMs = Date.now() - started;
  return stats;
}
