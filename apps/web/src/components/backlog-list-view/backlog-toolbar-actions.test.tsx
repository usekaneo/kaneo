import { onlineManager } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { HttpError } from "@/lib/http-error";
import { toast } from "@/lib/toast";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import { BacklogToolbarActions } from "./backlog-toolbar-actions";
import { useMoveAllPlanned } from "./use-move-all-planned";

const bulkChangeStatus = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/mutations/task/use-bulk-operations", () => ({
  useBulkOperations: () => ({ bulkChangeStatus }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { count: number; column: string }) =>
      values ? `${key} ${values.count} ${values.column}` : key,
  }),
}));

const column = (slug: string, isFinal = false) => ({
  id: slug,
  columnId: `id-${slug}`,
  slug,
  name: "Ready for review",
  icon: null,
  isFinal,
  tasks: [],
});
const project: ProjectWithTasks = {
  id: "p",
  workspaceId: "w",
  name: "Test",
  slug: "TEST",
  description: null,
  icon: null,
  isPublic: false,
  columns: [column("done", true), column("review"), column("to-do")],
  plannedTasks: [{ id: "a" }, { id: "b" }] as Task[],
  archivedTasks: [{ id: "c" }] as Task[],
};

function openMoveAll(
  board = project,
  refetch = vi.fn().mockResolvedValue({ data: board, isError: false }),
) {
  const view = render(
    <TooltipProvider>
      <BacklogToolbarActions
        project={board}
        refetch={refetch}
        onPlan={vi.fn()}
      />
    </TooltipProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /moveAll.*Tooltip/ }));
  return view;
}
function confirm() {
  fireEvent.click(
    screen.getByRole("button", { name: "tasks:backlog.moveAll" }),
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it.each([
  { name: "To Do later in the workflow", columns: project.columns },
  {
    name: "an ambiguous legacy slug",
    columns: [column("old"), column("old", true), column("review")],
  },
])(
  "confirms the first open column by name and moves only planned IDs by slug with $name",
  async ({ columns }) => {
    bulkChangeStatus.mockResolvedValueOnce({ success: true, updatedCount: 2 });
    openMoveAll({ ...project, columns });
    expect(
      screen.getByText(
        "tasks:backlog.moveAllToColumnConfirm 2 Ready for review",
      ),
    ).toBeInTheDocument();
    expect(bulkChangeStatus).not.toHaveBeenCalled();
    confirm();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "tasks:backlog.moveAllToColumnSuccess 2 Ready for review",
        expect.anything(),
      ),
    );
    expect(bulkChangeStatus).toHaveBeenCalledExactlyOnceWith({
      taskIds: ["a", "b"],
      status: "review",
      expectedColumn: {
        projectId: "p",
        workspaceId: "w",
        columnId: "id-review",
        slug: "review",
        name: "Ready for review",
      },
    });
  },
);

it("explains why a project with no usable destination cannot move tasks", () => {
  openMoveAll({
    ...project,
    columns: [
      column(""),
      column("planned"),
      column("archived"),
      column("done", true),
      column("shared", true),
      column("shared"),
    ],
  });
  expect(toast.info).toHaveBeenCalledWith("tasks:backlog.noOpenColumn");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(bulkChangeStatus).not.toHaveBeenCalled();
});

