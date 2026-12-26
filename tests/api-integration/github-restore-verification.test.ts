import { deferIssueEdit } from "../../apps/api/src/plugins/github/services/defer-issue-edit";
import { beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { resumeSync } from "../../apps/api/src/integration-sync/controllers/resume-sync";
import { reviewSyncResume } from "../../apps/api/src/integration-sync/controllers/review-resume";
import { githubPlugin } from "../../apps/api/src/plugins/github";
import { replayDeferredIssueEdits } from "../../apps/api/src/plugins/github/services/deferred-issue-edits";
import { formatIssueBody } from "../../apps/api/src/plugins/github/utils/format";
import {
  broadcastTaskTitleChanged,
  broadcastTaskDescriptionChanged,
  registerPlugin,
} from "../../apps/api/src/plugins/registry";
import { handleTaskCommentCreated } from "../../apps/api/src/plugins/github/events/task-comment-created";
import { handleTaskCreated } from "../../apps/api/src/plugins/github/events/task-created";
import { handleIssueCommentCreated } from "../../apps/api/src/plugins/github/webhooks/issue-comment-created";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  get: vi.fn(),
  createComment: vi.fn(),
  update: vi.fn(),
  labels: vi.fn(),
}));
vi.mock("../../apps/api/src/plugins/github/utils/github-app", () => ({
  getGithubApp: () => ({}),
  getVerifiedInstallationOctokit: async () => ({ rest: { issues: mocks } }),
}));
vi.mock("../../apps/api/src/plugins/github/utils/labels", () => ({
  addLabelsToIssue: mocks.labels,
  removeLabel: vi.fn(),
}));

beforeAll(() => {
  registerPlugin(githubPlugin);
});

beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
  mocks.createComment.mockResolvedValue({});
  mocks.update.mockResolvedValue({
    data: { updated_at: "2026-01-01T00:00:00Z" },
  });
  mocks.get.mockResolvedValue({
    data: {
      number: 12,
      title: "Returning task",
      state: "open",
      labels: [],
      repository: { id: 1 },
    },
  });
});

async function returningTask() {
  const { workspace, user } = await createWorkspaceMember();
  const { project, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const config = {
    repositoryOwner: "team",
    repositoryName: "repo",
    repositoryId: 1,
    installationId: 2,
    verifiedGithubAccountId: "3",
    verifiedByUserId: user.id,
  };
  const [integration] = await db
    .insert(schema.integrationTable)
    .values({
      projectId: project.id,
      type: "github",
      config: JSON.stringify(config),
      isActive: true,
    })
    .returning();
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId: project.id,
      title: "Returning task",
      number: 1,
      status: "to-do",
      columnId: columns.todo.id,
    })
    .returning();
  await db.insert(schema.detachedGithubIssueTable).values({
    taskId: task!.id,
    repositoryId: "1",
    issueNumber: "12",
    createdFrom: "kaneo",
  });
  const context = {
    projectId: project.id,
    integrationId: integration!.id,
    config,
  };
  const event = { userId: user.id, taskId: task!.id, projectId: project.id };
  return {
    project,
    event,
    integration: integration!,
    restore: () =>
      handleTaskCreated(
        {
          ...event,
          title: task!.title,
          description: null,
          number: 1,
          priority: task!.priority,
          status: task!.status,
        },
        context,
      ),
    comment: () =>
      handleTaskCommentCreated({ ...event, comment: "local comment" }, context),
  };
}

const receiveComment = () =>
  handleIssueCommentCreated({
    action: "created",
    installation: { id: 2 },
    repository: { id: 1, owner: { login: "team" }, name: "repo" },
    issue: { number: 12 },
    comment: {
      id: 42,
      body: "remote comment",
      user: null,
      html_url: "https://github.com/team/repo/issues/12#issuecomment-42",
      created_at: "2026-01-01T00:00:00Z",
    },
  });

it.each(["original", "transferred", "unavailable"])(
  "reserves the issue without syncing comments during verification (%s)",
  async (result) => {
    const { restore, comment } = await returningTask();
    const started = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    mocks.get.mockImplementationOnce(async () => {
      started.resolve();
      await gate.promise;
      if (result === "unavailable") throw { status: 503 };
      return {
        data: {
          number: 12,
          state: "open",
          repository: { id: result === "original" ? 1 : 99 },
        },
      };
    });
    const restoring = restore();
    try {
      await Promise.race([started.promise, restoring]);
      expect(mocks.get).toHaveBeenCalledTimes(1);
      expect(await db.query.externalLinkTable.findFirst()).toMatchObject({
        externalId: "12",
      });
      await comment();
      await receiveComment();
      expect(mocks.createComment).not.toHaveBeenCalled();
      expect(await db.query.activityTable.findMany()).toEqual([]);
    } finally {
      gate.resolve();
      await restoring;
    }
    await comment();
    await receiveComment();
    const link = await db.query.externalLinkTable.findFirst();
    const metadata = JSON.parse(link!.metadata!);
    expect(mocks.create).not.toHaveBeenCalled();
    if (result === "original") {
      expect(mocks.createComment).toHaveBeenCalledTimes(1);
      expect(await db.query.activityTable.findMany()).toHaveLength(1);
      expect(metadata.syncInitializationPending).toBe(false);
    } else {
      expect(mocks.createComment).not.toHaveBeenCalled();
      expect(await db.query.activityTable.findMany()).toEqual([]);
      expect(mocks.labels).not.toHaveBeenCalled();
      if (result === "transferred")
        expect(metadata).toMatchObject({
          syncFilterPaused: true,
          syncRestoreFailure: "unavailable",
        });
      else
        expect(metadata).toMatchObject({
          syncInitializationPending: true,
          syncRestoreAttempts: 1,
          deferredIssueEdit: { repairFields: ["state"] },
        });
    }
  },
);

