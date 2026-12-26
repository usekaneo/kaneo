import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { githubPlugin } from "../../apps/api/src/plugins/github";
import { replayDeferredIssueEdits } from "../../apps/api/src/plugins/github/services/deferred-issue-edits";
import { deferIssueEdit } from "../../apps/api/src/plugins/github/services/defer-issue-edit";
import { giteaPlugin } from "../../apps/api/src/plugins/gitea";
import { gitlabPlugin } from "../../apps/api/src/plugins/gitlab";
import {
  initializeEventSubscriptions,
  registerPlugin,
} from "../../apps/api/src/plugins/registry";
import * as reconciliation from "../../apps/api/src/plugins/sync/reconcile";
import {
  issueCreationKey,
  lockIssueCreationForMove,
  withSyncLease,
} from "../../apps/api/src/plugins/sync/lease";
import { reviewSyncResume } from "../../apps/api/src/integration-sync/controllers/review-resume";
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
  removeLabel: vi.fn(),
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
  removeLabel: mocks.removeLabel,
}));
vi.mock("../../apps/api/src/plugins/gitea/utils/labels", () => ({
  addLabelsToIssueGitea: mocks.labels,
}));
vi.mock("../../apps/api/src/plugins/gitlab/utils/labels", () => ({
  updateIssueLabelsGitlab: mocks.labels,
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
  mocks.get.mockImplementation(async ({ owner, repo }) => ({
    data: {
      ...issue,
      html_url: `https://github.com/${owner}/${repo}/issues/12`,
      labels: [],
    },
  }));
  mocks.update.mockResolvedValue({ data: issue });
  mocks.labels.mockResolvedValue(undefined);
});

async function githubMove() {
  const { workspace, user } = await createWorkspaceMember();
  const { project: source, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const { project: destination } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const config = {
    repositoryOwner: "team",
    repositoryName: "repo",
    repositoryId: 1,
    installationId: 2,
    verifiedGithubAccountId: "3",
    verifiedByUserId: user.id,
    commentTaskLinkOnGitHubIssue: false,
  };
  const [integration] = await db
    .insert(schema.integrationTable)
    .values({
      projectId: destination.id,
      type: "github",
      config: JSON.stringify(config),
      isActive: true,
    })
    .returning();
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId: source.id,
      title: "Moved task",
      number: 1,
      status: "to-do",
      columnId: columns.todo.id,
    })
    .returning();
  const move = async (projectId: string, destinationStatus?: string) => {
    let completed!: () => void;
    const reconciled = new Promise<void>((resolve) => {
      completed = resolve;
    });
    const original = reconciliation.reconcileTaskSync;
    const observer = vi
      .spyOn(reconciliation, "reconcileTaskSync")
      .mockImplementationOnce(async (...args) => {
        try {
          await original(...args);
        } finally {
          completed();
        }
      });
    try {
      await moveTask({
        taskId: task!.id,
        currentUserId: user.id,
        destinationProjectId: projectId,
        destinationStatus,
      });
      await reconciled;
    } finally {
      observer.mockRestore();
    }
  };
  return {
    source,
    destination,
    move,
    task: task!,
    config,
    integration: integration!,
    user,
  };
}

it("exports a moved task to verified GitHub without requiring saved label filters", async () => {
  const { source, destination, task, move, integration } = await githubMove();
  await move(destination.id);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(await db.query.externalLinkTable.findFirst()).toMatchObject({
    taskId: task.id,
    integrationId: integration.id,
    externalId: "12",
  });
  await move(source.id);
  expect(await db.query.externalLinkTable.findMany()).toEqual([]);
  await move(destination.id);
  await reconciliation.reconcileTaskSync(destination.id, task.id, undefined, {
    includeLegacyGithub: true,
  });
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(await db.query.externalLinkTable.findFirst()).toMatchObject({
    taskId: task.id,
    integrationId: integration.id,
    externalId: "12",
  });
});

it.each(["inactive", "malformed", "unverified"])(
  "does not export to an %s integration",
  async (reason) => {
    const { destination, move, config, integration } = await githubMove();
    await db
      .update(schema.integrationTable)
      .set({
        isActive: reason !== "inactive",
        config: JSON.stringify({
          ...config,
          ...(reason === "unverified" ? { verifiedByUserId: "" } : {}),
          ...(reason === "malformed" ? { syncRules: null } : {}),
        }),
      })
      .where(eq(schema.integrationTable.id, integration.id));
    await move(destination.id);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(await db.query.externalLinkTable.findMany()).toEqual([]);
  },
);

