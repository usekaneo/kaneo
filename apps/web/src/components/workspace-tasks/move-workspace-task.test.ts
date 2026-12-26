import { expect, it } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { moveWorkspaceTask } from "./move-workspace-task";

const board = {
  columns: [
    { id: "to-do", slug: "to-do", tasks: [{ id: "a", status: "to-do" }] },
    { id: "done", slug: "done", tasks: [] },
  ],
} as unknown as ProjectWithTasks;

it("returns the same board for unknown targets or no-op drops", () => {
  expect(moveWorkspaceTask(board, "a", "nope")).toBe(board);
  expect(moveWorkspaceTask(board, "zzz", "done")).toBe(board);
  expect(moveWorkspaceTask(board, "a", "to-do")).toBe(board);
});