it("unblocks a paused reservation only after a manual review verifies its original issue", async () => {
  const { project, restore, comment } = await returningTask();
  mocks.get.mockRejectedValueOnce({ status: 503 });
  await restore();
  const link = await db.query.externalLinkTable.findFirst();
  await db.update(schema.externalLinkTable).set({
    metadata: JSON.stringify({
      ...JSON.parse(link!.metadata!),
      syncFilterPaused: true,
    }),
  });
  const review = await reviewSyncResume(
    project.id,
    "github",
    link!.id,
    project.workspaceId,
  );
  mocks.get.mockResolvedValueOnce({
    data: { number: 12, state: "open", repository: { id: 99 } },
  });
  const resume = () =>
    resumeSync(
      project.id,
      "github",
      link!.id,
      review.token,
      "provider",
      project.workspaceId,
    );
  await expect(resume()).rejects.toMatchObject({ status: 502 });
  await comment();
  expect(mocks.createComment).not.toHaveBeenCalled();
  await resume();
  await comment();
  expect(mocks.createComment).toHaveBeenCalledTimes(1);
  const resumed = await db.query.externalLinkTable.findFirst();
  const metadata = JSON.parse(resumed!.metadata!);
  expect(metadata.syncInitializationPending).toBe(false);
  expect(metadata.deferredIssueEdit).toBeUndefined();
});

async function readReservation() {
  const link = await db.query.externalLinkTable.findFirst();
  return { link: link!, metadata: JSON.parse(link!.metadata!) };
}

it("replays only a local title edit made during verification and preserves the remote description", async () => {
  const { event, integration, restore } = await returningTask();
  const started = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const remote = {
    data: {
      number: 12,
      title: "Remote title",
      body: "Edited while away",
      state: "open",
      labels: [],
      repository: { id: 1 },
    },
  };
  mocks.get.mockResolvedValue(remote).mockImplementationOnce(async () => {
    started.resolve();
    await gate.promise;
    return remote;
  });
  const restoring = restore();
  try {
    await Promise.race([started.promise, restoring]);
    const initial = await readReservation();
    await db.update(schema.taskTable).set({ title: "Local edit" });
    await broadcastTaskTitleChanged({
      ...event,
      oldTitle: "Returning task",
      newTitle: "Local edit",
    });
    await broadcastTaskDescriptionChanged({
      ...event,
      oldDescription: null,
      newDescription: "Stale edit",
    });
    await broadcastTaskDescriptionChanged({
      ...event,
      sourceIntegrationId: integration.id,
      oldDescription: "Other",
      newDescription: null,
    });
    expect(mocks.update).not.toHaveBeenCalled();
    const { metadata } = await readReservation();
    expect(metadata.deferredIssueEdit.id).toBe(
      initial.metadata.deferredIssueEdit.id,
    );
    expect(metadata.deferredIssueEdit.repairFields).toEqual(["state", "title"]);
    expect(JSON.stringify(metadata)).not.toContain("Local edit");
  } finally {
    gate.resolve();
    await restoring;
  }
  expect((await readReservation()).metadata.syncInitializationPending).toBe(
    false,
  );
  await replayDeferredIssueEdits();
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ issue_number: 12, title: "Local edit" }),
  );
  expect(mocks.update.mock.calls[0]?.[0]).not.toHaveProperty("body");
  expect((await readReservation()).metadata.deferredIssueEdit).toBeUndefined();
});

