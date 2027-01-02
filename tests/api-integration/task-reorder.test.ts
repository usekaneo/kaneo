import { eq } from "drizzle-orm";
import { assert, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import db, { getDatabase, schema } from "../../apps/api/src/database";
import reorderTasks from "../../apps/api/src/task/controllers/reorder-tasks";
import { reorderTasksBody } from "../../apps/api/src/task/schema";
import { resetTestDatabase } from "./helpers/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
const publish = vi.hoisted(() =>
  vi.fn<typeof import("../../apps/api/src/events").publishEvent>(
    async () => undefined,
  ),
);
vi.mock("../../apps/api/src/events", () => ({ publishEvent: publish }));
beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
});
describe("atomic card reordering", () => {
  it.each(["in-progress", "planned"])(
    "rejects an ambiguous %s destination without moving any cards",
    async (slug) => {
      const { user, workspace } = await createWorkspaceMember();
      const { project, columns } = await createProjectFixture({
        workspaceId: workspace.id,
      });
      const projectId = project.id;
      const legacy = await insertFixture(schema.columnTable, {
        projectId,
        name: "Legacy",
        slug,
        position: 99,
      });
      const [first, second] = await db
        .insert(schema.taskTable)
        .values([
          {
            projectId,
            number: 1,
            title: "First",
            status: columns.todo.slug,
            columnId: columns.todo.id,
            position: 1,
          },
          {
            projectId,
            number: 2,
            title: "Second",
            status: slug,
            columnId: legacy.id,
            position: 3,
          },
        ])
        .returning();
      assert(first && second);
      await expect(
        reorderTasks(
          projectId,
          [
            { id: second.id, position: 2 },
            { id: first.id, position: 4, status: slug },
          ],
          user.id,
        ),
      ).rejects.toMatchObject({ status: 409 });
      expect(
        await db.query.taskTable.findMany({
          orderBy: (t, { asc }) => asc(t.number),
        }),
      ).toEqual([first, second]);
      expect(publish).not.toHaveBeenCalled();

      // Other destinations and position-only writes need no slug disambiguation.
      await reorderTasks(
        projectId,
        [
          { id: second.id, position: 2 },
          { id: first.id, position: 4, status: columns.done.slug },
        ],
        user.id,
      );
      expect(
        await db.query.taskTable.findFirst({
          where: eq(schema.taskTable.id, second.id),
        }),
      ).toMatchObject({ status: slug, columnId: legacy.id, position: 2 });
    },
  );

  it("rejects a card in another project without changing any positions", async () => {
    const { user, workspace } = await createWorkspaceMember();
    const a = await createProjectFixture({ workspaceId: workspace.id });
    const b = await createProjectFixture({ workspaceId: workspace.id });
    const tasks = [
      {
        id: "local",
        projectId: a.project.id,
        title: "a",
        status: "to-do",
        position: 3,
      },
      {
        id: "foreign",
        projectId: b.project.id,
        title: "b",
        status: "to-do",
        position: 4,
      },
    ];
    await db.insert(schema.taskTable).values(tasks);
    await expect(
      reorderTasks(
        a.project.id,
        tasks.map((task) => ({ id: task.id, position: 0 })),
        user.id,
      ),
    ).rejects.toThrow("Tasks must belong");
    expect(
      await db.query.taskTable.findMany({
        orderBy: (table, { asc }) => asc(table.title),
      }),
    ).toMatchObject(tasks);
    expect(publish).not.toHaveBeenCalled();
  });
});

it("atomically reorders more than 1,000 supported cards", async () => {
  const { user, workspace } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const tasks = Array.from({ length: 1001 }, (_, i) => ({
    id: "task-" + i,
    projectId: project.id,
    title: `card-${i}`,
    number: i + 1,
    position: i,
    status: "to-do",
  }));
  await db.insert(schema.taskTable).values(tasks);
  const result = await reorderTasks(
    project.id,
    tasks.map((task, i) => ({ id: task.id, position: 1000 - i })),
    user.id,
  );
  expect(result).toHaveLength(1001);
  expect(
    (
      await db.query.taskTable.findFirst({
        where: eq(schema.taskTable.id, "task-0"),
      })
    )?.position,
  ).toBe(1000);
});

