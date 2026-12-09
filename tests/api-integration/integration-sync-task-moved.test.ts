import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { githubTaskIssueHistoryTable } from "../../apps/api/src/database/schema";
import { githubPlugin } from "../../apps/api/src/plugins/github";
import { giteaPlugin } from "../../apps/api/src/plugins/gitea";
import { gitlabPlugin } from "../../apps/api/src/plugins/gitlab";
import {
  initializeEventSubscriptions,
  registerPlugin,
} from "../../apps/api/src/plugins/registry";
import { getSyncIntegrations } from "../../apps/api/src/plugins/sync/integrations";
import * as reconciliation from "../../apps/api/src/plugins/sync/reconcile";
import moveTask from "../../apps/api/src/task/controllers/move-task";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  labels: vi.fn(),
}));
vi.mock("../../apps/api/src/plugins/github/utils/github-app", () => ({
  getGithubApp: () => ({}),
  getVerifiedInstallationOctokit: async () => ({
    rest: {
      issues: { create: mocks.create, get: mocks.get, update: mocks.update },
    },
  }),
}));
vi.mock("../../apps/api/src/plugins/gitea/utils/gitea-api", () => ({
  createGiteaClient: () => ({ createIssue: mocks.create }),
}));
vi.mock("../../apps/api/src/plugins/gitlab/utils/gitlab-api", () => ({
  createGitlabClient: () => ({ createIssue: mocks.create }),
}));
vi.mock("../../apps/api/src/plugins/github/utils/labels", () => ({
  addLabelsToIssue: mocks.labels,
}));
vi.mock("../../apps/api/src/plugins/gitea/utils/labels", () => ({
  addLabelsToIssueGitea: mocks.labels,
}));
vi.mock("../../apps/api/src/plugins/gitlab/utils/labels", () => ({
  addLabelsToIssueGitlab: mocks.labels,
}));

beforeAll(() => {
  for (const plugin of [githubPlugin, giteaPlugin, gitlabPlugin])
    registerPlugin(plugin);
  initializeEventSubscriptions();
});
beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
  const issue = {
    number: 12,
    iid: 12,
    html_url: "https://git.example/team/repo/issues/12",
    web_url: "https://git.example/team/repo/issues/12",
    title: "Moved task",
    state: "open",
  };
  mocks.create.mockResolvedValue({ ...issue, data: issue });
  mocks.get.mockResolvedValue({ data: issue });
  mocks.update.mockResolvedValue({
    data: { ...issue, state: "closed", updated_at: new Date().toISOString() },
  });
  mocks.labels.mockResolvedValue(undefined);
});

