// @vitest-environment jsdom
import type { ButtonProps } from "@kaneo/plugin-sdk/ui";
import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { GanttView } from "./gantt-view.js";

const scrollIntoView = vi.fn();
const originalScroll = Element.prototype.scrollIntoView;
const sdk = vi.hoisted(() => ({
  useProjectView: vi.fn(),
  openTask: vi.fn(),
  updateTask: vi.fn(),
  mobile: false,
}));

vi.mock("@kaneo/plugin-sdk/web", () => ({
  useProjectView: sdk.useProjectView,
  useProject: (id: string) => ({
    data: {
      id,
      slug: "RM",
      columns: [
        { id: "c", name: "Doing", slug: "in-progress", isFinal: false },
      ],
    },
  }),
  useUpdateTask: () => sdk.updateTask,
  useToast: () => ({ error: vi.fn() }),
  usePreferences: () => ({ weekStartsOn: 0 }),
  useOpenTask: () => sdk.openTask,
  useT: () => (key: string) => key,
}));
vi.mock("@kaneo/plugin-sdk/ui", () => ({
  Button: ({ variant: _variant, size: _size, ...props }: ButtonProps) => (
    <button type="button" {...props} />
  ),
}));
vi.mock("./use-is-mobile.js", () => ({ useIsMobile: () => sdk.mobile }));

function task(
  id: string,
  startDate: string | null,
  dueDate = startDate,
): PluginTask {
  return {
    id,
    title: id,
    projectId: "project-1",
    number: 1,
    description: null,
    status: "in-progress",
    priority: null,
    startDate,
    dueDate,
    assignees: [],
  };
}

const current = {
  ...task("current-task", "2026-08-28", "2026-09-02"),
  title: "Ongoing work",
  number: 7,
  assignees: [
    { id: "ada", name: "Ada" },
    { id: "ben", name: "Ben" },
  ],
};

function showTasks(tasks: PluginTask[], allTasks = tasks) {
  sdk.useProjectView.mockReturnValue({
    tasks,
    allTasks,
    isLoading: false,
    error: null,
  });
}

function view(projectId = "project-1") {
  return <GanttView workspaceId="workspace-1" projectId={projectId} />;
}

const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 7, 31));
  Element.prototype.scrollIntoView = scrollIntoView;
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  sdk.mobile = false;
  showTasks([current]);
});

afterEach(() => {
  cleanup();
  Element.prototype.scrollIntoView = originalScroll;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Gantt jump-to-today", () => {
  it("centers past the sticky rail on load and scrolls smoothly on demand", () => {
    render(view());
    expect(
      screen.getByTestId("gantt-scroll-container").style.scrollPaddingLeft,
    ).toBe("20rem");
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ behavior: "auto", inline: "center" }),
    );

    const jump = button("jumpToToday");
    expect(jump.getAttribute("aria-label")).toBe("jumpToToday");
    fireEvent.click(jump);
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(scrollIntoView).toHaveBeenLastCalledWith(
      expect.objectContaining({ behavior: "smooth", inline: "center" }),
    );
  });

  it("re-centers on a new project with the same number of visible tasks", () => {
    const { rerender } = render(view());
    showTasks([{ ...current, id: "other", projectId: "project-2" }]);
    rerender(view("project-2"));
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(scrollIntoView).toHaveBeenLastCalledWith(
      expect.objectContaining({ behavior: "auto", inline: "center" }),
    );
  });

  it("waits for filters to reveal the new project's timeline before centering", () => {
    const { rerender } = render(view());
    showTasks([], [current]);
    rerender(view());
    expect(button("jumpToToday")).toHaveProperty("disabled", true);
    expect(screen.getByRole("heading", { name: "noTasksFound" })).toBeTruthy();
    expect(screen.getByText("noMatches")).toBeTruthy();

    const second = { ...current, id: "other", projectId: "project-2" };
    showTasks([], [second]);
    rerender(view("project-2"));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    showTasks([second]);
    rerender(view("project-2"));
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(scrollIntoView).toHaveBeenLastCalledWith(
      expect.objectContaining({ behavior: "auto", inline: "center" }),
    );
  });

  it("disables jumping when today is outside the schedule", () => {
    showTasks([task("Old milestone", "2026-05-01", "2026-05-03")]);
    render(view());
    const jump = button("jumpToToday");
    expect(jump).toHaveProperty("disabled", true);
    fireEvent.click(jump);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("respects reduced motion on manual jumps", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
    }));
    render(view());
    fireEvent.click(button("jumpToToday"));
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(scrollIntoView).toHaveBeenLastCalledWith(
      expect.objectContaining({ behavior: "auto", inline: "center" }),
    );
  });
});

