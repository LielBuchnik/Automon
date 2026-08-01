import { describe, expect, it } from "vitest";
import { createLogger } from "./index.js";

describe("createLogger", () => {
  it("creates a named logger", () => {
    const logger = createLogger({ name: "test", level: "silent" });
    expect(logger.bindings().name).toBe("test");
  });
});