it.each(
  (["github", "gitea", "gitlab"] as const).flatMap((provider) =>
    [
      { mode: "labels", qualifying: true, active: true },
      { mode: "labels", qualifying: false, active: true },
      { mode: "legacy", qualifying: provider === "github", active: true },
      { mode: "legacy", qualifying: false, active: false },
      { mode: "invalid", qualifying: false, active: true },
    ].map((scenario) => ({ provider, ...scenario })),
  ),
)(
  "$provider reconciles moved tasks (mode=$mode, qualifying=$qualifying, active=$active)",
  async ({ provider, mode, qualifying, active }) => {
    const { workspace, user } = await createWorkspaceMember();
    const source = await createProjectFixture({ workspaceId: workspace.id });
    const destination = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const [label] = await db
      .insert(schema.labelTable)
      .values({ workspaceId: workspace.id, name: "export", color: "#123456" })
      .returning();
    const [integration] = await db
      .insert(schema.integrationTable)
      .values({
        projectId: destination.project.id,
        type: provider,
        isActive: active,
        config: JSON.stringify({
          repositoryOwner: "team",
          repositoryName: "repo",
          repositoryId: 1,
          installationId: 2,
          verifiedGithubAccountId: "3",
          verifiedByUserId: user.id,
          baseUrl: "https://git.example",
          projectPath: "team/repo",
          accessToken: "fake-test-token",
          commentTaskLinkOnGitHubIssue: false,
          commentTaskLinkOnGiteaIssue: false,
          commentTaskLinkOnGitlabIssue: false,
          ...(mode === "labels"
            ? {
                syncRules: {
                  outgoing: {
                    mode: "labels",
                    match: "any",
                    labels: [label!.id],
                  },
                  incoming: { mode: "all" },
                },
              }
            : mode === "invalid"
              ? { syncRules: null }
              : {}),
        }),
      })
      .returning();
    if (mode === "legacy")
      expect(await getSyncIntegrations(destination.project.id)).toEqual([]);
    const [task] = await db
      .insert(schema.taskTable)
      .values({
        projectId: source.project.id,
        title: "Moved task",
        number: 1,
        status: "to-do",
        columnId: source.columns.todo.id,
      })
      .returning();
    if (mode === "labels" && qualifying)
      await db.insert(schema.labelTable).values({
        workspaceId: workspace.id,
        taskId: task!.id,
        name: "export",
        color: "#123456",
      });
    let completed!: () => void;
    const reconciled = new Promise<void>((resolve) => {
      completed = resolve;
    });
    const original = reconciliation.reconcileTaskSync;
    const handler = vi
      .spyOn(reconciliation, "reconcileTaskSync")
      .mockImplementationOnce(async (...args) => {
        try {
          await original(...args);
        } finally {
          completed();
        }
      });
    await moveTask({
      taskId: task!.id,
      destinationProjectId: destination.project.id,
      currentUserId: user.id,
    });
    await reconciled;
    expect(handler).toHaveBeenCalledWith(
      destination.project.id,
      task!.id,
      undefined,
      { includeLegacyGithub: true },
    );
    expect(mocks.create).toHaveBeenCalledTimes(qualifying ? 1 : 0);
    const links = await db.query.externalLinkTable.findMany();
    expect(links).toHaveLength(qualifying ? 1 : 0);
    if (qualifying)
      expect(links[0]).toMatchObject({
        taskId: task!.id,
        integrationId: integration!.id,
        resourceType: "issue",
        externalId: "12",
      });
    await reconciliation.reconcileTaskSync(
      destination.project.id,
      task!.id,
      undefined,
      { includeLegacyGithub: true },
    );
    expect(mocks.create).toHaveBeenCalledTimes(qualifying ? 1 : 0);
    expect(await db.query.externalLinkTable.findMany()).toHaveLength(
      qualifying ? 1 : 0,
    );
  },
);

const originalReconcile = reconciliation.reconcileTaskSync;

async function moveAndWait(
  taskId: string,
  destinationProjectId: string,
  currentUserId: string,
  destinationStatus?: string,
) {
  let complete!: () => void;
  const reconciled = new Promise<void>((resolve) => {
    complete = resolve;
  });
  vi.spyOn(reconciliation, "reconcileTaskSync").mockImplementationOnce(
    async (...args) => {
      try {
        await originalReconcile(...args);
      } finally {
        complete();
      }
    },
  );
  await moveTask({
    taskId,
    destinationProjectId,
    currentUserId,
    destinationStatus,
  });
  await reconciled;
}

async function githubMoveFixture() {
  const { workspace, user } = await createWorkspaceMember();
  const source = await createProjectFixture({ workspaceId: workspace.id });
  const destination = await createProjectFixture({ workspaceId: workspace.id });
  const config = {
    repositoryOwner: "team",
    repositoryName: "repo",
    repositoryId: 1,
    installationId: 2,
    verifiedGithubAccountId: "3",
    verifiedByUserId: user.id,
    commentTaskLinkOnGitHubIssue: false,
  };
  async function connect(projectId: string, repositoryId = 1) {
    const [integration] = await db
      .insert(schema.integrationTable)
      .values({
        projectId,
        type: "github",
        isActive: true,
        config: JSON.stringify({ ...config, repositoryId }),
      })
      .returning();
    return integration!;
  }
  const integration = await connect(destination.project.id);
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId: source.project.id,
      title: "Moved task",
      number: 1,
      status: "to-do",
      columnId: source.columns.todo.id,
    })
    .returning();
  return {
    source: source.project.id,
    destination: destination.project.id,
    taskId: task!.id,
    userId: user.id,
    integration,
    connect,
    links: () =>
      db.query.externalLinkTable.findMany({
        where: eq(schema.externalLinkTable.taskId, task!.id),
      }),
    history: () =>
      db
        .select()
        .from(githubTaskIssueHistoryTable)
        .where(eq(githubTaskIssueHistoryTable.taskId, task!.id)),
  };
}