it("preserves newer content but rejects a second drag from a stale position snapshot", async () => {
  const { user, workspace } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const tasks = await db
    .insert(schema.taskTable)
    .values(
      Array.from({ length: 4 }, (_, position) => ({
        projectId: project.id,
        title: `card-${position}`,
        number: position + 1,
        position,
        status: "to-do",
      })),
    )
    .returning();
  const [first, second] = tasks;
  assert(first && second);
  const expected = tasks.map((task) => ({
    id: task.id,
    position: task.position,
    status: task.status,
  }));
  const edited = {
    title: "Another person's new title",
    description: "Latest text",
    priority: "urgent",
  };
  await db
    .update(schema.taskTable)
    .set(edited)
    .where(eq(schema.taskTable.id, first.id));
  const result = await reorderTasks(
    project.id,
    tasks.map((task, index) => ({
      id: task.id,
      position: index === 0 ? 3 : index - 1,
    })),
    user.id,
    expected,
  );
  expect(result).toContainEqual({
    id: first.id,
    position: 3,
    status: "to-do",
  });
  expect(
    await db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, first.id),
    }),
  ).toMatchObject({ ...edited, position: 3, status: "to-do" });
  expect(
    publish.mock.calls.filter(([event]) => event === "tasks.reordered"),
  ).toHaveLength(1);
  publish.mockClear();
  await expect(
    reorderTasks(
      project.id,
      [{ id: second.id, position: 3 }],
      user.id,
      expected,
    ),
  ).rejects.toMatchObject({ status: 409 });
  const current = await db
    .select()
    .from(schema.taskTable)
    .where(eq(schema.taskTable.projectId, project.id));
  expect(new Set(current.map((task) => task.position)).size).toBe(4);
  expect(publish).not.toHaveBeenCalled();
});

it("rejects a legacy full update superseded by an atomic reorder", async () => {
  const { default: updateTask } =
    await import("../../apps/api/src/task/controllers/update-task");
  const { user, workspace } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const task = await insertFixture(schema.taskTable, {
    projectId: project.id,
    title: "card",
    status: "to-do",
    position: 0,
    priority: "low",
  });
  const transaction = getDatabase().transaction.bind(getDatabase());
  const intercepted = vi
    .spyOn(getDatabase(), "transaction")
    .mockImplementationOnce(async (apply, config) => {
      await reorderTasks(project.id, [{ id: task.id, position: 2 }], user.id);
      return transaction(apply, config);
    });
  try {
    await expect(
      updateTask({
        id: task.id,
        title: task.title,
        status: task.status,
        projectId: project.id,
        priority: task.priority,
        position: 1,
        currentUserId: user.id,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (
        await db.query.taskTable.findFirst({
          where: eq(schema.taskTable.id, task.id),
        })
      )?.position,
    ).toBe(2);
  } finally {
    intercepted.mockRestore();
  }
});

it.each([-1, 2_147_483_647])(
  "accepts a stored position of %i as a reorder precondition only",
  async (position) => {
    const { user, workspace } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const task = await insertFixture(schema.taskTable, {
      projectId: project.id,
      title: "Legacy",
      status: "planned",
      position,
    });
    const request = reorderTasksBody.parse({
      projectId: project.id,
      expectedTasks: [{ id: task.id, position, status: "planned" }],
      tasks: [{ id: task.id, position: 0 }],
    });
    expect(
      reorderTasksBody.safeParse({
        ...request,
        tasks: [{ id: task.id, position }],
      }).success,
    ).toBe(false);
    await expect(
      reorderTasks(
        request.projectId,
        request.tasks,
        user.id,
        request.expectedTasks,
      ),
    ).resolves.toEqual([{ id: task.id, position: 0, status: "planned" }]);
  },
);

it("marks only tasks that change column as updated", async () => {
  const { user, workspace } = await createWorkspaceMember();
  const { project, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const before = new Date("2026-01-01T00:00:00Z");
  const task = (number: number) => ({
    projectId: project.id,
    number,
    title: `Task ${number}`,
    status: columns.todo.slug,
    columnId: columns.todo.id,
    position: number,
    updatedAt: before,
  });
  const [moved, sibling] = await db
    .insert(schema.taskTable)
    .values([task(1), task(2)])
    .returning();
  assert(moved && sibling);
  const start = Date.now();
  await reorderTasks(
    project.id,
    [
      { id: sibling.id, position: 1, status: columns.todo.slug },
      { id: moved.id, position: 1, status: columns.done.slug },
    ],
    user.id,
  );
  const [first, second] = await db.query.taskTable.findMany({
    orderBy: (t, { asc }) => asc(t.number),
  });
  expect(Math.abs(first!.updatedAt.getTime() - start)).toBeLessThan(60_000);
  expect(second!.updatedAt).toEqual(before);
});
