import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Extension } from "@tiptap/core";
import TaskItem from "@tiptap/extension-task-item";
import { EditorView } from "@tiptap/pm/view";
import type { Editor } from "@tiptap/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { toast } from "@/lib/toast";
import { uploadTaskImage } from "@/lib/upload-task-image";
import CommentEditor from "./comment-editor";

const mocks = vi.hoisted(() => ({
  t: (key: string) => key,
  editors: [] as unknown[],
}));

vi.mock("@tiptap/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tiptap/react")>();
  return {
    ...actual,
    useEditor: (...args: Parameters<typeof actual.useEditor>) => {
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

const uploadMock = vi.mocked(uploadTaskImage);
const toastError = vi.mocked(toast.error);

const asset = {
  url: "/api/asset/asset-9",
  alt: "paste",
  filename: "paste.png",
  kind: "image" as const,
  mimeType: "image/png",
  size: 18,
};

function latestEditor() {
  return mocks.editors[mocks.editors.length - 1] as Editor;
}

function pasteFile(editor: Editor) {
  const file = new File(["fake-image-bytes"], "paste.png", {
    type: "image/png",
  });
  fireEvent.paste(editor.view.dom, {
    clipboardData: { files: [file], getData: () => "" },
  });
}

function deferredUpload() {
  let resolveUpload!: (value: typeof asset) => void;
  const pending = new Promise<typeof asset>((resolve) => {
    resolveUpload = resolve;
  });
  uploadMock.mockReturnValue(pending);
  return () => resolveUpload(asset);
}

// jsdom has no layout, so ProseMirror cannot compute coordinates when a
// command scrolls the selection into view. Browsers are unaffected.
beforeAll(() => {
  vi.spyOn(EditorView.prototype, "coordsAtPos").mockReturnValue({
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  });
});

afterEach(cleanup);

beforeEach(() => {
  mocks.editors.length = 0;
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.dismiss).mockClear();
  uploadMock.mockReset();
});

describe("CommentEditor image upload insertion", () => {
  it("shares the four upload slots and insertion order across rapid selections", async () => {
    const finish: Array<() => void> = [];
    uploadMock.mockImplementation(async ({ file }) => {
      await new Promise<void>((resolve) => finish.push(resolve));
      return { ...asset, url: `/api/asset/${file.name}`, filename: file.name };
    });
    render(<CommentEditor taskId="task-1" onChange={vi.fn()} />);
    await waitFor(() => expect(latestEditor()).toBeDefined());
    const editor = latestEditor();
    for (const names of [
      ["a", "b", "c"],
      ["d", "e"],
    ]) {
      const files = names.map(
        (name) => new File(["bytes"], name + ".png", { type: "image/png" }),
      );
      fireEvent.paste(editor.view.dom, {
        clipboardData: { files, getData: () => "" },
      });
    }
    expect(uploadMock).toHaveBeenCalledTimes(4);
    await act(async () => finish[3]());
    expect(uploadMock).toHaveBeenCalledTimes(5);
    await act(async () => finish[4]());
    expect(editor.getHTML()).not.toContain("d.png");
    await act(async () => {
      finish[0]();
      finish[2]();
      finish[1]();
    });
    expect(editor.getHTML()).toMatch(/a\.png.*b\.png.*c\.png.*d\.png.*e\.png/);
  });

  it("inserts completed files while a later file is still uploading", async () => {
    const finish = deferredUpload();
    uploadMock.mockResolvedValueOnce({ ...asset, url: "/api/asset/first.png" });
    render(<CommentEditor taskId="task-1" onChange={vi.fn()} />);
    await waitFor(() => expect(latestEditor()).toBeDefined());
    const editor = latestEditor();
    const files = ["first.png", "slow.png"].map(
      (name) => new File(["bytes"], name, { type: "image/png" }),
    );
    fireEvent.paste(editor.view.dom, {
      clipboardData: { files, getData: () => "" },
    });
    await act(async () => {});
    expect(editor.getHTML()).toContain("/api/asset/first.png");
    expect(editor.getHTML()).not.toContain(asset.url);
    await act(async () => finish());
    expect(editor.getHTML()).toContain(asset.url);
  });

  it.each(["paste", "picker", "drop"])(
    "keeps %s order for PDFs and images and names the failed file",
    async (source) => {
      let finishFirst!: () => void;
      const first = new Promise<void>((resolve) => {
        finishFirst = resolve;
      });
      uploadMock.mockImplementation(async ({ file }) => {
        if (file.name === "first.pdf") await first;
        if (file.name === "broken.pdf") throw new Error("Rejected");
        return {
          ...asset,
          url: `/api/asset/${file.name}`,
          filename: file.name,
          mimeType: file.type,
          kind: file.type === "image/png" ? "image" : "attachment",
        };
      });
      const files = [
        "first.pdf",
        "broken.pdf",
        "second.png",
        "third.png",
        "last.pdf",
      ].map(
        (name) =>
          new File(["bytes"], name, {
            type: name.endsWith(".png") ? "image/png" : "application/pdf",
          }),
      );
      const onChange = vi.fn();
      const { container } = render(
        <CommentEditor onChange={onChange} taskId="task-1" />,
      );
      await waitFor(() => expect(latestEditor()).toBeDefined());
      const editor = latestEditor();
      if (source === "picker") {
        fireEvent.click(screen.getByLabelText("activity:comment.attachFile"));
        const input =
          container.querySelector<HTMLInputElement>('input[type="file"]')!;
        expect(input.multiple).toBe(true);
        fireEvent.change(input, { target: { files } });
      } else if (source === "drop") {
        const pos = vi
          .spyOn(EditorView.prototype, "posAtCoords")
          .mockReturnValue({ pos: 1, inside: -1 });
        try {
          fireEvent.drop(editor.view.dom, {
            dataTransfer: { files, getData: () => "" },
          });
        } finally {
          pos.mockRestore();
        }
      } else {
        fireEvent.paste(editor.view.dom, {
          clipboardData: { files, getData: () => "" },
        });
      }
      await act(async () => {});
      await act(async () => finishFirst());

      expect(
        uploadMock.mock.calls.map(([request]) => request.file.name),
      ).toEqual(files.map((file) => file.name));
      expect(toastError).toHaveBeenCalledWith("Rejected", {
        description: "broken.pdf",
      });
      expect(onChange).toHaveBeenLastCalledWith(
        expect.stringMatching(
          /first\.pdf[\s\S]*second\.png[\s\S]*third\.png[\s\S]*last\.pdf/,
        ),
      );
      expect(editor.getMarkdown()).not.toContain("broken.pdf");
      expect(screen.getByRole("status")).toHaveTextContent(
        /first\.pdf.*second\.png.*third\.png.*last\.pdf/,
      );
    },
  );

  it("does not add staged files to a replacement project draft", async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const stage = vi.fn(async () => {
      await pending;
      return asset;
    });
    const { rerender } = render(
      <CommentEditor projectId="one" uploadAsset={stage} onChange={vi.fn()} />,
    );
    await waitFor(() => expect(latestEditor()).toBeDefined());
    pasteFile(latestEditor());
    await waitFor(() => expect(stage).toHaveBeenCalledOnce());
    const onChange = vi.fn();
    rerender(
      <CommentEditor projectId="two" uploadAsset={stage} onChange={onChange} />,
    );
    await act(async () => finish());
    expect(latestEditor().getHTML()).not.toContain(asset.url);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("accepts files after entering edit mode and stops the batch on cancel", async () => {
    const resolveUpload = deferredUpload();
    const props = { taskId: "task-1", value: "Original", onChange: vi.fn() };
    const { rerender } = render(<CommentEditor {...props} readOnly />);
    await waitFor(() => expect(latestEditor()).toBeDefined());
    rerender(<CommentEditor {...props} />);
    const files = Array.from(
      { length: 10 },
      (_, i) => new File(["bytes"], `paste-${i}.png`, { type: "image/png" }),
    );
    fireEvent.paste(latestEditor().view.dom, {
      clipboardData: { files, getData: () => "" },
    });
    const started = uploadMock.mock.calls.length;
    expect(started).toBeGreaterThan(0);
    expect(started).toBeLessThan(files.length);
    rerender(<CommentEditor {...props} readOnly />);
    await act(async () => resolveUpload());
    expect(uploadMock).toHaveBeenCalledTimes(started);
    expect(toast.dismiss).toHaveBeenCalledTimes(started);
    expect(latestEditor().getHTML()).not.toContain(asset.url);
    expect(props.onChange).not.toHaveBeenCalled();
  });

  it("ignores a file selection from a picker opened on a previous task", async () => {
    const { container, rerender } = render(
      <CommentEditor taskId="task-1" onChange={vi.fn()} />,
    );
    await waitFor(() => expect(latestEditor()).toBeDefined());
    fireEvent.click(screen.getByLabelText("activity:comment.attachFile"));
    rerender(<CommentEditor taskId="task-2" onChange={vi.fn()} />);
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(["bytes"], "file.pdf")] },
    });
    await act(async () => {});
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it("does not add late files to a cleared comment on the same task", async () => {
    const resolveUpload = deferredUpload();
    const props = { taskId: "task-1", onChange: vi.fn() };
    const { rerender } = render(<CommentEditor {...props} value="Sent" />);
    await waitFor(() => expect(latestEditor()).toBeDefined());
    pasteFile(latestEditor());
    await waitFor(() => expect(uploadMock).toHaveBeenCalledOnce());
    rerender(<CommentEditor {...props} value="" />);
    await act(async () => resolveUpload());
    expect(latestEditor().getMarkdown()).toBe("");
    expect(props.onChange).not.toHaveBeenCalled();
  });

  it("clears file drag feedback when the browser hides the items on leave or drop", () => {
    const { container, rerender } = render(<CommentEditor taskId="task-1" />);
    const shell = container.querySelector(".kaneo-comment-editor-shell")!;
    const files = { dataTransfer: { items: [{ kind: "file" }] } };

    fireEvent.dragEnter(shell, files);
    fireEvent.dragEnter(shell, files);
    fireEvent.dragLeave(shell);
    expect(shell.classList.contains("is-drag-active")).toBe(true);
    fireEvent.dragLeave(shell);
    expect(shell.classList.contains("is-drag-active")).toBe(false);

    fireEvent.dragEnter(shell, files);
    fireEvent.drop(shell);
    expect(shell.classList.contains("is-drag-active")).toBe(false);
    fireEvent.dragEnter(shell, files);
    rerender(<CommentEditor taskId="task-1" readOnly />);
    expect(shell.classList.contains("is-drag-active")).toBe(false);
    fireEvent.dragEnter(shell, files);
    expect(shell.classList.contains("is-drag-active")).toBe(false);
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it("inserts into the current editor when it is recreated mid-upload", async () => {
    const resolveUpload = deferredUpload();
    const onChange = vi.fn();

    const editorProps = {
      value: "",
      onChange,
      taskId: "task-1",
      placeholder: "first",
    };
    const { rerender } = render(<CommentEditor {...editorProps} />);
    await waitFor(() => expect(latestEditor()).toBeDefined());

    const firstEditor = latestEditor();
    pasteFile(firstEditor);
    await act(async () => {});
    expect(uploadMock).toHaveBeenCalledTimes(1);

    // Simulate the editor being recreated while the upload is in flight: a
    // changed placeholder flows into the useEditor dependencies.
    rerender(<CommentEditor {...editorProps} placeholder="second" />);
    const currentEditor = latestEditor();
    expect(currentEditor).not.toBe(firstEditor);
    expect(firstEditor.isDestroyed).toBe(true);

    await act(async () => {
      resolveUpload();
    });

    expect(currentEditor.getHTML()).toContain("/api/asset/asset-9");
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain(
      "activity:comment.editor.imageUploaded",
    );
    expect(onChange).toHaveBeenCalledWith(
      expect.stringContaining("/api/asset/asset-9"),
    );
  });

  it("does not insert into a replacement editor for another task", async () => {
    const resolveUpload = deferredUpload();
    const props = {
      value: "",
      onChange: () => {},
      taskId: "task-1",
      placeholder: "first",
    };
    const { rerender } = render(<CommentEditor {...props} />);
    await waitFor(() => expect(latestEditor()).toBeDefined());

    const firstEditor = latestEditor();
    pasteFile(firstEditor);
    await act(async () => {});

    rerender(<CommentEditor {...props} taskId="task-2" placeholder="second" />);
    const currentEditor = latestEditor();
    expect(currentEditor).not.toBe(firstEditor);

    await act(async () => resolveUpload());

    expect(currentEditor.getHTML()).not.toContain("/api/asset/asset-9");
    expect(toastError).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("does not insert an ensured draft upload into another task", async () => {
    const resolveUpload = deferredUpload();
    const props = {
      value: "",
      onChange: () => {},
      ensureTaskId: () => Promise.resolve("task-1"),
      placeholder: "first",
    };
    const { rerender } = render(<CommentEditor {...props} />);
    await waitFor(() => expect(latestEditor()).toBeDefined());

    const firstEditor = latestEditor();
    pasteFile(firstEditor);
    await waitFor(() => expect(uploadMock).toHaveBeenCalled());

    rerender(<CommentEditor {...props} taskId="task-2" placeholder="second" />);
    const currentEditor = latestEditor();
    expect(currentEditor).not.toBe(firstEditor);

    await act(async () => resolveUpload());

    expect(currentEditor.getHTML()).not.toContain("/api/asset/asset-9");
    expect(toastError).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("reports an error when no live editor remains on the active task", async () => {
    const resolveUpload = deferredUpload();
    render(<CommentEditor value="" onChange={() => {}} taskId="task-1" />);
    await waitFor(() => expect(latestEditor()).toBeDefined());

    const editor = latestEditor();
    pasteFile(editor);
    await waitFor(() => expect(uploadMock).toHaveBeenCalledOnce());
    // The upload finishes before a replacement editor is available.
    act(() => editor.destroy());
    await act(async () => resolveUpload());

    expect(toastError).toHaveBeenCalledWith(
      "activity:comment.editor.failedToUploadFile",
    );
    expect(toast.dismiss).toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("quietly cancels an upload after the editor surface unmounts", async () => {
    const resolveUpload = deferredUpload();
    const onChange = vi.fn();
    const { unmount } = render(
      <CommentEditor value="" onChange={onChange} taskId="task-1" />,
    );
    await waitFor(() => expect(latestEditor()).toBeDefined());
    pasteFile(latestEditor());
    await waitFor(() => expect(uploadMock).toHaveBeenCalledOnce());
    onChange.mockClear();

    unmount();
    await act(async () => resolveUpload());

    expect(toast.dismiss).toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("uploads every file dropped at once (#2111)", async () => {
    // jsdom has no layout, so give ProseMirror a drop position.
    const posAtCoords = vi
      .spyOn(EditorView.prototype, "posAtCoords")
      .mockReturnValue({ pos: 1, inside: -1 });
    let finish!: () => void;
    const uploads = new Promise<void>((resolve) => {
      finish = resolve;
    });
    uploadMock.mockImplementation(async ({ file }) => {
      await uploads;
      return {
        ...asset,
        url: `/api/asset/${file.name}`,
        filename: file.name,
      };
    });
    try {
      render(<CommentEditor value="" onChange={() => {}} taskId="task-1" />);
      await waitFor(() => expect(latestEditor()).toBeDefined());
      const editor = latestEditor();

      const files = ["first.png", "second.png"].map(
        (name) => new File(["bytes"], name, { type: "image/png" }),
      );
      fireEvent.drop(editor.view.dom, {
        dataTransfer: { files, getData: () => "" },
      });

      expect(uploadMock).toHaveBeenCalledTimes(2);
      await act(async () => finish());
      expect(toast.dismiss).toHaveBeenCalledTimes(2);
      expect(toast.success).not.toHaveBeenCalled();
      const status = screen.getByRole("status");
      expect(status).toHaveTextContent("first.png");
      expect(status).toHaveTextContent("second.png");
      expect(editor.getHTML()).toContain("/api/asset/first.png");
      expect(editor.getHTML()).toContain("/api/asset/second.png");
    } finally {
      posAtCoords.mockRestore();
    }
  });

  it("reports an error when the insert command does not execute", async () => {
    const resolveUpload = deferredUpload();
    render(<CommentEditor value="" onChange={() => {}} taskId="task-1" />);
    await waitFor(() => expect(latestEditor()).toBeDefined());

    const editor = latestEditor();
    const chain = editor.chain();
    vi.spyOn(chain, "run").mockReturnValue(false);
    vi.spyOn(editor, "chain").mockReturnValue(chain);

    pasteFile(editor);
    await act(async () => {});
    await act(async () => resolveUpload());

    expect(toastError).toHaveBeenCalledWith(
      "activity:comment.editor.failedToUploadFile",
    );
  });
});
