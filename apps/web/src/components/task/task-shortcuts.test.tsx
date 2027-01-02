import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { shortcutRegistry } from "@/lib/shortcuts/registry";
import { ShortcutTestWrapper } from "@/lib/shortcuts/shortcut-test-wrapper";
import { useRelationPickerStore } from "./task-relation-picker-store";
import { TaskShortcuts } from "./task-shortcuts";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  updateAssignee: vi.fn(),
  updateDueDate: vi.fn(),
  writeText: vi.fn(),
  message: vi.fn(),
  error: vi.fn(),
  canUpdateTasks: vi.fn(),
  canAssignTasks: vi.fn(),
  task: {
    id: "task-1",
    number: 42,
    title: "Fix login",
    description: "Steps to reproduce",
    dueDate: "2026-10-20T00:00:00.000Z",
    userId: null,
  } as Record<string, unknown> | undefined,
  relations: [
    {
      id: "parent-link",
      sourceTaskId: "parent-1",
      sourceTask: { id: "parent-1", projectId: "project-2" },
      targetTaskId: "task-1",
      relationType: "subtask",
    },
    {
      id: "child-link",
      sourceTaskId: "task-1",
      targetTaskId: "child-1",
      targetTask: { id: "child-1", projectId: "project-3" },
      relationType: "subtask",
    },
  ],
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/hooks/mutations/task/use-update-task-assignee", () => ({
  useUpdateTaskAssignee: () => ({ mutateAsync: mocks.updateAssignee }),
}));
vi.mock("@/hooks/mutations/task/use-update-task-due-date", () => ({
  useUpdateTaskDueDate: () => ({ mutateAsync: mocks.updateDueDate }),
}));
vi.mock("@/hooks/queries/task/use-get-task", () => ({
  default: () => ({ data: mocks.task }),
}));
vi.mock("@/hooks/queries/project/use-get-project", () => ({
  default: () => ({ data: { slug: "KAN" } }),
}));
vi.mock("@/hooks/queries/project/use-get-projects", () => ({
  default: () => ({ data: [] }),
}));
vi.mock("@/hooks/queries/workspace/use-workspace-by-id", () => ({
  default: () => undefined,
}));
vi.mock(
  "@/hooks/queries/github-integration/use-get-github-integration",
  () => ({
    default: () => ({ data: undefined }),
  }),
);
vi.mock("@/hooks/queries/gitea-integration/use-get-gitea-integration", () => ({
  default: () => ({ data: undefined }),
}));
vi.mock(
  "@/hooks/queries/gitlab-integration/use-get-gitlab-integration",
  () => ({
    default: () => ({ data: undefined }),
  }),
);
vi.mock("@/hooks/queries/task-relation/use-get-task-relations", () => ({
  default: () => ({ data: mocks.relations }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canUpdateTasks: mocks.canUpdateTasks,
    canAssignTasks: mocks.canAssignTasks,
  }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { message: mocks.message, error: mocks.error },
}));

const onStatus = vi.fn();

function renderTaskShortcuts(enabled = true, fields?: ReactNode) {
  return render(
    <ShortcutTestWrapper>
      <div data-task-view>
        <button type="button" data-task-action="status" onClick={onStatus} />
        {fields}
      </div>
      <TaskShortcuts
        taskId="task-1"
        projectId="project-1"
        workspaceId="workspace-1"
        enabled={enabled}
      />
    </ShortcutTestWrapper>,
  );
}

function press(init: KeyboardEventInit) {
  fireEvent.keyDown(document, init);
}

beforeEach(() => {
  mocks.canUpdateTasks.mockReturnValue(true);
  mocks.canAssignTasks.mockReturnValue(true);
  mocks.updateAssignee.mockResolvedValue({});
  mocks.updateDueDate.mockResolvedValue({});
  mocks.writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: mocks.writeText },
  });
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (
    this: Element,
  ) {
    return (this.closest("[hidden]")
      ? []
      : [new DOMRect()]) as unknown as DOMRectList;
  });
});

