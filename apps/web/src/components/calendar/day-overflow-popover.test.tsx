import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import * as format from "@/lib/format";
import DayOverflowPopover from "./day-overflow-popover";

vi.mock("@/lib/i18n", () => ({ i18n: { language: "en-US" } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("defers task dates until open and uses the latest tasks on reopen", async () => {
  const formatTaskDate = vi.spyOn(format, "formatDateShort");
  const day = new Date(2026, 7, 2);
  const task = {
    id: "draft",
    title: "Draft",
    status: "to-do",
    number: null,
    scheduleStart: day,
    scheduleEnd: new Date(2026, 7, 3),
  };
  const props = { day, hiddenCount: 1, onOpenTask: vi.fn() };
  const { rerender } = render(<DayOverflowPopover {...props} tasks={[task]} />);
  const trigger = screen.getByRole("button");
  expect(formatTaskDate).not.toHaveBeenCalled();

  fireEvent.click(trigger);
  const row = await screen.findByRole("button", { name: /Draft/ });
  expect(row).toHaveTextContent("Aug 2 – Aug 3");
  expect(formatTaskDate).toHaveBeenCalledWith(task.scheduleEnd);

  formatTaskDate.mockClear();
  fireEvent.keyDown(row, { key: "Escape" });
  expect(screen.queryByText("Draft")).toBeNull();
  expect(props.onOpenTask).not.toHaveBeenCalled();
  expect(formatTaskDate).not.toHaveBeenCalled();

  const next = { ...task, id: "review", title: "Review", number: 7 };
  rerender(<DayOverflowPopover {...props} tasks={[next]} projectSlug="KAN" />);
  expect(formatTaskDate).not.toHaveBeenCalled();

  fireEvent.click(trigger);
  const review = await screen.findByRole("button", { name: /Review/ });
  expect(review).toHaveTextContent("KAN-7");
  formatTaskDate.mockClear();
  fireEvent.click(review);
  expect(props.onOpenTask).toHaveBeenCalledExactlyOnceWith("review");
  expect(screen.queryByText("Review")).toBeNull();
  expect(formatTaskDate).not.toHaveBeenCalled();
});
