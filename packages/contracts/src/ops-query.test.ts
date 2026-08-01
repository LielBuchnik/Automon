import { describe, expect, it } from "vitest";
import {
  parseAutomationsQuery,
  serializeAutomationsQuery,
  serializeRunsQuery,
  parseRunsQuery,
} from "./ops-query.js";

describe("automations query serialization", () => {
  it("round-trips filters, sort, and pagination", () => {
    const original = parseAutomationsQuery({
      q: "nightly",
      health: "missing",
      quick: "attention",
      tag: "finance",
      sort: "most_overdue",
      page: "2",
      pageSize: "50",
      enabled: "true",
    });
    const params = serializeAutomationsQuery(original);
    const restored = parseAutomationsQuery(params);
    expect(restored.q).toBe("nightly");
    expect(restored.health).toBe("missing");
    expect(restored.quick).toBe("attention");
    expect(restored.tag).toBe("finance");
    expect(restored.sort).toBe("most_overdue");
    expect(restored.page).toBe(2);
    expect(restored.pageSize).toBe(50);
    expect(restored.enabled).toBe(true);
  });
});

describe("runs query serialization", () => {
  it("round-trips run filters", () => {
    const original = parseRunsQuery({
      status: "failure",
      sort: "errors_first",
      hasErrors: "true",
      page: "3",
    });
    const restored = parseRunsQuery(serializeRunsQuery(original));
    expect(restored.status).toBe("failure");
    expect(restored.sort).toBe("errors_first");
    expect(restored.hasErrors).toBe(true);
    expect(restored.page).toBe(3);
  });
});
