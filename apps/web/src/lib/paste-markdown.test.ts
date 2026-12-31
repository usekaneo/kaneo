import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { pasteMarkdown } from "./paste-markdown";

let editor: Editor;
afterEach(() => editor?.destroy());
function setup(content = "") {
  editor = new Editor({
    extensions: [StarterKit, Markdown],
    content,
    contentType: "markdown",
  });
}
function clipboard(text: string, html = "") {
  return {
    clipboardData: {
      getData: (type: string) => (type === "text/html" ? html : text),
    },
    preventDefault: vi.fn(),
  } as unknown as ClipboardEvent;
}
describe("Markdown paste and edit round trips", () => {
  it("keeps block formatting after pasting and reopening", () => {
    setup();
    const markdown = "# Heading\n\n**Bold** and [link](https://example.com)";
    expect(pasteMarkdown(editor.view, clipboard(markdown))).toBe(true);
    const saved = editor.getMarkdown();
    editor.commands.setContent(saved, { contentType: "markdown" });
    expect(editor.getHTML()).toContain("<h1>Heading</h1>");
    expect(editor.getHTML()).toContain("<strong>Bold</strong>");
  });

  it("inserts inline formatting inside the existing paragraph", () => {
    setup("Hello world");
    editor.commands.setTextSelection(7);
    expect(pasteMarkdown(editor.view, clipboard("**bold** "))).toBe(true);
    expect(editor.getHTML()).toBe("<p>Hello <strong>bold</strong> world</p>");
  });
  it("leaves issue autolinks to the URL handler", () => {
    setup();
    const event = clipboard("www.example.com/issue/TEST-1");
    expect(pasteMarkdown(editor.view, event)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("leaves rich text, plain text and code-block pastes alone", () => {
    setup();
    expect(
      pasteMarkdown(
        editor.view,
        clipboard("**literal**", "<p>**literal**</p>"),
      ),
    ).toBe(false);
    expect(pasteMarkdown(editor.view, clipboard("plain text"))).toBe(false);
    expect(
      pasteMarkdown(
        editor.view,
        clipboard("https://youtube.com/watch?v=video"),
      ),
    ).toBe(false);
    editor.commands.setCodeBlock();
    expect(pasteMarkdown(editor.view, clipboard("**literal**"))).toBe(false);
  });
  it("leaves formatted text literal inside inline code", () => {
    setup("`literal`");
    editor.commands.setTextSelection(4);
    expect(editor.isActive("code")).toBe(true);
    const event = clipboard("**bold**");
    expect(pasteMarkdown(editor.view, event)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(editor.getHTML()).toBe("<p><code>literal</code></p>");
  });
  it("preserves explicit hard breaks", () => {
    setup();
    expect(pasteMarkdown(editor.view, clipboard("line  \nbreak"))).toBe(true);
    expect(editor.getHTML()).toBe("<p>line<br>break</p>");
  });
});
