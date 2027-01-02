import { asc, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import "../../apps/api/src/notification";
import db, { schema } from "../../apps/api/src/database";
import { removeAssigneesWhere } from "../../apps/api/src/task/assignees/remove-assignees-where";
import { checkDueDateReminders } from "../../apps/api/src/scheduler/due-date-reminders";
import { DUE_DATE_DURATION_MS } from "../../apps/api/src/scheduler/reminder-timing";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { addWorkspaceMember } from "./helpers/project-access/add-workspace-member";
import { createTaskFixture } from "./helpers/project-access/create-task-fixture";
import { projectAccessApi } from "./helpers/project-access/project-access-api";
import { restrictToProjects } from "./helpers/project-access/restrict-to-projects";

vi.mock("../../apps/api/src/events", async (original) => {
  const events = await original<typeof import("../../apps/api/src/events")>();
  return {
    ...events,
    publishEvent: (...args: Parameters<typeof events.publishEvent>) =>
      events.publishEvent(args[0], args[1], { waitForHandlers: true }),
  };
});

beforeEach(resetTestDatabase);

async function fixture() {
  const { user: owner, workspace } = await createWorkspaceMember({
    role: "owner",
  });
  const ada = await addWorkspaceMember(workspace.id);
  const ben = await addWorkspaceMember(workspace.id);
  const project = await createProjectFixture({ workspaceId: workspace.id });
  // As an installation upgraded from a single assignee has it.
  const task = await createTaskFixture(project, "Shared", ada.id);
  mockAuthenticatedSession(owner);
  const request = projectAccessApi();
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await request(path, { method, body });
    expect(response.status, await response.clone().text()).toBe(200);
    return response.json();
  };
  const add = (userId: string) =>
    call("PUT", `/task/${task.id}/assignees/${userId}`);
  return {
    owner,
    ada,
    ben,
    workspace,
    project: project.project,
    task,
    request,
    call,
    add,
  };
}

/** Assignees of a task as the detail route reports them. */
async function assigneesOf(
  call: (method: string, path: string) => Promise<unknown>,
  taskId: string,
) {
  const task = (await call("GET", `/task/${taskId}`)) as {
    userId: string | null;
    assigneeId: string | null;
    assignees: { id: string }[];
  };
  const ids = task.assignees.map((assignee) => assignee.id);
  expect(task.userId).toBe(ids[0] ?? null);
  expect(task.assigneeId).toBe(ids[0] ?? null);
  return ids;
}

const activities = (taskId: string) =>
  db
    .select({
      type: schema.activityTable.type,
      eventData: schema.activityTable.eventData,
    })
    .from(schema.activityTable)
    .where(eq(schema.activityTable.taskId, taskId))
    .orderBy(asc(schema.activityTable.createdAt));

describe("adding and removing assignees", () => {
  it("changes one person at a time, with activity and notifications", async () => {
    const { call, add, task, ada, ben } = await fixture();

    expect(await assigneesOf(call, task.id)).toEqual([ada.id]);
    const added = await add(ben.id);
    const [saved] = await db.select().from(schema.taskTable);
    expect(added.updatedAt).toBe(saved?.updatedAt.toISOString());
    await add(ben.id);
    expect(await assigneesOf(call, task.id)).toEqual([ada.id, ben.id]);

    await call("DELETE", `/task/${task.id}/assignees/${ada.id}`);
    expect(await assigneesOf(call, task.id)).toEqual([ben.id]);

    expect(await activities(task.id)).toMatchObject([
      { type: "assignee_changed", eventData: { newAssigneeId: ben.id } },
      { type: "unassigned", eventData: { oldAssigneeId: ada.id } },
    ]);
    expect(await db.select().from(schema.notificationTable)).toMatchObject([
      { userId: ben.id, type: "task_assignee_changed" },
    ]);
  });

  it("requires task:assign and refuses anyone who cannot open the project", async () => {
    const { request, task, ada, ben, workspace } = await fixture();
    const outsider = await createWorkspaceMember();
    await restrictToProjects(workspace.id, ben.id, []);
    const path = (userId: string) => `/task/${task.id}/assignees/${userId}`;

    for (const userId of [outsider.user.id, ben.id]) {
      expect((await request(path(userId), { method: "PUT" })).status).toBe(403);
      for (const [method, url, body] of [
        ["PATCH", `/task/${task.id}`, { assigneeIds: [ada.id, userId] }],
        [
          "PATCH",
          "/task/bulk",
          { taskIds: [task.id], operation: "addAssignee", value: userId },
        ],
      ] as const)
        expect((await request(url, { method, body })).status).toBe(403);
    }

    const viewer = await addWorkspaceMember(workspace.id, "viewer");
    mockAuthenticatedSession(viewer);
    const asViewer = projectAccessApi();
    for (const method of ["PUT", "DELETE"])
      expect((await asViewer(path(ada.id), { method })).status).toBe(403);
    mockAuthenticatedSession(outsider.user);
    expect(
      (await projectAccessApi()(path(outsider.user.id), { method: "PUT" }))
        .status,
    ).toBe(404);

    expect(await db.select().from(schema.taskCoAssigneeTable)).toEqual([]);
  });
});

