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
      schema: {
        tags: ["reports"],
        summary: "Ingest a structured automation report",
        description:
          "Authenticate with a Bearer API key. Returns 201 for a new run and 200 for an idempotent duplicate.",
        security: [{ bearerApiKey: [] }],
        body: {
          type: "object",
          required: ["status", "message"],
          properties: {
            schemaVersion: { type: "integer", enum: [1] },
            status: { type: "string", enum: ["success", "warning", "failure"] },
            message: { type: "string" },
            externalRunId: { type: "string" },
            idempotencyKey: { type: "string" },
            severity: { type: "string", enum: ["low", "medium", "high", "critical"] },
            summary: { type: "string" },
            startedAt: { type: "string", format: "date-time" },
            finishedAt: { type: "string", format: "date-time" },
            durationMs: { type: "integer", nullable: true },
            metrics: { type: "object", additionalProperties: true },
            errors: { type: "array", items: { type: "object", additionalProperties: true } },
            warnings: { type: "array", items: { type: "object", additionalProperties: true } },
            artifacts: { type: "array", items: { type: "object", additionalProperties: true } },
            payload: { type: "object", additionalProperties: true },
            metadata: { type: "object", additionalProperties: true },
            source: { type: "object", additionalProperties: true, nullable: true },
            git: { type: "object", additionalProperties: true, nullable: true },
          },
        },
        response: {
          201: {
            type: "object",
            properties: {
              data: { type: "object", additionalProperties: true },
            },
          },
          200: {
            type: "object",
            properties: {
              data: { type: "object", additionalProperties: true },
            },
          },
          400: {
            type: "object",
            properties: { error: { type: "string" } },
          },
          401: {
            type: "object",
            properties: { error: { type: "string" } },
          },
          403: {
            type: "object",
            properties: { error: { type: "string" } },
          },
          404: {
            type: "object",
            properties: { error: { type: "string" } },
          },
          409: {
            type: "object",
            properties: { error: { type: "string" } },
          },
          413: {
            type: "object",
            properties: { error: { type: "string" } },
          },
          422: {
            type: "object",
            properties: { error: { type: "string" } },
          },
          429: {
            type: "object",
            properties: {
              statusCode: { type: "integer" },
              error: { type: "string" },
              message: { type: "string" },
            },
          },
          500: {
            type: "object",
            properties: { error: { type: "string" } },
          },
        },
      },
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
