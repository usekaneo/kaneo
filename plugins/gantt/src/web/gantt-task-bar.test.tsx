import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { addDays, parseISO } from "date-fns";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { GanttTaskBar } from "./gantt-task-bar.js";
import type { ScheduledTask } from "./scheduled-task.js";

const updateTask = vi.hoisted(() => vi.fn());

vi.mock("@kaneo/plugin-sdk/web", () => ({
  useT: () => (key: string) => key,
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
  useUpdateTask: () => updateTask,
}));

const rangeStart = parseISO("2026-09-01");
const timeline = {
  rangeStart,
  days: Array.from({ length: 10 }, (_, index) => addDays(rangeStart, index)),
  gridTemplateColumns: "repeat(10, 44px)",
};

function scheduledTask(start: string, end: string): ScheduledTask {
  return {
    id: "task-1",
    projectId: "project",
    title: "Short task",
    number: 1,
    description: null,
    status: "to-do",
    priority: null,
    startDate: start,
    dueDate: end,
    assigneeId: null,
    assigneeName: null,
    scheduleStart: parseISO(start),
    scheduleEnd: parseISO(end),
  };
}

function renderBar(task: ScheduledTask, isMobile: boolean) {
  return render(
    <GanttTaskBar
      task={task}
      timeline={timeline}
      pixelsPerDay={44}
      isMobile={isMobile}
      onOpenTask={vi.fn()}
    />,
  );
}

afterEach(() => {
  cleanup();
  updateTask.mockClear();
});

describe("GanttTaskBar", () => {
  it.each(["taskAriaLabel", "resizeStart", "resizeDue"])(
    "does not replace timestamps or the picker zone after a same-day drag on %s",
    (handle) => {
      renderBar(
        {
          ...scheduledTask("2026-09-02T12:15:00", "2026-09-05T15:00:00"),
          dueDateTimeZone: "America/Los_Angeles",
        },
        false,
      );
      fireEvent.pointerDown(screen.getByRole("button", { name: handle }), {
        clientX: 100,
        button: 0,
      });
      fireEvent.pointerUp(window, { clientX: 110 });
      expect(updateTask).not.toHaveBeenCalled();
    },
  );

  it("resizes one end in the bar's zone without moving the other end", () => {
    renderBar(
      {
        ...scheduledTask("2026-09-02", "2026-09-05"),
        dueDateTimeZone: "America/Los_Angeles",
      },
      false,
    );
    fireEvent.pointerDown(screen.getByRole("button", { name: "resizeStart" }), {
      clientX: 100,
    });
    fireEvent.pointerUp(window, { clientX: 144 });
    expect(updateTask).toHaveBeenLastCalledWith("task-1", {
      startDate: "2026-09-03T07:00:00.000Z",
    });
    fireEvent.pointerDown(screen.getByRole("button", { name: "resizeDue" }), {
      clientX: 100,
    });
    fireEvent.pointerUp(window, { clientX: 144 });
    expect(updateTask).toHaveBeenLastCalledWith("task-1", {
      dueDate: "2026-09-06T07:00:00.000Z",
      dueDateTimeZone: "America/Los_Angeles",
    });
  });

  it("records the picker zone when dragging a task to new dates", () => {
    renderBar(scheduledTask("2026-09-02", "2026-09-05"), false);
    fireEvent.pointerDown(
      screen.getByRole("button", { name: "taskAriaLabel" }),
      { clientX: 100, button: 0 },
    );
    fireEvent.pointerUp(window, { clientX: 144 });
    expect(updateTask).toHaveBeenLastCalledWith("task-1", {
      startDate: parseISO("2026-09-03").toISOString(),
      dueDate: parseISO("2026-09-06").toISOString(),
      dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it("leaves an existing due date untouched when resizing only the start", () => {
    renderBar(scheduledTask("2026-09-02", "2026-09-05T13:30:00Z"), false);
    fireEvent.pointerDown(screen.getByRole("button", { name: "resizeStart" }), {
      clientX: 100,
    });
    fireEvent.pointerUp(window, { clientX: 144 });
    expect(updateTask).toHaveBeenLastCalledWith("task-1", {
      startDate: parseISO("2026-09-03").toISOString(),
    });
  });

  it("draws a short phone bar's title beside it without resize handles", () => {
    const { container } = renderBar(
      scheduledTask("2026-09-02", "2026-09-03"),
      true,
    );

    expect(screen.queryByRole("button", { name: "resizeStart" })).toBeNull();
    expect(screen.queryByRole("button", { name: "resizeDue" })).toBeNull();
    const title = screen
      .getByRole("button", { name: "taskAriaLabel" })
      .querySelector("span");
    expect(title?.textContent).toBe("Short task");
    expect(title?.classList.contains("gantt:sr-only")).toBe(true);
    const beside = container.querySelector<HTMLElement>(
      'span[aria-hidden="true"]',
    );
    expect(beside?.textContent).toBe("Short task");
    expect(beside?.style.gridColumn).toBe("4 / 11");
  });

  it("keeps the title inside a short phone bar that reaches the end of the timeline", () => {
    const { container } = renderBar(
      scheduledTask("2026-09-09", "2026-09-10"),
      true,
    );

    expect(container.querySelector('span[aria-hidden="true"]')).toBeNull();
    const title = screen
      .getByRole("button", { name: "taskAriaLabel" })
      .querySelector("span");
    expect(title?.textContent).toBe("Short task");
    expect(title?.classList.contains("gantt:sr-only")).toBe(false);
  });

  it("keeps resize handles and the inline title on wide phone bars and on desktop", () => {
    renderBar(scheduledTask("2026-09-02", "2026-09-05"), true);
    expect(screen.getByRole("button", { name: "resizeStart" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "resizeDue" })).toBeTruthy();
    cleanup();

    const { container } = renderBar(
      scheduledTask("2026-09-02", "2026-09-02"),
      false,
    );
    expect(screen.getByRole("button", { name: "resizeStart" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "resizeDue" })).toBeTruthy();
    expect(container.querySelector('span[aria-hidden="true"]')).toBeNull();
  });
});
