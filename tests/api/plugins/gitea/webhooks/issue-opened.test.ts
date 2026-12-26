import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { handleGiteaIssueCommentCreated } from "../../../../../apps/api/src/plugins/gitea/webhooks/issue-comment-created";
import { handleGiteaIssueOpened } from "../../../../../apps/api/src/plugins/gitea/webhooks/issue-opened";

const mocks = vi.hoisted(() => ({
  findExternalLink: vi.fn(),
  createIssueComment: vi.fn(),
  values: vi.fn(() => ({
    returning: async () => [{ id: "task-1", number: 7 }],
  })),
}));
vi.mock("../../../../../apps/api/src/database", () => {
  const db = {
    execute: async () => ({ rowCount: 0 }),
    transaction: (run: (tx: unknown) => Promise<unknown>) => run(db),
    select: () => ({
      from: () => ({ where: () => ({ for: async () => [integration] }) }),
    }),
    insert: () => ({ values: mocks.values }),
    query: {
      columnTable: { findFirst: async () => null },
      projectTable: {
        findFirst: async () => ({ workspaceId: "workspace-1", slug: "test" }),
      },
    },
  };
  return { default: db };
});
vi.mock("../../../../../apps/api/src/plugins/sync/eligibility", () => ({
  canSyncTask: async () => true,
}));
vi.mock(
  "../../../../../apps/api/src/plugins/sync/dispatch-issue-write",
  () => ({
    createIssueWrite: () => (send: () => Promise<unknown>) => send(),
  }),
);
vi.mock("../../../../../apps/api/src/events", () => ({
  publishEvent: vi.fn(),
}));
vi.mock(
  "../../../../../apps/api/src/task/controllers/claim-task-numbers",
  () => ({
    claimTaskNumber: async () => 7,
  }),
);
vi.mock(
  "../../../../../apps/api/src/plugins/github/services/link-manager",
  () => ({
    createExternalLink: async () => ({ id: "link-1" }),
    findExternalLink: mocks.findExternalLink,
  }),
);
vi.mock(
  "../../../../../apps/api/src/plugins/gitea/services/integration-lookup",
  () => ({
    findAllIntegrationsByGiteaRepo: async () => [integration],
  }),
);
vi.mock(
  "../../../../../apps/api/src/plugins/sync/resolve-workflow-column",
  () => ({
    resolveWorkflowColumnSlug: async () => "to-do",
  }),
);
vi.mock("../../../../../apps/api/src/plugins/gitea/utils/gitea-api", () => ({
  createGiteaClient: () => ({ createIssueComment: mocks.createIssueComment }),
}));

const integration = {
  id: "integration-1",
  projectId: "project-1",
  project: { workspaceId: "workspace-1" },
  isActive: true,
  type: "gitea",
  config: JSON.stringify({
    baseUrl: "https://gitea.example.com",
    repositoryOwner: "usekaneo",
    repositoryName: "kaneo",
    accessToken: "token",
  }),
};

function issueOpenedPayload(labels: Array<string | { name?: string }>) {
  return {
    action: "opened",
    issue: {
      number: 42,
      title: "Fix the login bug",
      body: "Steps to reproduce",
      html_url: "https://gitea.example.com/usekaneo/kaneo/issues/42",
      labels,
      user: { login: "octocat" },
    },
    repository: {
      owner: { login: "usekaneo" },
      name: "kaneo",
      html_url: "https://gitea.example.com/usekaneo/kaneo",
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findExternalLink.mockResolvedValue(null);
});

describe("handleGiteaIssueOpened", () => {
  it("marks automatic task links and skips their comment webhook", async () => {
    const payload = issueOpenedPayload(["type:bug"]);
    await handleGiteaIssueOpened(payload);
    expect(mocks.values).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ priority: "low" }),
    );
    expect(mocks.createIssueComment).toHaveBeenCalledWith(
      "usekaneo",
      "kaneo",
      42,
      expect.stringMatching(/^<!-- kaneo:comment -->\n\n\[TEST-7\]\(/),
    );
    const body = mocks.createIssueComment.mock.calls[0]?.[3] as string;
    mocks.values.mockClear();
    mocks.findExternalLink.mockResolvedValue({ taskId: "task-1" });
    await handleGiteaIssueCommentCreated({
      ...payload,
      action: "created",
      comment: {
        id: 1,
        body,
        html_url: `${payload.issue.html_url}#issuecomment-1`,
        user: { login: "regular-user", avatar_url: "" },
        created_at: "2026-09-27T00:00:00Z",
      },
    });
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it("persists the extracted priority label when present", async () => {
    await handleGiteaIssueOpened(
      issueOpenedPayload(["type:bug", "priority:high"]),
    );

    expect(mocks.values).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ priority: "high" }),
    );
  });
});

vi.mock("../../../../../apps/api/src/plugins/sync/issue-labels", () => ({
  importIssueLabels: async () => undefined,
}));