describe("clients that know a single assignee", () => {
  it("keeps the others when they send back the assignee they read", async () => {
    const { call, add, task, ada, ben, owner } = await fixture();
    await add(ben.id);

    await call("PUT", `/task/${task.id}`, {
      title: "Renamed",
      description: "",
      status: task.status,
      priority: "low",
      position: 1,
      projectId: task.projectId,
      userId: ada.id,
    });
    await call("PUT", `/task/assignee/${task.id}`, { userId: ada.id });
    expect(await assigneesOf(call, task.id)).toEqual([ada.id, ben.id]);

    await call("PUT", `/task/assignee/${task.id}`, { userId: owner.id });
    expect(await assigneesOf(call, task.id)).toEqual([owner.id]);

    await add(ben.id);
    await call("PUT", `/task/assignee/${task.id}`, { userId: null });
    expect(await assigneesOf(call, task.id)).toEqual([]);
  });
});

it("creates, patches and bulk edits tasks with several assignees", async () => {
  const { call, task, project, ada, ben, owner } = await fixture();
  const created = (await call("POST", `/task/${project.id}`, {
    title: "New",
    description: "",
    priority: "low",
    status: "to-do",
    assigneeIds: [ben.id, ada.id],
  })) as { id: string };
  expect(await assigneesOf(call, created.id)).toEqual([ben.id, ada.id]);

  await call("PATCH", `/task/${created.id}`, {
    assigneeIds: [ada.id, owner.id],
  });
  expect(await assigneesOf(call, created.id)).toEqual([ada.id, owner.id]);

  const bulk = (operation: string, value: string | null) =>
    call("PATCH", "/task/bulk", {
      taskIds: [task.id, created.id],
      operation,
      value,
    });
  await bulk("addAssignee", ben.id);
  expect(await assigneesOf(call, task.id)).toEqual([ada.id, ben.id]);
  expect(await assigneesOf(call, created.id)).toEqual([
    ada.id,
    owner.id,
    ben.id,
  ]);
  await bulk("removeAssignee", ada.id);
  expect(await assigneesOf(call, task.id)).toEqual([ben.id]);
  await bulk("updateAssignee", null);
  expect(await assigneesOf(call, created.id)).toEqual([]);
});

it("finds a task through any of its assignees", async () => {
  const { call, add, task, project, workspace, ada, ben, owner } =
    await fixture();
  await add(ben.id);

  const boardIds = async (query: string) => {
    const { data } = (await call(
      "GET",
      `/task/tasks/${project.id}?${query}`,
    )) as { data: { columns: { tasks: { id: string }[] }[] } };
    return data.columns.flatMap((column) => column.tasks.map(({ id }) => id));
  };
  const workspaceIds = async (assigneeIds: string) => {
    const board = (await call(
      "GET",
      `/task/workspace-board?workspaceId=${workspace.id}&assigneeIds=${assigneeIds}`,
    )) as { data: { columns: { tasks: { id: string }[] }[] } };
    return board.data.columns.flatMap((column) =>
      column.tasks.map(({ id }) => id),
    );
  };
  for (const user of [ada, ben]) {
    expect(await boardIds(`assigneeId=${user.id}`)).toEqual([task.id]);
    expect(await workspaceIds(user.id)).toEqual([task.id]);
    mockAuthenticatedSession(user);
    const mine = (await (
      await projectAccessApi()(`/task/assigned?workspaceId=${workspace.id}`)
    ).json()) as { tasks: { id: string }[] };
    expect(mine.tasks.map(({ id }) => id)).toEqual([task.id]);
    mockAuthenticatedSession(owner);
  }
  expect(await boardIds(`assigneeId=${owner.id}`)).toEqual([]);
  expect(await workspaceIds("unassigned")).toEqual([]);
});

it("exports, imports and duplicates every assignee", async () => {
  const { call, add, task, project, ada, ben } = await fixture();
  await add(ben.id);

  const exported = (await call("GET", `/task/export/${project.id}`)) as {
    tasks: { userId: string; assigneeIds: string[] }[];
  };
  expect(exported.tasks).toMatchObject([
    { userId: ada.id, assigneeIds: [ada.id, ben.id] },
  ]);
  await call("POST", `/task/import/${project.id}`, {
    tasks: [{ ...exported.tasks[0], title: "Imported" }],
  });
  await call("POST", `/task/duplicate/${task.id}`, { title: "Copy" });

  for (const title of ["Imported", "Copy"]) {
    const [copy] = await db
      .select()
      .from(schema.taskTable)
      .where(eq(schema.taskTable.title, title));
    expect(await assigneesOf(call, copy?.id ?? "")).toEqual([ada.id, ben.id]);
  }
});

