import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import MonthGrid from "./month-grid";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, options?: { count?: number; title?: string }) => {
      if (key === "tasks:calendar.moreTasks") return `+${options?.count} more`;
      if (key === "tasks:calendar.taskAriaLabel")
        return `${options?.title}: open task`;
      return key;
    },
  }),
}));

afterEach(() => cleanup());

const week = Array.from(
  { length: 7 },
  (_, index) => new Date(2026, 7, 2 + index),
);
const tasks = Array.from({ length: 18 }, (_, index) => ({
  id: `task-${index}`,
  title: `Task ${index}`,
  number: index,
  status: "to-do",
  scheduleStart: week[0],
  scheduleEnd: week[0],
}));

describe("MonthGrid visibility settings", () => {
  it("keeps the default three bars plus an overflow hint", () => {
    render(
      <MonthGrid
        weeks={[week]}
        tasks={tasks}
        visibleMonth={week[0]}
        maxLanes={3}
        onOpenTask={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("button", { name: /open task/ })).toHaveLength(
      3,
    );
    expect(screen.getByText("+15 more")).toBeInTheDocument();
    expect(document.querySelector("[style*='grid-template-rows']")).toHaveClass(
      "flex-1",
    );
  });

  it("keeps capped rows tall enough when only title wrapping is enabled", () => {
    render(
      <MonthGrid
        weeks={[week]}
        tasks={tasks}
        visibleMonth={week[0]}
        maxLanes={3}
        wrapTaskTitles
        onOpenTask={vi.fn()}
      />,
    );
    expect(screen.getByTestId("calendar-day-2026-08-02")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /open task/ })).toHaveLength(
      3,
    );
    expect(screen.getByText("+15 more")).toBeInTheDocument();
  });

  it("renders every task in expanded rows without an overflow hint", () => {
    render(
      <MonthGrid
        weeks={[week]}
        tasks={tasks}
        visibleMonth={week[0]}
        maxLanes={3}
        showAllTasks
        wrapTaskTitles
        onOpenTask={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("button", { name: /open task/ })).toHaveLength(
      18,
    );
    expect(screen.queryByText("+15 more")).not.toBeInTheDocument();
    expect(screen.getByText("Task 17")).toHaveClass("whitespace-normal");
    expect(screen.getByTestId("calendar-day-2026-08-02")).toBeInTheDocument();
  });

  it("stacks wrapped cards independently in each weekday column", () => {
    const extra = [
      {
        id: "short",
        title: "Short task",
        number: 100,
        status: "to-do",
        scheduleStart: week[1],
        scheduleEnd: week[1],
      },
      {
        id: "long",
        title: "An unusually long task title that must wrap onto several lines",
        number: 101,
        status: "to-do",
        scheduleStart: week[2],
        scheduleEnd: week[2],
      },
    ];
    render(
      <MonthGrid
        weeks={[week]}
        tasks={[...tasks, ...extra]}
        visibleMonth={week[0]}
        maxLanes={3}
        wrapTaskTitles
        showAllTasks
        onOpenTask={vi.fn()}
      />,
    );
    const sunday = screen.getByTestId("calendar-day-2026-08-02");
    const monday = screen.getByTestId("calendar-day-2026-08-03");
    const tuesday = screen.getByTestId("calendar-day-2026-08-04");
    expect(sunday.querySelectorAll("button")).toHaveLength(18);
    expect(monday.querySelectorAll("button")).toHaveLength(1);
    expect(tuesday.querySelectorAll("button")).toHaveLength(1);
    expect(monday).toContainElement(screen.getByText("Short task"));
    expect(tuesday).toContainElement(screen.getByText(extra[1].title));
    expect(monday.querySelector("button")).toHaveClass("self-stretch");
    expect(tuesday.querySelector("button")?.style.gridRow).toBe("");
  });

  it("shows the visible lane when an earlier overflow task still spans that day", () => {
    render(
      <MonthGrid
        weeks={[week]}
        tasks={[
          { ...tasks[0], scheduleEnd: week[1] },
          { ...tasks[1], scheduleStart: week[1], scheduleEnd: week[3] },
          { ...tasks[2], scheduleStart: week[2], scheduleEnd: week[2] },
        ]}
        visibleMonth={week[0]}
        maxLanes={1}
        wrapTaskTitles
        onOpenTask={vi.fn()}
      />,
    );
    const tuesday = within(screen.getByTestId("calendar-day-2026-08-04"));
    expect(tuesday.getByText("Task 2")).toBeVisible();
    expect(tuesday.queryByText("Task 1")).toBeNull();
    expect(tuesday.getByText("+1 more")).toBeVisible();
  });

  it("does not allow dragging a parent with only filtered-out children", () => {
    render(
      <MonthGrid
        weeks={[week]}
        tasks={[{ ...tasks[0], hasSubtasks: true, subtasks: [] }]}
        visibleMonth={week[0]}
        maxLanes={3}
        onOpenTask={vi.fn()}
        onMoveTask={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Task 0: open task" }),
    ).toHaveAttribute("draggable", "false");
  });

  it("retains multi-day tasks on every covered date when cards are wrapped", () => {
    const spanning = [
      {
        id: "spanning",
        title: "Multi-day",
        number: 200,
        status: "in-progress",
        scheduleStart: week[1],
        scheduleEnd: week[3],
      },
    ];
    render(
      <MonthGrid
        weeks={[week]}
        tasks={spanning}
        visibleMonth={week[0]}
        maxLanes={3}
        wrapTaskTitles
        showAllTasks
        onOpenTask={vi.fn()}
      />,
    );
    expect(screen.getAllByText("Multi-day")).toHaveLength(3);
    expect(screen.getByTestId("calendar-day-2026-08-03")).toContainElement(
      screen.getAllByText("Multi-day")[0],
    );
    expect(screen.getByTestId("calendar-day-2026-08-05")).toContainElement(
      screen.getAllByText("Multi-day")[2],
    );
  });

  it("retains the grabbed day when dragging a wrapped copy", () => {
    const onMoveTask = vi.fn();
    render(
      <MonthGrid
        weeks={[week]}
        tasks={[{ ...tasks[0], scheduleEnd: week[2] }]}
        visibleMonth={week[0]}
        maxLanes={3}
        wrapTaskTitles
        showAllTasks
        onMoveTask={onMoveTask}
        onOpenTask={vi.fn()}
      />,
    );
    const weekRow = screen.getByTestId(
      "calendar-day-2026-08-02",
    ).parentElement!;
    vi.spyOn(weekRow, "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 700,
    } as DOMRect);
    const dataTransfer = {
      setData: vi.fn(),
      effectAllowed: "all",
      dropEffect: "none",
    };
    fireEvent.dragStart(
      within(screen.getByTestId("calendar-day-2026-08-04")).getByRole(
        "button",
        { name: "Task 0: open task" },
      ),
      {
        dataTransfer,
      },
    );
    const event = new MouseEvent("drop", {
      bubbles: true,
      cancelable: true,
      clientX: 550,
    });
    Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
    fireEvent(weekRow, event);
    expect(onMoveTask).toHaveBeenCalledWith("task-0", week[2], week[5]);
  });

  it("uses the same day boundaries when grabbing and dropping a compact bar", () => {
    const onMoveTask = vi.fn();
    const { container } = render(
      <MonthGrid
        weeks={[week]}
        tasks={[{ ...tasks[0], scheduleEnd: week[2] }]}
        visibleMonth={week[0]}
        maxLanes={3}
        showAllTasks
        onMoveTask={onMoveTask}
        onOpenTask={vi.fn()}
      />,
    );
    const weekRow = container.querySelector<HTMLElement>(
      "[style*='grid-template-rows']",
    );
    expect(weekRow).not.toBeNull();
    vi.spyOn(weekRow!, "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 700,
    } as DOMRect);

    const dragData = {
      effectAllowed: "all",
      dropEffect: "none",
      setData: vi.fn(),
    };
    const task = screen.getByRole("button", { name: "Task 0: open task" });
    expect(task).toHaveAttribute("draggable", "true");
    vi.spyOn(task, "getBoundingClientRect").mockReturnValue({
      left: 4,
      width: 292,
    } as DOMRect);
    const dragStart = new MouseEvent("dragstart", {
      bubbles: true,
      clientX: 199.5,
    });
    Object.defineProperty(dragStart, "dataTransfer", { value: dragData });
    fireEvent(task, dragStart);
    // JSDOM's dragEvent constructor does not expose clientX. A MouseEvent
    // with the drag event type reproduces the browser's pointer coordinates.
    const dispatch = (type: string) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: 199.5,
      });
      Object.defineProperty(event, "dataTransfer", { value: dragData });
      fireEvent(weekRow!, event);
    };
    dispatch("dragover");
    dispatch("drop");

    expect(dragData.setData).toHaveBeenCalledWith("text/plain", "task-0");
    expect(onMoveTask).toHaveBeenCalledExactlyOnceWith(
      "task-0",
      week[1],
      week[1],
    );
  });

  it("discards a drop if a refresh changed the grabbed task's dates", () => {
    const onMoveTask = vi.fn();
    const original = { ...tasks[0], dueDate: week[0].toISOString() };
    const props = {
      weeks: [week],
      visibleMonth: week[0],
      maxLanes: 3,
      onMoveTask,
      onOpenTask: vi.fn(),
    };
    const { container, rerender } = render(
      <MonthGrid {...props} tasks={[original]} />,
    );
    const row = container.querySelector("[style*='grid-template-rows']")!;
    vi.spyOn(row, "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 700,
    } as DOMRect);
    const dataTransfer = { setData: vi.fn(), effectAllowed: "all" };
    fireEvent.dragStart(
      screen.getByRole("button", { name: "Task 0: open task" }),
      {
        dataTransfer,
      },
    );
    expect(dataTransfer.setData).toHaveBeenCalledOnce();

    rerender(
      <MonthGrid
        {...props}
        tasks={[
          { ...original, scheduleEnd: week[1], dueDate: week[1].toISOString() },
        ]}
      />,
    );
    const drop = new MouseEvent("drop", {
      bubbles: true,
      cancelable: true,
      clientX: 350,
    });
    Object.defineProperty(drop, "dataTransfer", { value: dataTransfer });
    fireEvent(row, drop);
    expect(onMoveTask).not.toHaveBeenCalled();
  });

  it("does not move a task when the drag is cancelled", () => {
    const onMoveTask = vi.fn();
    render(
      <MonthGrid
        weeks={[week]}
        tasks={tasks}
        visibleMonth={week[0]}
        maxLanes={3}
        showAllTasks
        onMoveTask={onMoveTask}
        onOpenTask={vi.fn()}
      />,
    );
    const task = screen.getByRole("button", { name: "Task 0: open task" });
    fireEvent.dragStart(task, {
      dataTransfer: { setData: vi.fn(), effectAllowed: "all" },
    });
    fireEvent.dragEnd(task);
    expect(onMoveTask).not.toHaveBeenCalled();
  });
});
