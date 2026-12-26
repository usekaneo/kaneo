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

it("counts tasks in each view independently of filters and honors subtask visibility", () => {
  type ViewProps = Pick<
    Parameters<typeof useProjectTaskView>[0],
    "project" | "scope"
  >;
  const initialProps: ViewProps = { project, scope: "schedule" };
  const { result, rerender } = renderHook(
    (props: ViewProps) =>
      useProjectTaskView({
        ...props,
        projectId: "project",
        workspaceId: "workspace",
      }),
    { initialProps },
  );
  const count = (subject: string, value: string) =>
    result.current.subjects
      .find((item) => item.id === subject)
      ?.options.find((option) => option.value === value)?.count;
  expect(count("priority", "high")).toBe(1);
  expect(count("priority", "low")).toBe(1);

  state.includeSubtasks = true;
  rerender({ project, scope: "schedule" });
  expect(count("priority", "high")).toBe(2);
  expect(count("assignee", "member")).toBe(3);
  expect(count("labels", "label")).toBe(3);
  expect(count("status", "todo")).toBe(3);

  state.includeSubtasks = false;
  rerender({ project, scope: "board" });
  expect(count("priority", "high")).toBe(1);
  expect(count("assignee", "member")).toBe(1);

  rerender({ project, scope: "backlog" });
  expect(count("priority", "low")).toBe(1);
  expect(count("priority", "urgent")).toBe(1);
  expect(count("priority", "high")).toBeUndefined();

  rerender({ project: null, scope: "board" });
  expect(count("priority", "high")).toBeUndefined();
});
