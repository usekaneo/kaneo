import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaceSlug, deriveWorkspaceSlug } from "./workspace-slug.js";

describe("deriveWorkspaceSlug", () => {
  const random = () => "abc123def456";

  it("uses the plain slug when it is free", () => {
    expect(deriveWorkspaceSlug("  R&D_Team -- 2026  ", [], random)).toBe(
      "rd-team-2026",
    );
  });

  it("adds a suffix to reserved slugs", () => {
    expect(deriveWorkspaceSlug("Dashboard", [], random)).toBe(
      "dashboard-abc123def456",
    );
  });

  it("falls back to workspace for names without slug characters", () => {
    expect(deriveWorkspaceSlug("日本", [], random)).toBe("workspace");
  });

  it("retries case-insensitive collisions until the slug is free", () => {
    const draws = ["one", "two"];
    expect(
      deriveWorkspaceSlug(
        "Acme",
        ["ACME", "acme-one"],
        () => draws.shift() ?? "",
      ),
    ).toBe("acme-two");
  });
});

describe("checkWorkspaceSlug", () => {
  it("accepts a clean slug", () => {
    expect(checkWorkspaceSlug(" acme-studio ")).toEqual(
      Result.succeed("acme-studio"),
    );
  });

  it("suggests the cleaned form of an invalid slug", () => {
    const result = checkWorkspaceSlug("Acme Studio");
    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.hint).toContain("acme-studio");
    }
  });

  it("refuses reserved slugs", () => {
    const result = checkWorkspaceSlug("api");
    expect(Result.isFailure(result) && result.failure.message).toBe(
      '"api" is reserved by Kaneo.',
    );
  });
});
