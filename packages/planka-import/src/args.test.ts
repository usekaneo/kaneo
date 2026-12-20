import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_KANEO_URL, parseArgs } from "./args.js";

describe("parseArgs", () => {
  it("returns defaults for an empty argv", () => {
    const parsed = parseArgs([]);

    expect(parsed.projects).toEqual([]);
    expect(parsed.dryRun).toBe(false);
    expect(parsed.all).toBe(false);
  });

  it("parses space-separated values", () => {
    const parsed = parseArgs([
      "--planka-url",
      "https://planka.acme.com",
      "--workspace",
      "ws_1",
    ]);

    expect(parsed.plankaUrl).toBe("https://planka.acme.com");
    expect(parsed.workspace).toBe("ws_1");
  });

  it("parses inline --flag=value form", () => {
    const parsed = parseArgs(["--kaneo-api-key=kaneo_abc"]);

    expect(parsed.kaneoApiKey).toBe("kaneo_abc");
  });

  it("collects repeated --project flags", () => {
    const parsed = parseArgs([
      "--project",
      "Marketing",
      "--project=Engineering",
    ]);

    expect(parsed.projects).toEqual(["Marketing", "Engineering"]);
  });

  it("parses boolean flags and their short forms", () => {
    const parsed = parseArgs(["--dry-run", "--skip-comments", "-y"]);

    expect(parsed.dryRun).toBe(true);
    expect(parsed.skipComments).toBe(true);
    expect(parsed.yes).toBe(true);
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

  it("accepts a lone hyphen as a value", () => {
    expect(parseArgs(["--project", "-"]).projects).toEqual(["-"]);
  });

  it("rejects unknown options", () => {
    expect(() => parseArgs(["--nope"])).toThrow("Unknown option: --nope");
  });

  it.each(["constructor", "toString", "__proto__"])(
    "rejects the inherited property %s as an option",
    (name) => {
      expect(() => parseArgs([name])).toThrow(`Unknown option: ${name}`);
    },
  );

  it("rejects unexpected positional arguments", () => {
    expect(() => parseArgs(["--dry-run", "Marketing"])).toThrow(
      "Unknown option: Marketing",
    );
  });

  it("rejects a flag that is missing its value", () => {
    expect(() => parseArgs(["--workspace"])).toThrow(
      "--workspace requires a value",
    );
  });

  it.each([
    ["--icon", "--dry-run"],
    ["--project", "--dry-run"],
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

describe("DEFAULT_KANEO_URL", () => {
  it("points at Kaneo Cloud and is echoed in the help text", async () => {
    const { HELP_TEXT } = await import("./args.js");

    expect(DEFAULT_KANEO_URL).toBe("https://cloud.kaneo.app");
    expect(HELP_TEXT).toContain(DEFAULT_KANEO_URL);
  });
});
