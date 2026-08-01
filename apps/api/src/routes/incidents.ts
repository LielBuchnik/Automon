import type { FastifyInstance } from "fastify";
import {
  DomainError,
  acknowledgeIncident,
  dispatchOutboxBatch,
  evaluateMonitoringBatch,
  getIncidentDetails,
  listActiveIncidents,
  listMissingAutomations,
} from "@automon/domain";
import type { AppDeps } from "../app.js";
import { createApiAuth, requireActor, type AuthContext } from "../auth-context.js";

export async function registerIncidentRoutes(app: FastifyInstance, deps: AppDeps) {
  const authContext: AuthContext = {
    auth: createApiAuth(deps),
    database: deps.database,
    env: deps.env,
  };
  const db = deps.database.db;

  app.get("/api/v1/incidents", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    try {
      return { data: await listActiveIncidents(db, actor) };
    } catch (error) {
      if (error instanceof DomainError) {
        return reply.status(error.status).send({ error: error.message });
      }
      throw error;
    }
  });

  app.get("/api/v1/incidents/:id", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    const { id } = request.params as { id: string };
    try {
      return { data: await getIncidentDetails(db, actor, id) };
    } catch (error) {
      if (error instanceof DomainError) {
        return reply.status(error.status).send({ error: error.message });
      }
      throw error;
    }
  });

  app.post("/api/v1/incidents/:id/acknowledge", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    const { id } = request.params as { id: string };
    try {
      return { data: await acknowledgeIncident(db, actor, id) };
    } catch (error) {
      if (error instanceof DomainError) {
        return reply.status(error.status).send({ error: error.message });
      }
      throw error;
    }
  });

  app.get("/api/v1/missing", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    try {
      const result = await listMissingAutomations(db, actor);
      return {
        data: result.items,
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
      };
    } catch (error) {
      if (error instanceof DomainError) {
        return reply.status(error.status).send({ error: error.message });
      }
      throw error;
    }
  });

  // Development/test-only synthetic clock helpers — never register in production.
  if (deps.env.ENABLE_TEST_CLOCK_ENDPOINTS && deps.env.NODE_ENV !== "production") {
    app.post("/api/v1/monitoring/evaluate", async (request, reply) => {
      const actor = await requireActor(request, reply, authContext);
      if (!actor) return;
      if (actor.role !== "admin") {
        return reply.status(403).send({ error: "Admin role required" });
      }
      const body = (request.body ?? {}) as {
        now?: string;
        batchSize?: number;
        automationEnvironmentId?: string;
      };
      const now = body.now ? new Date(body.now) : new Date();
      const stats = await evaluateMonitoringBatch(db, {
        now,
        batchSize: body.batchSize ?? deps.env.EVALUATOR_BATCH_SIZE,
      });
      return {
        data: {
          ...stats,
          testOnly: true,
          automationEnvironmentId: body.automationEnvironmentId ?? null,
        },
      };
    });

    app.post("/api/v1/outbox/dispatch", async (request, reply) => {
      const actor = await requireActor(request, reply, authContext);
      if (!actor) return;
      if (actor.role !== "admin") {
        return reply.status(403).send({ error: "Admin role required" });
      }
      const { deliverNotificationFromOutbox } = await import("@automon/domain");
      const stats = await dispatchOutboxBatch(db, async (event) => {
        await deliverNotificationFromOutbox(db, {
          outboxEventId: event.eventId,
          forceFail: deps.env.NOTIFICATION_FORCE_FAIL,
          encryptionKey: deps.env.NOTIFICATION_ENCRYPTION_KEY,
          nodeEnv: deps.env.NODE_ENV,
          allowPrivate: deps.env.ALLOW_PRIVATE_WEBHOOK_URLS,
          defaultTimeoutMs: deps.env.WEBHOOK_DEFAULT_TIMEOUT_MS,
        });
      });
      return { data: { ...stats, testOnly: true } };
    });
  }
}
