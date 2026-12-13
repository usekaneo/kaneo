import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { toast } from "@/lib/toast";
import { ArchiveTasksModal } from "./archive-tasks-modal";

const bulkOperation = vi.hoisted(() => vi.fn());
vi.mock("@/fetchers/task/bulk-operation", () => ({ default: bulkOperation }));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { count: number }) =>
      values ? key + " " + values.count : key,
  }),
}));

const queryClient = new QueryClient();
const close = vi.fn();
const tasks = Array.from({ length: 1001 }, (_, index) => ({
  id: String(index),
  projectId: "p",
}));

function modal(rows: typeof tasks) {
  return (
    <QueryClientProvider client={queryClient}>
      <ArchiveTasksModal open onClose={close} tasks={rows} />
    </QueryClientProvider>
  );
}

function confirm() {
  return screen.getByRole("button", { name: "tasks:actions.archive" });
}

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.resetAllMocks();
});

it("keeps the confirmed count during refresh and sends every ID in bounded requests", async () => {
  let finishLast!: () => void;
  const last = new Promise((resolve) => {
    finishLast = () => resolve({ success: true, updatedCount: 1 });
  });
  bulkOperation
    .mockResolvedValueOnce({ success: true, updatedCount: 1000 })
    .mockReturnValueOnce(last);
  const { rerender } = render(modal(tasks));
  expect(
    screen.getByText("tasks:archive.confirmTitle 1001"),
  ).toBeInTheDocument();
  fireEvent.click(confirm());
  fireEvent.click(confirm());
  await waitFor(() => expect(bulkOperation).toHaveBeenCalledTimes(2));
  expect(bulkOperation.mock.calls.map(([request]) => request)).toEqual([
    {
      taskIds: tasks.slice(0, 1000).map((task) => task.id),
      operation: "updateStatus",
      value: "archived",
    },
    { taskIds: ["1000"], operation: "updateStatus", value: "archived" },
  ]);
  rerender(modal([]));
  expect(
    screen.getByText("tasks:archive.confirmTitle 1001"),
  ).toBeInTheDocument();
  expect(confirm()).toBeDisabled();
  expect(close).not.toHaveBeenCalled();
  expect(toast.success).not.toHaveBeenCalled();
  finishLast();
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(toast.success).toHaveBeenCalledExactlyOnceWith(
    "tasks:archive.success 1001",
    expect.anything(),
  );
});

it.each(["short count", "failed request"])(
  "reports a %s in a later batch and refreshes the affected board and tasks",
  async (failure) => {
    const changed = [
      ["tasks", "p"],
      ["task", "0"],
      ["activities", "1000"],
      ["task-relations", "other"],
      ["projects"],
      ["assigned-tasks"],
      ["workspace-activity"],
      ["notifications"],
    ];
    const unaffected = [
      ["tasks", "other"],
      ["task", "hidden"],
      ["task-relations", "project", "p"],
    ];
    for (const key of [...changed, ...unaffected])
      queryClient.setQueryData(key, {});
    bulkOperation.mockResolvedValueOnce({ success: true, updatedCount: 1000 });
    if (failure === "short count") {
      bulkOperation.mockResolvedValueOnce({ success: true, updatedCount: 0 });
    } else {
      bulkOperation.mockRejectedValueOnce(new Error("network"));
    }
    render(modal(tasks));
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("tasks:bulk.archiveError"),
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    for (const key of changed)
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    for (const key of unaffected)
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
  },
);

it("prevents confirmation if filtering removes the last task", () => {
  const { rerender } = render(modal(tasks.slice(0, 1)));
  expect(confirm()).toBeEnabled();
  rerender(modal(tasks.slice(0, 2)));
  expect(screen.getByText("tasks:archive.confirmTitle 2")).toBeInTheDocument();
  rerender(modal([]));
  expect(confirm()).toBeDisabled();
  fireEvent.click(confirm());
  expect(bulkOperation).not.toHaveBeenCalled();
});