it("retains a queued inbound title and the latest local description during a restore cooldown", async () => {
  const { event, integration, restore } = await returningTask();
  mocks.get
    .mockResolvedValue({
      data: {
        number: 12,
        title: "Remote title",
        body: "Remote body",
        state: "open",
        labels: [],
        repository: { id: 1 },
      },
    })
    .mockRejectedValueOnce({ status: 503 });
  await restore();
  const { link } = await readReservation();
  await deferIssueEdit(link, integration, ["title"]);
  await db.update(schema.taskTable).set({ description: "First" });
  await broadcastTaskDescriptionChanged({
    ...event,
    oldDescription: null,
    newDescription: "First",
  });
  await db.update(schema.taskTable).set({ description: "Last" });
  await broadcastTaskDescriptionChanged({
    ...event,
    oldDescription: "First",
    newDescription: "Last",
  });
  await replayDeferredIssueEdits();
  expect(mocks.get).toHaveBeenCalledTimes(1);
  expect(mocks.update).not.toHaveBeenCalled();
  const { metadata } = await readReservation();
  expect(metadata.deferredIssueEdit).toMatchObject({
    fields: ["title"],
    repairFields: ["state", "description"],
  });
  await db
    .update(schema.externalLinkTable)
    .set({ metadata: JSON.stringify({ ...metadata, syncRestoreAfter: 0 }) });
  await replayDeferredIssueEdits();
  expect(mocks.update).not.toHaveBeenCalled();
  expect((await readReservation()).metadata.deferredIssueEdit).toMatchObject({
    fields: ["title"],
    repairFields: ["description"],
  });
  await replayDeferredIssueEdits();
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      issue_number: 12,
      body: formatIssueBody("Last", event.taskId),
    }),
  );
  expect(mocks.update.mock.calls[0]?.[0]).not.toHaveProperty("title");
  expect(await db.query.taskTable.findFirst()).toMatchObject({
    title: "Remote title",
    description: "Last",
  });
  expect((await readReservation()).metadata.deferredIssueEdit).toBeUndefined();
});

it("does not grant ordinary sync while verified restore labels are in flight", async () => {
  const { restore, comment } = await returningTask();
  const started = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  mocks.labels.mockImplementationOnce(async () => {
    started.resolve();
    await gate.promise;
  });
  const restoring = restore();
  try {
    await Promise.race([started.promise, restoring]);
    expect(mocks.labels).toHaveBeenCalledOnce();
    await comment();
    await receiveComment();
    expect(mocks.createComment).not.toHaveBeenCalled();
    expect(await db.query.activityTable.findMany()).toEqual([]);
  } finally {
    gate.resolve();
    await restoring;
  }
  await comment();
  expect(mocks.createComment).toHaveBeenCalledOnce();
});

it("does not grant ordinary sync from an interrupted restore's saved scope", async () => {
  const { restore, comment } = await returningTask();
  mocks.get.mockRejectedValueOnce({ status: 503 });
  await restore();
  const link = await db.query.externalLinkTable.findFirst();
  const metadata = JSON.parse(link!.metadata!);
  expect(metadata.syncInitializationPending).toBe(true);
  await db.update(schema.externalLinkTable).set({
    metadata: JSON.stringify({
      ...metadata,
      syncRestoreVerifiedScope: metadata.deferredIssueEdit.scope,
      syncRestoreAfter: null,
    }),
  });
  await comment();
  await receiveComment();
  expect(mocks.createComment).not.toHaveBeenCalled();
  expect(await db.query.activityTable.findMany()).toEqual([]);
  mocks.get.mockResolvedValueOnce({
    data: { number: 12, state: "open", repository: { id: 99 } },
  });
  await restore();
  await comment();
  expect(mocks.createComment).not.toHaveBeenCalled();
  expect(mocks.labels).not.toHaveBeenCalled();
});

it.each(["filter", "rebound", "transferred"])(
  "does not deliver delayed text to a changed destination (%s)",
  async (change) => {
    const { event, integration, restore } = await returningTask();
    mocks.get.mockRejectedValueOnce({ status: 503 });
    await restore();
    if (change !== "transferred") {
      const config = JSON.parse(integration.config);
      await db.update(schema.integrationTable).set({
        config: JSON.stringify({
          ...config,
          ...(change === "filter"
            ? {
                syncRules: {
                  incoming: { mode: "all" },
                  outgoing: {
                    mode: "labels",
                    match: "any",
                    labels: ["missing"],
                  },
                },
              }
            : { repositoryId: 99 }),
        }),
      });
    }
    await db.update(schema.taskTable).set({ title: "Queued title" });
    await broadcastTaskTitleChanged({
      ...event,
      oldTitle: "Returning task",
      newTitle: "Queued title",
    });
    const { metadata } = await readReservation();
    if (change !== "transferred") {
      expect(metadata.deferredIssueEdit.repairFields).toEqual(["state"]);
      expect(mocks.get).toHaveBeenCalledTimes(1);
    } else {
      await db.update(schema.externalLinkTable).set({
        metadata: JSON.stringify({ ...metadata, syncRestoreAfter: 0 }),
      });
      await replayDeferredIssueEdits();
      expect(
        (await readReservation()).metadata.deferredIssueEdit.repairFields,
      ).toEqual(["title"]);
      mocks.get.mockResolvedValueOnce({
        data: {
          number: 12,
          title: "Different repository",
          state: "open",
          repository: { id: 99 },
        },
      });
      await replayDeferredIssueEdits();
      expect((await readReservation()).metadata.syncFilterPaused).toBe(true);
    }
    expect(mocks.update).not.toHaveBeenCalled();
  },
);
