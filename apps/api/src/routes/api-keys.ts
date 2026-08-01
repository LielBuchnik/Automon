import type { FastifyInstance } from "fastify";
import { createApiKeySchema } from "@automon/contracts";
import { DomainError, createApiKey, listApiKeysForAutomation } from "@automon/domain";
import type { AppDeps } from "../app.js";
import { createApiAuth, requireActor, type AuthContext } from "../auth-context.js";

export async function registerApiKeyRoutes(app: FastifyInstance, deps: AppDeps) {
  const authContext: AuthContext = {
    auth: createApiAuth(deps),
    database: deps.database,
    env: deps.env,
  };
  const db = deps.database.db;

  app.post("/api/v1/api-keys", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;

    const parsed = createApiKeySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? "Invalid body" });
    }

    try {
      const created = await createApiKey(db, actor, parsed.data, deps.env.API_KEY_PEPPER);
      return reply.status(201).send({
        data: {
          id: created.id,
          keyId: created.keyId,
          name: created.name,
          fullKey: created.fullKey,
          expiresAt: created.expiresAt,
          createdAt: created.createdAt,
        },
      });
    } catch (error) {
      if (error instanceof DomainError) {
        return reply.status(error.status).send({ error: error.message });
      }
      throw error;
    }
  });

  app.get("/api/v1/automations/:slug/api-keys", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    const { slug } = request.params as { slug: string };
    try {
      const keys = await listApiKeysForAutomation(db, actor, slug);
      return { data: keys };
    } catch (error) {
      if (error instanceof DomainError) {
        return reply.status(error.status).send({ error: error.message });
      }
      throw error;
    }
  });
}
