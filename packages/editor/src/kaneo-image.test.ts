import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { KaneoImage } from "./kaneo-image";

const SRC = "https://kaneo.app/diagram.png";

let editor: Editor | null = null;

function createEditor() {
  editor = new Editor({
    extensions: [
      StarterKit,
      Markdown.configure({ markedOptions: { breaks: true, gfm: true } }),
      KaneoImage,
    ],
    content: "",
  });

  return editor;
}

function setImage(instance: Editor, attrs: Record<string, unknown>) {
  instance.commands.setContent({
    type: "doc",
    content: [{ type: "image", attrs: { src: SRC, ...attrs } }],
  });
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe("KaneoImage", () => {
  it("round-trips an unresized image with brackets and parentheses as Markdown", () => {
    const instance = createEditor();
    const src = "https://kaneo.app/diagram(1).png";
    const alt = "report].png";
    setImage(instance, { src, alt });

    const markdown = instance.getMarkdown();
    expect(markdown).toContain(`![report\\].png](${src})`);
    instance.commands.setContent(markdown, { contentType: "markdown" });
    expect(instance.getJSON().content?.[0]).toMatchObject({
      type: "image",
      attrs: { src, alt },
    });
  });

  it("escapes unsafe alt text and restores the resized image from Markdown", () => {
    const instance = createEditor();
    setImage(instance, { alt: '"><script>alert(1)</script>', width: 320 });

    const markdown = instance.getMarkdown();
    expect(markdown).not.toContain("<script>");
    expect(markdown).toContain("&quot;&gt;&lt;script&gt;");
    instance.commands.setContent(markdown, { contentType: "markdown" });
    expect(instance.getJSON().content?.[0]?.attrs).toMatchObject({
      src: SRC,
      width: 320,
    });
  });

  it.each([
    ['width="50%" style="width: 320px"', 320],
    ['style="width: 50%"', null],
    ['width="9007199254740993"', null],
    ['width="0"', null],
  ])("reads only pixel widths from %s", (attrs, expected) => {
    const instance = createEditor();
    instance.commands.setContent(`<img src="${SRC}" ${attrs}>`);
    expect(instance.getJSON().content?.[0]?.attrs?.width).toBe(expected);
  });

  it("ignores an overflowing HTML width", () => {
    const instance = createEditor();
    instance.commands.setContent(
      `<img src="${SRC}" width="${"9".repeat(400)}">`,
    );
    expect(instance.getJSON().content?.[0]?.attrs?.width).toBeNull();
  });

  it("falls back to plain Markdown for an unsafe numeric width", () => {
    const instance = createEditor();
    setImage(instance, { alt: "Diagram", width: Number.MAX_SAFE_INTEGER + 1 });
    expect(instance.getMarkdown()).toContain(`![Diagram](${SRC})`);
  });
});
