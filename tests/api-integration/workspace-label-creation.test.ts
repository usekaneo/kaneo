import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import db, { getDatabasePool, schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import {
  type McpToolRegistrar,
  registerMcpTools,
} from "../../apps/api/src/mcp/tools";
import { importIssueLabels } from "../../apps/api/src/plugins/sync/issue-labels";
import { addUserConnection, removeUserConnection } from "../../apps/api/src/ws";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const { sync, remove } = vi.hoisted(() => ({
  sync: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
}));
vi.mock("../../apps/api/src/plugins/github/utils/sync-label-to-github", () => ({
  syncLabelToGitHub: sync,
  removeLabelFromGitHub: remove,
}));

async function addTask(workspaceId: string) {
  const { project } = await createProjectFixture({ workspaceId });
  return insertFixture(schema.taskTable, {
    projectId: project.id,
    title: "Test task",
  });
}

async function fixture() {
  const { user, workspace } = await createWorkspaceMember({ role: "admin" });
  const workspaceId = workspace.id;
  const task = await addTask(workspaceId);
  mockAuthenticatedSession(user);
  const { app } = createApp();
  function create(taskId?: string, color = "#ef4444") {
    return app.request("/api/label", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, name: "Bug", color, taskId }),
    });
  }
  const labels = () =>
    db.query.labelTable.findMany({
      where: eq(schema.labelTable.workspaceId, workspaceId),
    });
  return { user, workspaceId, task, app, create, labels };
}

