import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { MentionSuggestion } from "./mention-suggestion";

let editor: Editor;

afterEach(() => {
  cleanup();
  editor?.destroy();
  vi.restoreAllMocks();
});

it("limits a tall mention picker to the available space and grows it on resize", async () => {
  const height = vi
    .spyOn(document.documentElement, "clientHeight", "get")
    .mockReturnValue(330);
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(400);
  const measure = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return this.hasAttribute("data-decoration-id")
        ? new DOMRect(40, 120, 14, 20)
        : measure.call(this);
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      return this.classList.contains("kaneo-mention-popup") ? 256 : 0;
    },
  );
  editor = new Editor({
    extensions: [
      StarterKit,
      MentionSuggestion.configure({
        getMembers: () =>
          Array.from({ length: 8 }, (_, id) => ({
            id: String(id),
            label: `Example ${id}`,
          })),
      }),
    ],
  });
  render(<EditorContent editor={editor} />);
  await act(async () => {
    editor.commands.insertContent("@Ex");
  });
  const popup = document.querySelector<HTMLElement>(".kaneo-mention-popup");
  const limit = () => popup?.style.getPropertyValue("--mention-max-height");
  await waitFor(() => expect(limit()).toBe("182px"));
  height.mockReturnValue(700);
  fireEvent.resize(window);
  await waitFor(() => expect(limit()).toBe("552px"));
});
