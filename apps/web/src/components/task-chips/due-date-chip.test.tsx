import { act, cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type Task from "@/types/task";
import { DueDateChip } from "./due-date-chip";

vi.mock("@/components/task/task-due-date-popover", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/lib/i18n", () => ({ i18n: { language: "en-US" } }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("does not render a blank date button for an invalid date", () => {
  render(<DueDateChip task={{ dueDate: "2026-02-31" } as Task} />);
  expect(screen.queryByRole("button")).toBeNull();
});

it("updates open cards at the selected midnight, even when the viewer is abroad", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-04-06T16:59:59Z"));
  const task = {
    dueDate: "2026-04-05T17:00:00Z",
    dueDateTimeZone: "Asia/Bangkok",
  } as Task;
  render(
    <>
      <DueDateChip task={task} />
      <DueDateChip task={task} />
    </>,
  );
  expect(screen.getAllByText("tasks:due.today")).toHaveLength(2);
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getAllByText("tasks:due.overdueDays")).toHaveLength(2);
});

it("removes the overdue text as well as the warning color when a task is completed", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 14, 12));
  const task = { dueDate: "2026-10-13" } as Task;
  const { rerender } = render(<DueDateChip task={task} />);
  expect(screen.getByRole("button")).toHaveTextContent("tasks:due.overdueDays");

  rerender(<DueDateChip task={task} isCompleted />);
  expect(screen.getByRole("button")).toHaveTextContent("Oct 13");
  expect(screen.getByRole("button")).not.toHaveClass("text-due-overdue");
});

it("keeps the picker's due day after a time zone change", () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  try {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 12));
    const task = { dueDate: "2026-12-01T07:00:00.000Z" } as Task;
    const { rerender } = render(<DueDateChip task={task} />);
    expect(screen.getByRole("button")).toHaveTextContent("tasks:due.today");
    rerender(
      <DueDateChip task={{ ...task, dueDateTimeZone: "America/Phoenix" }} />,
    );
    expect(screen.getByRole("button")).toHaveTextContent("tasks:due.tomorrow");
  } finally {
    vi.unstubAllEnvs();
  }
});