afterEach(() => {
  cleanup();
  shortcutRegistry.reset();
  useRelationPickerStore.getState().clear();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("TaskShortcuts", () => {
  it("targets only a visible status control in the task view", () => {
    const other = vi.fn();
    render(
      <>
        <button type="button" data-task-action="status" onClick={other} />
        <div data-task-view hidden>
          <button type="button" data-task-action="status" onClick={other} />
        </div>
      </>,
    );
    const { container } = renderTaskShortcuts();
    press({ key: "s", code: "KeyS" });
    expect(onStatus).toHaveBeenCalledOnce();
    container.hidden = true;
    press({ key: "s", code: "KeyS" });
    expect(onStatus).toHaveBeenCalledOnce();
    expect(other).not.toHaveBeenCalled();
  });

  it("selects the whole title for renaming", () => {
    const { container } = renderTaskShortcuts(
      true,
      <textarea data-task-action="title" defaultValue="Fix login" />,
    );
    press({ key: "R", code: "KeyR", shiftKey: true });
    const field = container.querySelector("textarea")!;
    expect(field).toHaveFocus();
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(field.value.length);
  });

  it("focuses the description editor past its file input", () => {
    const { container } = renderTaskShortcuts(
      true,
      <section data-task-action="description">
        <input type="file" />
        <div className="ProseMirror" contentEditable />
      </section>,
    );
    press({ key: "I", code: "KeyI", ctrlKey: true, shiftKey: true });
    expect(container.querySelector(".ProseMirror")).toHaveFocus();
  });

  it("assigns the task to the current user", async () => {
    renderTaskShortcuts();

    press({ key: "i", code: "KeyI" });
    await act(async () => {});

    expect(mocks.updateAssignee).toHaveBeenCalledWith({
      task: expect.objectContaining({ id: "task-1" }),
      change: { add: "user-1" },
    });
    expect(mocks.message).toHaveBeenCalledWith("tasks:shortcuts.assignedToMe", {
      icon: expect.anything(),
    });
  });

  it("removes the due date", async () => {
    renderTaskShortcuts();

    press({ key: "D", code: "KeyD", ctrlKey: true, shiftKey: true });
    await act(async () => {});

    expect(mocks.updateDueDate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "task-1", dueDate: null }),
    );
  });

  it("copies the task ID, title and Markdown", async () => {
    renderTaskShortcuts();

    press({ key: ".", code: "Period", ctrlKey: true });
    press({ key: '"', code: "Quote", ctrlKey: true, shiftKey: true });
    press({ key: "ç", code: "KeyC", ctrlKey: true, altKey: true });
    await act(async () => {});

    expect(mocks.writeText.mock.calls).toEqual([
      ["KAN-42"],
      ["Fix login"],
      ["# Fix login\n\nSteps to reproduce"],
    ]);
  });

  it("reports a clipboard failure", async () => {
    mocks.writeText.mockRejectedValue(new Error("Denied"));
    renderTaskShortcuts();

    press({ key: ".", code: "Period", ctrlKey: true });
    await act(async () => {});

    expect(mocks.message).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith("tasks:shortcuts.copyFailed");
  });

  it("opens the relation picker in blocked by mode", () => {
    renderTaskShortcuts();

    press({ key: "m", code: "KeyM" });
    press({ key: "b", code: "KeyB" });

    expect(useRelationPickerStore.getState().request).toEqual({
      taskId: "task-1",
      mode: "blockedBy",
    });
  });

  it("opens the parent task and the first subtask", () => {
    renderTaskShortcuts();

    press({ key: "ArrowUp", code: "ArrowUp", ctrlKey: true, shiftKey: true });
    press({
      key: "ArrowDown",
      code: "ArrowDown",
      ctrlKey: true,
      shiftKey: true,
    });

    expect(
      mocks.navigate.mock.calls.map(([options]) => options.params),
    ).toEqual([
      {
        workspaceId: "workspace-1",
        projectId: "project-2",
        taskId: "parent-1",
      },
      {
        workspaceId: "workspace-1",
        projectId: "project-3",
        taskId: "child-1",
      },
    ]);
  });

  it("keeps copy shortcuts but blocks edits without update permission", async () => {
    mocks.canUpdateTasks.mockReturnValue(false);
    renderTaskShortcuts();

    press({ key: "s", code: "KeyS" });
    press({ key: "m", code: "KeyM" });
    press({ key: "b", code: "KeyB" });
    press({ key: ".", code: "Period", ctrlKey: true });
    await act(async () => {});

    expect(onStatus).not.toHaveBeenCalled();
    expect(useRelationPickerStore.getState().request).toBeNull();
    expect(mocks.writeText).toHaveBeenCalledWith("KAN-42");
  });

  it("does not assign without assign permission", async () => {
    mocks.canAssignTasks.mockReturnValue(false);
    renderTaskShortcuts();

    press({ key: "i", code: "KeyI" });
    await act(async () => {});

    expect(mocks.updateAssignee).not.toHaveBeenCalled();
  });

  it("stays off while the task view is closed", async () => {
    renderTaskShortcuts(false);

    press({ key: "s", code: "KeyS" });
    press({ key: ".", code: "Period", ctrlKey: true });
    await act(async () => {});

    expect(onStatus).not.toHaveBeenCalled();
    expect(mocks.writeText).not.toHaveBeenCalled();
  });
});
