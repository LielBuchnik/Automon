import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AutoMon } from "./client.js";
import { AutoMonAuthError, AutoMonValidationError } from "./errors.js";

describe("@automon/node", () => {
  let server: Server;
  let baseUrl: string;
  let hits: Array<{ auth?: string; body: string; userAgent?: string }>;
  let mode: "ok" | "auth" | "validation" | "retry-then-ok" | "server-error";

  beforeAll(async () => {
    hits = [];
    mode = "ok";
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      req.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        hits.push({
          auth: req.headers.authorization,
          body,
          userAgent: req.headers["user-agent"],
        });

        if (mode === "auth") {
          res.statusCode = 401;
          res.end(JSON.stringify({ error: "Invalid API key" }));
          return;
        }
        if (mode === "validation") {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: "Invalid report payload" }));
          return;
        }
        if (mode === "retry-then-ok") {
          if (hits.length < 2) {
            res.statusCode = 503;
            res.end(JSON.stringify({ error: "Unavailable" }));
            return;
          }
        }
        if (mode === "server-error") {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: "Boom" }));
          return;
        }

        res.statusCode = 201;
        res.end(
          JSON.stringify({
            data: {
              runId: "run-1",
              duplicate: false,
              status: "success",
              health: "healthy",
            },
          }),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No port");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  it("reports success with bearer auth and user-agent", async () => {
    mode = "ok";
    hits = [];
    const client = new AutoMon({ apiKey: "am_live_test.secret", baseUrl, maxAttempts: 1 });
    const result = await client.success({
      message: "ok",
      externalRunId: "job-1",
      metrics: { checked: 10 },
    });
    expect(result.runId).toBe("run-1");
    expect(hits[0]?.auth).toBe("Bearer am_live_test.secret");
    expect(hits[0]?.userAgent?.startsWith("automon-node/")).toBe(true);
    expect(hits[0]?.body).toContain('"status":"success"');
  });

  it("maps auth and validation errors without retrying", async () => {
    mode = "auth";
    hits = [];
    const client = new AutoMon({ apiKey: "am_live_test.secret", baseUrl, maxAttempts: 3 });
    await expect(client.report({ status: "success", message: "x" })).rejects.toBeInstanceOf(
      AutoMonAuthError,
    );
    expect(hits).toHaveLength(1);

    mode = "validation";
    hits = [];
    await expect(client.report({ status: "success", message: "x" })).rejects.toBeInstanceOf(
      AutoMonValidationError,
    );
    expect(hits).toHaveLength(1);
  });

  it("retries retryable HTTP failures", async () => {
    mode = "retry-then-ok";
    hits = [];
    const client = new AutoMon({ apiKey: "am_live_test.secret", baseUrl, maxAttempts: 3 });
    const result = await client.report({ status: "success", message: "retry" });
    expect(result.runId).toBe("run-1");
    expect(hits.length).toBeGreaterThanOrEqual(2);
  });

  it("preserves original exceptions from run()", async () => {
    mode = "ok";
    const client = new AutoMon({ apiKey: "am_live_test.secret", baseUrl, maxAttempts: 1 });
    await expect(
      client.run({ externalRunId: "x" }, async () => {
        throw new Error("business failure");
      }),
    ).rejects.toThrow(/business failure/);
  });
});