it("restores a GitHub issue when a task moves out and back", async () => {
  const f = await githubMoveFixture();
  await moveAndWait(f.taskId, f.destination, f.userId);
  await moveAndWait(f.taskId, f.source, f.userId);
  expect(await f.links()).toEqual([]);
  expect(await f.history()).toMatchObject([
    { repositoryId: "1", issueNumber: "12" },
  ]);
  await moveAndWait(f.taskId, f.destination, f.userId);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(mocks.get).toHaveBeenCalledWith(
    expect.objectContaining({ issue_number: 12 }),
  );
  expect(await f.links()).toMatchObject([
    { integrationId: f.integration.id, externalId: "12" },
  ]);
  expect(await f.history()).toEqual([]);
});

it("reuses the issue in another project connected to the same GitHub repository", async () => {
  const f = await githubMoveFixture();
  await moveAndWait(f.taskId, f.destination, f.userId);
  const other = await f.connect(f.source);
  await moveAndWait(f.taskId, f.source, f.userId);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(await f.links()).toMatchObject([
    { integrationId: other.id, externalId: "12" },
  ]);
});

it("does not reuse an issue number from a different GitHub repository", async () => {
  const f = await githubMoveFixture();
  await moveAndWait(f.taskId, f.destination, f.userId);
  const other = await f.connect(f.source, 2);
  await moveAndWait(f.taskId, f.source, f.userId);
  expect(mocks.create).toHaveBeenCalledTimes(2);
  expect(await f.history()).toMatchObject([
    { repositoryId: "1", issueNumber: "12" },
  ]);
  expect(await f.links()).toMatchObject([
    { integrationId: other.id, externalId: "12" },
  ]);
});

it("does not create a replacement issue if the historical issue cannot be read", async () => {
  const f = await githubMoveFixture();
  await moveAndWait(f.taskId, f.destination, f.userId);
  await moveAndWait(f.taskId, f.source, f.userId);
  mocks.get.mockRejectedValueOnce(new Error("Provider unavailable"));
  await moveAndWait(f.taskId, f.destination, f.userId);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(await f.links()).toEqual([]);
  expect(await f.history()).toHaveLength(1);
});

it("waits for in-flight issue creation before committing another task move", async () => {
  const f = await githubMoveFixture();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const create = mocks.create.getMockImplementation()!;
  mocks.create.mockImplementationOnce(async (...args) => {
    await gate;
    return create(...args);
  });
  const first = moveAndWait(f.taskId, f.destination, f.userId);
  let second: Promise<void> | undefined;
  try {
    await vi.waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    second = moveAndWait(f.taskId, f.source, f.userId);
    await new Promise((resolve) => setTimeout(resolve, 250));
    const current = await db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, f.taskId),
    });
    expect(current?.projectId).toBe(f.destination);
  } finally {
    release();
    await Promise.all([first, second]);
  }
  expect(await f.links()).toEqual([]);
  expect(await f.history()).toMatchObject([
    { repositoryId: "1", issueNumber: "12" },
  ]);
  await moveAndWait(f.taskId, f.destination, f.userId);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(await f.links()).toMatchObject([
    { integrationId: f.integration.id, externalId: "12" },
  ]);
});

it("synchronizes a restored issue into a final column without creating another", async () => {
  const f = await githubMoveFixture();
  await moveAndWait(f.taskId, f.destination, f.userId);
  await f.connect(f.source);
  await moveAndWait(f.taskId, f.source, f.userId, "done");
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(mocks.update).toHaveBeenCalledWith(
    expect.objectContaining({ issue_number: 12, state: "closed" }),
  );
  expect(await f.links()).toHaveLength(1);
});

