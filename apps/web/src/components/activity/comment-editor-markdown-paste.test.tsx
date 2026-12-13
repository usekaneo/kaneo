import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { Extension } from "@tiptap/core";
import TaskItem from "@tiptap/extension-task-item";
import type { Editor } from "@tiptap/react";
import { EditorView } from "@tiptap/pm/view";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import CommentEditor from "./comment-editor";

const mocks = vi.hoisted(() => ({
  t: (key: string) => key,
  editors: [] as unknown[],
  render: vi.fn(),
}));

vi.mock("@tiptap/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tiptap/react")>();
  return {
    ...actual,
    useEditor: (...args: Parameters<typeof actual.useEditor>) => {
      mocks.render();
      const editor = actual.useEditor(...args);
      if (editor && !mocks.editors.includes(editor)) mocks.editors.push(editor);
      return editor;
    },
  };
});

function inert(name: string) {
  return Extension.create({ name });
}

vi.mock("@/components/task/extensions/shiki-code-block", () => ({
  ShikiCodeBlock: inert("shikiCodeBlockStub"),
}));
vi.mock("@/components/task/extensions/mermaid-block", () => ({
  MermaidBlock: inert("mermaidBlockStub"),
}));
vi.mock("@/components/task/extensions/embed-block", () => ({
  EmbedBlock: inert("embedBlockStub"),
}));
vi.mock("@/components/task/extensions/attachment-card", () => ({
  AttachmentCard: inert("attachmentCardStub"),
}));
vi.mock("@/components/task/extensions/kaneo-issue-link", () => ({
  KaneoIssueLink: inert("kaneoIssueLinkStub"),
}));
vi.mock("@/components/task/extensions/mention-suggestion", () => ({
  MentionSuggestion: inert("mentionSuggestionStub"),
}));
vi.mock("@/components/task/extensions/task-item-with-checkbox", () => ({
  TaskItemWithCheckbox: TaskItem,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mocks.t }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: undefined }),
}));
vi.mock(
  "@/hooks/queries/workspace-users/use-get-active-workspace-users",
  () => ({
    useGetActiveWorkspaceUsers: () => ({ data: undefined }),
  }),
);
vi.mock("@/hooks/queries/workspace-users/use-get-project-members", () => ({
  default: () => ({ data: undefined }),
}));
vi.mock("@/lib/toast", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  },
}));
vi.mock("@/lib/upload-task-image", () => ({ uploadTaskImage: vi.fn() }));
vi.mock("@/lib/shiki-highlighter", () => ({
  getSharedShikiHighlighter: () => new Promise(() => {}),
}));

function latestEditor() {
  return mocks.editors[mocks.editors.length - 1] as Editor;
}

function pasteText(editor: Editor, text: string) {
  fireEvent.paste(editor.view.dom, {
    clipboardData: {
      files: [],
      getData: (type: string) => (type === "text/plain" ? text : ""),
    },
  });
}

beforeEach(() => {
  mocks.editors.length = 0;
});

