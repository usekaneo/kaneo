import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import {
  findLinkedMilestone,
  linkMilestone,
  milestoneExternalIds,
} from "../../apps/api/src/milestone/external-links";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

beforeEach(resetTestDatabase);

async function setup(role = "owner") {
  const { user, workspace } = await createWorkspaceMember({ role });
  const { project, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId: project.id,
      title: "Update the store screenshots",
      status: columns.todo.slug,
      columnId: columns.todo.id,
      number: 1,
    })
    .returning();
  if (!task) throw new Error("Failed to seed task");
  mockAuthenticatedSession(user);
  const { app } = createApp();
  const send = (method: string, path: string, body?: object) =>
    app.request(path, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  return { user, workspace, project, columns, task, send };
}

async function storedTask(id: string) {
  return db.query.taskTable.findFirst({ where: eq(schema.taskTable.id, id) });
}

describe("milestones", () => {
  it("creates, lists, renames, closes and deletes a project milestone", async () => {
    const { project, send } = await setup();

    const created = await send("POST", `/api/milestone/${project.id}`, {
      title: "tap-tempo 1.0.1",
      dueDate: "2026-12-15",
    });
    expect(created.status).toBe(200);
    const milestone = await created.json();
    expect(milestone).toMatchObject({
      projectId: project.id,
      title: "tap-tempo 1.0.1",
      description: null,
      state: "active",
      dueDate: "2026-12-15T00:00:00.000Z",
    });

    const updated = await send("PUT", `/api/milestone/${milestone.id}`, {
      title: "tap-tempo 1.0.2",
      state: "closed",
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({
      title: "tap-tempo 1.0.2",
      state: "closed",
      dueDate: "2026-12-15T00:00:00.000Z",
    });

    const list = await send("GET", `/api/milestone/${project.id}`);
    expect(await list.json()).toEqual([
      expect.objectContaining({ id: milestone.id, title: "tap-tempo 1.0.2" }),
    ]);

    const deleted = await send("DELETE", `/api/milestone/${milestone.id}`);
    expect(deleted.status).toBe(200);
    expect(
      await (await send("GET", `/api/milestone/${project.id}`)).json(),
    ).toEqual([]);
  });

  it("refuses a second milestone with the same title in a project", async () => {
    const { project, send } = await setup();
    await send("POST", `/api/milestone/${project.id}`, { title: "1.0" });

    const duplicate = await send("POST", `/api/milestone/${project.id}`, {
      title: " 1.0 ",
    });

    expect(duplicate.status).toBe(409);
  });

  it("puts a task in a milestone and takes it out again", async () => {
    const { project, task, send } = await setup();
    const milestone = await (
      await send("POST", `/api/milestone/${project.id}`, { title: "1.0" })
    ).json();

    const assigned = await send("PUT", `/api/task/milestone/${task.id}`, {
      milestoneId: milestone.id,
    });
    expect(assigned.status).toBe(200);
    expect(await assigned.json()).toMatchObject({ milestoneId: milestone.id });

    const board = await send("GET", `/api/task/tasks/${project.id}`);
    expect(JSON.stringify(await board.json())).toContain(milestone.id);

    const removed = await send("PUT", `/api/task/milestone/${task.id}`, {
      milestoneId: null,
    });
    expect(removed.status).toBe(200);
    expect((await storedTask(task.id))?.milestoneId).toBeNull();
  });

  it("refuses a milestone from another project", async () => {
    const { workspace, task, send } = await setup();
    const { project: other } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const foreign = await (
      await send("POST", `/api/milestone/${other.id}`, { title: "1.0" })
    ).json();

    const response = await send("PUT", `/api/task/milestone/${task.id}`, {
      milestoneId: foreign.id,
    });

    expect(response.status).toBe(400);
    expect((await storedTask(task.id))?.milestoneId).toBeNull();
  });

  it("keeps the tasks of a deleted milestone", async () => {
    const { project, task, send } = await setup();
    const milestone = await (
      await send("POST", `/api/milestone/${project.id}`, { title: "1.0" })
    ).json();
    await send("PUT", `/api/task/milestone/${task.id}`, {
      milestoneId: milestone.id,
    });

    await send("DELETE", `/api/milestone/${milestone.id}`);

    expect(await storedTask(task.id)).toMatchObject({ milestoneId: null });
  });

  it("drops the milestone of a task moved to another project", async () => {
    const { workspace, project, task, send } = await setup();
    const { project: destination } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const milestone = await (
      await send("POST", `/api/milestone/${project.id}`, { title: "1.0" })
    ).json();
    await send("PUT", `/api/task/milestone/${task.id}`, {
      milestoneId: milestone.id,
    });

    const moved = await send("PUT", `/api/task/move/${task.id}`, {
      destinationProjectId: destination.id,
    });

    expect(moved.status).toBe(200);
    expect(await storedTask(task.id)).toMatchObject({
      projectId: destination.id,
      milestoneId: null,
    });
  });

  it("lets members assign milestones but not manage them", async () => {
    const owner = await setup();
    const milestone = await (
      await owner.send("POST", `/api/milestone/${owner.project.id}`, {
        title: "1.0",
      })
    ).json();
    const [member] = await db
      .insert(schema.userTable)
      .values({
        id: "milestone-member",
        email: "milestone-member@example.com",
        emailVerified: true,
        name: "Member",
      })
      .returning();
    if (!member) throw new Error("Failed to seed member");
    await db.insert(schema.workspaceUserTable).values({
      workspaceId: owner.workspace.id,
      userId: member.id,
      role: "member",
      joinedAt: new Date(),
    });
    mockAuthenticatedSession(member);

    const create = await owner.send(
      "POST",
      `/api/milestone/${owner.project.id}`,
      { title: "2.0" },
    );
    const assign = await owner.send(
      "PUT",
      `/api/task/milestone/${owner.task.id}`,
      { milestoneId: milestone.id },
    );

    expect(create.status).toBe(403);
    expect(assign.status).toBe(200);
  });

  it("hides milestones from users outside the workspace", async () => {
    const { project, send } = await setup();
    const milestone = await (
      await send("POST", `/api/milestone/${project.id}`, { title: "1.0" })
    ).json();
    const outsider = await createWorkspaceMember({ role: "owner" });
    mockAuthenticatedSession(outsider.user);

    const list = await send("GET", `/api/milestone/${project.id}`);
    const rename = await send("PUT", `/api/milestone/${milestone.id}`, {
      title: "Taken over",
    });

    expect(list.status).toBe(404);
    expect(rename.status).toBe(404);
  });

  it("links a milestone to one provider milestone per integration", async () => {
    const { project, send } = await setup();
    const [integration] = await db
      .insert(schema.integrationTable)
      .values({ projectId: project.id, type: "gitlab", config: "{}" })
      .returning();
    if (!integration) throw new Error("Failed to seed integration");
    const first = await (
      await send("POST", `/api/milestone/${project.id}`, { title: "1.0" })
    ).json();
    const second = await (
      await send("POST", `/api/milestone/${project.id}`, { title: "2.0" })
    ).json();

    await linkMilestone(db, first.id, integration.id, "7");
    // GitLab id 7 now stands for the second milestone.
    await linkMilestone(db, second.id, integration.id, "7");

    expect((await findLinkedMilestone(db, integration.id, "7"))?.id).toBe(
      second.id,
    );
    expect(await milestoneExternalIds(db, first.id)).toEqual({});

    await send("DELETE", `/api/milestone/${second.id}`);
    expect(await findLinkedMilestone(db, integration.id, "7")).toBeUndefined();
  });
});