it("retries a transient historical issue lookup without creating another issue", async () => {
  const f = await githubMoveFixture();
  await moveAndWait(f.taskId, f.destination, f.userId);
  await moveAndWait(f.taskId, f.source, f.userId);
  mocks.get.mockClear();
  mocks.get.mockRejectedValueOnce(
    Object.assign(new Error("timeout"), { name: "TimeoutError" }),
  );
  await moveAndWait(f.taskId, f.destination, f.userId);
  // The retry and subsequent guarded state read may share the same API method.
  expect(mocks.get).toHaveBeenCalledWith(
    expect.objectContaining({ issue_number: 12 }),
  );
  expect(mocks.get.mock.calls.length).toBeGreaterThanOrEqual(2);
  expect(await f.history()).toEqual([]);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(await f.links()).toHaveLength(1);
});

it("preserves the close reason of an already closed historical issue", async () => {
  const f = await githubMoveFixture();
  await moveAndWait(f.taskId, f.destination, f.userId);
  await f.connect(f.source);
  mocks.update.mockClear();
  mocks.get.mockResolvedValue({
    data: {
      number: 12,
      html_url: "https://git.example/team/repo/issues/12",
      title: "Moved task",
      state: "closed",
      state_reason: "not_planned",
    },
  });
  await moveAndWait(f.taskId, f.source, f.userId, "done");
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(mocks.update).not.toHaveBeenCalled();
  const [link] = await f.links();
  expect(link?.externalId).toBe("12");
  expect(JSON.parse(link!.metadata!)).toMatchObject({
    state: "closed",
    syncInitializationPending: false,
  });
});

it("uses the latest task status when it changes during historical lookup", async () => {
  const f = await githubMoveFixture();
  await moveAndWait(f.taskId, f.destination, f.userId);
  await f.connect(f.source);
  const original = mocks.get.getMockImplementation()!;
  mocks.get.mockImplementationOnce(async (...args) => {
    const column = await db.query.columnTable.findFirst({
      where: and(
        eq(schema.columnTable.projectId, f.source),
        eq(schema.columnTable.slug, "done"),
      ),
    });
    expect(column).toBeDefined();
    await db
      .update(schema.taskTable)
      .set({ status: "done", columnId: column!.id })
      .where(eq(schema.taskTable.id, f.taskId));
    return original(...args);
  });
  mocks.update.mockClear();
  await moveAndWait(f.taskId, f.source, f.userId);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(mocks.update).toHaveBeenCalledWith(
    expect.objectContaining({
      issue_number: 12,
      state: "closed",
    }),
  );
  const [link] = await f.links();
  expect(JSON.parse(link!.metadata!)).toMatchObject({
    state: "closed",
    syncInitializationPending: false,
  });
});

it.each(["lookup", "state write"] as const)(
  "honors Retry-After for a restored issue %s without holding the task lease",
  async (phase) => {
    const f = await githubMoveFixture();
    await moveAndWait(f.taskId, f.destination, f.userId);
    await moveAndWait(f.taskId, f.source, f.userId);
    mocks.get.mockClear();
    mocks.update.mockClear();
    const mock = phase === "lookup" ? mocks.get : mocks.update;
    let limitedAt = 0;
    let retriedAt = 0;
    const original = mock.getMockImplementation()!;
    mock.mockImplementationOnce(async () => {
      limitedAt = performance.now();
      throw Object.assign(new Error("rate limited"), {
        status: 429,
        response: { headers: { "retry-after": "2" } },
      });
    });
    mock.mockImplementationOnce(async (...args) => {
      retriedAt = performance.now();
      return original(...args);
    });
    const moving = moveAndWait(f.taskId, f.destination, f.userId, "done");
    try {
      await vi.waitFor(
        async () => {
          expect(limitedAt).toBeGreaterThan(0);
          expect(mock).toHaveBeenCalledTimes(1);
          expect(
            await db.query.jobLeaseTable.findFirst({
              where: eq(schema.jobLeaseTable.name, `sync-task:${f.taskId}`),
            }),
          ).toBeUndefined();
        },
        { timeout: 1500 },
      );
    } finally {
      await moving;
    }
    expect(retriedAt - limitedAt).toBeGreaterThanOrEqual(1900);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(await f.history()).toEqual([]);
    const [link] = await f.links();
    expect(JSON.parse(link!.metadata!)).toMatchObject({
      state: "closed",
      syncInitializationPending: false,
    });
  },
  15_000,
);
