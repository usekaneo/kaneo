import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import MonthAgenda from "./month-agenda";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/lib/format", () => ({
  formatDate: () => "August 10",
  formatDateShort: () => "August 10",
}));
afterEach(cleanup);

it("opens the parent from its child in the agenda", () => {
  const task = {
    id: "parent",
    title: "Parent",
    number: 1,
    status: "to-do",
    scheduleStart: new Date(2026, 7, 10),
    scheduleEnd: new Date(2026, 7, 10),
    subtasks: [{ id: "child", title: "Child" }],
  };
  const onOpenTask = vi.fn();
  render(
    <MonthAgenda
      tasks={[task]}
      visibleMonth={new Date(2026, 7, 1)}
      onOpenTask={onOpenTask}
    />,
  );
  const parentButton = screen.getByText("Parent").closest("button");
  expect(parentButton).toContainElement(screen.getByText("Child"));
  fireEvent.click(screen.getByText("Child"));
  expect(onOpenTask).toHaveBeenCalledWith("parent");
});
