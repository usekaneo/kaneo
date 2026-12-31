import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  extractExplicitTaskNumber,
  extractTaskNumber,
  extractTaskNumberFromBranch,
} from "../../../../apps/api/src/plugins/sync/branch-matcher";

const baseConfig = { branchPattern: "{slug}-{number}" };

afterEach(() => {
  vi.restoreAllMocks();
});

it.each(["kan-42-", "kan-42-fix-the-login-bug"])(
  "matches a generated branch with an empty or slugified title (%s)",
  (branch) => {
    const config = { branchPattern: "{slug}-{number}-{title}" };
    expect(extractTaskNumberFromBranch(branch, config, "KAN")).toBe(42);
  },
);

describe("extractTaskNumberFromBranch", () => {
  it("treats punctuation in the project key literally", () => {
    expect(extractTaskNumberFromBranch("RAD-7", baseConfig, "R.D")).toBeNull();
    expect(extractTaskNumberFromBranch("R+D-8", baseConfig, "R+D")).toBe(8);
    expect(extractTaskNumberFromBranch("A(1)-9", baseConfig, "A(1)")).toBe(9);
  });

  it("supports custom regex patterns", () => {
    expect(
      extractTaskNumberFromBranch(
        "feature/TASK-33",
        {
          ...baseConfig,
          customBranchRegex: "TASK-(\\d+)",
        },
        "KAN",
      ),
    ).toBe(33);
  });

  it("returns null and logs when the custom regex is invalid", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    expect(
      extractTaskNumberFromBranch(
        "feature/TASK-33",
        {
          ...baseConfig,
          customBranchRegex: "(",
        },
        "KAN",
      ),
    ).toBeNull();
    expect(consoleError).toHaveBeenCalledOnce();
  });
});

describe("explicit task references in pull request titles", () => {
  it.each(["task 21", "Task: 21", "task-21", "task#21"])(
    "recognizes the delimited marker %s",
    (reference) => {
      expect(extractExplicitTaskNumber(reference, "KAN")).toBe(21);
    },
  );

  it.each([
    "[12] Ship notifications",
    "Fix sidebar (#34)",
    "feat(OTHER-42): copy text",
    "feat(XKAN-42): copy text",
    "feat(KAN-42extra): copy text",
    "Refactor task61 renderer",
  ])("does not treat %s as a local task", (title) => {
    expect(extractExplicitTaskNumber(title, "KAN")).toBeNull();
  });
});

describe("explicit task references in pull request bodies", () => {
  it.each([
    "https://kaneo.example.com/acme/task/KAN-42/fix-kan-7-login",
    "[Task](https://kaneo.example.com/acme/task/kan-42/fix-login)",
  ])("recognizes the short task link %s", (body) => {
    expect(extractExplicitTaskNumber(body, "KAN")).toBe(42);
  });

  it("ignores a workspace slug that looks like a ticket ID", () => {
    expect(
      extractExplicitTaskNumber(
        "See https://kaneo.example.com/kan-42/task/OPS-5/fix-login",
        "KAN",
      ),
    ).toBeNull();
    expect(
      extractExplicitTaskNumber(
        "See https://kaneo.example.com/KAN-42/task/OPS-5.",
        "KAN",
      ),
    ).toBeNull();
  });

  it("reads a short link that ends a sentence", () => {
    expect(
      extractExplicitTaskNumber(
        "Fixes https://kaneo.example.com/acme/task/KAN-42.",
        "KAN",
      ),
    ).toBe(42);
  });

  it("ignores the project key in another project's link title", () => {
    expect(
      extractExplicitTaskNumber(
        "See https://kaneo.example.com/acme/task/OPS-5/kan-7-follow-up",
        "KAN",
      ),
    ).toBeNull();
  });

  it("does not join text around a link into a task marker", () => {
    expect(
      extractExplicitTaskNumber("Task https://example.com 123", "KAN"),
    ).toBeNull();
  });

  it("ignores task markers inside another project's link", () => {
    expect(
      extractExplicitTaskNumber(
        "See https://kaneo.example.com/acme/task/OPS-5/fix-task-3-sorting",
        "KAN",
      ),
    ).toBeNull();
    expect(
      extractExplicitTaskNumber(
        "task: 7, see https://kaneo.example.com/acme/task/OPS-5/fix-task-3",
        "KAN",
      ),
    ).toBe(7);
  });

  it("recognizes a short task link with a non-Latin project key", () => {
    expect(
      extractExplicitTaskNumber(
        "https://kaneo.example.com/acme/task/ПРО-42/fix-login",
        "ПРО",
      ),
    ).toBe(42);
  });

  it("does not mistake a qualified issue for a local task", () => {
    expect(extractExplicitTaskNumber("Fixes acme/repo#61", "KAN")).toBeNull();
  });
});

describe("extractTaskNumber", () => {
  it("prefers the branch even when its task number is zero", () => {
    expect(
      extractTaskNumber(
        "kan-0-initial-setup",
        "[KAN-12] Ship notifications",
        "Task: 55",
        baseConfig,
        "KAN",
      ),
    ).toBe(0);
  });

  it("falls back to the title and then body", () => {
    expect(
      extractTaskNumber(
        "misc-branch",
        "[kan-12] Ship notifications",
        "Task: 55",
        baseConfig,
        "KAN",
      ),
    ).toBe(12);

    expect(
      extractTaskNumber(
        "misc-branch",
        undefined,
        "Resolves task 21",
        baseConfig,
        "KAN",
      ),
    ).toBe(21);
  });

  it("leaves issue-only references for remote issue resolution", () => {
    expect(
      extractTaskNumber(
        "misc-branch",
        "Fix #61",
        "Closes #61",
        baseConfig,
        "KAN",
      ),
    ).toBeNull();
  });
});
