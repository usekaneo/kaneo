import { asc, eq, sql } from "drizzle-orm";
import {
  afterEach,
  assert,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { insertFixture } from "./helpers/fixtures";
import * as events from "../../apps/api/src/events";
import {
  initializeWebSocketAdapter,
  shutdownWebSocketAdapter,
} from "../../apps/api/src/ws";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import { createRestrictedWorkspace } from "./helpers/project-access/create-restricted-workspace";
import { projectAccessApi } from "./helpers/project-access/project-access-api";
import { restrictToProjects } from "./helpers/project-access/restrict-to-projects";

beforeEach(async () => {
  await resetTestDatabase();
  await initializeWebSocketAdapter();
});
afterEach(shutdownWebSocketAdapter);

async function fixture(
  definition: Partial<
    typeof schema.customFieldDefinitionTable.$inferInsert
  > = {},
) {
  const context = await createRestrictedWorkspace();
  const field = await insertFixture(schema.customFieldDefinitionTable, {
    projectId: context.alpha.id,
    name: "Platform",
    type: "text",
    position: 0,
    ...definition,
  });
  mockAuthenticatedSession(context.restricted);
  const request = projectAccessApi();
  const publish = vi.spyOn(events, "publishEvent");
  return {
    ...context,
    field,
    request,
    publish,
    save: (value: string, taskId = context.alphaTask.id) =>
      request("/custom-field/value", {
        method: "PUT",
        body: { taskId, fieldId: field.id, value },
      }),
  };
}

describe("custom field activity", () => {
  it("publishes only IDs once both changes are committed", async () => {
    const { alpha, alphaTask, restricted, save, publish } = await fixture();
    const observed: unknown[] = [];
    publish.mockImplementationOnce(async () => {
      // Read through the pool, outside the writer's transaction.
      const rows = await db
        .select({
          saved: schema.customFieldValueTable.value,
          change: schema.activityTable.eventData,
        })
        .from(schema.customFieldValueTable)
        .innerJoin(
          schema.activityTable,
          eq(schema.customFieldValueTable.taskId, schema.activityTable.taskId),
        );
      observed.push(...rows);
    });
    expect((await save("Web")).status).toBe(200);
    expect(publish).toHaveBeenCalledExactlyOnceWith(
      "task.custom_field_changed",
      {
        projectId: alpha.id,
        taskId: alphaTask.id,
        userId: restricted.id,
      },
    );
    expect(observed).toMatchObject([
      { saved: "Web", change: { oldValue: null, newValue: "Web" } },
    ]);
  });

  it("records the actor and values for a set, change and clear in both feeds", async () => {
    const {
      owner,
      restricted,
      workspace,
      alphaTask,
      field,
      request,
      save,
      publish,
    } = await fixture();
    expect((await save("  Web ")).status).toBe(200);
    mockAuthenticatedSession(owner);
    expect((await save("iOS")).status).toBe(200);
    expect((await save(" iOS ")).status).toBe(200);
    expect((await save("  ")).status).toBe(200);
    expect((await save("")).status).toBe(200);
    expect(publish).toHaveBeenCalledTimes(3);

    await db
      .update(schema.customFieldDefinitionTable)
      .set({ name: "Renamed" })
      .where(eq(schema.customFieldDefinitionTable.id, field.id));
    for (const path of [
      `/activity/${alphaTask.id}`,
      `/activity/workspace/${workspace.id}`,
    ]) {
      const response = await request(path);
      expect(response.status).toBe(200);
      const history = await response.json();
      expect(history).toHaveLength(3);
      for (const [index, [userId, oldValue, newValue]] of [
        [owner.id, "iOS", null],
        [owner.id, "Web", "iOS"],
        [restricted.id, null, "Web"],
      ].entries()) {
        expect(history[index]).toMatchObject({
          type: "custom_field_changed",
          taskId: alphaTask.id,
          userId,
        });
        expect(history[index].eventData).toEqual({
          projectId: field.projectId,
          fieldId: field.id,
          fieldName: "Platform",
          fieldType: "text",
          oldValue,
          newValue,
        });
      }
    }
  });

  it("treats blank and empty multiselect values as unset while preserving valid raw choices", async () => {
    const { save, publish } = await fixture({
      type: "multiselect",
      options: ["Web", "iOS", "Old"],
      hiddenOptions: ["Old"],
    });
    for (const empty of ["", "  ", "[ ]", "[]"])
      expect((await save(empty)).status).toBe(200);
    expect((await save('["Old"]')).status).toBe(400);
    expect((await save("invalid")).status).toBe(400);
    expect(publish).not.toHaveBeenCalled();
    const choices = '["Web", "iOS"]';
    for (const value of [choices, choices, "[]", ""])
      expect((await save(value)).status).toBe(200);
    const history = await db
      .select()
      .from(schema.activityTable)
      .orderBy(asc(schema.activityTable.createdAt));
    expect(history).toMatchObject([
      {
        eventData: {
          fieldType: "multiselect",
          oldValue: null,
          newValue: choices,
        },
      },
      {
        eventData: {
          fieldType: "multiselect",
          oldValue: choices,
          newValue: null,
        },
      },
    ]);
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it("rechecks a hidden pick when a concurrent edit removes it", async () => {
    const { alphaTask, field, save, publish } = await fixture({
      type: "multiselect",
      options: ["Web", "Old"],
      hiddenOptions: ["Old"],
      required: true,
    });
    await db
      .insert(schema.customFieldValueTable)
      .values({ taskId: alphaTask.id, fieldId: field.id, value: '["Old"]' });
    expect((await save('["Old"]')).status).toBe(200);
    expect((await save("[]")).status).toBe(400);
    expect((await save('["Old","Web"]')).status).toBe(200);
    // Queue the removal and then the stale save behind the same task lock.
    const pending: Promise<Response>[] = [];
    try {
      await db.transaction(async (tx) => {
        await tx
          .select({ id: schema.taskTable.id })
          .from(schema.taskTable)
          .where(eq(schema.taskTable.id, alphaTask.id))
          .for("update");
        for (const value of ['["Web"]', '["Old"]']) {
          pending.push(Promise.resolve(save(value)));
          await vi.waitFor(
            async () => {
              const result = await db.execute(sql`
                SELECT count(*)::int AS waiting FROM pg_stat_activity
                WHERE datname = current_database() AND wait_event_type = 'Lock'
              `);
              expect(result.rows).toEqual([{ waiting: pending.length }]);
            },
            { timeout: 5000, interval: 20 },
          );
        }
      });
      expect((await Promise.all(pending)).map((res) => res.status)).toEqual([
        200, 400,
      ]);
    } finally {
      await Promise.allSettled(pending);
    }
    expect(publish).toHaveBeenCalledTimes(2);
    expect(
      await db
        .select()
        .from(schema.activityTable)
        .orderBy(asc(schema.activityTable.createdAt)),
    ).toMatchObject([
      { eventData: { oldValue: '["Old"]', newValue: '["Old","Web"]' } },
      { eventData: { oldValue: '["Old","Web"]', newValue: '["Web"]' } },
    ]);
  });

  it.each([
    ["boolean", "false"],
    ["number", "0"],
    ["text", "[]"],
  ])("keeps nonempty %s values in history", async (type, value) => {
    const { save } = await fixture({ type });
    expect((await save(value)).status).toBe(200);
    expect(await db.select().from(schema.activityTable)).toMatchObject([
      { eventData: { oldValue: null, newValue: value } },
    ]);
  });

  it("serializes concurrent first saves and records each distinct change once", async () => {
    const { save, publish } = await fixture();
    const same = await Promise.all([save("first"), save("first")]);
    expect(same.map((res) => res.status)).toEqual([200, 200]);
    const different = await Promise.all([save("A"), save("B")]);
    expect(different.map((res) => res.status)).toEqual([200, 200]);
    const saved = await db.select().from(schema.customFieldValueTable);
    const last = saved[0]?.value;
    assert(saved.length === 1 && (last === "A" || last === "B"));
    const other = last === "B" ? "A" : "B";
    expect(
      await db
        .select()
        .from(schema.activityTable)
        .orderBy(asc(schema.activityTable.createdAt)),
    ).toMatchObject([
      { eventData: { oldValue: null, newValue: "first" } },
      { eventData: { oldValue: "first", newValue: other } },
      { eventData: { oldValue: other, newValue: last } },
    ]);
    expect(publish).toHaveBeenCalledTimes(3);
  });

  it("rolls back the value and skips the event if activity persistence fails", async () => {
    const { save, publish } = await fixture();
    await db.execute(sql`ALTER TABLE activity ADD CONSTRAINT reject_custom_field_activity
      CHECK (type <> 'custom_field_changed') NOT VALID`);
    try {
      expect((await save("Must roll back")).status).toBe(500);
      expect(await db.select().from(schema.customFieldValueTable)).toHaveLength(
        0,
      );
      expect(await db.select().from(schema.activityTable)).toHaveLength(0);
      expect(publish).not.toHaveBeenCalled();
    } finally {
      await db.execute(
        sql`ALTER TABLE activity DROP CONSTRAINT reject_custom_field_activity`,
      );
    }
  });

  it("rejects inaccessible and mismatched projects before recording anything", async () => {
    const { owner, betaTask, save, publish } = await fixture();
    expect((await save("forbidden", betaTask.id)).status).toBe(403);
    mockAuthenticatedSession(owner);
    expect((await save("mismatched", betaTask.id)).status).toBe(404);
    expect(await db.select().from(schema.customFieldValueTable)).toHaveLength(
      0,
    );
    expect(await db.select().from(schema.activityTable)).toHaveLength(0);
    expect(publish).not.toHaveBeenCalled();
  });

  it("keeps field history and values out of the destination project after a move", async () => {
    const {
      owner,
      restricted,
      workspace,
      alpha,
      alphaTask,
      beta,
      field,
      request,
      save,
    } = await fixture();
    expect((await save("confidential")).status).toBe(200);
    mockAuthenticatedSession(owner);
    const moved = await request(`/task/move/${alphaTask.id}`, {
      method: "PUT",
      body: { destinationProjectId: beta.id },
    });
    expect(moved.status).toBe(200);
    const filters = await request(
      `/custom-field/project/${alpha.id}/filter-values`,
    );
    expect(await filters.json()).toMatchObject([
      { fieldId: field.id, values: [] },
    ]);
    await restrictToProjects(workspace.id, restricted.id, [beta.id]);
    mockAuthenticatedSession(restricted);
    expect((await save("invalid")).status).toBe(404);
    for (const path of [
      `/activity/${alphaTask.id}`,
      `/activity/workspace/${workspace.id}`,
      `/custom-field/task/${alphaTask.id}`,
      `/custom-field/project/${beta.id}/values`,
    ]) {
      const response = await request(path);
      expect(response.status, path).toBe(200);
      const body = await response.text();
      expect(body, path).not.toContain(field.id);
      expect(body, path).not.toContain("custom_field_changed");
      expect(body, path).not.toContain("confidential");
    }
    const search = await request(
      `/search?workspaceId=${workspace.id}&type=activities&q=confidential`,
    );
    expect(await search.json()).toMatchObject({ results: [] });
    await db
      .delete(schema.customFieldDefinitionTable)
      .where(eq(schema.customFieldDefinitionTable.id, field.id));
    const afterDeletion = await request(`/activity/${alphaTask.id}`);
    expect(await afterDeletion.text()).not.toContain("confidential");
    // History stays scoped even if the move event is no longer available.
    await db
      .delete(schema.activityTable)
      .where(eq(schema.activityTable.type, "moved"));
    const afterPruning = await request(`/activity/${alphaTask.id}`);
    expect(await afterPruning.text()).not.toContain("confidential");
  });

  it("retains the snapshot after deletion when the task stays in its project", async () => {
    const { alphaTask, field, request, save } = await fixture();
    expect((await save("Web")).status).toBe(200);
    await db
      .delete(schema.customFieldDefinitionTable)
      .where(eq(schema.customFieldDefinitionTable.id, field.id));
    const history = await request(`/activity/${alphaTask.id}`);
    expect(await history.json()).toMatchObject([
      {
        eventData: {
          fieldId: field.id,
          fieldName: "Platform",
          newValue: "Web",
        },
      },
    ]);
  });
});