describe("Gantt project tasks", () => {
  it("keeps the full timeline while showing only filtered tasks", () => {
    const early = task("Kickoff", "2026-03-01", "2026-03-02");
    showTasks([current], [early, current]);
    render(view());
    expect(button("taskAriaLabel").textContent).toBe("Ongoing work");
    expect(screen.queryByText("Kickoff")).toBeNull();
    expect(screen.getByLabelText("periodStart")).toHaveProperty(
      "min",
      "2026-02-22",
    );
  });

  it("explains an unscheduled project without duplicating Kaneo's search", () => {
    showTasks([task("Someday", null)]);
    render(view());
    expect(
      screen.getByRole("heading", { level: 1, name: "title" }),
    ).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getByRole("heading", { name: "noTasks" })).toBeTruthy();
    expect(screen.queryByText("Someday")).toBeNull();
  });

  it("toggles the mobile task rail and opens the selected row", () => {
    sdk.mobile = true;
    showTasks([
      current,
      { ...task("Later", "2026-09-01"), number: 8, status: "planned" },
      {
        ...task("Review", "2026-09-02"),
        number: 9,
        status: "waiting_on-review",
      },
    ]);
    render(view());
    expect(button("showTasks").getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByText("RM-7")).toBeNull();

    fireEvent.click(button("showTasks"));
    expect(button("hideTasks").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Doing")).toBeTruthy();
    expect(screen.getByText("status.planned")).toBeTruthy();
    expect(screen.getByText("Waiting On Review")).toBeTruthy();
    expect(
      screen.getByText("Aug 28, 2026 - Sep 2, 2026 • Ada, Ben"),
    ).toBeTruthy();
    fireEvent.click(screen.getByText("RM-7"));
    expect(sdk.openTask).toHaveBeenCalledWith("current-task");

    fireEvent.click(button("hideTasks"));
    expect(screen.queryByText("RM-7")).toBeNull();
  });
});

describe("Gantt window", () => {
  it("clips a legacy bar on direct date entry and excludes the adjacent days", () => {
    showTasks([
      task("Long-lived", "0001-01-01", "9999-12-31"),
      task("Before", "2049-12-31"),
      task("After", "2050-04-02"),
    ]);
    const { container } = render(view());
    const grids = container.querySelectorAll<HTMLElement>(
      '[style*="grid-template-columns: repeat"]',
    );
    expect(grids.length).toBeGreaterThan(0);
    for (const grid of grids) {
      expect(grid.style.gridTemplateColumns).toMatch(/^repeat\(91,/);
    }

    const start = screen.getByLabelText("periodStart");
    fireEvent.change(start, { target: { value: "2050-01-01" } });
    expect(start).toHaveProperty("value", "2050-01-01");
    const bar = button("taskAriaLabel");
    expect(bar.parentElement?.style.gridColumn).toBe("1 / 92");
    expect(bar.parentElement?.parentElement?.style.gridTemplateColumns).toMatch(
      /^repeat\(91,/,
    );
    expect(button("resizeStart")).toHaveProperty("disabled", true);
    expect(button("resizeDue")).toHaveProperty("disabled", true);
    fireEvent.pointerDown(bar, { button: 0 });
    expect(sdk.openTask).toHaveBeenCalledWith("Long-lived");
    expect(sdk.updateTask).not.toHaveBeenCalled();
  });

  it("navigates to both legacy limits without losing the opposite task's row", () => {
    showTasks([
      task("Ancient", "0001-01-01", "0001-01-02"),
      task("Future", "9999-12-30", "9999-12-31"),
    ]);
    const { container } = render(view());
    const jump = screen.getAllByRole("button", { name: "showTaskDates" });
    expect(jump).toHaveLength(2);
    fireEvent.click(jump[1]!);
    const start = screen.getByLabelText("periodStart");
    expect(start).toHaveProperty("value", "9999-10-02");
    expect(button("nextPeriod")).toHaveProperty("disabled", true);
    expect(screen.getByText("Ancient")).toBeTruthy();
    fireEvent.click(button("previousPeriod"));
    expect(button("nextPeriod")).toHaveProperty("disabled", false);
    expect(container.querySelector('[style*="repeat(91,"]')).toBeTruthy();

    fireEvent.click(
      screen.getAllByRole("button", { name: "showTaskDates" })[0]!,
    );
    expect(start).toHaveProperty("value", "0001-01-01");
    expect(button("previousPeriod")).toHaveProperty("disabled", true);
    expect(screen.getByText("Future")).toBeTruthy();
  });
});
