import { inspect } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import {
  removeLabelFromGitHub,
  syncLabelToGitHub,
} from "../../../../../apps/api/src/plugins/github/utils/sync-label-to-github";

const issues = vi.hoisted(() => ({
  getLabel: vi.fn(),
  createLabel: vi.fn(),
  addLabels: vi.fn(),
  removeLabel: vi.fn(),
}));
const links = vi.hoisted(() => vi.fn());
vi.mock("../../../../../apps/api/src/database", () => ({
  default: {
    query: {
      externalLinkTable: {
        findMany: async () => links(),
      },
    },
  },
}));
vi.mock("../../../../../apps/api/src/plugins/github/utils/github-app", () => ({
  getVerifiedInstallationOctokit: async () => ({ rest: { issues } }),
}));
vi.mock("../../../../../apps/api/src/plugins/sync/eligibility", () => ({
  canSyncTask: async () => true,
}));
vi.mock(
  "../../../../../apps/api/src/plugins/sync/dispatch-issue-write",
  () => ({
    dispatchIssueWrite: async (
      _link: unknown,
      _config: unknown,
      send: () => Promise<unknown>,
    ) => ({ value: await send() }),
  }),
);

const issue = {
  id: "issue",
  integrationId: "github",
  taskId: "task",
  externalId: "42",
  resourceType: "issue",
  integration: {
    id: "github",
    type: "github",
    isActive: true,
    config: JSON.stringify({
      repositoryOwner: "team",
      repositoryName: "repo",
      repositoryId: 1,
      installationId: 2,
      verifiedGithubAccountId: "3",
      verifiedByUserId: "user",
    }),
  },
};

afterEach(() => vi.restoreAllMocks());

beforeEach(() => {
  vi.clearAllMocks();
  links.mockReturnValue([issue]);
});

it("selects the GitHub issue when other links are present", async () => {
  links.mockReturnValue([
    { ...issue, resourceType: "pull_request", externalId: "1" },
    {
      ...issue,
      externalId: "2",
      integration: { ...issue.integration, type: "gitea" },
    },
    issue,
  ]);
  await syncLabelToGitHub("task", "bug", "red");
  await removeLabelFromGitHub("task", "bug");

  expect(issues.addLabels).toHaveBeenCalledWith({
    owner: "team",
    repo: "repo",
    issue_number: 42,
    labels: ["bug"],
  });
  expect(issues.removeLabel).toHaveBeenCalledWith({
    owner: "team",
    repo: "repo",
    issue_number: 42,
    name: "bug",
  });
});

it.each([
  { status: 429 },
  { status: 404, response: { headers: { "retry-after": "120" } } },
])(
  "does not create or assign a label after a throttled lookup (HTTP $status)",
  async (error) => {
    issues.getLabel.mockRejectedValueOnce(error);
    await syncLabelToGitHub("task", "bug", "red");
    expect(issues.createLabel).not.toHaveBeenCalled();
    expect(issues.addLabels).not.toHaveBeenCalled();
  },
);

it("creates a missing label and expands a short color", async () => {
  issues.getLabel.mockRejectedValueOnce({ status: 404 });
  await syncLabelToGitHub("task", "bug", "#abc");
  expect(issues.createLabel).toHaveBeenCalledWith({
    owner: "team",
    repo: "repo",
    name: "bug",
    color: "aabbcc",
  });
  expect(issues.addLabels).toHaveBeenCalledOnce();
});

it.each(["0", "7old", "0x20", "1.5"])(
  "does not dispatch to a malformed issue identifier %s",
  async (externalId) => {
    links.mockReturnValue([{ ...issue, externalId }]);
    await removeLabelFromGitHub("task", "bug");
    expect(issues.removeLabel).not.toHaveBeenCalled();
  },
);

it("does not log labels or private provider errors", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  issues.addLabels.mockRejectedValueOnce(
    new Error("private provider response"),
  );
  await syncLabelToGitHub("task", "private label", "red");
  expect(log).toHaveBeenCalledOnce();
  expect(inspect(log.mock.calls, { depth: null })).not.toContain("private");
});
