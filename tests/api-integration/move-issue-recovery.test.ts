import { eq, like } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { replayGithubMoves } from "../../apps/api/src/plugins/github/services/replay-github-moves";
import moveTask from "../../apps/api/src/task/controllers/move-task";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const sync = vi.hoisted(() => vi.fn());
vi.mock("../../apps/api/src/plugins/registry", () => ({
  getPlugin: () => ({ onTaskCreated: sync }),
}));
// Simulate process loss after the transaction commits but before delivery.
vi.mock("../../apps/api/src/events", () => ({
  publishEvent: vi.fn(),
  subscribeToEvent: vi.fn(),
}));
beforeEach(async () => {
  await resetTestDatabase();
  sync.mockReset();
});

const moves = () =>
  db.query.jobLeaseTable.findMany({
    where: like(schema.jobLeaseTable.name, "sync-move:%"),
  });
async function due() {
  await db
    .update(schema.jobLeaseTable)
    .set({ expiresAt: new Date(0) })
    .where(like(schema.jobLeaseTable.name, "sync-move:%"));
}

async function setup() {
  const { workspace, user } = await createWorkspaceMember();
  const { project: from, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const { project: to } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const config = {
    repositoryId: 7,
    installationId: 8,
    repositoryOwner: "team",
    repositoryName: "repo",
    verifiedGithubAccountId: "9",
    verifiedByUserId: user.id,
  };
  const [github] = await db
    .insert(schema.integrationTable)
    .values({
      projectId: to.id,
      type: "github",
      isActive: true,
      config: JSON.stringify(config),
    })
    .returning();
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      title: "Keep private",
      number: 1,
      projectId: from.id,
      columnId: columns.todo.id,
      status: "to-do",
    })
    .returning();
  const move = (destinationProjectId: string) =>
    moveTask({
      taskId: task.id,
      currentUserId: user.id,
      destinationProjectId,
    });
  const link = async () => {
    await db.insert(schema.externalLinkTable).values({
      integrationId: github.id,
      taskId: task.id,
      resourceType: "issue",
      externalId: "15",
      url: "https://github.com/team/repo/issues/15",
    });
  };
  await move(to.id);
  return { github, task, to, from, config, link, move };
}

it("records recovery with the move and retires it only after a link commits", async () => {
  const { task, link } = await setup();
  const jobs = await moves();
  expect(jobs).toHaveLength(1);
  expect(JSON.stringify(jobs)).not.toContain(task.title);
  expect(sync).not.toHaveBeenCalled();
  await replayGithubMoves();
  expect(sync).not.toHaveBeenCalled();
  await due();
  sync.mockResolvedValueOnce(undefined);
  await replayGithubMoves();
  expect(sync).toHaveBeenCalledTimes(1);
  expect(await moves()).toHaveLength(1);
  await replayGithubMoves();
  expect(sync).toHaveBeenCalledTimes(1);
  await due();
  sync.mockImplementationOnce(link);
  await Promise.all([replayGithubMoves(), replayGithubMoves()]);
  expect(sync).toHaveBeenCalledTimes(2);
  expect(await moves()).toEqual([]);
});

it("resumes a detached issue after a return move without redelivering the original event", async () => {
  const { from, to, move, link } = await setup();
  await link();
  await move(from.id);
  expect(await moves()).toEqual([]);
  await move(to.id);
  expect(await db.query.detachedGithubIssueTable.findMany()).toHaveLength(1);
  await due();
  sync.mockImplementationOnce(link);
  await replayGithubMoves();
  expect(sync).toHaveBeenCalledTimes(1);
  expect(await moves()).toEqual([]);
});

it.each(["linked", "moved", "rebound", "disabled", "deleted", "transferred"])(
  "discards a %s recovery without exporting",
  async (change) => {
    const { task, to, from, config, link, move } = await setup();
    if (change === "linked") await link();
    if (change === "moved") await move(from.id);
    if (change === "rebound")
      await db
        .update(schema.integrationTable)
        .set({ config: JSON.stringify({ ...config, repositoryId: 20 }) });
    if (change === "disabled")
      await db.update(schema.integrationTable).set({ isActive: false });
    if (change === "deleted")
      await db.delete(schema.taskTable).where(eq(schema.taskTable.id, task.id));
    if (change === "transferred") {
      const { workspace } = await createWorkspaceMember();
      await db
        .update(schema.projectTable)
        .set({ workspaceId: workspace.id })
        .where(eq(schema.projectTable.id, to.id));
    }
    await due();
    await replayGithubMoves();
    expect(sync).not.toHaveBeenCalled();
    expect(await moves()).toEqual([]);
  },
);

it("does not clear a newer move when the old recovery finishes", async () => {
  const { from, to, move } = await setup();
  await due();
  sync.mockImplementationOnce(async () => {
    await move(from.id);
    await move(to.id);
  });
  await replayGithubMoves();
  expect(sync).toHaveBeenCalledTimes(1);
  expect(await moves()).toHaveLength(1);
});
