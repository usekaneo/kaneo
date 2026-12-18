import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { handleGiteaIssueCommentCreated } from "../../../../../apps/api/src/plugins/gitea/webhooks/issue-comment-created";
import { handleGiteaIssueOpened } from "../../../../../apps/api/src/plugins/gitea/webhooks/issue-opened";

const mocks = vi.hoisted(() => {
  const insertedValues: Array<Record<string, unknown>> = [];

  return {
    insertedValues,
    findAllIntegrationsByGiteaRepo: vi.fn(),
    findExternalLink: vi.fn(),
    findExternalLinkByTaskAndType: vi.fn(),
    taskFindFirst: vi.fn(),
    createExternalLink: vi.fn(),
    claimTaskNumber: vi.fn(),
    resolveTargetStatus: vi.fn(),
    publishEvent: vi.fn(),
    lockedIntegration: vi.fn(),
    columnFindFirst: vi.fn(),
    projectFindFirst: vi.fn(),
    createGiteaClient: vi.fn(),
    addLabelsToIssueGitea: vi.fn(),
    db: {
      execute: async () => ({ rowCount: 0 }),
      transaction: async (run: (tx: unknown) => Promise<unknown>) =>
        run(mocks.db),
      select: () => ({
        from: () => ({ where: () => ({ for: mocks.lockedIntegration }) }),
      }),
      insert: () => ({
        values: (values: Record<string, unknown>) => {
          insertedValues.push(values);
          return { returning: async () => [{ id: "task-1", number: 7 }] };
        },
      }),
      query: {
        columnTable: {
          findFirst: (...args: unknown[]) => mocks.columnFindFirst(...args),
        },
        taskTable: {
          findFirst: (...args: unknown[]) => mocks.taskFindFirst(...args),
        },
        projectTable: {
          findFirst: (...args: unknown[]) => mocks.projectFindFirst(...args),
        },
      },
    },
  };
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

vi.mock("../../../../../apps/api/src/database", () => ({ default: mocks.db }));

vi.mock("../../../../../apps/api/src/events", () => ({
  publishEvent: (...args: unknown[]) => mocks.publishEvent(...args),
}));

vi.mock(
  "../../../../../apps/api/src/task/controllers/claim-task-numbers",
  () => ({
    claimTaskNumber: (...args: unknown[]) => mocks.claimTaskNumber(...args),
  }),
);

vi.mock(
  "../../../../../apps/api/src/plugins/github/services/link-manager",
  () => ({
    createExternalLink: (...args: unknown[]) =>
      mocks.createExternalLink(...args),
    findExternalLink: (...args: unknown[]) => mocks.findExternalLink(...args),
    findExternalLinkByTaskAndType: (...args: unknown[]) =>
      mocks.findExternalLinkByTaskAndType(...args),
  }),
);

vi.mock(
  "../../../../../apps/api/src/plugins/gitea/services/integration-lookup",
  () => ({
    findAllIntegrationsByGiteaRepo: (...args: unknown[]) =>
      mocks.findAllIntegrationsByGiteaRepo(...args),
    repoOwnerLogin: (repository: { owner: { login?: string } }) =>
      repository.owner.login ?? "",
  }),
);

vi.mock(
  "../../../../../apps/api/src/plugins/gitea/utils/resolve-column",
  () => ({
    resolveTargetStatus: (...args: unknown[]) =>
      mocks.resolveTargetStatus(...args),
  }),
);

vi.mock("../../../../../apps/api/src/plugins/gitea/utils/gitea-api", () => ({
  createGiteaClient: (...args: unknown[]) => mocks.createGiteaClient(...args),
}));

vi.mock("../../../../../apps/api/src/plugins/gitea/utils/labels", () => ({
  addLabelsToIssueGitea: (...args: unknown[]) =>
    mocks.addLabelsToIssueGitea(...args),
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
    token: "token",
  }),
};

function issueOpenedPayload(
  labels: Array<string | { name?: string }>,
  body = "Steps to reproduce",
) {
  return {
    action: "opened",
    issue: {
      number: 42,
      title: "Fix the login bug",
      body,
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
  mocks.lockedIntegration.mockResolvedValue([integration]);
  mocks.insertedValues.length = 0;
  mocks.findAllIntegrationsByGiteaRepo.mockResolvedValue([integration]);
  mocks.findExternalLink.mockResolvedValue(null);
  mocks.findExternalLinkByTaskAndType.mockResolvedValue(null);
  mocks.taskFindFirst.mockResolvedValue(null);
  mocks.claimTaskNumber.mockResolvedValue(7);
  mocks.resolveTargetStatus.mockResolvedValue("to-do");
  mocks.columnFindFirst.mockResolvedValue(null);
  mocks.projectFindFirst.mockResolvedValue(null);
  mocks.createExternalLink.mockResolvedValue({ id: "link-1" });
  mocks.publishEvent.mockResolvedValue(undefined);
});

describe("handleGiteaIssueOpened", () => {
  it("marks automatic task links and skips their comment webhook", async () => {
    const createIssueComment = vi.fn();
    mocks.projectFindFirst.mockResolvedValue({
      workspaceId: "workspace-1",
      slug: "test",
    });
    mocks.createGiteaClient.mockReturnValue({ createIssueComment });
    const payload = issueOpenedPayload([]);
    await handleGiteaIssueOpened(payload);
    expect(createIssueComment).toHaveBeenCalledWith(
      "usekaneo",
      "kaneo",
      42,
      expect.stringMatching(/^<!-- kaneo:comment -->\n\n\[TEST-7\]\(/),
    );
    const body = createIssueComment.mock.calls[0][3] as string;
    mocks.insertedValues.length = 0;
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
    expect(mocks.insertedValues).toHaveLength(0);
  });

  it("persists a valid default priority when the issue has no priority: label", async () => {
    await handleGiteaIssueOpened(issueOpenedPayload(["type:bug"]));

    expect(mocks.insertedValues).toHaveLength(1);
    expect(mocks.insertedValues[0].priority).not.toBeNull();
    expect(mocks.insertedValues[0].priority).toBe("low");
  });

  it("skips the import when the body footer names a task that has no issue link yet", async () => {
    mocks.taskFindFirst.mockResolvedValue({ id: "task-original" });

    await handleGiteaIssueOpened(
      issueOpenedPayload([], "Steps\n\n---\n<sub>Task: task-original</sub>"),
    );

    expect(mocks.findExternalLinkByTaskAndType).toHaveBeenCalledWith(
      "task-original",
      "integration-1",
      "issue",
      expect.anything(),
    );
    expect(mocks.insertedValues).toHaveLength(0);
    expect(mocks.createExternalLink).not.toHaveBeenCalled();
    expect(mocks.publishEvent).not.toHaveBeenCalled();
  });

  it("skips the import when the body is only the footer", async () => {
    mocks.taskFindFirst.mockResolvedValue({ id: "task-original" });

    await handleGiteaIssueOpened(
      issueOpenedPayload([], "<sub>Task: task-original</sub>"),
    );

    expect(mocks.insertedValues).toHaveLength(0);
  });

  it("still imports the issue when the footer names a task that already has an issue link", async () => {
    mocks.taskFindFirst.mockResolvedValue({ id: "task-original" });
    mocks.findExternalLinkByTaskAndType.mockResolvedValue({ id: "link-0" });

    await handleGiteaIssueOpened(
      issueOpenedPayload([], "Copied\n\n---\n<sub>Task: task-original</sub>"),
    );

    expect(mocks.insertedValues).toHaveLength(1);
  });

  it("still imports the issue when the footer names an unknown task", async () => {
    await handleGiteaIssueOpened(
      issueOpenedPayload([], "Steps\n\n---\n<sub>Task: task-gone</sub>"),
    );

    expect(mocks.findExternalLinkByTaskAndType).not.toHaveBeenCalled();
    expect(mocks.insertedValues).toHaveLength(1);
  });

  it("still imports the issue when the body mentions a task footer before the end", async () => {
    mocks.taskFindFirst.mockResolvedValue({ id: "task-original" });

    await handleGiteaIssueOpened(
      issueOpenedPayload(
        [],
        "Quoted: <sub>Task: task-original</sub>\n\nand then more text",
      ),
    );

    expect(mocks.taskFindFirst).not.toHaveBeenCalled();
    expect(mocks.insertedValues).toHaveLength(1);
  });

  it("skips the import when the issue link is saved right after the first lookup", async () => {
    let lookups = 0;
    const savedLink = async () => (lookups++ > 0 ? { id: "link-1" } : null);
    mocks.taskFindFirst.mockResolvedValue({ id: "task-original" });
    mocks.findExternalLink.mockImplementation(savedLink);
    mocks.findExternalLinkByTaskAndType.mockImplementation(savedLink);

    await handleGiteaIssueOpened(
      issueOpenedPayload([], "Steps\n\n---\n<sub>Task: task-original</sub>"),
    );

    expect(mocks.insertedValues).toHaveLength(0);
  });

  it("looks the announced task up only inside the project of the integration", async () => {
    await handleGiteaIssueOpened(
      issueOpenedPayload([], "Steps\n\n---\n<sub>Task: task-original</sub>"),
    );

    const [{ where }] = mocks.taskFindFirst.mock.calls[0] as [{ where: SQL }];
    const query = new PgDialect().sqlToQuery(where);
    expect(query.sql).toMatch(/"id" = \$1 and .*"project_id" = \$2/);
    expect(query.params).toEqual(["task-original", "project-1"]);
  });

  it("persists the extracted priority label when present", async () => {
    await handleGiteaIssueOpened(
      issueOpenedPayload(["type:bug", "priority:high"]),
    );

    expect(mocks.insertedValues).toHaveLength(1);
    expect(mocks.insertedValues[0].priority).toBe("high");
  });
});

vi.mock("../../../../../apps/api/src/plugins/sync/issue-labels", () => ({
  importIssueLabels: async () => undefined,
}));
