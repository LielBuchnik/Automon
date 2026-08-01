import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import type { FastifyInstance } from "fastify";
import type { Env } from "@automon/config";

export function shouldEnableOpenApi(env: Env): boolean {
  if (env.ENABLE_OPENAPI === true) return true;
  if (env.ENABLE_OPENAPI === false) return false;
  return env.NODE_ENV !== "production";
}

export async function registerOpenApi(app: FastifyInstance, env: Env) {
  if (!shouldEnableOpenApi(env)) {
    return;
  }

  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "AutoMon API",
        description:
          "Automation reliability monitoring API. Report structured execution results and manage automations.",
        version: "0.1.0",
        license: {
          name: "Apache-2.0",
          url: "https://www.apache.org/licenses/LICENSE-2.0",
        },
      },
      servers: [{ url: env.API_URL, description: "Configured API base URL" }],
      components: {
        securitySchemes: {
          bearerApiKey: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "API key",
            description:
              "Organization-scoped API key in the form `am_live_<keyId>_<secret>`. Never commit real keys.",
          },
          cookieSession: {
            type: "apiKey",
            in: "cookie",
            name: "better-auth.session_token",
            description: "Browser session cookie issued by Better Auth (web UI flows).",
          },
        },
      },
      tags: [
        { name: "health", description: "Liveness and readiness" },
        { name: "reports", description: "Structured automation result ingestion" },
        { name: "automations", description: "Automation registration (session auth)" },
        { name: "api-keys", description: "API key management (session auth)" },
        { name: "incidents", description: "Incident operations (session auth)" },
      ],
    },
  });

  await app.register(swaggerUi, {
    routePrefix: "/documentation",
    staticCSP: true,
    uiConfig: {
      docExpansion: "list",
      deepLinking: true,
    },
  });
}
