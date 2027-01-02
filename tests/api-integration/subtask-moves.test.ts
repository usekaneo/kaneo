import { eq, inArray } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
  insertFixture,
} from "./helpers/fixtures";

const m = vi.hoisted(() => ({ publish: vi.fn(async () => undefined) }));
vi.mock("../../apps/api/src/events", async (original) => ({
  ...(await original<object>()),
  publishEvent: m.publish,
}));

beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
});

type Status = "to-do" | "in-progress" | "in-review" | "done" | "planned";

async function setup(role = "member") {
  const member = await createWorkspaceMember({ role });
  const { project, columns } = await createProjectFixture({
    workspaceId: member.workspace.id,
  });
  const columnIds: Record<string, string> = {
    "to-do": columns.todo.id,
    "in-progress": columns.inProgress.id,
    "in-review": columns.inReview.id,
    done: columns.done.id,
  };
  let number = 0;
  const addTask = async (
    title: string,
    status: Status | "archived",
    parentId?: string,
    projectId = project.id,
  ) => {
    number += 1;
    const task = await insertFixture(schema.taskTable, {
      projectId,
      title,
      status,
      columnId: projectId === project.id ? (columnIds[status] ?? null) : null,
      number,
      position: number,
    });
    if (parentId)
      await insertFixture(schema.taskRelationTable, {
        sourceTaskId: parentId,
        targetTaskId: task.id,
        relationType: "subtask",
      });
    return task;
  };
  mockAuthenticatedSession(member.user);
  return { ...member, project, columnIds, addTask };
}