it("keeps explicitly paused GitHub sync paused across a round trip", async () => {
  const { source, destination, move } = await githubMove();
  await move(destination.id);
  await db.update(schema.externalLinkTable).set({
    metadata: JSON.stringify({
      syncFilterPaused: true,
      createdFrom: "github-import",
      author: "private",
    }),
  });
  await move(source.id);
  vi.clearAllMocks();
  await move(destination.id);
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.get).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
  const link = await db.query.externalLinkTable.findFirst();
  expect(JSON.parse(link!.metadata!)).toMatchObject({
    createdFrom: "github-import",
    syncFilterPaused: true,
  });
  expect(link!.metadata).not.toContain("private");
});

it("respects disabled GitHub at the instance level", async () => {
  const { destination, move } = await githubMove();
  await db
    .insert(schema.instanceSettingsTable)
    .values({ disabledIntegrations: ["github"] });
  await move(destination.id);
  expect(mocks.create).not.toHaveBeenCalled();
  expect(await db.query.externalLinkTable.findMany()).toEqual([]);
});

it("restores status labels without re-closing a not-planned issue or overwriting its text", async () => {
  const { source, destination, move } = await githubMove();
  await move(destination.id);
  await move(source.id);
  mocks.get.mockResolvedValue({
    data: {
      number: 12,
      title: "Remote title",
      body: "Remote body",
      state: "closed",
      state_reason: "not_planned",
      labels: ["status:to-do", "priority:high", "external"],
    },
  });
  vi.clearAllMocks();
  await move(destination.id, "done");
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.removeLabel).toHaveBeenCalledTimes(1);
  expect(mocks.removeLabel.mock.calls[0]?.[4]).toBe("status:to-do");
  expect(mocks.labels.mock.calls[0]?.[4]).toEqual(["status:done"]);
  const link = await db.query.externalLinkTable.findFirst();
  expect(JSON.parse(link!.metadata!)).toMatchObject({
    state: "closed",
    syncInitializationPending: false,
  });
});

it("restores detached tasks after re-enabling legacy GitHub without exporting unrelated tasks", async () => {
  const { source, destination, move, integration, task } = await githubMove();
  await move(destination.id);
  await move(source.id);
  await db.update(schema.integrationTable).set({ isActive: false });
  await move(destination.id);
  expect(await db.query.externalLinkTable.findMany()).toEqual([]);
  await db.insert(schema.taskTable).values({
    title: "Unrelated task",
    projectId: destination.id,
    number: 42,
    status: "to-do",
  });
  await db.update(schema.integrationTable).set({ isActive: true });
  vi.clearAllMocks();
  await reconciliation.reconcileProjectSync(destination.id, integration.id);
  expect(mocks.create).not.toHaveBeenCalled();
  const links = await db.query.externalLinkTable.findMany();
  expect(links).toHaveLength(1);
  expect(links[0]).toMatchObject({ taskId: task.id, externalId: "12" });
});

it("keeps the original link and retries after a rate limit and a later outage", async () => {
  const { source, destination, move } = await githubMove();
  await move(destination.id);
  await move(source.id);
  mocks.get.mockRejectedValueOnce({
    status: 429,
    response: { headers: { "retry-after": "120" } },
  });
  await move(destination.id, "done");
  const pending = await db.query.externalLinkTable.findFirst();
  expect(pending?.externalId).toBe("12");
  expect(JSON.parse(pending!.metadata!).syncInitializationPending).toBe(true);
  expect(mocks.update).not.toHaveBeenCalled();
  const metadata = JSON.parse(pending!.metadata!);
  expect(metadata.syncRestoreAfter).toBeGreaterThan(Date.now());
  expect(metadata.deferredIssueEdit.repairFields).toEqual(["state"]);
  vi.clearAllMocks();
  await replayDeferredIssueEdits();
  expect(mocks.get).not.toHaveBeenCalled();
  await db.update(schema.externalLinkTable).set({
    metadata: JSON.stringify({ ...metadata, syncRestoreAfter: Date.now() - 1 }),
  });
  mocks.get.mockRejectedValueOnce({ status: 503 });
  await replayDeferredIssueEdits();
  expect(mocks.get).toHaveBeenCalledTimes(1);
  expect(mocks.update).not.toHaveBeenCalled();
  await replayDeferredIssueEdits();
  expect(mocks.get).toHaveBeenCalledTimes(1);
  await expireRestoreDelay();
  await replayDeferredIssueEdits();
  const restored = await db.query.externalLinkTable.findFirst();
  expect(restored?.id).toBe(pending!.id);
  expect(JSON.parse(restored!.metadata!).syncInitializationPending).toBe(false);
  expect(JSON.parse(restored!.metadata!).deferredIssueEdit).toBeUndefined();
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.update).toHaveBeenCalledTimes(1);
  expect(mocks.update.mock.calls[0]?.[0]).toMatchObject({ state: "closed" });
});

