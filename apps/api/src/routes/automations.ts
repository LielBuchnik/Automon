import type { FastifyInstance } from "fastify";
import {
  createAutomationSchema,
  createTagSchema,
  listAutomationsQuerySchema,
  updateAutomationSchema,
} from "@automon/contracts";
import {
  DomainError,
  createAutomation,
  createTag,
  getAutomationBySlug,
  listAutomations,
  listEligibleOwners,
  listEnvironments,
  listTags,
  listTeams,
  setAutomationEnabled,
  updateAutomation,
} from "@automon/domain";
import type { AppDeps } from "../app.js";
import { createApiAuth, requireActor, type AuthContext } from "../auth-context.js";

function sendDomainError(
  reply: { status: (code: number) => { send: (body: unknown) => unknown } },
  error: unknown,
) {
  if (error instanceof DomainError) {
    return reply.status(error.status).send({ error: error.message });
  }
  throw error;
}

export async function registerAutomationRoutes(app: FastifyInstance, deps: AppDeps) {
  const authContext: AuthContext = {
    auth: createApiAuth(deps),
    database: deps.database,
    env: deps.env,
  };
  const db = deps.database.db;

  app.get("/api/v1/environments", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    return listEnvironments(db, actor);
  });

  app.get("/api/v1/teams", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    return listTeams(db, actor);
  });

  app.get("/api/v1/tags", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    return listTags(db, actor);
  });

  app.post("/api/v1/tags", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    const parsed = createTagSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? "Invalid tag" });
    }
    try {
      const tag = await createTag(db, actor, parsed.data.name);
      return reply.status(201).send(tag);
    } catch (error) {
      return sendDomainError(reply, error);
    }
  });

  app.get("/api/v1/members", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    return listEligibleOwners(db, actor);
  });

  app.get("/api/v1/automations", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    const parsed = listAutomationsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? "Invalid query" });
    }
    try {
      return await listAutomations(db, actor, parsed.data);
    } catch (error) {
      return sendDomainError(reply, error);
    }
  });

  app.get("/api/v1/automations/:slug", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    const { slug } = request.params as { slug: string };
    try {
      return await getAutomationBySlug(db, actor, slug);
    } catch (error) {
      return sendDomainError(reply, error);
    }
  });

  app.post("/api/v1/automations", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    const parsed = createAutomationSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? "Invalid body" });
    }
    try {
      const created = await createAutomation(db, actor, parsed.data);
      return reply.status(201).send(created);
    } catch (error) {
      return sendDomainError(reply, error);
    }
  });

  app.patch("/api/v1/automations/:slug", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    const { slug } = request.params as { slug: string };
    const parsed = updateAutomationSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? "Invalid body" });
    }
    try {
      return await updateAutomation(db, actor, slug, parsed.data);
    } catch (error) {
      return sendDomainError(reply, error);
    }
  });

  app.post("/api/v1/automations/:slug/enabled", async (request, reply) => {
    const actor = await requireActor(request, reply, authContext);
    if (!actor) return;
    const { slug } = request.params as { slug: string };
    const body = request.body as { enabled?: unknown };
    if (typeof body?.enabled !== "boolean") {
      return reply.status(400).send({ error: "enabled must be a boolean" });
    }
    try {
      return await setAutomationEnabled(db, actor, slug, body.enabled);
    } catch (error) {
      return sendDomainError(reply, error);
    }
  });
}
