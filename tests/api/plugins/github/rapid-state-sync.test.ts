import { beforeEach, expect, it, vi } from "vite-plus/test";
import { handleTaskStatusChanged as github } from "../../../../apps/api/src/plugins/github/events/task-status-changed";
import { handleTaskStatusChanged as gitea } from "../../../../apps/api/src/plugins/gitea/events/task-status-changed";
const m = vi.hoisted(() => ({
  status: "",
  remote: "",
  getFails: false,
  write: vi.fn(),
  save: vi.fn(),
}));
vi.mock("../../../../apps/api/src/database", () => ({
  default: {
    query: {
      taskTable: { findFirst: async () => ({ status: m.status }) },
      columnTable: { findFirst: async () => undefined },
    },
  },
}));
vi.mock(
  "../../../../apps/api/src/plugins/github/services/link-manager",
  () => ({
    findExternalLinksByTask: async () => [
      {
        id: "link",
        taskId: "task",
        integrationId: "integration",
        resourceType: "issue",
        externalId: "1",
      },
    ],
    updateExternalLink: m.save,
  }),
);
vi.mock("../../../../apps/api/src/plugins/github/utils/github-app", () => ({
  getGithubApp: () => ({}),
  getVerifiedInstallationOctokit: async () => ({
    rest: {
      issues: {
        get: async () => {
          if (m.getFails) throw new Error("read failed");
          return { data: { state: m.remote } };
        },
        update: async ({ state }: { state: string }) => ({
          data: await m.write(state),
        }),
      },
    },
  }),
}));
vi.mock("../../../../apps/api/src/plugins/gitea/utils/gitea-api", () => ({
  createGiteaClient: () => ({
    getIssue: async () => ({ state: m.remote }),
    updateIssue: async (
      _owner: string,
      _repo: string,
      _number: number,
      { state }: { state: string },
    ) => m.write(state),
  }),
}));
vi.mock("../../../../apps/api/src/plugins/github/utils/labels", () => ({
  removeLabel: vi.fn(),
  addLabelsToIssue: vi.fn(),
}));
vi.mock("../../../../apps/api/src/plugins/gitea/utils/labels", () => ({
  removeLabelGitea: vi.fn(),
  addLabelsToIssueGitea: vi.fn(),
}));
const context = {
  integrationId: "integration",
  projectId: "project",
  config: {
    repositoryOwner: "owner",
    repositoryName: "repo",
    installationId: 1,
    repositoryId: 2,
    verifiedGithubAccountId: "3",
    verifiedByUserId: "user",
    baseUrl: "https://gitea.example",
    accessToken: "test",
  },
};
beforeEach(() => {
  vi.resetAllMocks();
  m.getFails = false;
});

const reopen = {
  taskId: "task",
  projectId: "project",
  userId: "user",
  title: "Reopen the issue",
  oldStatus: "done",
  newStatus: "in-progress",
};
it("still writes when the issue state cannot be read", async () => {
  m.remote = "closed";
  m.status = "in-progress";
  m.getFails = true;
  await github(reopen, context);
  expect(m.write.mock.calls.map(([state]) => state)).toEqual(["open"]);
});
it("does not re-close an issue closed while a reopen was in flight", async () => {
  m.remote = "closed";
  m.status = "in-progress";
  m.write.mockImplementation(async () => {
    // The reopen lands, then the issue is closed as not planned on GitHub.
    m.remote = "closed";
    m.status = "done";
    return { updated_at: "stamp" };
  });
  await github(reopen, context);
  expect(m.write.mock.calls.map(([state]) => state)).toEqual(["open"]);
});

it.each([
  ["github", "closed"],
  ["github", "open"],
  ["gitea", "closed"],
  ["gitea", "open"],
])(
  "repairs a late %s %s response using the current task state",
  async (provider, firstState) => {
    const handler = provider === "github" ? github : gitea;
    const finalState = firstState === "closed" ? "open" : "closed";
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let first = true;
    m.remote = finalState;
    m.write.mockImplementation(async (state: string) => {
      if (first) {
        first = false;
        started.resolve();
        await release.promise;
      }
      m.remote = state;
      return { updated_at: `${state}-stamp` };
    });
    m.status = firstState === "closed" ? "done" : "in-progress";
    const event = {
      ...reopen,
      oldStatus: firstState === "closed" ? "in-progress" : "done",
      newStatus: m.status,
    };
    const older = handler(event, context);
    await started.promise;
    m.status = finalState === "closed" ? "done" : "in-progress";
    await handler(
      { ...event, oldStatus: event.newStatus, newStatus: m.status },
      context,
    );
    expect(m.write).toHaveBeenCalledOnce();
    release.resolve();
    await older;
    expect(m.remote).toBe(finalState);
    expect(m.write.mock.calls.map(([state]) => state)).toEqual([
      firstState,
      finalState,
    ]);
    expect(m.save.mock.calls.at(-1)?.[1]).toMatchObject({
      outbound: {
        field: "state",
        value: finalState,
        updatedAt: `${finalState}-stamp`,
      },
    });
  },
);

// Policy enforcement is covered by the PostgreSQL sync-rules integration tests.
vi.mock("../../../../apps/api/src/plugins/sync/eligibility", () => ({
  canSyncTask: async () => true,
}));

vi.mock("../../../../apps/api/src/plugins/sync/dispatch-issue-write", () => ({
  createIssueWrite: () => (send: () => Promise<unknown>) => send(),
  dispatchIssueWrite: async (
    _link: unknown,
    _config: unknown,
    send: () => Promise<unknown>,
  ) => ({ value: await send() }),
}));

vi.mock("../../../../apps/api/src/plugins/sync/sync-task-field-labels", () => ({
  syncTaskFieldLabels: async () => m.status,
}));
