import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  waitFor,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { ColumnHeader } from "./column-header";
const m = vi.hoisted(() => ({
  project: undefined as ProjectWithTasks | undefined,
  bulkOperation: vi.fn(),
  mutate: vi.fn(),
  setProject: vi.fn(),
}));
vi.mock("@/hooks/mutations/task/use-update-task", () => ({
  useUpdateTask: () => ({ mutate: m.mutate }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canUpdateTasks: () => true,
    canCreateTasks: () => true,
  }),
}));
vi.mock("@/store/project", () => ({
  default: () => ({ project: m.project, setProject: m.setProject }),
}));
vi.mock("@/components/shared/modals/create-task-modal", () => ({
  default: () => null,
}));
vi.mock("@/fetchers/task/bulk-operation", () => ({
  default: m.bulkOperation,
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
const queryClient = new QueryClient();
function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.clearAllMocks();
});
it("blocks partial boards, then archives only the filtered column in one request", async () => {
  const column = {
    id: "done",
    columnId: "col-done",
    name: "Done",
    slug: "done",
    isFinal: true,
    tasks: [{ id: "a", projectId: "p" }],
  } as unknown as ProjectWithTasks["columns"][number];
  m.project = {
    id: "p",
    workspaceId: "w",
    columns: [column],
  } as ProjectWithTasks;
  const { rerender } = render(<ColumnHeader column={column} />, {
    wrapper: Providers,
  });
  fireEvent.click(screen.getByTitle(/archiveAllTooltip/));
  const swapped = { ...column, tasks: [{ ...column.tasks[0], id: "swap" }] };
  rerender(<ColumnHeader column={swapped} />);
  const stale = screen.getByRole("button", { name: /actions.archive/ });
  expect(stale).toBeDisabled();
  fireEvent.click(stale);
  expect(m.bulkOperation).not.toHaveBeenCalled();
  rerender(<ColumnHeader column={column} disableCollectionActions />);
  expect(screen.getByTitle(/archiveAllTooltip/).hasAttribute("disabled")).toBe(
    true,
  );
  const confirm = screen.getByRole("button", { name: /actions.archive/ });
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(m.bulkOperation).not.toHaveBeenCalled();
  expect(m.mutate).not.toHaveBeenCalled();
  expect(m.setProject).not.toHaveBeenCalled();
  const complete = {
    ...column,
    tasks: [...column.tasks, { id: "b", projectId: "p" }],
  } as typeof column;
  const hidden = { ...column.tasks[0], id: "hidden", isSubtask: true };
  m.project = {
    ...m.project,
    columns: [{ ...complete, tasks: [...complete.tasks, hidden] }],
  };
  rerender(<ColumnHeader column={complete} />);
  expect(confirm).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /actions.cancel/ }));
  fireEvent.click(screen.getByTitle(/archiveAllTooltip/));
  const reopened = screen.getByRole("button", { name: /actions.archive/ });
  expect(reopened).toBeEnabled();
  m.bulkOperation.mockResolvedValueOnce({ success: true, updatedCount: 2 });
  fireEvent.click(reopened);
  expect(m.mutate).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(m.bulkOperation).toHaveBeenCalledExactlyOnceWith({
      operation: "updateStatus",
      value: "archived",
      expectedColumn: {
        workspaceId: "w",
        projectId: "p",
        columnId: "col-done",
        name: "Done",
        slug: "done",
      },
      taskIds: ["a", "b"],
    }),
  );
  expect(m.setProject).not.toHaveBeenCalled();
});
