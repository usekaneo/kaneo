import { describe, expect, it } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { moveSwimlaneTask } from "./move-swimlane-task";

const project = {
  id: "p1",
  name: "Project",
  columns: [
    {
      id: "todo",
      name: "To Do",
      slug: "todo",
      isFinal: false,
      tasks: [
        {
          id: "t1",
          title: "Task 1",
          status: "todo",
          position: 0,
          userId: "u1",
          assigneeId: "u1",
          assigneeName: "Alice",
          assigneeImage: null,
        },
      ],
    },
    {
      id: "doing",
      name: "In Progress",
      slug: "doing",
      isFinal: false,
      tasks: [],
    },
  ],
} as unknown as ProjectWithTasks;

const members = [
  { userId: "u1", user: { name: "Alice", image: null } },
  { userId: "u2", user: { name: "Bob", image: "/bob.png" } },
];

describe("moveSwimlaneTask", () => {
  it("moves a task across status columns and reassigns it across swimlanes", () => {
    const result = moveSwimlaneTask({
      project,
      activeId: "t1",
      targetColumnId: "doing",
      targetUserId: "u2",
      members,
    });

    expect(result).not.toBeNull();
    expect(result?.assigneeChanged).toBe(true);
    expect(result?.nextUserId).toBe("u2");
    const moved = result?.project.columns[1].tasks[0];
    expect(moved?.status).toBe("doing");
    expect(moved?.userId).toBe("u2");
    expect(moved?.assigneeName).toBe("Bob");
    expect(result?.tasks).toEqual([{ id: "t1", position: 0, status: "doing" }]);
  });

  it("unassigns a task when dropped into the unassigned swimlane", () => {
    const result = moveSwimlaneTask({
      project,
      activeId: "t1",
      targetColumnId: "todo",
      targetUserId: "",
      members,
    });

    expect(result?.assigneeChanged).toBe(true);
    expect(result?.nextUserId).toBe("");
    const moved = result?.project.columns[0].tasks[0];
    expect(moved?.userId).toBeNull();
    expect(moved?.assigneeName).toBeNull();
  });
});
