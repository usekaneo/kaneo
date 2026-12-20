import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { ColumnHeader } from "@/components/kanban-board/column/column-header";
import type { ProjectWithTasks } from "@/types/project";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/fetchers/task/bulk-operation", () => ({ default: request }));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canUpdateTasks: () => true,
    canCreateTasks: () => false,
  }),
}));
vi.mock("@/components/shared/modals/create-task-modal", () => ({
  default: () => null,
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { count: number }) =>
      values ? key + " " + values.count : key,
  }),
}));

afterEach(cleanup);

it("submits the entire confirmed column once when Archive All is clicked twice", async () => {
  const client = new QueryClient();
  const column = {
    id: "done",
    columnId: "col-done",
    name: "Done",
    slug: "done",
    isFinal: true,
    tasks: [{ id: "visible" }],
  } as unknown as ProjectWithTasks["columns"][number];
  const all = [...column.tasks, { ...column.tasks[0], id: "hidden" }];
  let finish!: () => void;
  request.mockReturnValue(
    new Promise((resolve) => {
      finish = () => resolve({ success: true, updatedCount: 2 });
    }),
  );
  const board = (tasks: typeof all, currentColumn = column) => (
    <QueryClientProvider client={client}>
      <ColumnHeader
        column={currentColumn}
        projectId="p"
        workspaceId="w"
        archiveTasks={tasks}
        onCreateTask={vi.fn()}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(board(all));
  fireEvent.click(screen.getByTitle(/archiveAllTooltip/));
  expect(screen.getByText("tasks:archive.confirmTitle 2")).toBeInTheDocument();
  const confirm = screen.getByRole("button", { name: "tasks:actions.archive" });
  rerender(board([...column.tasks, { ...column.tasks[0], id: "replacement" }]));
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(request).not.toHaveBeenCalled();
  rerender(board(all, { ...column, name: "Renamed" }));
  expect(confirm).toBeDisabled();
  rerender(board([...all].reverse()));
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(confirm).toBeDisabled());
  rerender(board([]));
  expect(screen.getByText("tasks:archive.confirmTitle 2")).toBeInTheDocument();
  finish();
  await waitFor(() => expect(confirm).not.toBeInTheDocument());
  expect(request).toHaveBeenCalledExactlyOnceWith({
    taskIds: ["visible", "hidden"],
    operation: "updateStatus",
    value: "archived",
    expectedColumn: {
      projectId: "p",
      workspaceId: "w",
      columnId: "col-done",
      slug: "done",
      name: "Done",
    },
  });
  client.clear();
});
