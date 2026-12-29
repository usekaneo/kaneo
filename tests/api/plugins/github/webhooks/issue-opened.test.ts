import { expect, it, vi } from "vite-plus/test";
import { handleIssueOpened } from "../../../../../apps/api/src/plugins/github/webhooks/issue-opened";

const integration = {
  id: "integration-1",
  projectId: "project-1",
  project: { workspaceId: "workspace-1" },
  isActive: true,
  type: "github",
  config: JSON.stringify({ repositoryId: 1 }),
};
const values = vi.hoisted(() =>
  vi.fn(() => ({ returning: async () => [{ id: "task-1" }] })),
);
vi.mock("../../../../../apps/api/src/database", () => ({
  default: {
    transaction: (run: (tx: unknown) => Promise<unknown>) =>
      run({
        execute: async () => ({ rowCount: 0 }),
        select: () => ({
          from: () => ({ where: () => ({ for: async () => [integration] }) }),
        }),
        query: { columnTable: { findFirst: async () => null } },
        insert: () => ({ values }),
      }),
  },
}));
vi.mock("../../../../../apps/api/src/events", () => ({
  publishEvent: vi.fn(),
}));
vi.mock(
  "../../../../../apps/api/src/instance-github/get-github-app-slug",
  () => ({
    getGithubAppSlug: async () => null,
  }),
);
vi.mock("../../../../../apps/api/src/plugins/github/utils/github-app", () => ({
  getGithubApp: () => ({}),
}));
vi.mock(
  "../../../../../apps/api/src/plugins/github/services/task-service",
  () => ({
    findAllIntegrationsByRepo: async () => [integration],
  }),
);
vi.mock(
  "../../../../../apps/api/src/plugins/github/services/detached-issue",
  () => ({
    isDetachedGithubIssue: async () => false,
  }),
);
vi.mock(
  "../../../../../apps/api/src/plugins/github/services/link-manager",
  () => ({
    createExternalLink: async () => ({ id: "link-1" }),
    findExternalLink: async () => null,
  }),
);
vi.mock(
  "../../../../../apps/api/src/task/controllers/claim-task-numbers",
  () => ({
    claimTaskNumber: async () => 7,
  }),
);
vi.mock(
  "../../../../../apps/api/src/plugins/sync/resolve-workflow-column",
  () => ({
    resolveWorkflowColumnSlug: async () => "to-do",
  }),
);
vi.mock("../../../../../apps/api/src/plugins/sync/issue-labels", () => ({
  importIssueLabels: async () => undefined,
}));
vi.mock("../../../../../apps/api/src/plugins/sync/eligibility", () => ({
  canSyncTask: async () => false,
}));

it("uses the GitHub issue priority when inserting the linked task", async () => {
  await handleIssueOpened({
    action: "opened",
    issue: {
      number: 42,
      title: "Fix the login bug",
      body: "Steps to reproduce",
      html_url: "https://github.com/usekaneo/kaneo/issues/42",
      labels: ["type:bug", { name: "priority:high" }],
      user: { login: "octocat" },
    },
    repository: {
      id: 1,
      owner: { login: "usekaneo" },
      name: "kaneo",
      full_name: "usekaneo/kaneo",
    },
  });
  expect(values).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ priority: "high" }),
  );
});