it("preserves newer queued title edits when a restored status finishes", async () => {
  const { source, destination, move, integration } = await githubMove();
  await move(destination.id);
  await move(source.id);
  mocks.get.mockRejectedValueOnce({ status: 503 });
  await move(destination.id, "done");
  const pending = await db.query.externalLinkTable.findFirst();
  await deferIssueEdit(pending!, integration, ["title"]);
  await expireRestoreDelay();
  await replayDeferredIssueEdits();
  const restored = await db.query.externalLinkTable.findFirst();
  const metadata = JSON.parse(restored!.metadata!);
  expect(metadata.syncInitializationPending).toBe(false);
  expect(metadata.deferredIssueEdit.fields).toEqual(["title"]);
  expect(metadata.deferredIssueEdit.repairFields).toEqual([]);
  expect(mocks.labels.mock.calls.at(-1)?.[4]).toEqual(["status:done"]);
});

it("rechecks the status after a slow issue read before dispatching a reopen", async () => {
  const { source, destination, task, move } = await githubMove();
  await move(destination.id);
  await move(source.id);
  mocks.get.mockImplementationOnce(async () => {
    await db
      .update(schema.taskTable)
      .set({ status: "done", columnId: null })
      .where(eq(schema.taskTable.id, task.id));
    return {
      data: { number: 12, state: "closed", state_reason: "not_planned" },
    };
  });
  await move(destination.id);
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.labels.mock.calls.at(-1)?.[4]).toEqual(["status:done"]);
});

it.each([1, 99])(
  "uses verified repository identity when the destination repository ID is %i",
  async (repositoryId) => {
    const { source, destination, move, config } = await githubMove();
    await move(destination.id);
    const [next] = await db
      .insert(schema.integrationTable)
      .values({
        projectId: source.id,
        type: "github",
        isActive: true,
        config: JSON.stringify({
          ...config,
          repositoryId,
          repositoryName: repositoryId === 1 ? "renamed" : "repo",
        }),
      })
      .returning();
    vi.clearAllMocks();
    await move(source.id);
    expect(mocks.create).toHaveBeenCalledTimes(repositoryId === 1 ? 0 : 1);
    const links = await db.query.externalLinkTable.findMany();
    expect(links).toHaveLength(1);
    expect(links[0]?.integrationId).toBe(next!.id);
    if (repositoryId === 1)
      expect(links[0]?.url).toBe("https://github.com/team/renamed/issues/12");
  },
);

it("does not reassign an issue claimed by a different destination task", async () => {
  const { source, destination, move, integration } = await githubMove();
  await move(destination.id);
  await move(source.id);
  const [other] = await db
    .insert(schema.taskTable)
    .values({
      title: "Claimed",
      projectId: destination.id,
      number: 42,
      status: "to-do",
    })
    .returning();
  await db.insert(schema.externalLinkTable).values({
    taskId: other!.id,
    integrationId: integration.id,
    resourceType: "issue",
    externalId: "12",
    url: "https://github.com/team/repo/issues/12",
  });
  vi.clearAllMocks();
  await move(destination.id);
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
  const links = await db.query.externalLinkTable.findMany();
  expect(links).toHaveLength(1);
  expect(links[0]?.taskId).toBe(other!.id);
});

it("reserves only the current task's issue creation while the move commits", async () => {
  const { source, destination, task, move, integration } = await githubMove();
  await move(destination.id);
  const key = issueCreationKey(integration.id, task.id);
  await withSyncLease(key, async () => {
    await expect(move(source.id)).rejects.toMatchObject({ status: 409 });
    expect(await db.query.taskTable.findFirst()).toMatchObject({
      projectId: destination.id,
    });
  });
  await withSyncLease(
    issueCreationKey(integration.id, "unrelated"),
    async () => {
      await move(source.id);
    },
  );
  expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
});

