import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { groupColumnsByAssignee } from "./group-columns-by-assignee";
import { SwimlaneBoard } from "./swimlane-board";

const m = vi.hoisted(() => ({
  createModalProps: null as null | {
    open: boolean;
    status?: string;
    initialAssigneeId?: string;
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canCreateTasks: () => true,
    canUpdateTasks: () => true,
  }),
}));

vi.mock("@/store/background", () => ({
  useBackgroundStore: () => ({ background: null }),
}));

vi.mock("../column/column-header", () => ({
  ColumnHeader: ({
    column,
  }: {
    column: ProjectWithTasks["columns"][number];
  }) => <div data-testid={`header-${column.id}`}>{column.name}</div>,
}));

vi.mock("../column/dropzone-card", () => ({
  default: ({ task }: { task: { id: string; title: string } }) => (
    <div data-testid={`task-${task.id}`}>{task.title}</div>
  ),
}));

vi.mock("@/components/shared/modals/create-task-modal", () => ({
  default: (props: {
    open: boolean;
    status?: string;
    initialAssigneeId?: string;
  }) => {
    m.createModalProps = props;
    return props.open ? <div data-testid="create-modal" /> : null;
  },
}));

afterEach(() => {
  cleanup();
  m.createModalProps = null;
});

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
        { id: "t1", title: "Alice Task", status: "todo", userId: "u1" },
        { id: "t2", title: "Free Task", status: "todo", userId: null },
      ],
    },
    {
      id: "done",
      name: "Done",
      slug: "done",
      isFinal: true,
      tasks: [],
    },
  ],
} as unknown as ProjectWithTasks;

describe("SwimlaneBoard", () => {
  it("renders shared status headers, collapsible assignee lanes, and pre-fills assignee on cell add", () => {
    const lanes = groupColumnsByAssignee({
      columns: project.columns,
      members: [{ userId: "u1", user: { name: "Alice", image: null } }],
      unassignedLabel: "Unassigned",
      unknownLabel: "Unknown",
    });

    render(
      <SwimlaneBoard
        project={project}
        completeProject={project}
        lanes={lanes}
        activeTaskId={null}
      />,
    );

    expect(screen.getByTestId("header-todo").textContent).toBe("To Do");
    expect(screen.getByTestId("header-done").textContent).toBe("Done");
    expect(screen.getByTestId("task-t1").textContent).toBe("Alice Task");
    expect(screen.getByTestId("task-t2").textContent).toBe("Free Task");

    // Collapse Alice lane by clicking the full-width lane header
    const aliceCollapseBtn = screen.getAllByRole("button", {
      name: "tasks:kanban.collapseLane",
    })[0];
    expect(aliceCollapseBtn.className).toContain("w-full");
    expect(
      screen.queryByRole("button", { name: "tasks:kanban.addTaskForAssignee" }),
    ).toBeNull();
    fireEvent.click(aliceCollapseBtn);
    expect(screen.queryByTestId("task-t1")).toBeNull();
    // Collapsed lane header shows only assignee name (hides task count badge)
    expect(aliceCollapseBtn.textContent).toBe("Alice");

    // Expand Alice lane
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:kanban.expandLane" }),
    );
    expect(screen.getByTestId("task-t1")).toBeDefined();

    // Open CreateTaskModal from Alice's cell add button
    fireEvent.click(
      screen.getAllByRole("button", { name: "tasks:kanban.addTask" })[0],
    );
    expect(m.createModalProps?.open).toBe(true);
    expect(m.createModalProps?.status).toBe("todo");
    expect(m.createModalProps?.initialAssigneeId).toBe("u1");
  });
});
