import { eq, like } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { handleTaskCreated } from "../../apps/api/src/plugins/github/events/task-created";
import { handleIssueOpened } from "../../apps/api/src/plugins/github/webhooks/issue-opened";
import { canCreateIssue } from "../../apps/api/src/plugins/sync/issue-repository";
import moveTask from "../../apps/api/src/task/controllers/move-task";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
  insertFixture,
} from "./helpers/fixtures";

const remote = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("../../apps/api/src/plugins/github/utils/github-app", () => ({
  getGithubApp: () => ({
    getInstallationOctokit: async () => ({
      rest: { issues: { createComment: async () => ({ data: {} }) } },
    }),
  }),
  getVerifiedInstallationOctokit: async () => ({
    rest: { issues: { create: remote.create } },
  }),
}));
vi.mock("../../apps/api/src/plugins/github/utils/labels", () => ({
  addLabelsToIssue: async () => {},
  removeLabel: async () => {},
}));
vi.mock("../../apps/api/src/events", () => ({
  publishEvent: vi.fn(),
  subscribeToEvent: vi.fn(),
}));
beforeEach(async () => {
  await resetTestDatabase();
  remote.create.mockReset();
});

async function setup() {
  const { workspace, user } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const config = (repositoryId: number, settings: object) => ({
    repositoryId,
    installationId: 8,
    repositoryOwner: "team",
    repositoryName: `repo-${repositoryId}`,
    verifiedGithubAccountId: "9",
    verifiedByUserId: user.id,
    commentTaskLinkOnGitHubIssue: false,
    ...settings,
  });
  const connect = (
    repositoryId: number,
    projectId = project.id,
    settings = {},
  ) =>
    insertFixture(schema.integrationTable, {
      projectId,
      type: "github",
      isActive: true,
      config: JSON.stringify(config(repositoryId, settings)),
      createdAt: new Date(2026, 0, repositoryId),
    });
  const openIssue = (repositoryId: number) =>
    handleIssueOpened({
      action: "opened",
      issue: {
        number: 12,
        title: `Issue in repo-${repositoryId}`,
        body: null,
        html_url: `https://github.com/team/repo-${repositoryId}/issues/12`,
        labels: [],
        user: { login: "octo" },
      },
      repository: {
        id: repositoryId,
        owner: { login: "team" },
        name: `repo-${repositoryId}`,
        full_name: `team/repo-${repositoryId}`,
      },
      installation: { id: 8 },
    });
  const links = () =>
    db.query.externalLinkTable.findMany({ with: { task: true } });
  return { workspace, user, project, connect, openIssue, links };
}

it("turns issue 12 of two GitHub repositories into two tasks", async () => {
  const f = await setup();
  const first = await f.connect(1);
  const second = await f.connect(2);
  await f.openIssue(1);
  await f.openIssue(2);
  await f.openIssue(2);
  const linked = await f.links();
  expect(
    Object.fromEntries(
      linked.map((link) => [link.integrationId, link.task?.title]),
    ),
  ).toEqual({
    [first.id]: "Issue in repo-1",
    [second.id]: "Issue in repo-2",
  });
  expect(linked).toHaveLength(2);

  for (const { integrationId, task } of linked)
    for (const target of [first, second]) {
      if (target.id === integrationId || !task) continue;
      expect(await canCreateIssue(task.id, target.id)).toBe(false);
      await handleTaskCreated(
        { ...task, taskId: task.id, userId: "", number: task.number ?? 0 },
        {
          integrationId: target.id,
          projectId: f.project.id,
          config: JSON.parse(target.config),
        },
      );
    }
  expect(remote.create).not.toHaveBeenCalled();
});

it("returns a moved task to the repository its issue came from", async () => {
  const f = await setup();
  await f.connect(1);
  await f.connect(2);
  await f.openIssue(2);
  const [{ taskId }] = (await f.links()) as [{ taskId: string }];
  const { project: destination } = await createProjectFixture({
    workspaceId: f.workspace.id,
  });
  const other = await f.connect(3, destination.id);
  const original = await f.connect(2, destination.id, { createIssues: false });
  await db
    .update(schema.integrationTable)
    .set({ createdAt: new Date(2026, 1, 1) })
    .where(eq(schema.integrationTable.id, original.id));
  await moveTask({
    taskId,
    currentUserId: f.user.id,
    destinationProjectId: destination.id,
  });

  expect(await f.links()).toEqual([]);
  expect(await db.query.detachedGithubIssueTable.findMany()).toMatchObject([
    { taskId, repositoryId: "2", issueNumber: "12" },
  ]);
  const [job] = await db.query.jobLeaseTable.findMany({
    where: like(schema.jobLeaseTable.name, "sync-move:%"),
  });
  expect(JSON.parse(job!.owner)).toMatchObject({ integrationId: original.id });
  expect(await canCreateIssue(taskId, other.id)).toBe(false);
  expect(await canCreateIssue(taskId, original.id)).toBe(true);
});
