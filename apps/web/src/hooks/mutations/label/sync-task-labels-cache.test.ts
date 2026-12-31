import { QueryClient, QueryObserver } from "@tanstack/react-query";
import type { ProjectWithTasks } from "@/types/project";
import { describe, expect, it } from "vite-plus/test";
import {
  addLabelToTaskInTasksCache,
  removeLabelFromTaskInTasksCache,
} from "./sync-task-labels-cache";

it.each(["attach", "detach"])(
  "preserves a local label %s after an older board fetch completes",
  async (action) => {
    const client = new QueryClient();
    const label = { id: "label", name: "bug", color: "red" };
    const board = {
      id: "project",
      columns: [{ id: "todo", tasks: [{ id: "task", labels: [] }] }],
      plannedTasks: [{ id: "planned", labels: [label] }],
      archivedTasks: [{ id: "other", labels: [label] }],
    };
    client.setQueryData(["tasks", "project"], board);
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetch = client.fetchQuery({
      queryKey: ["tasks", "project"],
      queryFn: async () => {
        await wait;
        return board;
      },
      staleTime: 0,
    });
    if (action === "attach") addLabelToTaskInTasksCache(client, "task", label);
    else removeLabelFromTaskInTasksCache(client, "planned", label.id);
    release();
    await fetch;
    expect(client.getQueryData(["tasks", "project"])).toMatchObject({
      columns: [{ tasks: [{ labels: action === "attach" ? [label] : [] }] }],
      plannedTasks: [{ labels: action === "detach" ? [] : [label] }],
      archivedTasks: [{ labels: [label] }],
    });
    client.clear();
  },
);

describe("workspace boards on screen", () => {
  const label = { id: "bug", name: "Bug", color: "red" };

  function show(query: Record<string, string>) {
    const client = new QueryClient();
    const queryKey = ["workspace-board", "w", query];
    client.setQueryData(queryKey, {
      columns: [{ id: "todo", tasks: [{ id: "task", labels: [label] }] }],
      plannedTasks: [],
      archivedTasks: [],
    });
    new QueryObserver(client, { queryKey, enabled: false }).subscribe(
      () => undefined,
    );
    return { client, queryKey };
  }

  it("patches the card when no label filter is active", () => {
    const { client, queryKey } = show({ includeCompleted: "false" });
    removeLabelFromTaskInTasksCache(client, "task", label.id);
    expect(
      client.getQueryData<ProjectWithTasks>(queryKey)?.columns[0].tasks[0]
        .labels,
    ).toEqual([]);
    expect(client.getQueryState(queryKey)?.isInvalidated).toBe(false);
  });

  it("reloads a filtered board when an unseen task gains the label", () => {
    const { client, queryKey } = show({ labelIds: "bug" });
    addLabelToTaskInTasksCache(client, "other", label);
    expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true);
  });
});