it("keeps an empty backlog untouched", () => {
  openMoveAll({ ...project, plannedTasks: [] });
  expect(toast.info).toHaveBeenCalledWith("tasks:backlog.noTasksToMove");
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it.each([
  ["all columns disappear", { columns: [] }],
  ["the destination changes", { columns: [column("replacement")] }],
  [
    "the destination is renamed",
    { columns: [{ ...column("review"), name: "Renamed" }] },
  ],
  [
    "the destination ID changes",
    { columns: [{ ...column("review"), columnId: "replacement-id" }] },
  ],
  [
    "a task is replaced",
    { plannedTasks: [{ id: "a" }, { id: "replacement" }] },
  ],
  ["the project changes", { id: "other-project" }],
  ["the workspace changes", { workspaceId: "other-workspace" }],
] as const)("rejects a stale confirmation when %s", async (_, changes) => {
  openMoveAll(
    project,
    vi.fn().mockResolvedValue({
      data: { ...project, ...changes },
      isError: false,
    }),
  );
  confirm();
  await waitFor(() =>
    expect(toast.info).toHaveBeenCalledWith("tasks:backlog.moveAllChanged"),
  );
  expect(bulkChangeStatus).not.toHaveBeenCalled();
  expect(toast.success).not.toHaveBeenCalled();
});

it("does not submit cached tasks when the refresh fails", async () => {
  openMoveAll(
    project,
    vi.fn().mockResolvedValue({ data: project, isError: true }),
  );
  confirm();
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith("tasks:bulk.moveToBoardError"),
  );
  expect(bulkChangeStatus).not.toHaveBeenCalled();
});

it("reports a rejected bulk update without claiming success", async () => {
  bulkChangeStatus.mockRejectedValueOnce(new Error("Column deleted"));
  openMoveAll();
  confirm();
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith("tasks:bulk.moveToBoardError"),
  );
  expect(toast.success).not.toHaveBeenCalled();
});

it.each(["conflict", "short count"])(
  "refreshes and reports a stale confirmation for a %s",
  async (failure) => {
    const refetch = vi
      .fn()
      .mockResolvedValue({ data: project, isError: false });
    if (failure === "conflict")
      bulkChangeStatus.mockRejectedValueOnce(
        new HttpError(409, "Backlog changed"),
      );
    else
      bulkChangeStatus.mockResolvedValueOnce({
        success: true,
        updatedCount: 1,
      });
    openMoveAll(project, refetch);
    confirm();
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("tasks:backlog.moveAllChanged"),
    );
    expect(refetch).toHaveBeenCalledTimes(2);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  },
);

it("ignores a second submit in the same render", async () => {
  const refetch = vi.fn().mockResolvedValue({ data: project, isError: false });
  bulkChangeStatus.mockResolvedValue({ success: true, updatedCount: 2 });
  const { result } = renderHook(() => useMoveAllPlanned({ project, refetch }));
  act(() => result.current.request());
  const submit = result.current.dialog.onConfirm;
  await act(async () => {
    await Promise.all([submit(), submit()]);
  });
  expect(refetch).toHaveBeenCalledOnce();
  expect(bulkChangeStatus).toHaveBeenCalledOnce();
  expect(toast.success).toHaveBeenCalledOnce();
});

it("stops a pending confirmation after leaving the project", async () => {
  let resolve!: (result: { data: ProjectWithTasks; isError: boolean }) => void;
  const promise = new Promise((done) => {
    resolve = done;
  });
  const refetch = vi.fn().mockReturnValue(promise);
  const { unmount } = openMoveAll(project, refetch);
  confirm();
  expect(
    screen.getByRole("button", { name: "tasks:backlog.moveAll" }),
  ).toBeDisabled();
  unmount();
  await act(async () => resolve({ data: project, isError: false }));
  expect(bulkChangeStatus).not.toHaveBeenCalled();
});

it.each(["before", "during"])(
  "releases a paused confirmation if offline %s refresh",
  async (when) => {
    const refetch = vi.fn().mockImplementation(() => new Promise(() => {}));
    try {
      openMoveAll(project, refetch);
      if (when === "before") onlineManager.setOnline(false);
      confirm();
      if (when === "during") {
        expect(refetch).toHaveBeenCalledOnce();
        act(() => onlineManager.setOnline(false));
      }
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith("tasks:bulk.moveToBoardError"),
      );
      expect(bulkChangeStatus).not.toHaveBeenCalled();
      expect(screen.queryByRole("alertdialog")).toBeNull();
    } finally {
      onlineManager.setOnline(true);
    }
  },
);
