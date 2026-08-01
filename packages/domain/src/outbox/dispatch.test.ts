import { describe, expect, it } from "vitest";
import { routeOutboxEvent } from "./dispatch.js";

describe("routeOutboxEvent", () => {
  it("routes health, reporting, incident, run, and automation events to notifications", () => {
    expect(routeOutboxEvent("health.missing")).toEqual({
      queue: "notifications",
      jobName: "notifications.deliver",
    });
    expect(routeOutboxEvent("reporting.recovered")).toEqual({
      queue: "notifications",
      jobName: "notifications.deliver",
    });
    expect(routeOutboxEvent("incident.opened")).toEqual({
      queue: "notifications",
      jobName: "notifications.deliver",
    });
    expect(routeOutboxEvent("run.failure")).toEqual({
      queue: "notifications",
      jobName: "notifications.deliver",
    });
    expect(routeOutboxEvent("automation.health_changed")).toEqual({
      queue: "notifications",
      jobName: "notifications.deliver",
    });
  });

  it("falls back to monitoring for unknown types", () => {
    expect(routeOutboxEvent("custom.unknown")).toEqual({
      queue: "monitoring",
      jobName: "monitoring.evaluate",
    });
  });
});
