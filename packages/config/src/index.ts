import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { z } from "zod";

const nodeEnvSchema = z.enum(["development", "test", "production"]).default("development");

const UNSAFE_SECRET_PATTERNS = [
  /dev-only/i,
  /change-me/i,
  /password123/i,
  /secret-32chars/i,
  /docker-build-only/i,
];

export const envSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),

    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    REDIS_URL: z.string().min(1, "REDIS_URL is required"),

    BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z.string().url("BETTER_AUTH_URL must be a valid URL"),
    WEB_URL: z.string().url("WEB_URL must be a valid URL"),
    API_URL: z.string().url("API_URL must be a valid URL"),

    /** Pepper for API-key secret digests. Never store or log the plaintext key. */
    API_KEY_PEPPER: z.string().min(32, "API_KEY_PEPPER must be at least 32 characters"),

    /**
     * AES-256-GCM key for notification channel configuration.
     * Accepts 64 hex chars or base64 that decodes to 32 bytes.
     */
    NOTIFICATION_ENCRYPTION_KEY: z
      .string()
      .min(32, "NOTIFICATION_ENCRYPTION_KEY must be at least 32 characters"),

    /** When true, production may deliver webhooks to private/RFC1918 destinations. */
    ALLOW_PRIVATE_WEBHOOK_URLS: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),

    WEBHOOK_DEFAULT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
    RETENTION_BATCH_SIZE: z.coerce.number().int().min(1).max(1000).default(100),
    RETENTION_INTERVAL_MS: z.coerce.number().int().positive().default(3_600_000),

    REPORT_MAX_BODY_BYTES: z.coerce.number().int().positive().default(1_048_576),
    REPORT_MAX_METRICS: z.coerce.number().int().positive().default(50),
    REPORT_MAX_ERRORS: z.coerce.number().int().positive().default(50),
    REPORT_MAX_WARNINGS: z.coerce.number().int().positive().default(50),
    REPORT_MAX_ARTIFACTS: z.coerce.number().int().positive().default(20),
    REPORT_MAX_STRING_LENGTH: z.coerce.number().int().positive().default(4_000),
    REPORT_MAX_JSON_DEPTH: z.coerce.number().int().positive().default(8),
    REPORT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
    REPORT_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),

    EVALUATOR_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
    EVALUATOR_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(100),
    OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(50),
    OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(5_000),
    NOTIFICATION_FORCE_FAIL: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),

    /** Admin-only evaluate/dispatch helpers. Must stay false in production. */
    ENABLE_TEST_CLOCK_ENDPOINTS: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),

    /**
     * Expose Swagger UI at /documentation.
     * Defaults on outside production; set ENABLE_OPENAPI=true to force-enable in production.
     */
    ENABLE_OPENAPI: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => (value === undefined ? undefined : value === "true")),

    API_HOST: z.string().default("0.0.0.0"),
    API_PORT: z.coerce.number().int().positive().default(4000),

    /** Host-published ports for local Docker Compose (browser / host tooling). */
    WEB_PORT: z.coerce.number().int().positive().default(3000),
    API_HOST_PORT: z.coerce.number().int().positive().default(4000),
    POSTGRES_HOST_PORT: z.coerce.number().int().positive().default(5433),
    REDIS_HOST_PORT: z.coerce.number().int().positive().default(6379),

    SEED_ADMIN_EMAIL: z.string().email().default("admin@automon.local"),
    SEED_ADMIN_PASSWORD: z.string().min(8).default("password123"),
    SEED_MEMBER_EMAIL: z.string().email().default("member@automon.local"),
    SEED_MEMBER_PASSWORD: z.string().min(8).default("password123"),
    SEED_VIEWER_EMAIL: z.string().email().default("viewer@automon.local"),
    SEED_VIEWER_PASSWORD: z.string().min(8).default("password123"),
    SEED_ORG_NAME: z.string().min(1).default("AutoMon Demo"),
    SEED_ORG_SLUG: z.string().min(1).default("automon-demo"),

    /** Must be "true" to run demo seed outside development/test. */
    ALLOW_DEMO_SEED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") {
      return;
    }

    if (UNSAFE_SECRET_PATTERNS.some((pattern) => pattern.test(env.BETTER_AUTH_SECRET))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["BETTER_AUTH_SECRET"],
        message:
          "Production BETTER_AUTH_SECRET looks like a development default. Set a unique secret.",
      });
    }

    if (UNSAFE_SECRET_PATTERNS.some((pattern) => pattern.test(env.API_KEY_PEPPER))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["API_KEY_PEPPER"],
        message: "Production API_KEY_PEPPER looks like a development default. Set a unique pepper.",
      });
    }

    if (UNSAFE_SECRET_PATTERNS.some((pattern) => pattern.test(env.NOTIFICATION_ENCRYPTION_KEY))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["NOTIFICATION_ENCRYPTION_KEY"],
        message:
          "Production NOTIFICATION_ENCRYPTION_KEY looks like a development default. Set a unique key.",
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | undefined;

function loadDotEnvFile(): void {
  const candidates = [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../../.env"),
    resolve(process.cwd(), "../../../.env"),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      loadDotenv({ path: candidate, override: false });
      return;
    }
  }
}

export function loadEnv(source?: NodeJS.ProcessEnv): Env {
  if (!source) {
    loadDotEnvFile();
  }

  const parsed = envSchema.safeParse(source ?? process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${details}`);
  }
  cachedEnv = parsed.data;
  return parsed.data;
}

export function getEnv(): Env {
  if (!cachedEnv) {
    return loadEnv();
  }
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = undefined;
}

export function assertDemoSeedAllowed(env: Pick<Env, "NODE_ENV" | "ALLOW_DEMO_SEED">): void {
  if (env.NODE_ENV === "production") {
    throw new Error(
      "Demo seed is disabled in production. Provision users through a controlled admin flow.",
    );
  }

  if (env.NODE_ENV !== "development" && env.NODE_ENV !== "test" && !env.ALLOW_DEMO_SEED) {
    throw new Error(
      "Demo seed requires NODE_ENV=development|test or ALLOW_DEMO_SEED=true for explicit non-prod use.",
    );
  }
}