it("holds the issue creation key until transaction commit", async () => {
  const { task, integration } = await githubMove();
  const key = issueCreationKey(integration.id, task.id);
  let started = false;
  let creation!: Promise<void>;
  await db.transaction(async (tx) => {
    expect(await lockIssueCreationForMove(tx, integration.id, task.id)).toBe(
      true,
    );
    creation = withSyncLease(key, async () => {
      started = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(started).toBe(false);
  });
  await creation;
  expect(started).toBe(true);
});

it.each(
  (["github", "gitea", "gitlab"] as const).flatMap((provider) =>
    [true, false].map((qualifying) => ({ provider, qualifying })),
  ),
)(
  "$provider reconciles moved tasks in the destination project (qualifying=$qualifying)",
  async ({ provider, qualifying }) => {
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
        isActive: true,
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
          syncRules: {
            outgoing: { mode: "labels", match: "any", labels: [label!.id] },
            incoming: { mode: "all" },
          },
        }),
      })
      .returning();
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
    if (qualifying)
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
    handler.mockRestore();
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
  },
);

it("respects a status-label cooldown when restoring an existing issue", async () => {
  const { source, destination, move } = await githubMove();
  await move(destination.id);
  await move(source.id);
  const retryAt = Math.floor(Date.now() / 1000) + 360;
  mocks.labels.mockRejectedValueOnce({
    status: 403,
    response: {
      headers: {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": String(retryAt),
        "retry-after": "120",
      },
    },
  });
  await move(destination.id);
  const pending = await db.query.externalLinkTable.findFirst();
  const metadata = JSON.parse(pending!.metadata!);
  expect(metadata.syncInitializationPending).toBe(true);
  expect(metadata.syncRestoreAfter).toBe(retryAt * 1000);

  vi.clearAllMocks();
  await replayDeferredIssueEdits();
  expect(mocks.get).not.toHaveBeenCalled();
  expect(mocks.labels).not.toHaveBeenCalled();
  await db.update(schema.externalLinkTable).set({
    metadata: JSON.stringify({ ...metadata, syncRestoreAfter: Date.now() - 1 }),
  });
  await replayDeferredIssueEdits();
  expect(mocks.labels).toHaveBeenCalledTimes(1);
  expect(mocks.create).not.toHaveBeenCalled();
  const restored = await db.query.externalLinkTable.findFirst();
  expect(restored?.id).toBe(pending!.id);
  expect(JSON.parse(restored!.metadata!).syncInitializationPending).toBe(false);
});

async function restoreMetadata() {
  const link = await db.query.externalLinkTable.findFirst();
  expect(link?.externalId).toBe("12");
  return JSON.parse(link!.metadata!);
}

async function expireRestoreDelay() {
  const metadata = await restoreMetadata();
  expect(metadata.syncRestoreAfter).toBeGreaterThan(Date.now());
  await db.update(schema.externalLinkTable).set({
    metadata: JSON.stringify({ ...metadata, syncRestoreAfter: Date.now() - 1 }),
  });
}

async function returningIssue() {
  const fixture = await githubMove();
  await fixture.move(fixture.destination.id);
  await fixture.move(fixture.source.id);
  vi.clearAllMocks();
  return fixture;
}

it("rebinds a pending restore to the same repository after reinstallation, even in backoff", async () => {
  const { config, move, destination, integration } = await returningIssue();
  mocks.get.mockRejectedValueOnce({ status: 503 });
  await move(destination.id, "done");
  const pending = await restoreMetadata();
  await db.update(schema.integrationTable).set({
    config: JSON.stringify({ ...config, installationId: 99 }),
  });
  await reconciliation.reconcileProjectSync(destination.id, integration.id);
  expect(mocks.get).toHaveBeenCalledTimes(1);
  const rebound = await restoreMetadata();
  expect(rebound.deferredIssueEdit.scope).not.toBe(
    pending.deferredIssueEdit.scope,
  );
  expect(rebound.syncRestoreAfter).toBe(pending.syncRestoreAfter);
  await expireRestoreDelay();
  mocks.get.mockRejectedValueOnce({ status: 503 });
  await reconciliation.reconcileProjectSync(destination.id, integration.id);
  expect(mocks.get).toHaveBeenCalledTimes(2);
  await expireRestoreDelay();
  await replayDeferredIssueEdits();
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      owner: "team",
      repo: "repo",
      issue_number: 12,
      state: "closed",
    }),
  );
  expect(mocks.create).not.toHaveBeenCalled();
  expect((await restoreMetadata()).deferredIssueEdit).toBeUndefined();
});

