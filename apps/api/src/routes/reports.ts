import type { FastifyInstance } from "fastify";
import { createReportSchema } from "@automon/contracts";
import {
  DomainError,
  authenticateApiKey,
  ingestReport,
  touchApiKeyLastUsed,
} from "@automon/domain";
import type { AppDeps } from "../app.js";

export async function registerReportRoutes(app: FastifyInstance, deps: AppDeps) {
  const db = deps.database.db;
  const limits = {
    maxMetrics: deps.env.REPORT_MAX_METRICS,
    maxErrors: deps.env.REPORT_MAX_ERRORS,
    maxWarnings: deps.env.REPORT_MAX_WARNINGS,
    maxArtifacts: deps.env.REPORT_MAX_ARTIFACTS,
    maxJsonDepth: deps.env.REPORT_MAX_JSON_DEPTH,
  };

  app.post(
    "/api/v1/reports",
    {
      config: {
        rateLimit: {
          max: deps.env.REPORT_RATE_LIMIT_MAX,
          timeWindow: deps.env.REPORT_RATE_LIMIT_WINDOW_MS,
        },
      },
      bodyLimit: deps.env.REPORT_MAX_BODY_BYTES,
    },
    async (request, reply) => {
      try {
        const apiKey = await authenticateApiKey(
          db,
          deps.env.API_KEY_PEPPER,
          request.headers.authorization,
        );

        const parsed = createReportSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            error: parsed.error.issues[0]?.message ?? "Invalid report payload",
          });
        }

        const result = await ingestReport(db, apiKey, parsed.data, limits);
        void touchApiKeyLastUsed(db, apiKey).catch(() => {
          // Best-effort; do not fail the ingest response.
        });

        return reply.status(result.duplicate ? 200 : 201).send({ data: result });
      } catch (error) {
        if (error instanceof DomainError) {
          return reply.status(error.status).send({ error: error.message });
        }
        deps.logger.error({ err: error }, "Report ingest failed");
        return reply.status(500).send({ error: "Internal server error" });
      }
    },
  );
}
