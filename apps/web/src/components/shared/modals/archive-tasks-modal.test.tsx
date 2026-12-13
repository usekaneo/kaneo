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
import { useArchiveTasks } from "./use-archive-tasks";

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
const tasks = Array.from({ length: 1001 }, (_, index) => ({
  id: String(index),
  projectId: "p",
}));

const project = { id: "p", workspaceId: "w" };
const column = {
  name: "Done",
  slug: "done",
  columnId: "col-done",
  isFinal: true,
};
type Changes = Partial<typeof column & typeof project>;
function ArchiveFixture({
  rows,
  changes,
}: {
  rows: typeof tasks;
  changes: Changes;
}) {
  const current = { ...column, ...changes, tasks: rows };
  const { openArchive, archiveModal } = useArchiveTasks(
    { ...project, ...changes },
    [current],
  );
  return (
    <>
      <button type="button" onClick={() => openArchive(current)}>
        Open
      </button>
      <ArchiveTasksModal {...archiveModal} />
    </>
  );
}

function modal(rows: typeof tasks, changes: Changes = {}) {
  return (
    <QueryClientProvider client={queryClient}>
      <ArchiveFixture rows={rows} changes={changes} />
    </QueryClientProvider>
  );
}

function showModal(rows: typeof tasks, changes: Changes = {}) {
  const view = render(modal(rows, changes));
  fireEvent.click(screen.getByText("Open"));
  return view;
}

function confirm() {
  return screen.getByRole("button", { name: "tasks:actions.archive" });
}

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.resetAllMocks();
});

it("keeps the confirmed count during refresh and sends every ID with the original column in one request", async () => {
  let finishLast!: () => void;
  const last = new Promise((resolve) => {
    finishLast = () => resolve({ success: true, updatedCount: tasks.length });
  });
  bulkOperation.mockReturnValueOnce(last);
  const { rerender } = showModal(tasks);
  expect(
    screen.getByText("tasks:archive.confirmTitle 1001"),
  ).toBeInTheDocument();
  fireEvent.click(confirm());
  fireEvent.click(confirm());
  await waitFor(() =>
    expect(bulkOperation).toHaveBeenCalledExactlyOnceWith({
      taskIds: tasks.map((task) => task.id),
      operation: "updateStatus",
      value: "archived",
      expectedColumn: {
        workspaceId: "w",
        projectId: "p",
        columnId: "col-done",
        slug: "done",
        name: "Done",
      },
    }),
  );
  rerender(modal([]));
  expect(
    screen.getByText("tasks:archive.confirmTitle 1001"),
  ).toBeInTheDocument();
  expect(confirm()).toBeDisabled();
  expect(confirm()).toBeInTheDocument();
  expect(toast.success).not.toHaveBeenCalled();
  finishLast();
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "tasks:actions.archive" }),
    ).not.toBeInTheDocument(),
  );
  expect(toast.success).toHaveBeenCalledExactlyOnceWith(
    "tasks:archive.success 1001",
    expect.anything(),
  );
});

it.each(["short count", "failed request"])(
  "reports a %s and refreshes the affected board and tasks",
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
      queryClient.setQueryData(
        key,
        key[0] === "task-relations" && key[1] === "other"
          ? [{ sourceTaskId: "other", targetTaskId: "0" }]
          : {},
      );
    if (failure === "short count") {
      bulkOperation.mockResolvedValueOnce({ success: true, updatedCount: 0 });
    } else {
      bulkOperation.mockRejectedValueOnce(new Error("network"));
    }
    showModal(tasks);
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("tasks:bulk.archiveError"),
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(confirm()).toBeInTheDocument();
    for (const key of changed)
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    for (const key of unaffected)
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
  },
);

it("prevents confirmation if filtering removes the last task", () => {
  const { rerender } = showModal(tasks.slice(0, 1));
  expect(confirm()).toBeEnabled();
  rerender(modal(tasks.slice(0, 2)));
  expect(screen.getByText("tasks:archive.confirmTitle 1")).toBeInTheDocument();
  expect(confirm()).toBeDisabled();
  rerender(modal([]));
  expect(confirm()).toBeDisabled();
  fireEvent.click(confirm());
  expect(bulkOperation).not.toHaveBeenCalled();
});

it("cannot archive against a legacy response missing the column identity", () => {
  showModal(tasks.slice(0, 1), { columnId: "" });
  expect(
    screen.queryByRole("button", { name: "tasks:actions.archive" }),
  ).not.toBeInTheDocument();
  expect(bulkOperation).not.toHaveBeenCalled();
});

it.each([
  { id: "other-project" },
  { workspaceId: "other-workspace" },
  { columnId: "other-column" },
  { slug: "different" },
  { name: "Renamed" },
  { isFinal: false },
])("rejects a changed archive target %o", (changes) => {
  const rows = tasks.slice(0, 2);
  const { rerender } = showModal(rows);
  rerender(modal(rows, changes));
  expect(confirm()).toBeDisabled();
  fireEvent.click(confirm());
  expect(bulkOperation).not.toHaveBeenCalled();
});

it("accepts a harmless reorder and submits the original IDs", async () => {
  const rows = tasks.slice(0, 2);
  const { rerender } = showModal(rows);
  rerender(modal([...rows].reverse()));
  expect(confirm()).toBeEnabled();
  bulkOperation.mockResolvedValueOnce({ success: true, updatedCount: 2 });
  fireEvent.click(confirm());
  await waitFor(() =>
    expect(bulkOperation).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ taskIds: ["0", "1"] }),
    ),
  );
});
