import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vite-plus/test";
import { preloadNamespaces } from "@/lib/i18n";
import { TaskProgressBadges } from "./task-progress-badges";

const preferences = vi.hoisted(() => ({ showTaskItemCounts: true }));
vi.mock("@/store/user-preferences", () => ({
  useUserPreferencesStore: (select: (state: typeof preferences) => boolean) =>
    select(preferences),
}));

beforeAll(() => preloadNamespaces("en-US"));
afterEach(() => {
  cleanup();
  preferences.showTaskItemCounts = true;
});

it("keeps subtask progress visible when checklist counts are turned off", () => {
  const task = {
    description: "- [x] One\n- [ ] Two\n- [ ] Three",
    subtaskCounts: { completed: 2, total: 2 },
  };
  const { rerender } = render(<TaskProgressBadges task={task} asText />);
  expect(screen.getByTitle("2 of 2 subtasks completed")).toHaveTextContent(
    "2/2",
  );
  expect(
    screen.getByTitle("1 of 3 checklist items completed"),
  ).toHaveTextContent("1/3");

  preferences.showTaskItemCounts = false;
  rerender(<TaskProgressBadges task={task} asText />);
  expect(screen.queryByTitle(/checklist items completed/)).toBeNull();
  expect(screen.getByTitle("2 of 2 subtasks completed")).toBeVisible();
});

it.each([
  { description: "- [x] Truncated", descriptionDeferred: true },
  { description: "- [x] One\n".repeat(10000), descriptionDeferred: false },
])(
  "hides partial checklist counts when descriptionDeferred=$descriptionDeferred",
  (task) => {
    render(
      <TaskProgressBadges
        asText
        task={{ ...task, subtaskCounts: { completed: 1, total: 2 } }}
      />,
    );
    expect(screen.queryByTitle(/checklist item/)).toBeNull();
    expect(screen.getByTitle("1 of 2 subtasks completed")).toBeVisible();
  },
);
