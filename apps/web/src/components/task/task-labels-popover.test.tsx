import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type Task from "@/types/task";
import TaskLabelsPopover from "./task-labels-popover";

const { createLabel, attachLabel } = vi.hoisted(() => ({
  createLabel: vi.fn(),
  attachLabel: vi.fn(),
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    t: (key: string, values?: { name?: string }) =>
      values?.name ? `${key} ${values.name}` : key,
  }),
}));
vi.mock("@/hooks/mutations/label/use-create-label", () => ({
  default: () => ({ mutateAsync: createLabel }),
}));
vi.mock("@/hooks/mutations/label/use-attach-label-to-task", () => ({
  default: () => ({ mutateAsync: attachLabel }),
}));
vi.mock("@/hooks/mutations/label/use-detach-label-from-task", () => ({
  default: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/queries/label/use-get-labels-by-task", () => ({
  default: () => ({ data: [] }),
}));
vi.mock("@/hooks/queries/label/use-get-labels-by-workspace", () => ({
  default: () => ({ data: [] }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canUpdateLabels: () => true,
    canCreateLabels: () => true,
  }),
}));

beforeEach(() => {
  createLabel.mockReset().mockResolvedValue({ id: "label-1" });
  attachLabel.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

async function openColorStep() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TaskLabelsPopover
        task={{ id: "task-1", projectId: "project-1" } as Task}
        workspaceId="workspace-1"
      >
        <button type="button">open</button>
      </TaskLabelsPopover>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText("open"));
  fireEvent.change(
    await screen.findByPlaceholderText(
      "tasks:popover.labels.searchPlaceholder",
    ),
    { target: { value: "design" } },
  );
  fireEvent.click(
    await screen.findByText("tasks:popover.labels.create design"),
  );
  return screen.findByLabelText("settings:workspaceLabels.customColor");
}

const submit = () =>
  fireEvent.click(screen.getByText("settings:workspaceLabels.useColor"));

it("creates a label with a custom color and adds it to the task", async () => {
  fireEvent.change(await openColorStep(), { target: { value: "1D4ED8" } });
  submit();

  await waitFor(() =>
    expect(attachLabel).toHaveBeenCalledWith({
      labelId: "label-1",
      taskId: "task-1",
    }),
  );
  expect(createLabel).toHaveBeenCalledWith({
    name: "design",
    color: "#1d4ed8",
    workspaceId: "workspace-1",
  });
});

it("asks for a valid hex color before creating the label", async () => {
  fireEvent.change(await openColorStep(), { target: { value: "#12" } });
  submit();

  expect(
    await screen.findByText("settings:workspaceLabels.colorInvalid"),
  ).toBeInTheDocument();
  expect(createLabel).not.toHaveBeenCalled();
});