it.each(["inactive", "paused", "another repository", "unverified"])(
  "retires an obsolete restore when the binding is %s without writing",
  async (change) => {
    const { config, move, destination, integration } = await returningIssue();
    mocks.get.mockRejectedValueOnce({ status: 503 });
    await move(destination.id, "done");
    const metadata = await restoreMetadata();
    if (change === "paused") {
      await db.update(schema.externalLinkTable).set({
        metadata: JSON.stringify({ ...metadata, syncFilterPaused: true }),
      });
    } else {
      await db.update(schema.integrationTable).set({
        isActive: change !== "inactive",
        config: JSON.stringify({
          ...config,
          ...(change === "another repository" ? { repositoryId: 99 } : {}),
          ...(change === "unverified" ? { verifiedByUserId: "" } : {}),
        }),
      });
    }
    vi.clearAllMocks();
    await replayDeferredIssueEdits();
    await reconciliation.reconcileProjectSync(destination.id, integration.id);
    expect((await restoreMetadata()).deferredIssueEdit).toBeUndefined();
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    if (change === "inactive") {
      await db.update(schema.integrationTable).set({ isActive: true });
      await expireRestoreDelay();
      await reconciliation.reconcileProjectSync(destination.id, integration.id);
      expect(mocks.update).toHaveBeenCalledTimes(1);
    }
  },
);

it.each([
  { error: 404 },
  { error: 410 },
  { data: { number: 42 } },
  { data: { pull_request: {} } },
  { data: { repository_url: "https://api.github.com/repos/team/other" } },
  { data: { html_url: "https://github.com/team/other/issues/12" } },
  { data: { repository: { id: 2 } } },
])(
  "retires unavailable or mismatched issues without creating replacements, %j",
  async (failure) => {
    const { move, destination, integration } = await returningIssue();
    if ("error" in failure)
      mocks.get.mockRejectedValueOnce({ status: failure.error });
    else
      mocks.get.mockResolvedValueOnce({
        data: { state: "open", number: 12, ...failure.data },
      });
    await move(destination.id, "done");
    const metadata = await restoreMetadata();
    expect(metadata).toMatchObject({
      syncFilterPaused: true,
      syncInitializationPending: false,
      syncRestoreFailure: "unavailable",
    });
    expect(metadata.deferredIssueEdit).toBeUndefined();
    await replayDeferredIssueEdits();
    await reconciliation.reconcileProjectSync(destination.id, integration.id);
    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.labels).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  },
);

it("backs off transient restore failures and stops retrying after six attempts", async () => {
  const { move, destination } = await returningIssue();
  for (let i = 0; i < 6; i++) mocks.get.mockRejectedValueOnce({ status: 503 });
  await move(destination.id, "done");
  for (let attempt = 1; attempt < 6; attempt++) {
    const metadata = await restoreMetadata();
    expect(metadata.syncRestoreAttempts).toBe(attempt);
    const delay = Math.min(60_000 * 2 ** (attempt - 1), 900_000);
    expect(metadata.syncRestoreAfter - Date.now()).toBeGreaterThan(
      delay - 10_000,
    );
    expect(metadata.syncRestoreAfter - Date.now()).toBeLessThanOrEqual(delay);
    await replayDeferredIssueEdits();
    expect(mocks.get).toHaveBeenCalledTimes(attempt);
    await expireRestoreDelay();
    await replayDeferredIssueEdits();
  }
  const metadata = await restoreMetadata();
  expect(metadata).toMatchObject({
    syncRestoreAttempts: 6,
    syncRestoreFailure: "attempt_limit",
    syncInitializationPending: false,
    syncFilterPaused: true,
  });
  expect(metadata.deferredIssueEdit).toBeUndefined();
  await replayDeferredIssueEdits();
  expect(mocks.get).toHaveBeenCalledTimes(6);
  expect(mocks.create).not.toHaveBeenCalled();
});

it("keeps the cooldown when a failed state write queues its own repair", async () => {
  const { move, destination } = await returningIssue();
  mocks.update.mockRejectedValueOnce({ status: 503 });
  await move(destination.id, "done");
  expect((await restoreMetadata()).syncRestoreAttempts).toBe(1);
  await replayDeferredIssueEdits();
  expect(mocks.update).toHaveBeenCalledTimes(1);
  await expireRestoreDelay();
  await replayDeferredIssueEdits();
  expect(mocks.update).toHaveBeenCalledTimes(2);
  expect((await restoreMetadata()).syncInitializationPending).toBe(false);
  expect(mocks.create).not.toHaveBeenCalled();
});

