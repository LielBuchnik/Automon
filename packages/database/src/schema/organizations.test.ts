import { describe, expect, it } from "vitest";
import { organizationRoleEnum } from "./organizations.js";

describe("organization roles", () => {
  it("includes admin, member, and viewer", () => {
    expect(organizationRoleEnum.enumValues).toEqual(["admin", "member", "viewer"]);
  });
});
