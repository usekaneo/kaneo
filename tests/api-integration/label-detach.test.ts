import { assert, beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { subscribeToEvent } from "../../apps/api/src/events";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { createTaskFixture } from "./helpers/project-access/create-task-fixture";
import { projectAccessApi } from "./helpers/project-access/project-access-api";

const assigned: unknown[] = [];
const unassigned: unknown[] = [];
await subscribeToEvent("task.label_assigned", async (event) => {
  assigned.push(event);
});
await subscribeToEvent("task.label_unassigned", async (event) => {
  unassigned.push(event);
});

async function fixture() {
  const { user, workspace } = await createWorkspaceMember();
  const project = await createProjectFixture({ workspaceId: workspace.id });
  const task = await createTaskFixture(project, "Seed", user.id);
  const label = await insertFixture(schema.labelTable, {
    workspaceId: workspace.id,
    name: "Bug",
    color: "#ef4444",
  });
  mockAuthenticatedSession(user);
  const request = projectAccessApi();
  const attach = () =>
    request(`/label/${label.id}/task`, {
      method: "PUT",
      body: { taskId: task.id },
    });
  return { user, task, label, request, attach };
}

describe("API integration: label detach/attach", () => {
  beforeEach(async () => {
    await resetTestDatabase();
    assigned.length = 0;
    unassigned.length = 0;
  });

  it("creates only one task copy and event even if the member attaches twice", async () => {
    const { user, task, label, attach } = await fixture();
    const response = await attach();
    expect(response.status).toBe(200);
    const copy = (await response.json()) as { id: string };
    expect((await attach()).status).toBe(200);
    const rows = await db.select().from(schema.labelTable);
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual(label);
    expect(rows).toContainEqual(
      expect.objectContaining({
        id: copy.id,
        taskId: task.id,
        workspaceLabelId: label.id,
        name: label.name,
        color: label.color,
      }),
    );
    expect(assigned).toMatchObject([
      {
        taskId: task.id,
        task: { id: task.id },
        label: { id: copy.id, name: label.name },
        projectId: task.projectId,
        userId: user.id,
        type: "label_assigned",
      },
    ]);
  });

  it("detaches a legacy task copy and allows reattaching the workspace label", async () => {
    const { task, label, request, attach } = await fixture();
    const legacy = await insertFixture(schema.labelTable, {
      name: label.name,
      color: label.color,
      workspaceId: label.workspaceId,
      taskId: task.id,
    });
    assert(legacy);

    const removed = await request(`/label/${legacy.id}/task`, {
      method: "DELETE",
    });
    expect(removed.status).toBe(200);
    expect(await db.select().from(schema.labelTable)).toEqual([label]);
    expect(unassigned).toMatchObject([
      {
        taskId: task.id,
        label: { id: legacy.id, name: label.name },
        type: "label_unassigned",
      },
    ]);

    const response = await attach();
    expect(response.status).toBe(200);
    const copy = (await response.json()) as { id: string };
    const reattached = await db.select().from(schema.labelTable);
    expect(reattached).toHaveLength(2);
    expect(reattached).toContainEqual(label);
    expect(reattached).toContainEqual(
      expect.objectContaining({
        id: copy.id,
        taskId: task.id,
        workspaceLabelId: label.id,
      }),
    );
    expect(
      (await request(`/label/${copy.id}/task`, { method: "DELETE" })).status,
    ).toBe(200);
    expect(await db.select().from(schema.labelTable)).toEqual([label]);
    expect(unassigned).toHaveLength(2);
    expect(unassigned[1]).toMatchObject({
      taskId: task.id,
      label: { id: copy.id, name: label.name },
      type: "label_unassigned",
    });
  });

  async function labeledTasks() {
    const { user, workspace } = await createWorkspaceMember();
    const workspaceId = workspace.id;
    const { project, columns } = await createProjectFixture({ workspaceId });
    const tasks = await db
      .insert(schema.taskTable)
      .values(
        [1, 2].map((number) => ({
          projectId: project.id,
          userId: user.id,
          title: `Task ${number}`,
          status: "to-do",
          columnId: columns.todo.id,
          number,
        })),
      )
      .returning();
    const bug = { workspaceId, name: "Bug", color: "#ef4444" };
    const feature = { workspaceId, name: "Feature", color: "#3b82f6" };
    const [first] = tasks;
    assert(first && tasks.length === 2);
    const labels = await db
      .insert(schema.labelTable)
      .values([bug, feature])
      .returning();
    const bugLabel = labels.find((label) => label.name === bug.name);
    const featureLabel = labels.find((label) => label.name === feature.name);
    assert(bugLabel && featureLabel);
    const copies = await db
      .insert(schema.labelTable)
      .values([
        { ...feature, workspaceLabelId: featureLabel.id, taskId: first.id },
        ...tasks.map((task) => ({
          ...bug,
          workspaceLabelId: bugLabel.id,
          taskId: task.id,
        })),
      ])
      .returning();

    mockAuthenticatedSession(user);
    const featureCopy = copies.find(
      (label) => label.workspaceLabelId === featureLabel.id,
    );
    assert(featureCopy);
    return { user, tasks, bugLabel, featureLabel, featureCopy };
  }

  it("deletes a workspace label and its task copies without touching other labels", async () => {
    const { bugLabel, featureLabel, featureCopy } = await labeledTasks();
    const response = await projectAccessApi()(`/label/${bugLabel.id}`, {
      method: "DELETE",
    });
    expect(response.status).toBe(200);
    const remaining = await db.select().from(schema.labelTable);
    expect(remaining).toHaveLength(2);
    expect(remaining).toEqual(
      expect.arrayContaining([featureLabel, featureCopy]),
    );
  });

  it("bulk removeLabel removes only matching copies and emits an event per task", async () => {
    const { user, tasks, bugLabel, featureLabel, featureCopy } =
      await labeledTasks();
    const response = await projectAccessApi()("/task/bulk", {
      method: "PATCH",
      body: {
        taskIds: tasks.map((task) => task.id),
        operation: "removeLabel",
        value: bugLabel.id,
      },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      success: true,
      updatedCount: 2,
    });
    const remaining = await db.select().from(schema.labelTable);
    expect(remaining).toHaveLength(3);
    expect(remaining).toEqual(
      expect.arrayContaining([bugLabel, featureLabel, featureCopy]),
    );
    expect(unassigned).toHaveLength(2);
    for (const task of tasks) {
      expect(unassigned).toContainEqual(
        expect.objectContaining({
          taskId: task.id,
          userId: user.id,
          label: expect.objectContaining({ name: bugLabel.name }),
        }),
      );
    }
  });
});
