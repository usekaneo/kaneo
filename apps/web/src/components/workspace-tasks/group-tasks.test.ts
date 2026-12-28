import { describe, expect, it } from "vite-plus/test";
import { groupTasks } from "./group-tasks";

const task = (
  id: string,
  userId: string | null,
  assigneeName: string | null,
  projectId: string,
) => ({ id, userId, assigneeName, projectId }) as never;

const columns = [
  {
    id: "to-do",
    name: "To Do",
    tasks: [task("1", "b", "Bina", "web"), task("2", null, null, "app")],
  },
  {
    id: "done",
    name: "Done",
    tasks: [task("3", "a", "Arun", "web"), task("4", "b", "Bina", "app")],
  },
] as never;

describe("groupTasks", () => {
  it("orders people by name and puts unassigned last", () => {
    expect(groupTasks(columns, "person").map((group) => group.name)).toEqual([
      "Arun",
      "Bina",
      null,
    ]);
  });

  it("puts the viewer first", () => {
    const groups = groupTasks(columns, "person", { currentUserId: "b" });
    expect(groups[0]?.name).toBe("Bina");
  });

  it("groups by project in the board's status order", () => {
    const projectNames = new Map([
      ["web", "Website"],
      ["app", "App"],
    ]);
    const groups = groupTasks(columns, "project", { projectNames });
    expect(groups.map((group) => [group.name, group.total])).toEqual([
      ["App", 2],
      ["Website", 2],
    ]);
    expect(groups[1]?.statuses.map((status) => status.column.name)).toEqual([
      "To Do",
      "Done",
    ]);
  });
});
