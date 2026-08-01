import { afterEach, describe, expect, it } from "vitest";
import { assertDemoSeedAllowed, loadEnv, resetEnvCacheForTests } from "./index.js";

const validEnv = {
  NODE_ENV: "test",
  LOG_LEVEL: "info",
  DATABASE_URL: "postgresql://automon:automon@localhost:5433/automon",
  REDIS_URL: "redis://localhost:6379",
  BETTER_AUTH_SECRET: "abcdefghijklmnopqrstuvwxyz012345",
  API_KEY_PEPPER: "abcdefghijklmnopqrstuvwxyz012345pepper",
  NOTIFICATION_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  BETTER_AUTH_URL: "http://localhost:3000",
  WEB_URL: "http://localhost:3000",
  API_URL: "http://localhost:4000",
  API_HOST: "0.0.0.0",
  API_PORT: "4000",
};

afterEach(() => {
  resetEnvCacheForTests();
});

describe("loadEnv", () => {
  it("parses valid environment variables", () => {
    const env = loadEnv(validEnv);
    expect(env.API_PORT).toBe(4000);
    expect(env.SEED_ORG_SLUG).toBe("automon-demo");
    expect(env.WEB_PORT).toBe(3000);
    expect(env.POSTGRES_HOST_PORT).toBe(5433);
    expect(env.ENABLE_TEST_CLOCK_ENDPOINTS).toBe(false);
  });

  it("enables test clock endpoints only when explicitly true", () => {
    expect(
      loadEnv({ ...validEnv, ENABLE_TEST_CLOCK_ENDPOINTS: "true" }).ENABLE_TEST_CLOCK_ENDPOINTS,
    ).toBe(true);
  });

  it("rejects missing DATABASE_URL", () => {
    expect(() => loadEnv({ ...validEnv, DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
  });

  it("rejects short BETTER_AUTH_SECRET", () => {
    expect(() => loadEnv({ ...validEnv, BETTER_AUTH_SECRET: "too-short" })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
  });

  it("rejects unsafe production auth secrets", () => {
    expect(() =>
      loadEnv({
        ...validEnv,
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: "dev-only-change-me-to-a-32plus-char-secret",
      }),
    ).toThrow(/development default/);
  });

  it("rejects unsafe production API key peppers", () => {
    expect(() =>
      loadEnv({
        ...validEnv,
        NODE_ENV: "production",
        API_KEY_PEPPER: "dev-only-change-me-api-key-pepper-32chars",
      }),
    ).toThrow(/API_KEY_PEPPER/);
  });

  it("rejects unsafe production notification encryption keys", () => {
    expect(() =>
      loadEnv({
        ...validEnv,
        NODE_ENV: "production",
        NOTIFICATION_ENCRYPTION_KEY: "dev-only-change-me-notification-encryption-key!!",
      }),
    ).toThrow(/NOTIFICATION_ENCRYPTION_KEY/);
  });
});

describe("assertDemoSeedAllowed", () => {
  it("allows development seed", () => {
    expect(() =>
      assertDemoSeedAllowed({ NODE_ENV: "development", ALLOW_DEMO_SEED: false }),
    ).not.toThrow();
  });

  it("blocks production seed", () => {
    expect(() => assertDemoSeedAllowed({ NODE_ENV: "production", ALLOW_DEMO_SEED: true })).toThrow(
      /disabled in production/,
    );
  });
});
