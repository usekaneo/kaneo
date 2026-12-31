import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { handleGitlabIssueOpened } from "../../../../../apps/api/src/plugins/gitlab/webhooks/issue-opened";

const mocks = vi.hoisted(() => ({
  values: vi.fn(() => ({
    returning: async () => [{ id: "task-1", number: 7 }],
  })),
  findAllIntegrationsByGitlabProject: vi.fn(),
  findExternalLink: vi.fn(),
  createExternalLink: vi.fn().mockResolvedValue({ id: "link-1" }),
  claimTaskNumber: vi.fn().mockResolvedValue(7),
  publishEvent: vi.fn(),
}));
const tx = {
  execute: async () => ({ rowCount: 0 }),
  select: () => ({
    from: () => ({ where: () => ({ for: async () => [integration] }) }),
  }),
  insert: () => ({ values: mocks.values }),
  query: { columnTable: { findFirst: async () => null } },
};
vi.mock("../../../../../apps/api/src/database", () => ({
  default: { transaction: (run: (db: unknown) => Promise<unknown>) => run(tx) },
}));
vi.mock("../../../../../apps/api/src/plugins/sync/eligibility", () => ({
  canSyncTask: async () => false,
}));
vi.mock("../../../../../apps/api/src/events", () => ({
  publishEvent: mocks.publishEvent,
}));
vi.mock(
  "../../../../../apps/api/src/task/controllers/claim-task-numbers",
  () => ({
    claimTaskNumber: mocks.claimTaskNumber,
  }),
);
vi.mock(
  "../../../../../apps/api/src/plugins/github/services/link-manager",
  () => ({
    createExternalLink: mocks.createExternalLink,
    findExternalLink: mocks.findExternalLink,
  }),
);
vi.mock(
  "../../../../../apps/api/src/plugins/gitlab/services/integration-lookup",
  () => ({
    findAllIntegrationsByGitlabProject:
      mocks.findAllIntegrationsByGitlabProject,
  }),
);
vi.mock(
  "../../../../../apps/api/src/plugins/sync/resolve-workflow-column",
  () => ({
    resolveWorkflowColumnSlug: async () => "to-do",
  }),
);

const integration = {
  id: "integration-1",
  projectId: "project-1",
  project: { workspaceId: "workspace-1" },
  isActive: true,
  type: "gitlab",
  config: JSON.stringify({
    baseUrl: "https://gitlab.com",
    projectPath: "usekaneo/kaneo",
    accessToken: "token",
  }),
};

function issueOpenedPayload(labels: Array<{ title: string }>) {
  return {
    user: { username: "octocat" },
    object_attributes: {
      iid: 42,
      title: "Fix the login bug",
      description: "Steps to reproduce",
      url: "https://gitlab.com/usekaneo/kaneo/-/issues/42",
      action: "open",
    },
    labels,
    project: {
      name: "kaneo",
      web_url: "https://gitlab.com/usekaneo/kaneo",
      path_with_namespace: "usekaneo/kaneo",
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findAllIntegrationsByGitlabProject.mockResolvedValue([integration]);
  mocks.findExternalLink.mockResolvedValue(null);
});

describe("handleGitlabIssueOpened", () => {
  it("reads the priority label out of the webhook's label titles", async () => {
    await handleGitlabIssueOpened(
      issueOpenedPayload([{ title: "type:bug" }, { title: "priority:high" }]),
    );

    expect(mocks.values).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ priority: "high" }),
    );
  });

  it("records the issue link before publishing task.created", async () => {
    await handleGitlabIssueOpened(issueOpenedPayload([{ title: "type:bug" }]));
    expect(mocks.values).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ priority: "low" }),
    );
    expect(mocks.createExternalLink).toHaveBeenCalledBefore(mocks.publishEvent);
    expect(mocks.createExternalLink).toHaveBeenCalledWith(
      expect.objectContaining({
        resourceType: "issue",
        externalId: "42",
        url: "https://gitlab.com/usekaneo/kaneo/-/issues/42",
      }),
      tx,
    );
  });

  it("keeps a confidential issue out of the workspace", async () => {
    const payload = issueOpenedPayload([]);
    await handleGitlabIssueOpened({
      ...payload,
      object_attributes: { ...payload.object_attributes, confidential: true },
    });

    expect(mocks.values).not.toHaveBeenCalled();
    expect(mocks.findAllIntegrationsByGitlabProject).not.toHaveBeenCalled();
  });

  it("skips an issue that already has a task", async () => {
    mocks.findExternalLink.mockResolvedValue({
      id: "link-1",
      taskId: "task-1",
    });

    await handleGitlabIssueOpened(issueOpenedPayload([]));

    expect(mocks.values).not.toHaveBeenCalled();
    expect(mocks.claimTaskNumber).not.toHaveBeenCalled();
  });
});

vi.mock("../../../../../apps/api/src/plugins/sync/issue-labels", () => ({
  importIssueLabels: async () => undefined,
}));
