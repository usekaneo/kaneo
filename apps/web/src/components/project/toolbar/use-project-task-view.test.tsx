import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import { useProjectTaskView } from "./use-project-task-view";

const state = vi.hoisted(() => ({ includeSubtasks: false }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/queries/task/use-description-matches", () => ({
  useDescriptionMatches: () => ({ ids: new Set() }),
}));
vi.mock("@/hooks/use-task-filters-with-labels-support", () => ({
  useTaskFiltersWithLabelsSupport: () => ({
    includeSubtasks: state.includeSubtasks,
    filters: { priority: ["high"] },
    filteredProject: null,
  }),
}));
vi.mock("@/components/project/task-filters/use-task-filter-options", () => ({
  useTaskFilterOptions: () => ({
    members: [{ userId: "member", user: { name: "Member" } }],
    labels: [{ id: "label", name: "Label", color: "red" }],
    customFields: [],
    usedCustomFieldValues: {},
  }),
}));

const task = (id: string, priority: string, isSubtask = false) =>
  ({
    id,
    title: id,
    priority,
    isSubtask,
    status: "todo",
    userId: "member",
    labels: [{ id: "label", name: "Label", color: "red" }],
  }) as Task;
const project = {
  id: "project",
  columns: [
    {
      id: "todo",
      name: "Todo",
      isFinal: false,
      tasks: [task("parent", "high"), task("child", "high", true)],
    },
  ],
  plannedTasks: [task("planned", "low")],
  archivedTasks: [task("archived", "urgent")],
} as unknown as ProjectWithTasks;

it("counts scheduled tasks independently of the selected priority and respects subtask visibility", () => {
  const { result, rerender } = renderHook(() =>
    useProjectTaskView({
      project,
      projectId: "project",
      workspaceId: "workspace",
      scope: "schedule",
    }),
  );
  const count = (subject: string, value: string) =>
    result.current.subjects
      .find((item) => item.id === subject)
      ?.options.find((option) => option.value === value)?.count;
  expect(count("priority", "high")).toBe(1);
  expect(count("priority", "low")).toBe(1);

  state.includeSubtasks = true;
  rerender();
  expect(count("priority", "high")).toBe(2);
  expect(count("assignee", "member")).toBe(3);
  expect(count("labels", "label")).toBe(3);
  expect(count("status", "todo")).toBe(3);

  state.includeSubtasks = false;
  rerender();
  expect(count("priority", "high")).toBe(1);
});
