import { expect, it } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { addCreatedTask } from "./add-created-task";

it.each(["todo", "planned", "archived"])(
  "ignores a late create response after a %s task has arrived",
  (status) => {
    const board = {
      id: "p",
      columns: [{ slug: "todo", tasks: [] }],
      plannedTasks: [],
      archivedTasks: [],
    } as unknown as ProjectWithTasks;
    const task = {
      id: "a",
      status,
      title: "Current",
      projectId: "p",
      createdAt: "2026-03-01T10:00:00Z",
    };
    const updated = addCreatedTask(board, task);
    expect(updated).toBeDefined();
    expect(
      addCreatedTask(updated, { ...task, title: "Earlier" }),
    ).toBeUndefined();
  },
);
