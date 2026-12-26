import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { checkRole, isDemotion, needsCustomRoles } from "./roles.js";

describe("checkRole", () => {
  it("accepts built-in roles without caring about case", () => {
    expect(checkRole(" Admin ", [])).toEqual(Result.succeed("admin"));
  });

  it("accepts custom roles of the workspace", () => {
    expect(checkRole("Contractor", ["contractor"])).toEqual(
      Result.succeed("contractor"),
    );
  });

  it("rejects unknown roles and suggests workspace roles", () => {
    const result = checkRole("boss", ["member", "contractor", "auditor"]);
    expect(Result.isFailure(result) && result.failure.hint).toContain(
      "contractor, auditor",
    );
  });
});

describe("needsCustomRoles", () => {
  it("only asks the server for roles that are not built in", () => {
    expect(needsCustomRoles("MEMBER")).toBe(false);
    expect(needsCustomRoles("contractor")).toBe(true);
  });
});

describe("isDemotion", () => {
  it("treats any change away from owner as a demotion", () => {
    expect(isDemotion("owner", "admin")).toBe(true);
    expect(isDemotion("owner", "owner")).toBe(false);
  });

  it("treats admin to a lower role as a demotion", () => {
    expect(isDemotion("admin", "member")).toBe(true);
    expect(isDemotion("admin", "contractor")).toBe(true);
    expect(isDemotion("admin", "owner")).toBe(false);
  });

  it("does not ask when changing other roles", () => {
    expect(isDemotion("member", "viewer")).toBe(false);
  });
});
