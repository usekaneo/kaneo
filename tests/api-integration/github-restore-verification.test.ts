import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { resumeSync } from "../../apps/api/src/integration-sync/controllers/resume-sync";
import { reviewSyncResume } from "../../apps/api/src/integration-sync/controllers/review-resume";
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

beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
  mocks.createComment.mockResolvedValue({});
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