describe("CommentEditor drafts", () => {
  it("keeps the slash menu in the scrolling pane when the caret reflows", async () => {
    const coords = vi
      .spyOn(EditorView.prototype, "coordsAtPos")
      .mockReturnValue({ left: 80, right: 80, top: 100, bottom: 120 });
    const width = vi
      .spyOn(document.documentElement, "clientWidth", "get")
      .mockReturnValue(800);
    const height = vi
      .spyOn(document.documentElement, "clientHeight", "get")
      .mockReturnValue(700);
    const { getByTestId, unmount } = render(
      <div data-testid="pane" style={{ overflowY: "auto" }}>
        <CommentEditor onChange={vi.fn()} />
      </div>,
    );
    try {
      const pane = getByTestId("pane");
      pane.querySelector<HTMLElement>(
        ".kaneo-comment-editor-shell",
      )!.style.position = "relative";
      Object.defineProperties(pane, {
        clientWidth: { value: 500 },
        clientHeight: { value: 300 },
      });
      pane.getBoundingClientRect = () => new DOMRect(0, 60, 500, 300);
      await waitFor(() => expect(latestEditor()).toBeDefined());
      act(() => {
        latestEditor().commands.insertContent("/");
      });
      const menu = pane.querySelector<HTMLElement>(".kaneo-tiptap-slash-menu")!;
      Object.defineProperty(menu, "offsetHeight", { value: 140 });
      await waitFor(() => expect(menu.style.top).toBe("128px"));
      expect(menu.style.left).toBe("80px");

      // There is still space below in the window, but not inside the pane.
      coords.mockReturnValue({ left: 28, right: 28, top: 300, bottom: 320 });
      width.mockReturnValue(550);
      fireEvent.resize(window);
      await waitFor(() => expect(menu.style.left).toBe("28px"));
      expect(menu.style.top).toBe("152px");
    } finally {
      unmount();
      coords.mockRestore();
      width.mockRestore();
      height.mockRestore();
    }
  });

  it("restores unsaved text when the editor is recreated", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <CommentEditor onChange={onChange} placeholder="first" />,
    );
    await waitFor(() => expect(latestEditor()).toBeDefined());
    const first = latestEditor();
    await act(async () => {
      first.commands.insertContent("выдача выдача");
    });
    expect(onChange).toHaveBeenLastCalledWith("выдача выдача");
    rerender(<CommentEditor onChange={onChange} placeholder="second" />);
    expect(latestEditor()).not.toBe(first);
    expect(latestEditor().getText()).toBe("выдача выдача");
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("does not rerender on plain text edits after closing the slash menu", async () => {
    const coords = vi
      .spyOn(EditorView.prototype, "coordsAtPos")
      .mockReturnValue({
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
      });
    try {
      const onChange = vi.fn();
      const { container } = render(<CommentEditor onChange={onChange} />);
      await waitFor(() => expect(latestEditor()).toBeDefined());
      const editor = latestEditor();
      const type = (text: string) =>
        act(() => {
          editor.commands.insertContent(text);
        });
      type("/");
      expect(
        container.querySelector(".kaneo-tiptap-slash-menu"),
      ).not.toBeNull();
      type(" ");
      expect(container.querySelector(".kaneo-tiptap-slash-menu")).toBeNull();
      mocks.render.mockClear();
      type("выдача");
      type(" выдача");
      expect(mocks.render).not.toHaveBeenCalled();
      expect(onChange).toHaveBeenLastCalledWith("/ выдача выдача");
    } finally {
      coords.mockRestore();
    }
  });
});

describe("CommentEditor Markdown paste", () => {
  it.each([
    "Status\n---\n22/tcp ALLOW Anywhere",
    "Status\n\n    22/tcp ALLOW Anywhere",
  ])("inserts %s into the replacement editor", async (text) => {
    const onChange = vi.fn();
    const props = { value: "", onChange, placeholder: "first" };
    const { rerender } = render(<CommentEditor {...props} />);
    await waitFor(() => expect(latestEditor()).toBeDefined());
    const firstEditor = latestEditor();

    rerender(<CommentEditor {...props} placeholder="second" />);
    const currentEditor = latestEditor();
    expect(currentEditor).not.toBe(firstEditor);
    expect(firstEditor.isDestroyed).toBe(true);
    await act(async () => {});

    pasteText(currentEditor, text);

    expect(currentEditor.getText()).toContain("22/tcp ALLOW Anywhere");
    expect(currentEditor.getHTML()).toContain(
      text.includes("---") ? "<h2>Status</h2>" : "<pre",
    );
    expect(onChange).toHaveBeenCalledWith(
      expect.stringContaining("22/tcp ALLOW Anywhere"),
    );
  });

  it("keeps Markdown-like text literal in the replacement editor's code block", async () => {
    const onChange = vi.fn();
    const props = { value: "", onChange, placeholder: "first" };
    const { rerender } = render(<CommentEditor {...props} />);
    await waitFor(() => expect(latestEditor()).toBeDefined());
    const firstEditor = latestEditor();

    rerender(<CommentEditor {...props} placeholder="second" />);
    const currentEditor = latestEditor();
    expect(firstEditor.isDestroyed).toBe(true);
    await act(async () => {});
    act(() => {
      currentEditor.commands.setCodeBlock();
    });
    onChange.mockClear();
    const text = "Status\n---\n    22/tcp ALLOW Anywhere";

    pasteText(currentEditor, text);

    expect(currentEditor.getText()).toBe(text);
    expect(currentEditor.getHTML()).not.toContain("<h2>");
    expect(currentEditor.getHTML()).toContain("<pre");
    expect(onChange).toHaveBeenCalledWith(expect.stringContaining(text));
  });
});
