import { describe, expect, it } from "vite-plus/test";
import { hasRole, roleLabel } from "./style";

describe("hasRole", () => {
  it("finds a role among comma-separated roles", () => {
    expect(hasRole("admin,viewer", "admin")).toBe(true);
    expect(hasRole("member", "owner")).toBe(false);
    expect(hasRole(null, "owner")).toBe(false);
  });
});

it("displays custom roles alongside built-in roles", () => {
  expect(roleLabel("admin, auditor")).toBe("Admin, Auditor");
});
