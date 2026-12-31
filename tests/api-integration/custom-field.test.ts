import { eq } from "drizzle-orm";
import { assert, beforeEach, describe, expect, it } from "vite-plus/test";

import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

describe("custom fields API", () => {
  beforeEach(resetTestDatabase);

  async function createFixture() {
    const { user, workspace } = await createWorkspaceMember({ role: "admin" });
    const { project, columns } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    mockAuthenticatedSession(user);
    const { app } = createApp();
    const headers = { "Content-Type": "application/json" };
    const createField = (fields: object) =>
      app.request("/api/custom-field", {
        method: "POST",
        headers,
        body: JSON.stringify({
          projectId: project.id,
          name: "Field",
          ...fields,
        }),
      });
    const createTask = (customFields?: { fieldId: string; value: string }[]) =>
      app.request(`/api/task/${project.id}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: "Test",
          description: "",
          status: columns.todo.slug,
          priority: "no-priority",
          customFields,
        }),
      });
    const edit = (taskId: string, fieldId: string, value: string) =>
      app.request("/api/custom-field/value", {
        method: "PUT",
        headers,
        body: JSON.stringify({ taskId, fieldId, value }),
      });
    const values = async (taskId: string) => {
      const response = await app.request(`/api/custom-field/task/${taskId}`);
      expect(response.status).toBe(200);
      return response.json();
    };
    return { app, project, createField, createTask, edit, values };
  }

  it.each([
    { type: "number", defaultValue: "not-a-number" },
    { type: "dropdown" },
    { type: "text", required: true },
    { type: "multiselect", options: ["only-one"] },
  ])("rejects an invalid $type definition before saving it", async (fields) => {
    const { createField } = await createFixture();
    expect((await createField(fields)).status).toBe(400);
    expect(await db.query.customFieldDefinitionTable.findMany()).toEqual([]);
  });

  it.each([
    ["boolean", "false", "yes"],
    ["date", "2024-02-29", "2026-02-29"],
    ["number", "1.25", "1e9999"],
  ])(
    "rejects an invalid %s edit and preserves the previous value",
    async (type, valid, invalid) => {
      const { project, edit, values } = await createFixture();
      const task = await insertFixture(schema.taskTable, {
        projectId: project.id,
        title: "Test",
        status: "planned",
      });
      const field = await insertFixture(schema.customFieldDefinitionTable, {
        projectId: project.id,
        name: "Field",
        type,
        position: 1,
      });
      assert(task && field);
      const saved = await edit(task.id, field.id, valid);
      expect(saved.status).toBe(200);
      const expected = { taskId: task.id, fieldId: field.id, value: valid };
      expect(await saved.json()).toMatchObject(expected);
      expect((await edit(task.id, field.id, invalid)).status).toBe(400);
      expect(await values(task.id)).toMatchObject([
        { ...expected, fieldName: field.name, fieldType: type },
      ]);
      expect((await edit(task.id, field.id, "")).status).toBe(200);
    },
  );

  it("lists normalized choices and applies required defaults on task creation", async () => {
    const { app, project, createField, createTask, values } =
      await createFixture();
    const dropdown = await createField({
      name: "Size",
      type: "dropdown",
      required: true,
      defaultValue: " Medium ",
      options: [" Small ", "Medium ", "Small", "  "],
    });
    expect(dropdown.status).toBe(200);
    const field = await dropdown.json();
    expect(field).toMatchObject({
      projectId: project.id,
      name: "Size",
      type: "dropdown",
      required: true,
      position: 1,
      defaultValue: "Medium",
      options: ["Small", "Medium"],
    });
    const listed = await app.request(`/api/custom-field/project/${project.id}`);
    expect(listed.status).toBe(200);
    expect(await listed.json()).toMatchObject([
      { id: field.id, options: ["Small", "Medium"] },
    ]);
    const toggle = await createField({
      type: "boolean",
      required: true,
      defaultValue: " true ",
    });
    expect(await toggle.json()).toMatchObject({ defaultValue: "true" });
    const task = await createTask();
    expect(task.status).toBe(200);
    const saved = await values((await task.json()).id);
    expect(saved).toContainEqual(
      expect.objectContaining({ fieldId: field.id, value: "Medium" }),
    );
    expect(saved).toContainEqual(
      expect.objectContaining({ fieldType: "boolean", value: "true" }),
    );
  });

  it("reads legacy JSON choices consistently when listing, creating and editing", async () => {
    const { app, project, createTask, edit, values } = await createFixture();
    const field = await insertFixture(schema.customFieldDefinitionTable, {
      projectId: project.id,
      name: "Size",
      type: "dropdown",
      position: 1,
      options: JSON.stringify(["Small", "Large"]),
    });
    assert(field);
    const listed = await app.request(`/api/custom-field/project/${project.id}`);
    expect(await listed.json()).toMatchObject([
      { id: field.id, options: ["Small", "Large"] },
    ]);
    const create = (value: string) =>
      createTask([{ fieldId: field.id, value }]);
    const added = await create("Small");
    expect(added.status).toBe(200);
    const task = (await added.json()) as { id: string };
    const change = (value: string) => edit(task.id, field.id, value);
    expect((await change("Large")).status).toBe(200);
    await db
      .update(schema.customFieldDefinitionTable)
      .set({ options: { old: "format" } })
      .where(eq(schema.customFieldDefinitionTable.id, field.id));
    expect((await create("unknown")).status).toBe(400);
    expect((await change("unknown")).status).toBe(400);
    expect(await values(task.id)).toMatchObject([{ value: "Large" }]);
  });

  it("rejects a field from another workspace without saving a value", async () => {
    const first = await createFixture();
    const field = await first.createField({ type: "text" });
    expect(field.status).toBe(200);
    const { createTask, edit } = await createFixture();
    const task = await createTask();
    expect(task.status).toBe(200);
    const response = await edit(
      (await task.json()).id,
      (await field.json()).id,
      "private",
    );
    expect(response.status).toBe(404);
    expect(await db.query.customFieldValueTable.findMany()).toEqual([]);
  });

  const tags = {
    type: "multiselect",
    options: ["frontend", "backend", "infra"],
  };

  it("rejects invalid multiselect defaults before persisting the field", async () => {
    const { createField } = await createFixture();
    for (const defaultValue of ["not-json", '["unknown"]']) {
      const response = await createField({ ...tags, defaultValue });
      expect(response.status, defaultValue).toBe(400);
    }
    const empty = await createField({
      ...tags,
      required: true,
      defaultValue: "[]",
    });
    expect(empty.status).toBe(400);
    expect(await db.query.customFieldDefinitionTable.findMany()).toEqual([]);
  });

  it("checks optional multiselect values but accepts an empty selection", async () => {
    const { createField, createTask } = await createFixture();
    const response = await createField({ ...tags, defaultValue: "[]" });
    expect(response.status).toBe(200);
    const { id: fieldId } = await response.json();
    for (const value of ["not-json", '"frontend"', '["unknown"]', "[1]"]) {
      expect((await createTask([{ fieldId, value }])).status, value).toBe(400);
    }
    expect(await db.query.taskTable.findMany()).toEqual([]);
    expect((await createTask([{ fieldId, value: "[]" }])).status).toBe(200);
  });

  it("backfills existing tasks with an optional multiselect default", async () => {
    const { createField, createTask, values } = await createFixture();
    const task = await createTask();
    expect(task.status).toBe(200);
    const taskId = (await task.json()).id;
    const value = '["frontend","backend"]';
    const field = await createField({ ...tags, defaultValue: value });
    expect(field.status).toBe(200);
    expect(await values(taskId)).toMatchObject([
      {
        taskId,
        fieldId: (await field.json()).id,
        value,
        fieldType: "multiselect",
      },
    ]);
  });

  it("uses a required multiselect default only when the value is omitted", async () => {
    const { createField, createTask, values } = await createFixture();
    const defaultValue = '["frontend"]';
    const field = await createField({ ...tags, required: true, defaultValue });
    expect(field.status).toBe(200);
    const fieldId = (await field.json()).id;
    const task = await createTask();
    expect(task.status).toBe(200);
    expect(await values((await task.json()).id)).toMatchObject([
      { fieldId, value: defaultValue },
    ]);
    const empty = await createTask([{ fieldId, value: "[]" }]);
    expect(empty.status).toBe(400);
    expect(await empty.text()).toContain("required");
  });

  it("persists an explicit multiselect, validates edits and allows clearing", async () => {
    const { createField, createTask, edit, values } = await createFixture();
    const field = await createField(tags);
    expect(field.status).toBe(200);
    const fieldId = (await field.json()).id;
    const value = '["infra"]';
    const task = await createTask([{ fieldId, value }]);
    expect(task.status).toBe(200);
    const taskId = (await task.json()).id;
    expect(await values(taskId)).toMatchObject([
      { taskId, fieldId, value, fieldType: "multiselect" },
    ]);

    const update = (next: string) => edit(taskId, fieldId, next);
    const changed = '["frontend","backend"]';
    expect((await update(changed)).status).toBe(200);
    expect((await update("not-json")).status).toBe(400);
    expect((await update('["frontend","unknown"]')).status).toBe(400);
    expect(await values(taskId)).toMatchObject([{ fieldId, value: changed }]);
    expect((await update("")).status).toBe(200);
    expect(await values(taskId)).toMatchObject([{ fieldId, value: "" }]);
  });
});
