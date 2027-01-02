import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type Task from "@/types/task";
import TaskAssigneePopover from "./task-assignee-popover";

const mocks = vi.hoisted(() => ({
  update: vi.fn(async () => undefined),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/mutations/task/use-update-task-assignee", () => ({
  useUpdateTaskAssignee: () => ({ mutateAsync: mocks.update }),
}));
vi.mock("@/hooks/queries/workspace-users/use-get-project-members", () => ({
  default: () => ({
    data: ["Ada", "Ben", "Cleo"].map((name) => ({
      id: name.toLowerCase(),
      name,
      image: null,
    })),
  }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({ canAssignTasks: () => true }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const task = {
  id: "task",
  projectId: "project",
  userId: "ada",
  assignees: [
    { id: "ada", name: "Ada", image: null },
    { id: "ben", name: "Ben", image: null },
  ],
} as Task;

it("adds and removes people one at a time without closing", async () => {
  render(
    <TaskAssigneePopover task={task} workspaceId="workspace">
      <button type="button">open</button>
    </TaskAssigneePopover>,
  );
  fireEvent.click(screen.getByText("open"));

  const ben = await screen.findByRole("option", { name: /Ben/ });
  expect(ben).toHaveAttribute("aria-current", "true");
  fireEvent.click(ben);
  expect(mocks.update).toHaveBeenLastCalledWith({
    task,
    change: { remove: "ben" },
  });

  fireEvent.click(screen.getByRole("option", { name: /Cleo/ }));
  expect(mocks.update).toHaveBeenLastCalledWith({
    task,
    change: { add: "cleo" },
  });

  fireEvent.click(screen.getByRole("option", { name: /unassigned/ }));
  expect(mocks.update).toHaveBeenLastCalledWith({
    task,
    change: { clear: true },
  });
});
