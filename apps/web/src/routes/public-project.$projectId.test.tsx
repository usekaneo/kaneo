import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { formatDateShort } from "@/lib/format";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import { Route } from "./public-project.$projectId";
const m = vi.hoisted(() => ({
  project: undefined as ProjectWithTasks | undefined,
  modal: {} as {
    task?: Task | null;
    open?: boolean;
    column?: { name: string; isFinal: boolean };
    onOpenChange: (open: boolean) => void;
  },
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useParams: () => ({ projectId: "p" }),
  }),
}));
vi.mock("@/hooks/queries/project/use-get-public-project", () => ({
  default: () => ({ data: m.project, isLoading: false }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/components/public-project/project-description", () => ({
  PublicProjectDescription: () => null,
}));
vi.mock("@/components/page-title", () => ({ default: () => null }));
vi.mock("@/lib/format", () => ({
  formatDateShort: vi.fn((date: string) => date),
}));
vi.mock("@/components/public-project/task-detail-modal", () => ({
  PublicTaskDetailModal: (props: typeof m.modal) => {
    m.modal = props;
    return props.open ? (
      <output data-testid="detail">
        {props.task?.labels?.map((label) => label.name).join(",")}
      </output>
    ) : null;
  },
}));
const Component = Route.options.component as ComponentType;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.removeItem("kaneo-public-view-mode");
  m.project = undefined;
});

it("switches the public view when storage is disabled", () => {
  const unavailable = () => {
    throw new Error("storage unavailable");
  };
  vi.stubGlobal("localStorage", { getItem: unavailable, setItem: unavailable });
  m.project = {
    id: "p",
    name: "Public",
    columns: [],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;

  render(<Component />);
  const board = screen.getByRole("button", { name: "tasks:view.board" });
  const list = screen.getByRole("button", { name: "tasks:view.list" });
  expect(board).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(list);
  expect(list).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(board);
  expect(board).toHaveAttribute("aria-pressed", "true");
});

it.each(["kanban", "list"])(
  "skips %s date formatting on dialog changes but renders new project data",
  (mode) => {
    localStorage.setItem("kaneo-public-view-mode", mode);
    const task = { id: "one", title: "Card", dueDate: "2026-03-01" } as Task;
    m.project = {
      id: "p",
      name: "Public",
      slug: "PUB",
      columns: [{ id: "todo", tasks: [task] }],
      plannedTasks: [],
      archivedTasks: [],
    } as unknown as ProjectWithTasks;
    const { rerender } = render(<Component />);
    const view = within(screen.getByRole("main"));
    expect(view.getByText("2026-03-01")).toBeVisible();
    vi.mocked(formatDateShort).mockClear();

    fireEvent.click(view.getByRole("button"));
    expect(m.modal.task?.id).toBe("one");
    act(() => m.modal.onOpenChange(false));
    expect(m.modal.open).toBe(false);
    expect(formatDateShort).not.toHaveBeenCalled();

    const next = { ...task, id: "two", dueDate: "2026-03-02" };
    m.project = {
      ...m.project,
      columns: [{ ...m.project.columns[0], tasks: [next] }],
    };
    rerender(<Component />);
    expect(view.getByText("2026-03-02")).toBeVisible();
    fireEvent.click(view.getByRole("button"));
    expect(m.modal.task?.id).toBe("two");
  },
);

it("keeps the actual column for task details when two public columns share a slug", () => {
  const task = { id: "one", status: "review", title: "Test" };
  m.project = {
    id: "p",
    name: "Public",
    columns: [
      { slug: "review", name: "Signed off", isFinal: true, tasks: [task] },
      { slug: "review", name: "Review", isFinal: false, tasks: [] },
    ],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  render(<Component />);
  fireEvent.click(screen.getByRole("button", { name: /Test/ }));
  expect(m.modal.column).toMatchObject({ name: "Signed off", isFinal: true });
});
it("updates an open task dialog as related pages hydrate and closes when the task disappears", () => {
  localStorage.setItem("kaneo-public-view-mode", "obsolete");
  const task = {
    id: "task",
    title: "Card",
    labels: [{ id: "one", name: "First", color: "red" }],
    externalLinks: [],
  } as unknown as Task;
  m.project = {
    id: "p",
    name: "Public",
    slug: "PUB",
    icon: null,
    description: null,
    columns: [{ id: "todo", tasks: [task] }],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  const { rerender } = render(<Component />);
  fireEvent.click(screen.getByRole("button", { name: /Card/ }));
  expect(screen.getByTestId("detail").textContent).toBe("First");
  const hydrated = {
    ...task,
    labels: [...task.labels!, { id: "two", name: "Second", color: "blue" }],
    externalLinks: [{ id: "pr", title: "Pull request" }],
  } as Task;
  m.project = {
    ...m.project,
    columns: [{ ...m.project.columns[0], tasks: [hydrated] }],
  };
  rerender(<Component />);
  expect(screen.getByTestId("detail").textContent).toBe("First,Second");
  expect(m.modal.task?.externalLinks).toEqual(hydrated.externalLinks);
  m.project = {
    ...m.project,
    columns: [{ ...m.project.columns[0], tasks: [] }],
  };
  rerender(<Component />);
  expect(m.modal.task).toBeNull();
  expect(m.modal.open).toBe(false);
});
