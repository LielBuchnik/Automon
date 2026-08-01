import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getServerEnv: () => ({
    NODE_ENV: "production",
    ENABLE_TEST_CLOCK_ENDPOINTS: false,
  }),
}));

vi.mock("@/lib/session", () => ({
  requirePageOrganization: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  getDb: vi.fn(),
}));

vi.mock("@automon/domain", () => ({
  evaluateMonitoringBatch: vi.fn(),
}));

describe("evaluate route production guard", () => {
  it("returns 404 when production or test clock disabled", async () => {
    const { POST } = await import("./route.js");
    const response = await POST(
      new Request("http://localhost/api/monitoring/evaluate", {
        method: "POST",
        body: "{}",
      }),
    );
    expect(response.status).toBe(404);
  });
});
