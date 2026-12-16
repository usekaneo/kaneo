import { describe, expect, it } from "vite-plus/test";
import { UNASSIGNED_ASSIGNEE_ID } from "@/lib/task-filters/unassigned-assignee";
import type { ProjectWithTasks } from "@/types/project";
import { groupColumnsByAssignee } from "./group-columns-by-assignee";

const columns = [
  {
    id: "todo",
    name: "To Do",
    slug: "todo",
    icon: null,
    color: null,
    isFinal: false,
    tasks: [
      { id: "t1", title: "Task 1", status: "todo", userId: "u2" },
      { id: "t2", title: "Task 2", status: "todo", userId: null },
    ],
  },
  {
    id: "done",
    name: "Done",
    slug: "done",
    icon: null,
    color: null,
    isFinal: true,
    tasks: [
      {
        id: "t3",
        title: "Task 3",
        status: "done",
        userId: "u_former",
        assigneeName: "Former Member",
      },
    ],
  },
] as unknown as ProjectWithTasks["columns"];

const members = [
  { userId: "u1", user: { name: "Alice", image: null } },
  { userId: "u2", user: { name: "Bob", image: null } },
];

describe("groupColumnsByAssignee", () => {
  it("groups tasks by assignee with the same status columns and places unassigned last", () => {
    const lanes = groupColumnsByAssignee({
      columns,
      members,
      unassignedLabel: "Unassigned",
      unknownLabel: "Unknown",
    });

    expect(lanes.map((l) => l.id)).toEqual([
      "u2",
      "u_former",
      "u1",
      UNASSIGNED_ASSIGNEE_ID,
    ]);
    expect(lanes[0].columns.map((c) => c.id)).toEqual(["todo", "done"]);
    expect(lanes[0].columns[0].tasks.map((t) => t.id)).toEqual(["t1"]);
    expect(lanes[0].columns[1].tasks).toHaveLength(0);
    expect(lanes[3].isUnassigned).toBe(true);
    expect(lanes[3].columns[0].tasks.map((t) => t.id)).toEqual(["t2"]);
  });

  it("hides non-matching swimlanes when an assignee filter is active", () => {
    const lanes = groupColumnsByAssignee({
      columns,
      members,
      unassignedLabel: "Unassigned",
      unknownLabel: "Unknown",
      selectedAssignees: [UNASSIGNED_ASSIGNEE_ID],
    });

    expect(lanes.map((l) => l.id)).toEqual([UNASSIGNED_ASSIGNEE_ID]);
  });
});
