import type {
  PluginEvent,
  PluginStorage,
  StorageEntry,
} from "@kaneo/plugin-sdk/server";
import { describe, expect, it, vi } from "vite-plus/test";
import type { Kaneo } from "./context.js";
import { registerEvents } from "./events.js";
import { progressKey } from "./progress-key.js";

type MemoryStorage = PluginStorage & { data: Map<string, unknown> };

function memoryStorage(): MemoryStorage {
  const data = new Map<string, unknown>();
  return {
    data,
    async get<T>(key: string) {
      return data.get(key) as T | undefined;
    },
    async set(key, value) {
      data.set(key, value);
    },
    async delete(key) {
      data.delete(key);
    },
    async list<T>({ prefix = "", limit = 100 } = {}) {
      return [...data.keys()]
        .filter((key) => key.startsWith(prefix))
        .sort()
        .slice(0, limit)
        .map((key): StorageEntry<T> => ({
          key,
          value: data.get(key) as T,
          updatedAt: "2026-10-11T00:00:00.000Z",
        }));
    },
  };
}

function setup() {
  const storages = new Map<string, MemoryStorage>();
  const storage = (workspaceId: string) => {
    const existing = storages.get(workspaceId);
    if (existing) return existing;
    const created = memoryStorage();
    storages.set(workspaceId, created);
    return created;
  };
  const handlers = new Map<string, (event: PluginEvent) => Promise<void>>();
  registerEvents({
    options: { autoComplete: true },
    settings: async () => ({ doneStatus: "done" }),
    storage,
    on: (name: string, handler: (event: PluginEvent) => Promise<void>) => {
      handlers.set(name, handler);
    },
  } as unknown as Kaneo);
  const moveProject = (projectId: string, from: string, to: string) =>
    handlers.get("project.moved")!({
      type: "project.moved",
      workspaceId: to,
      projectId,
      actorId: "user-1",
      fromWorkspaceId: from,
      toWorkspaceId: to,
    });
  const moveTask = (
    taskId: string,
    workspaceId: string,
    from: string,
    to: string,
  ) =>
    handlers.get("task.moved")!({
      type: "task.moved",
      workspaceId,
      projectId: to,
      taskId,
      actorId: "user-1",
      fromProjectId: from,
      toProjectId: to,
    } as PluginEvent);
  return { storage, moveProject, moveTask };
}

describe("project.moved", () => {
  it("moves every page of the project without overwriting newer progress", async () => {
    const { storage, moveProject } = setup();
    const source = storage("workspace-a");
    const destination = storage("workspace-b");
    for (let task = 0; task < 1001; task++) {
      await source.set(progressKey("project-1", `task-${task}`), task % 101);
    }
    const expected = new Map(source.data);
    const newer = progressKey("project-1", "task-1");
    await destination.set(newer, 75);
    expected.set(newer, 75);
    const unrelated = progressKey("project-2", "task-3");
    await source.set(unrelated, 10);

    await moveProject("project-1", "workspace-a", "workspace-b");

    expect(destination.data).toEqual(expected);
    expect(source.data).toEqual(new Map([[unrelated, 10]]));
  });

  it("lets a queued retry recover progress after a failed destination write", async () => {
    const { storage, moveProject } = setup();
    const key = progressKey("project-1", "task-1");
    await storage("workspace-a").set(key, 40);
    vi.spyOn(storage("workspace-b"), "set").mockRejectedValueOnce(
      new Error("write failed"),
    );

    const failed = moveProject("project-1", "workspace-a", "workspace-b");
    const retry = moveProject("project-1", "workspace-a", "workspace-b");

    await expect(failed).rejects.toThrow("write failed");
    await retry;
    expect(await storage("workspace-b").get(key)).toBe(40);
    expect(storage("workspace-a").data.size).toBe(0);
  });

  it("moves a task's progress when the task moves while its project is still moving", async () => {
    const { storage, moveProject, moveTask } = setup();
    await storage("workspace-a").set(progressKey("project-1", "task-1"), 40);

    await Promise.all([
      moveProject("project-1", "workspace-a", "workspace-b"),
      moveTask("task-1", "workspace-b", "project-1", "project-2"),
    ]);

    expect(Object.fromEntries(storage("workspace-b").data)).toEqual({
      [progressKey("project-2", "task-1")]: 40,
    });
    expect(storage("workspace-a").data.size).toBe(0);
  });
});