const send = (method: string, path: string, body: unknown) =>
  createApp().app.request(`/api/task${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const moveWithSubtasks = (taskIds: string[], value: string) =>
  send("PATCH", "/bulk", {
    taskIds,
    operation: "updateStatus",
    value,
    moveSubtasks: true,
  });

const preview = async (taskIds: string[], status: string) => {
  const response = await send("POST", "/subtask-moves", { taskIds, status });
  expect(response.status).toBe(200);
  const { subtasks } = (await response.json()) as {
    subtasks: { title: string }[];
  };
  return subtasks.map((task) => task.title);
};

async function statuses() {
  const tasks = await db.query.taskTable.findMany();
  return Object.fromEntries(tasks.map((task) => [task.title, task.status]));
}

async function family(ctx: Awaited<ReturnType<typeof setup>>) {
  const parent = await ctx.addTask("Parent", "to-do");
  const same = await ctx.addTask("Same column", "to-do", parent.id);
  const nested = await ctx.addTask("Nested", "to-do", same.id);
  await ctx.addTask("Ahead", "in-review", parent.id);
  await ctx.addTask("Planned", "planned", parent.id);
  await ctx.addTask("Finished", "done", parent.id);
  await ctx.addTask("Archived", "archived", parent.id);
  return { parent, same, nested };
}

describe("moving subtasks with their parent", () => {
  it("leaves subtasks alone unless asked", async () => {
    const ctx = await setup();
    const { parent } = await family(ctx);
    const before = await statuses();
    await send("PUT", `/status/${parent.id}`, { status: "in-progress" });
    await send("PATCH", "/bulk", {
      taskIds: [parent.id],
      operation: "updateStatus",
      value: "done",
    });
    expect(await statuses()).toEqual({ ...before, Parent: "done" });
  });

  it("takes the subtasks in the parent's column on a move", async () => {
    const ctx = await setup();
    const { parent, same, nested } = await family(ctx);
    const before = await statuses();
    expect(await preview([parent.id], "in-progress")).toEqual([
      "Same column",
      "Nested",
    ]);
    expect(await statuses()).toEqual(before);

    const response = await moveWithSubtasks([parent.id], "in-progress");
    expect(await response.json()).toEqual({ success: true, updatedCount: 3 });
    expect(await statuses()).toEqual({
      ...before,
      Parent: "in-progress",
      "Same column": "in-progress",
      Nested: "in-progress",
    });

    const moved = [parent.id, same.id, nested.id];
    const rows = await db
      .select({ columnId: schema.taskTable.columnId })
      .from(schema.taskTable)
      .where(inArray(schema.taskTable.id, moved));
    expect(new Set(rows.map((row) => row.columnId))).toEqual(
      new Set([ctx.columnIds["in-progress"]]),
    );
    const activities = await db
      .select()
      .from(schema.activityTable)
      .where(eq(schema.activityTable.type, "status_changed"));
    expect(activities.map((activity) => activity.taskId).sort()).toEqual(
      [...moved].sort(),
    );
    for (const taskId of moved)
      expect(m.publish).toHaveBeenCalledWith(
        "task.status_changed",
        expect.objectContaining({
          taskId,
          userId: ctx.user.id,
          oldStatus: "to-do",
          newStatus: "in-progress",
        }),
      );
  });

  it("takes every unfinished subtask when the parent is completed", async () => {
    const ctx = await setup();
    const { parent } = await family(ctx);
    expect(await preview([parent.id], "done")).toEqual([
      "Same column",
      "Nested",
      "Ahead",
      "Planned",
    ]);
    await moveWithSubtasks([parent.id], "done");
    expect(await statuses()).toEqual({
      Parent: "done",
      "Same column": "done",
      Nested: "done",
      Ahead: "done",
      Planned: "done",
      Finished: "done",
      Archived: "archived",
    });
  });

  it("cascades a board drop in the same request and keeps positions", async () => {
    const ctx = await setup();
    const { parent, same, nested } = await family(ctx);
    const response = await send("POST", "/reorder", {
      projectId: ctx.project.id,
      moveSubtasks: true,
      tasks: [{ id: parent.id, position: 50, status: "in-progress" }],
    });
    expect(response.status).toBe(200);
    const moved = [
      { id: parent.id, position: 50, status: "in-progress" },
      { id: same.id, position: same.position, status: "in-progress" },
      { id: nested.id, position: nested.position, status: "in-progress" },
    ];
    expect(await response.json()).toHaveLength(3);
    expect(m.publish).toHaveBeenCalledWith("tasks.reordered", {
      projectId: ctx.project.id,
      userId: ctx.user.id,
      tasks: expect.arrayContaining(moved),
    });
    for (const { id: taskId } of moved)
      expect(m.publish).toHaveBeenCalledWith(
        "task.status_changed",
        expect.objectContaining({ taskId, newStatus: "in-progress" }),
      );
    expect(
      await db
        .select()
        .from(schema.activityTable)
        .where(eq(schema.activityTable.type, "status_changed")),
    ).toHaveLength(3);
  });

  it("marks moved subtasks as updated, but not renumbered cards", async () => {
    const ctx = await setup();
    const { parent, same, nested } = await family(ctx);
    const neighbour = await ctx.addTask("Neighbour", "to-do");
    const before = new Date("2026-01-01T00:00:00Z");
    await db.update(schema.taskTable).set({ updatedAt: before });
    await send("POST", "/reorder", {
      projectId: ctx.project.id,
      moveSubtasks: true,
      tasks: [
        { id: parent.id, position: 50, status: "in-progress" },
        { id: neighbour.id, position: 1, status: "to-do" },
      ],
    });
    const updated = (await db.query.taskTable.findMany())
      .filter((task) => task.updatedAt.getTime() !== before.getTime())
      .map((task) => task.id);
    expect(updated.sort()).toEqual([parent.id, same.id, nested.id].sort());
  });

  it("changes nothing when the board snapshot is stale", async () => {
    const ctx = await setup();
    const { parent } = await family(ctx);
    const before = await statuses();
    const response = await send("POST", "/reorder", {
      projectId: ctx.project.id,
      moveSubtasks: true,
      expectedTasks: [{ id: parent.id, position: 999, status: "to-do" }],
      tasks: [{ id: parent.id, position: 50, status: "in-progress" }],
    });
    expect(response.status).toBe(409);
    expect(await statuses()).toEqual(before);
  });

  it("stays inside the parent's project", async () => {
    const ctx = await setup();
    const other = await createProjectFixture({ workspaceId: ctx.workspace.id });
    const parent = await ctx.addTask("Parent", "to-do");
    await ctx.addTask("Elsewhere", "to-do", parent.id, other.project.id);
    expect(await preview([parent.id], "done")).toEqual([]);
    await moveWithSubtasks([parent.id], "done");
    expect(await statuses()).toEqual({ Parent: "done", Elsewhere: "to-do" });
  });

  it("terminates on relations that form a cycle", async () => {
    const ctx = await setup();
    const parent = await ctx.addTask("Parent", "to-do");
    const child = await ctx.addTask("Child", "to-do", parent.id);
    await insertFixture(schema.taskRelationTable, {
      sourceTaskId: child.id,
      targetTaskId: parent.id,
      relationType: "subtask",
    });
    expect(await preview([parent.id], "done")).toEqual(["Child"]);
  });

  it("requires task:update and workspace access", async () => {
    const ctx = await setup("viewer");
    const { parent } = await family(ctx);
    const before = await statuses();
    const body = { taskIds: [parent.id], status: "done" };
    expect((await moveWithSubtasks([parent.id], "done")).status).toBe(403);
    expect((await send("POST", "/subtask-moves", body)).status).toBe(403);
    const outsider = await createWorkspaceMember();
    mockAuthenticatedSession(outsider.user);
    expect((await moveWithSubtasks([parent.id], "done")).status).toBe(404);
    expect((await send("POST", "/subtask-moves", body)).status).toBe(404);
    expect(await statuses()).toEqual(before);
  });

  it("does not name subtasks to members who cannot read tasks", async () => {
    const ctx = await setup("update-only");
    await insertFixture(schema.workspaceRoleTable, {
      workspaceId: ctx.workspace.id,
      role: "update-only",
      permission: JSON.stringify({ task: ["update"] }),
    });
    const { parent } = await family(ctx);
    const response = await send("POST", "/subtask-moves", {
      taskIds: [parent.id],
      status: "done",
    });
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("Same column");
  });

  it("takes a legacy subtask without a column ID from the parent's column", async () => {
    const ctx = await setup();
    const parent = await ctx.addTask("Parent", "to-do");
    const legacy = await ctx.addTask("Legacy", "to-do", parent.id);
    await db
      .update(schema.taskTable)
      .set({ columnId: null })
      .where(eq(schema.taskTable.id, legacy.id));
    expect(await preview([parent.id], "in-progress")).toEqual(["Legacy"]);
  });

  it("refuses a status that names more than one column", async () => {
    const ctx = await setup();
    const { parent } = await family(ctx);
    await insertFixture(schema.columnTable, {
      projectId: ctx.project.id,
      name: "Second review",
      slug: "in-review",
      position: 9,
    });
    const before = await statuses();
    const response = await moveWithSubtasks([parent.id], "in-review");
    expect(response.status).toBe(409);
    expect(await statuses()).toEqual(before);
  });

  it("rejects moveSubtasks where it has no meaning", async () => {
    const ctx = await setup();
    const { parent } = await family(ctx);
    const response = await send("PATCH", "/bulk", {
      taskIds: [parent.id],
      operation: "updatePriority",
      value: "high",
      moveSubtasks: true,
    });
    expect(response.status).toBe(400);
  });
});
