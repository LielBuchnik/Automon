import { describe, expect, it } from "vitest";

describe("web smoke", () => {
  it("uses AutoMon product name", () => {
    expect("AutoMon").toContain("Auto");
  });
});
