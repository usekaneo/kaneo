import { act, cleanup, renderHook } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { toast } from "@/lib/toast";
import { useCodeBlockCopy } from "./use-code-block-copy";

vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function setup() {
  const editor = new Editor({
    extensions: [StarterKit],
    content: "<pre><code>first</code></pre><pre><code>second</code></pre>",
  });
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const hook = renderHook(
    (position: number) => useCodeBlockCopy(editor, position),
    {
      initialProps: 0,
    },
  );
  return { ...hook, editor, writeText };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("keeps a late clipboard result on the block that was actually copied", async () => {
  const { result, rerender, editor, writeText } = setup();
  let finish!: () => void;
  writeText.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const done = result.current.copyHoveredCodeBlock();
  expect(writeText).toHaveBeenCalledWith("first");
  rerender(editor.state.doc.firstChild!.nodeSize);
  await act(async () => {
    finish();
    await done;
  });
  expect(result.current.isCodeCopied).toBe(false);
  await act(() => result.current.copyHoveredCodeBlock());
  expect(writeText).toHaveBeenLastCalledWith("second");
  expect(result.current.isCodeCopied).toBe(true);
  editor.destroy();
});

it("reports a blocked clipboard and ignores a block removed before the click", async () => {
  const { result, rerender, editor, writeText } = setup();
  writeText.mockRejectedValue(new Error("blocked"));
  await act(() => result.current.copyHoveredCodeBlock());
  expect(toast.error).toHaveBeenCalledWith("tasks:shortcuts.copyFailed");
  expect(result.current.isCodeCopied).toBe(false);
  rerender(editor.state.doc.firstChild!.nodeSize);
  editor.commands.clearContent();
  await act(() => result.current.copyHoveredCodeBlock());
  expect(writeText).toHaveBeenCalledTimes(1);
  editor.destroy();
});
