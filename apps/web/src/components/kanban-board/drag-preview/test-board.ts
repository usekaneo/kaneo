import type { ProjectWithTasks } from "@/types/project";

export function testBoard() {
  return {
    id: "project",
    columns: [
      {
        id: "todo",
        name: "To Do",
        slug: "todo",
        tasks: [
          { id: "a", title: "A", status: "todo", position: 0 },
          { id: "b", title: "B", status: "todo", position: 1 },
        ],
      },
      {
        id: "doing",
        name: "Doing",
        slug: "doing",
        tasks: [
          { id: "c", title: "C", status: "doing", position: 0 },
          { id: "d", title: "D", status: "doing", position: 1 },
        ],
      },
      { id: "done", name: "Done", slug: "done", tasks: [] },
    ],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
}

export function columnIds(board: ProjectWithTasks | null) {
  return board?.columns.map((column) =>
    column.tasks.map((task) => task.id).join(","),
  );
}