describe("workspace labels created with a task", () => {
  beforeEach(async () => {
    await resetTestDatabase();
    vi.clearAllMocks();
  });

  it("makes an MCP task label available in another project and keeps one catalog color across retries", async () => {
    const { task, app, workspaceId, create, labels } = await fixture();
    const other = await addTask(workspaceId);
    const tools = new Map<
      string,
      Parameters<McpToolRegistrar["registerTool"]>[2]
    >();
    registerMcpTools(
      { registerTool: (name, _config, callback) => tools.set(name, callback) },
      "http://api.test",
      "test-token",
    );
    const transport = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) =>
        app.request(new Request(input, init)),
      );
    const result = await tools.get("create_label")!({
      name: "Bug",
      color: "#ef4444",
      workspaceId,
      taskId: task.id,
    }).finally(() => transport.mockRestore());
    expect(result.isError).toBe(false);
    const content = result.content[0];
    if (content?.type !== "text")
      throw new Error("Expected an MCP text result");
    const copy = JSON.parse(content.text);
    expect(copy).toMatchObject({
      taskId: task.id,
      name: "Bug",
      color: "#ef4444",
    });
    expect(copy).not.toHaveProperty("workspaceLabelId");
    const root = (await labels()).find((row) => row.taskId === null);
    if (!root) throw new Error("Missing workspace label");
    expect(root).toMatchObject({ workspaceId, name: "Bug", color: "#ef4444" });
    expect(root.id).not.toBe(copy.id);
    const attach = await app.request(`/api/label/${root.id}/task`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskId: other.id }),
    });
    expect(attach.status).toBe(200);
    expect(await attach.json()).toMatchObject({
      taskId: other.id,
      color: "#ef4444",
    });
    expect(await (await create(task.id, "#00ff00")).json()).toMatchObject({
      id: copy.id,
      color: "#ef4444",
    });
    expect(await labels()).toHaveLength(3);
    expect(sync.mock.calls).toEqual([
      [task.id, "Bug", "#ef4444"],
      [other.id, "Bug", "#ef4444"],
    ]);
    expect(
      (await app.request(`/api/label/${root.id}`, { method: "DELETE" })).status,
    ).toBe(200);
    expect(await labels()).toEqual([]);
  });

  it("resolves simultaneous creates to one workspace color and one copy per task", async () => {
    const { task, workspaceId, create, labels } = await fixture();
    const other = await addTask(workspaceId);
    const responses = await Promise.all([
      create(task.id),
      create(task.id, "#111111"),
      create(other.id, "#222222"),
      create(task.id, "#333333"),
      create(task.id, "#444444"),
      create(task.id, "#555555"),
    ]);
    expect(responses.map((response) => response.status)).toEqual([
      200, 200, 200, 200, 200, 200,
    ]);
    const rows = await labels();
    expect(rows).toHaveLength(3);
    const root = rows.find((row) => !row.taskId);
    for (const response of responses) {
      expect(await response.json()).toMatchObject({ color: root?.color });
    }
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it("never adopts, edits or removes a provider-only label on an unrelated task", async () => {
    const { app, task, workspaceId, create, labels } = await fixture();
    const providerTask = await addTask(workspaceId);
    await importIssueLabels(providerTask.id, workspaceId, [
      { name: "Bug", color: "ff00ff" },
      { name: "Regression", color: "ffaa00" },
    ]);
    const unrelated = await labels();
    expect((await create(task.id)).status).toBe(200);
    const root = (await labels()).find((row) => !row.taskId)!;
    expect(root).toBeDefined();
    const path = `/api/label/${root.id}`;
    const edit = await app.request(path, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Regression", color: "#00ff00" }),
    });
    expect(edit.status).toBe(200);
    expect(await labels()).toEqual(
      expect.arrayContaining([
        ...unrelated,
        expect.objectContaining({
          taskId: task.id,
          name: "Regression",
          color: "#00ff00",
        }),
      ]),
    );
    expect((await app.request(path, { method: "DELETE" })).status).toBe(200);
    const remaining = await labels();
    expect(remaining).toHaveLength(2);
    expect(remaining).toEqual(expect.arrayContaining(unrelated));
    expect(remove.mock.calls).toEqual([[task.id, "Regression"]]);
  });

  it("serializes a concurrent rename with attachment of an existing task copy", async () => {
    const { task, workspaceId, create, labels, app } = await fixture();
    await importIssueLabels(task.id, workspaceId, ["Bug"]);
    const [copy] = await labels();
    if (!copy) throw new Error("Expected an imported task label");
    const root = await (await create()).json();
    const pool = getDatabasePool();
    const gate = await pool.connect();
    const requests: Promise<Response>[] = [];
    async function blockedBy(pid: number) {
      return vi.waitFor(
        async () => {
          const { rows } = await pool.query<{ pid: number }>(
            "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))",
            [pid],
          );
          const [blocked] = rows;
          if (!blocked || rows.length !== 1)
            throw new Error("Expected one blocked request");
          return blocked.pid;
        },
        { timeout: 3000 },
      );
    }

    try {
      await gate.query("BEGIN");
      const { rows } = await gate.query<{ pid: number }>(
        "SELECT pg_backend_pid() AS pid FROM label WHERE id=$1 FOR UPDATE",
        [copy.id],
      );
      const [lock] = rows;
      if (!lock) throw new Error("Expected to lock the task label");
      requests.push(Promise.resolve(create(task.id)));
      const attaching = await blockedBy(lock.pid);
      requests.push(
        Promise.resolve(
          app.request(`/api/label/${root.id}`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: "Renamed", color: "#abcdef" }),
          }),
        ),
      );
      await blockedBy(attaching);
    } finally {
      await gate.query("ROLLBACK");
      gate.release();
      await Promise.allSettled(requests);
    }
    expect((await Promise.all(requests)).map((r) => r.status)).toEqual([
      200, 200,
    ]);
    expect(await labels()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: copy.id,
          name: "Renamed",
          color: "#abcdef",
          workspaceLabelId: root.id,
        }),
        expect.objectContaining({
          id: root.id,
          name: "Renamed",
          color: "#abcdef",
        }),
      ]),
    );
    expect(sync).not.toHaveBeenCalled();
  });

  it("rolls back both sides if a task assignment or workspace rename conflicts", async () => {
    const { task, workspaceId, create, labels, app } = await fixture();
    const other = await createWorkspaceMember();
    const invalid = await insertFixture(schema.labelTable, {
      taskId: task.id,
      workspaceId: other.workspace.id,
      name: "Bug",
      color: "#123456",
    });
    expect((await create(task.id)).status).toBe(409);
    expect(await labels()).toEqual([]);
    expect(sync).not.toHaveBeenCalled();
    await db
      .delete(schema.labelTable)
      .where(eq(schema.labelTable.id, invalid.id));

    await create(task.id);
    await importIssueLabels(task.id, workspaceId, ["Regression"]);
    const before = await labels();
    const root = before.find((row) => row.taskId === null)!;
    const edit = await app.request(`/api/label/${root.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Regression", color: "#00ff00" }),
    });
    expect(edit.status).toBe(409);
    expect(await labels()).toEqual(expect.arrayContaining(before));
    expect(sync).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it("adopts only explicitly selected provider copies during a bulk assignment", async () => {
    const { task, workspaceId, create, labels, app } = await fixture();
    const other = await addTask(workspaceId);
    const excluded = await addTask(workspaceId);
    for (const id of [other.id, excluded.id]) {
      await importIssueLabels(id, workspaceId, ["Bug"]);
    }
    const before = await labels();
    const copy = before.find((row) => row.taskId === other.id)!;
    const unrelated = before.find((row) => row.taskId === excluded.id)!;
    const root = await (await create()).json();
    async function bulk(operation: "addLabel" | "removeLabel") {
      const response = await app.request("/api/task/bulk", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          taskIds: [task.id, other.id],
          operation,
          value: root.id,
        }),
      });
      expect(response.status).toBe(200);
      return response.json();
    }
    expect(await bulk("addLabel")).toMatchObject({ updatedCount: 2 });
    expect(
      (await labels()).find((row) => row.taskId === other.id),
    ).toMatchObject({
      id: copy.id,
      workspaceLabelId: root.id,
      color: root.color,
    });
    expect(await bulk("addLabel")).toMatchObject({ updatedCount: 0 });
    expect(await bulk("removeLabel")).toMatchObject({ updatedCount: 2 });
    expect((await labels()).filter((row) => row.taskId)).toEqual([unrelated]);
    expect(remove.mock.calls).toHaveLength(2);
    expect(remove.mock.calls).toEqual(
      expect.arrayContaining([
        [task.id, "Bug"],
        [other.id, "Bug"],
      ]),
    );
  });

  it("blocks reassigning a task copy while its catalog entry is being deleted", async () => {
    const { task, workspaceId, create, labels, app } = await fixture();
    const other = await addTask(workspaceId);
    const copy = await (await create(task.id)).json();
    const root = (await labels()).find((row) => !row.taskId)!;
    await db
      .update(schema.labelTable)
      .set({ deletionStartedAt: new Date() })
      .where(eq(schema.labelTable.id, root.id));
    const response = await app.request(`/api/label/${copy.id}/task`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskId: other.id }),
    });
    expect(response.status).toBe(409);
    expect((await labels()).find((row) => row.id === copy.id)?.taskId).toBe(
      task.id,
    );
    expect(sync).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it.each(["catalog", "task"])(
    "removes a label from all and only selected tasks using a %s representative",
    async (source) => {
      const { task, workspaceId, labels, app, create } = await fixture();
      const other = await addTask(workspaceId);
      const excluded = await addTask(workspaceId);
      for (const id of [task.id, other.id, excluded.id])
        await importIssueLabels(id, workspaceId, ["Bug", "Other"]);
      const selected =
        source === "catalog"
          ? await (await create()).json()
          : (await labels()).find(
              (row) => row.taskId === excluded.id && row.name === "Bug",
            )!;
      const untouched = (await labels()).filter(
        (row) =>
          (row.taskId !== task.id && row.taskId !== other.id) ||
          row.name !== "Bug",
      );
      const response = await app.request("/api/task/bulk", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          taskIds: [task.id, other.id],
          operation: "removeLabel",
          value: selected.id,
        }),
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ updatedCount: 2 });
      expect(await labels()).toHaveLength(untouched.length);
      expect(await labels()).toEqual(expect.arrayContaining(untouched));
      expect(remove.mock.calls).toHaveLength(2);
      expect(remove.mock.calls).toEqual(
        expect.arrayContaining([
          [task.id, "Bug"],
          [other.id, "Bug"],
        ]),
      );
    },
  );

  it("sends a catalog hint without task data to workspace members only, even when the copy already exists", async () => {
    const { app, task, workspaceId, create } = await fixture();
    const { user: limited } = await createWorkspaceMember();
    const { user: outsider } = await createWorkspaceMember();
    const other = await addTask(workspaceId);
    await db.insert(schema.workspaceUserTable).values({
      workspaceId,
      userId: limited.id,
      role: "member",
      joinedAt: new Date(),
    });
    await db
      .insert(schema.workspaceMemberAccessTable)
      .values({ workspaceId, userId: limited.id, projectAccess: "selected" });
    await db
      .insert(schema.workspaceMemberProjectTable)
      .values({ workspaceId, userId: limited.id, projectId: other.projectId });
    await importIssueLabels(task.id, workspaceId, ["Private", "Bug"]);
    const send = vi.fn();
    const foreign = vi.fn();
    const memberConnection = addUserConnection(limited.id, { send } as never);
    const outsiderConnection = addUserConnection(outsider.id, {
      send: foreign,
    } as never);
    try {
      expect((await create(task.id)).status).toBe(200);
      await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
      expect(JSON.parse(send.mock.calls[0]?.[0])).toEqual({
        type: "WORKSPACE_LABELS_UPDATED",
        workspaceId,
      });
      expect((await create(task.id)).status).toBe(200);
      expect((await create()).status).toBe(200);
      expect(sync).not.toHaveBeenCalled();
      mockAuthenticatedSession(limited);
      const list = await app.request(`/api/label/workspace/${workspaceId}`);
      expect(list.status).toBe(200);
      expect(await list.json()).toEqual([
        expect.objectContaining({ name: "Bug", taskId: null }),
      ]);
      expect(send).toHaveBeenCalledTimes(1);
      expect(foreign).not.toHaveBeenCalled();
    } finally {
      removeUserConnection(limited.id, memberConnection);
      removeUserConnection(outsider.id, outsiderConnection);
    }
  });

  it("refreshes workspace-only creation, edits and deletion without sending a task or label payload", async () => {
    const { user, workspaceId, create, app } = await fixture();
    const send = vi.fn();
    const connection = addUserConnection(user.id, { send } as never);
    try {
      const root = await (await create()).json();
      await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
      const path = `/api/label/${root.id}`;
      const update = await app.request(path, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "First priority", color: "#ffff00" }),
      });
      expect(update.status).toBe(200);
      await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
      expect((await app.request(path, { method: "DELETE" })).status).toBe(200);
      await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
      for (const [data] of send.mock.calls)
        expect(JSON.parse(data)).toEqual({
          type: "WORKSPACE_LABELS_UPDATED",
          workspaceId,
        });
      expect(sync).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    } finally {
      removeUserConnection(user.id, connection);
    }
  });

  it("rejects inaccessible and foreign tasks before creating a catalog entry", async () => {
    const { task, user, workspaceId, create, labels } = await fixture();
    await db
      .insert(schema.workspaceMemberAccessTable)
      .values({ workspaceId, userId: user.id, projectAccess: "selected" });
    const other = await createWorkspaceMember();
    const foreignTask = await addTask(other.workspace.id);
    expect((await create(task.id)).status).toBe(403);
    expect((await create(foreignTask.id)).status).toBe(404);
    expect(await labels()).toEqual([]);
    expect(sync).not.toHaveBeenCalled();
  });

  it("requires task access for each attachment path and label:update before adopting an existing copy", async () => {
    const { task, workspaceId, create, labels, app } = await fixture();
    const role = await insertFixture(schema.workspaceRoleTable, {
      workspaceId,
      role: "admin",
      permission: JSON.stringify({ label: ["create", "update"] }),
    });
    expect((await create(task.id)).status).toBe(403);
    expect(await labels()).toEqual([]);
    const root = await insertFixture(schema.labelTable, {
      workspaceId,
      name: "Other",
      color: "red",
    });
    const bulk = await app.request("/api/task/bulk", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        taskIds: [task.id],
        operation: "addLabel",
        value: root.id,
      }),
    });
    expect(bulk.status).toBe(403);
    await db
      .update(schema.workspaceRoleTable)
      .set({
        permission: JSON.stringify({ label: ["create"], task: ["update"] }),
      })
      .where(eq(schema.workspaceRoleTable.id, role.id));
    await importIssueLabels(task.id, workspaceId, ["Bug"]);
    const before = await labels();
    expect((await create(task.id)).status).toBe(403);
    expect(await labels()).toEqual(before);
    expect(sync).not.toHaveBeenCalled();
  });

  it("does not copy a provider label from an inaccessible project via a bulk action", async () => {
    const { task, user, workspaceId, labels, app } = await fixture();
    const other = await addTask(workspaceId);
    await importIssueLabels(other.id, workspaceId, ["Private"]);
    const privateLabel = (await labels()).find(
      (label) => label.taskId === other.id,
    );
    if (!privateLabel) throw new Error("Missing private label");
    await db
      .insert(schema.workspaceMemberAccessTable)
      .values({ workspaceId, userId: user.id, projectAccess: "selected" });
    await db
      .insert(schema.workspaceMemberProjectTable)
      .values({ workspaceId, userId: user.id, projectId: task.projectId });
    const response = await app.request("/api/task/bulk", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        taskIds: [task.id],
        operation: "addLabel",
        value: privateLabel.id,
      }),
    });
    expect(response.status).toBe(403);
    expect(await labels()).toEqual([privateLabel]);
  });
});
