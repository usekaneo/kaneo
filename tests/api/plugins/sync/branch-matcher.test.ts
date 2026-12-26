import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  createBranchRegex,
  extractExplicitTaskNumber,
  extractTaskNumber,
  extractTaskNumberFromBranch,
} from "../../../../apps/api/src/plugins/sync/branch-matcher";

const baseConfig = { branchPattern: "{slug}-{number}" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createBranchRegex", () => {
  it("matches default patterns and optional suffixes", () => {
    const regex = createBranchRegex("{slug}-{number}-{title}", "KAN");

    expect(regex.test("kan-7-polish-sidebar")).toBe(true);
    expect(regex.test("kan-7-polish-sidebar-part-2")).toBe(true);
    expect(regex.test("ops-7-polish-sidebar")).toBe(false);
  });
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

  it("uses the default branch pattern", () => {
    expect(
      extractTaskNumberFromBranch("kan-17-refine-search", baseConfig, "KAN"),
    ).toBe(17);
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
  it.each(["task 21", "task: 21", "task-21", "task#21"])(
    "recognizes the delimited marker %s in titles and bodies",
    (reference) => {
      expect(
        extractTaskNumber("", reference, undefined, baseConfig, "KAN"),
      ).toBe(21);
      expect(
        extractTaskNumber("", undefined, reference, baseConfig, "KAN"),
      ).toBe(21);
    },
  );

  it("recognizes explicit task references", () => {
    const projectSlug = "KAN";
    const conventionalTitle = "feat(KAN-42): copy text";
    const bracketedTitle = "[kan-42] Copy text";
    const taskMarkerTitle = "Task: 55 tidy auth flow";

    const conventionalTaskNumber = extractExplicitTaskNumber(
      conventionalTitle,
      projectSlug,
    );
    const bracketedTaskNumber = extractExplicitTaskNumber(
      bracketedTitle,
      projectSlug,
    );
    const markerTaskNumber = extractExplicitTaskNumber(
      taskMarkerTitle,
      projectSlug,
    );

    expect(conventionalTaskNumber).toBe(42);
    expect(bracketedTaskNumber).toBe(42);
    expect(markerTaskNumber).toBe(55);
  });

  it.each([
    "[12] Ship notifications",
    "Fix sidebar (#34)",
    "55: tidy auth flow",
    "Release (61)",
    "feat(OTHER-42): copy text",
    "feat(XKAN-42): copy text",
    "feat(KAN-42extra): copy text",
    "task42",
    "Refactor task61 renderer",
  ])("does not treat %s as a local task", (title) => {
    const projectSlug = "KAN";

    const taskNumber = extractExplicitTaskNumber(title, projectSlug);

    expect(taskNumber).toBeNull();
  });
});

describe("explicit task references in pull request bodies", () => {
  it("recognizes task references in the body", () => {
    const projectSlug = "KAN";
    const issueReference = "Closes #21";
    const taskMarker = "task: 77";
    const projectReference = "Implements KAN-42";
    const unlinkedBody = "No linked task";

    const issueTaskNumber = extractExplicitTaskNumber(issueReference);
    const markerTaskNumber = extractExplicitTaskNumber(taskMarker);
    const projectTaskNumber = extractExplicitTaskNumber(
      projectReference,
      projectSlug,
    );
    const unlinkedTaskNumber = extractExplicitTaskNumber(unlinkedBody);

    expect(issueTaskNumber).toBeNull();
    expect(markerTaskNumber).toBe(77);
    expect(projectTaskNumber).toBe(42);
    expect(unlinkedTaskNumber).toBeNull();
  });

  it.each([
    "https://kaneo.example.com/acme/task/KAN-42",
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

  it.each([
    "Closes #61",
    "Fixes #61",
    "Resolves #61",
    "Closes 61",
    "Fixes acme/repo#61",
    "task42",
    "Refactor task61 renderer",
  ])("does not interpret %s as a local task", (body) => {
    const projectSlug = "KAN";

    const taskNumber = extractExplicitTaskNumber(body, projectSlug);

    expect(taskNumber).toBeNull();
  });
});

describe("extractTaskNumber", () => {
  it("prefers the branch match before title and body", () => {
    expect(
      extractTaskNumber(
        "kan-88-polish-editor",
        "[KAN-12] Ship notifications",
        "Closes #21",
        baseConfig,
        "KAN",
      ),
    ).toBe(88);
  });

  it("falls back to the title and then body", () => {
    expect(
      extractTaskNumber(
        "misc-branch",
        "[KAN-12] Ship notifications",
        "Closes #21",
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

  it("accepts task number 0 from the branch before other matches", () => {
    expect(
      extractTaskNumber(
        "kan-0-initial-setup",
        "[99] Other task",
        undefined,
        baseConfig,
        "KAN",
      ),
    ).toBe(0);
  });

  it("does not confuse the remote closing issue with a project key", () => {
    expect(
      extractTaskNumber(
        "codex/kan-42-copy-message-text",
        "feat(KAN-42): copy message text",
        "Closes #61",
        baseConfig,
        "KAN",
      ),
    ).toBe(42);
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
