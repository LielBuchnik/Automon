import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { loadEnv } from "@automon/config";
import { createDb } from "@automon/database";
import {
  deliverNotificationFromOutbox,
  dispatchOutboxBatch,
  evaluateMonitoringBatch,
  routeOutboxEvent,
  runRetentionCleanup,
} from "@automon/domain";
import { createLogger } from "@automon/logger";
import {
  JOB_MONITORING_EVALUATE,
  JOB_NOTIFICATIONS_DELIVER,
  JOB_OUTBOX_DISPATCH,
  JOB_RETENTION_CLEANUP,
  QUEUE_MONITORING,
  QUEUE_NOTIFICATIONS,
  QUEUE_OUTBOX,
  QUEUE_RETENTION,
} from "./queues.js";

async function main() {
  const env = loadEnv();
  const logger = createLogger({ name: "worker", level: env.LOG_LEVEL });

  logger.info("Validating worker dependencies");

  const database = createDb(env.DATABASE_URL);
  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    lazyConnect: true,
  });

  const connection = { url: env.REDIS_URL };
  const monitoringQueue = new Queue(QUEUE_MONITORING, { connection });
  const outboxQueue = new Queue(QUEUE_OUTBOX, { connection });
  const notificationsQueue = new Queue(QUEUE_NOTIFICATIONS, { connection });
  const retentionQueue = new Queue(QUEUE_RETENTION, { connection });

  const workers: Worker[] = [];
  let shuttingDown = false;

  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Shutting down worker");
    await Promise.all(workers.map((worker) => worker.close()));
    await Promise.all([
      monitoringQueue.close(),
      outboxQueue.close(),
      notificationsQueue.close(),
      retentionQueue.close(),
    ]);
    try {
      await redis.quit();
    } catch (error) {
      logger.warn({ err: error }, "Redis quit failed during shutdown");
    }
    try {
      await database.close();
    } catch (error) {
      logger.warn({ err: error }, "Database close failed during shutdown");
    }
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  try {
    await redis.connect();
    await database.ping();
    const pong = await redis.ping();
    if (pong !== "PONG") {
      throw new Error(`Unexpected Redis ping response: ${pong}`);
    }
  } catch (error) {
    logger.error({ err: error }, "Worker startup failed");
    await redis.quit().catch(() => undefined);
    await database.close().catch(() => undefined);
    process.exit(1);
  }

  // Idempotent repeatable schedules.
  await monitoringQueue.add(
    JOB_MONITORING_EVALUATE,
    {},
    {
      repeat: { every: env.EVALUATOR_INTERVAL_MS },
      jobId: "monitoring.evaluate.repeat",
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  );
  await outboxQueue.add(
    JOB_OUTBOX_DISPATCH,
    {},
    {
      repeat: { every: env.OUTBOX_POLL_INTERVAL_MS },
      jobId: "outbox.dispatch.repeat",
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  );
  await retentionQueue.add(
    JOB_RETENTION_CLEANUP,
    {},
    {
      repeat: { every: env.RETENTION_INTERVAL_MS },
      jobId: "retention.cleanup.repeat",
      removeOnComplete: 50,
      removeOnFail: 50,
    },
  );

  workers.push(
    new Worker(
      QUEUE_MONITORING,
      async () => {
        const stats = await evaluateMonitoringBatch(database.db, {
          batchSize: env.EVALUATOR_BATCH_SIZE,
        });
        logger.info({ stats }, "Evaluator batch complete");
        return stats;
      },
      { connection, concurrency: 1 },
    ),
  );

  workers.push(
    new Worker(
      QUEUE_OUTBOX,
      async () => {
        const stats = await dispatchOutboxBatch(
          database.db,
          async (event) => {
            const route = routeOutboxEvent(event.eventType);
            const queue = route.queue === "notifications" ? notificationsQueue : monitoringQueue;
            await queue.add(
              route.jobName,
              {
                outboxEventId: event.eventId,
                eventType: event.eventType,
                organizationId: event.organizationId,
              },
              {
                jobId: event.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100),
                removeOnComplete: 200,
                removeOnFail: 200,
              },
            );
          },
          { batchSize: env.OUTBOX_BATCH_SIZE },
        );
        logger.info({ stats }, "Outbox dispatch batch complete");
        return stats;
      },
      { connection, concurrency: 1 },
    ),
  );

  workers.push(
    new Worker(
      QUEUE_NOTIFICATIONS,
      async (job) => {
        if (job.name !== JOB_NOTIFICATIONS_DELIVER) {
          return;
        }
        const outboxEventId = job.data.outboxEventId as string;
        const result = await deliverNotificationFromOutbox(database.db, {
          outboxEventId,
          forceFail: env.NOTIFICATION_FORCE_FAIL,
          encryptionKey: env.NOTIFICATION_ENCRYPTION_KEY,
          nodeEnv: env.NODE_ENV,
          allowPrivate: env.ALLOW_PRIVATE_WEBHOOK_URLS,
          defaultTimeoutMs: env.WEBHOOK_DEFAULT_TIMEOUT_MS,
        });
        logger.info(
          {
            outboxEventId,
            deliveryIds: result.deliveryIds,
            matchedRules: result.matchedRules,
            status: result.status,
            duplicate: result.duplicate,
            eventType: job.data.eventType,
          },
          "Notification delivery processed",
        );
        return result;
      },
      { connection, concurrency: 5 },
    ),
  );

  workers.push(
    new Worker(
      QUEUE_RETENTION,
      async () => {
        const stats = await runRetentionCleanup(database.db, {
          batchSize: env.RETENTION_BATCH_SIZE,
        });
        logger.info({ stats }, "Retention cleanup complete");
        return stats;
      },
      { connection, concurrency: 1 },
    ),
  );

  for (const worker of workers) {
    worker.on("failed", (job, error) => {
      logger.error({ err: error, jobId: job?.id, queue: worker.name }, "Worker job failed");
    });
  }

  logger.info(
    {
      evaluatorIntervalMs: env.EVALUATOR_INTERVAL_MS,
      outboxPollIntervalMs: env.OUTBOX_POLL_INTERVAL_MS,
    },
    "Worker ready (evaluator + outbox + notifications)",
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