it("ignores a stale 404 after reinstallation and lets the scheduler retry with the new binding", async () => {
  const { config, move, destination } = await returningIssue();
  mocks.get.mockImplementationOnce(async () => {
    await db.update(schema.integrationTable).set({
      config: JSON.stringify({ ...config, installationId: 99 }),
    });
    throw { status: 404 };
  });
  await move(destination.id, "done");
  const pending = await restoreMetadata();
  expect(pending.syncInitializationPending).toBe(true);
  expect(pending.syncRestoreFailure).toBeUndefined();
  expect(mocks.update).not.toHaveBeenCalled();
  await replayDeferredIssueEdits();
  expect(mocks.update).toHaveBeenCalledTimes(1);
  expect((await restoreMetadata()).syncInitializationPending).toBe(false);
  expect(mocks.create).not.toHaveBeenCalled();
});

it("never writes to a different repository selected during the issue read", async () => {
  const { config, move, destination } = await returningIssue();
  mocks.get.mockImplementationOnce(async () => {
    await db.update(schema.integrationTable).set({
      config: JSON.stringify({ ...config, repositoryId: 99 }),
    });
    return { data: { number: 12, state: "open" } };
  });
  await move(destination.id, "done");
  await replayDeferredIssueEdits();
  expect((await restoreMetadata()).syncRestoreFailure).toBe(
    "repository_changed",
  );
  expect(mocks.get).toHaveBeenCalledTimes(1);
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.labels).not.toHaveBeenCalled();
  expect(mocks.create).not.toHaveBeenCalled();
});

it("does not dispatch a scheduled GitHub repair to a replacement provider", async () => {
  const { move, destination } = await returningIssue();
  mocks.get.mockRejectedValueOnce({ status: 503 });
  await move(destination.id, "done");
  await expireRestoreDelay();
  const create = vi
    .spyOn(giteaPlugin, "onTaskCreated")
    .mockResolvedValue(undefined);
  const original = reconciliation.reconcileTaskSync;
  const reconcile = vi
    .spyOn(reconciliation, "reconcileTaskSync")
    .mockImplementationOnce(async (...args) => {
      await db.update(schema.integrationTable).set({
        type: "gitea",
        config: JSON.stringify({
          syncRules: { outgoing: { mode: "all" }, incoming: { mode: "all" } },
        }),
      });
      await original(...args);
    });
  try {
    await replayDeferredIssueEdits();
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
  } finally {
    reconcile.mockRestore();
    create.mockRestore();
  }
});

it.each(["resume", "move"])(
  "keeps the original repository pinned on manual %s after a binding change",
  async (action) => {
    const { config, move, destination, source } = await returningIssue();
    mocks.get.mockRejectedValueOnce({ status: 404 });
    await move(destination.id, "done");
    const link = await db.query.externalLinkTable.findFirst();
    expect((await restoreMetadata()).syncFilterPaused).toBe(true);
    await db
      .update(schema.integrationTable)
      .set({ config: JSON.stringify({ ...config, repositoryId: 99 }) });
    vi.clearAllMocks();
    if (action === "resume") {
      await expect(
        reviewSyncResume(
          destination.id,
          "github",
          link!.id,
          destination.workspaceId,
        ),
      ).rejects.toMatchObject({ status: 409 });
    } else {
      await move(source.id);
      const detached = await db.query.detachedGithubIssueTable.findMany();
      expect(detached).toMatchObject([
        { repositoryId: "1", issueNumber: "12", paused: true },
      ]);
    }
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  },
);

it("rejects manual resume of a restored issue redirected to another repository", async () => {
  const { move, destination } = await returningIssue();
  mocks.get.mockRejectedValueOnce({ status: 404 });
  await move(destination.id, "done");
  const link = await db.query.externalLinkTable.findFirst();
  mocks.get.mockResolvedValueOnce({
    data: {
      number: 12,
      state: "closed",
      title: "Transferred",
      html_url: "https://github.com/team/other/issues/12",
    },
  });
  await expect(
    reviewSyncResume(
      destination.id,
      "github",
      link!.id,
      destination.workspaceId,
    ),
  ).rejects.toMatchObject({ status: 502 });
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.create).not.toHaveBeenCalled();
});