it("reminds every assignee once", async () => {
  const { add, task, ada, ben } = await fixture();
  await add(ben.id);
  await db.delete(schema.notificationTable);
  await db
    .update(schema.taskTable)
    .set({
      createdAt: new Date(Date.now() - 2 * DUE_DATE_DURATION_MS),
      dueDate: new Date(Date.now() - DUE_DATE_DURATION_MS - 60_000),
    })
    .where(eq(schema.taskTable.id, task.id));

  await checkDueDateReminders();
  await checkDueDateReminders();

  const reminders = await db.select().from(schema.notificationTable);
  expect(reminders.map((row) => row.userId).sort()).toEqual(
    [ada.id, ben.id].sort(),
  );
});

it("drops only the people who cannot follow a task to another project", async () => {
  const { call, add, task, project, workspace, ada, ben } = await fixture();
  await add(ben.id);
  const other = await createProjectFixture({ workspaceId: workspace.id });
  await restrictToProjects(workspace.id, ada.id, [project.id]);

  await call("PUT", `/task/move/${task.id}`, {
    destinationProjectId: other.project.id,
  });

  expect(await assigneesOf(call, task.id)).toEqual([ben.id]);
});

it("promotes the next person when the first assignee is removed", async () => {
  const { call, add, task, ada, ben } = await fixture();
  await add(ben.id);

  await db.transaction((tx) =>
    removeAssigneesWhere(tx, (id) => eq(id, ada.id)),
  );

  expect(await assigneesOf(call, task.id)).toEqual([ben.id]);
  expect(await db.select().from(schema.taskCoAssigneeTable)).toEqual([]);
});

it("refuses more people than an export can be imported with", async () => {
  const { request, task, ada, ben } = await fixture();
  const people = await db
    .insert(schema.userTable)
    .values(
      Array.from({ length: 49 }, (_, index) => ({
        id: `person-${index}`,
        name: `Person ${index}`,
        email: `person-${index}@example.com`,
        emailVerified: true,
      })),
    )
    .returning({ id: schema.userTable.id });
  await db.insert(schema.taskCoAssigneeTable).values(
    people.map(({ id }, index) => ({
      taskId: task.id,
      userId: id,
      position: index + 1,
    })),
  );
  const change = async (method: string, userId: string) =>
    (await request(`/task/${task.id}/assignees/${userId}`, { method })).status;

  expect(await change("PUT", ben.id)).toBe(400);
  expect(await change("DELETE", ada.id)).toBe(200);
  expect(await change("PUT", ben.id)).toBe(200);
});

it("still reminds people added after a reminder from before the upgrade", async () => {
  const { add, task, ben } = await fixture();
  await add(ben.id);
  await db.delete(schema.notificationTable);
  await db
    .update(schema.taskTable)
    .set({
      createdAt: new Date(Date.now() - 2 * DUE_DATE_DURATION_MS),
      dueDate: new Date(Date.now() - DUE_DATE_DURATION_MS - 60_000),
    })
    .where(eq(schema.taskTable.id, task.id));
  await db
    .insert(schema.taskReminderSentTable)
    .values({ taskId: task.id, reminderType: "overdue" });

  await checkDueDateReminders();

  expect(await db.select().from(schema.notificationTable)).toMatchObject([
    { userId: ben.id, type: "task_overdue" },
  ]);
});

it("moves a project without anyone the new workspace does not know", async () => {
  const { owner, request, call, task, project, ben } = await fixture();
  const target = await createWorkspaceMember({ role: "owner" });
  await db.insert(schema.workspaceUserTable).values({
    workspaceId: target.workspace.id,
    userId: owner.id,
    role: "owner",
    joinedAt: new Date(),
  });

  // Ben's assignment is saved but not committed when the move starts.
  const locked = Promise.withResolvers<void>();
  const commit = Promise.withResolvers<void>();
  const assigning = db.transaction(async (tx) => {
    await tx
      .select()
      .from(schema.taskTable)
      .where(eq(schema.taskTable.id, task.id))
      .for("update");
    await tx
      .insert(schema.taskCoAssigneeTable)
      .values({ taskId: task.id, userId: ben.id, position: 1 });
    locked.resolve();
    await commit.promise;
  });
  await locked.promise;
  const moving = request(`/project/${project.id}/move`, {
    method: "PUT",
    body: { workspaceId: target.workspace.id },
  });
  await vi.waitFor(async () => {
    const { rows } = await db.execute(
      sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
    );
    expect(rows).toHaveLength(1);
  });
  commit.resolve();
  await assigning;

  const response = await moving;
  expect(response.status, await response.clone().text()).toBe(200);
  expect(await response.json()).toMatchObject({ unassignedTaskCount: 1 });
  expect(await assigneesOf(call, task.id)).toEqual([]);
});
