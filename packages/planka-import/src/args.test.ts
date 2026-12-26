import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_KANEO_URL, parseArgs } from "./args.js";

describe("parseArgs", () => {
  it("returns defaults for an empty argv", () => {
    const parsed = parseArgs([]);

    expect(DEFAULT_KANEO_URL).toBe("https://cloud.kaneo.app");
    expect(parsed.projects).toEqual([]);
    expect(parsed.dryRun).toBe(false);
    expect(parsed.all).toBe(false);
  });

  it("selects repeated projects and accepts mixed option forms", () => {
    const parsed = parseArgs([
      "--planka-url",
      "https://planka.acme.com",
      "--workspace",
      "ws_1",
      "--kaneo-api-key=kaneo_abc",
      "--project",
      "Marketing",
      "--project=Engineering",
      "--dry-run",
      "--skip-comments",
      "-y",
    ]);

    expect(parsed).toMatchObject({
      plankaUrl: "https://planka.acme.com",
      workspace: "ws_1",
      kaneoApiKey: "kaneo_abc",
      projects: ["Marketing", "Engineering"],
      dryRun: true,
      skipComments: true,
      yes: true,
    });
  });

  it("keeps flag-like and empty values when given inline", () => {
    const parsed = parseArgs([
      "--planka-password=--weird--",
      "--project=--dry-run",
      "--report=",
      "--dry-run",
    ]);

    expect(parsed.plankaPassword).toBe("--weird--");
    expect(parsed.projects).toEqual(["--dry-run"]);
    expect(parsed.report).toBe("");
    expect(parsed.dryRun).toBe(true);
  });

  it("rejects unknown options", () => {
    expect(() => parseArgs(["--nope"])).toThrow("Unknown option: --nope");
  });

  it("rejects inherited properties as options", () => {
    expect(() => parseArgs(["__proto__"])).toThrow("Unknown option: __proto__");
  });

  it("rejects a flag that is missing its value", () => {
    expect(() => parseArgs(["--workspace"])).toThrow(
      "--workspace requires a value",
    );
  });

  it.each([
    ["--workspace", "-y"],
    ["--project", "--project"],
    ["--icon", "--report=plan.json"],
  ])("rejects %s without a value before %s", (option, nextFlag) => {
    expect(() => parseArgs([option, nextFlag])).toThrow(
      `${option} requires a value`,
    );
  });

  it("accepts hyphen-prefixed values that are not recognized options", () => {
    expect(
      parseArgs(["--planka-password", "-secret", "--project", "--legacy"]),
    ).toMatchObject({
      plankaPassword: "-secret",
      projects: ["--legacy"],
    });
  });
});
