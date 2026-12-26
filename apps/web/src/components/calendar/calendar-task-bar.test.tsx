import enUS from "@i18n/en-US.json";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createInstance } from "i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import CalendarTaskBar from "./calendar-task-bar";

afterEach(cleanup);

// Formats from local parts, so the expected label does not move with the
// runner's timezone the way toISOString would.
vi.mock("@/lib/format", () => ({
  formatDateShort: (value: Date) =>
    [
      value.getFullYear(),
      String(value.getMonth() + 1).padStart(2, "0"),
      String(value.getDate()).padStart(2, "0"),
    ].join("-"),
}));

const translations = createInstance();
void translations.init({
  lng: "en-US",
  resources: { "en-US": enUS },
  interpolation: { escapeValue: false },
  initAsync: false,
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: translations.t }),
}));

const segment = {
  task: {
    id: "t1",
    title: "Design review",
    number: 12,
    status: "in-review",
    subtasks: [{ id: "child", title: "Child" }],
    scheduleStart: new Date(2026, 7, 10),
    scheduleEnd: new Date(2026, 7, 12),
  },
  lane: 0,
  columnStart: 1,
  columnEnd: 4,
  continuesBefore: false,
  continuesAfter: false,
};

it("announces a grouped range and opens its parent without starting a drag", () => {
  const onOpenTask = vi.fn();
  const onStartDrag = vi.fn();
  render(
    <CalendarTaskBar
      segment={segment}
      projectSlug="KAN"
      onOpenTask={onOpenTask}
      onStartDrag={onStartDrag}
    />,
  );

  const card = screen.getByRole("button");
  expect(card).toHaveAccessibleName(
    "Design review, 2026-08-10 – 2026-08-12: open task",
  );
  expect(card).toContainElement(screen.getByText("Child"));
  expect(card).toHaveAttribute("draggable", "false");
  fireEvent.dragStart(card);
  expect(onStartDrag).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Child"));
  expect(onOpenTask).toHaveBeenCalledExactlyOnceWith("t1");
});
