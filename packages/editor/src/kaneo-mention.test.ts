import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { KaneoMention } from "./kaneo-mention";

let editor: Editor | null = null;

function createEditor() {
  editor = new Editor({
    extensions: [
      StarterKit,
      Markdown.configure({ markedOptions: { breaks: true, gfm: true } }),
      KaneoMention,
    ],
    content: "",
  });

  return editor;
}

function setMention(instance: Editor, attrs: Record<string, unknown>) {
  instance.commands.setContent({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "kaneoMention", attrs: { id: "u1", ...attrs } }],
      },
    ],
  });
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe("KaneoMention", () => {
  it("serializes a mention as a tag carrying id and label", () => {
    const instance = createEditor();
    setMention(instance, { label: "Ada Lovelace" });

    const markdown = instance.getMarkdown();

    expect(markdown).toContain(
      `<kaneo-mention id="u1" label="Ada Lovelace"></kaneo-mention>`,
    );
  });

  it("escapes quotes in the label when serializing to markdown", () => {
    const instance = createEditor();
    setMention(instance, { label: 'Bob "B" Smith' });

    const markdown = instance.getMarkdown();

    expect(markdown).toContain('label="Bob &quot;B&quot; Smith"');
    expect(markdown).not.toContain('label="Bob "B" Smith"');
  });

  it("escapes &, < and > in the label", () => {
    const instance = createEditor();
    setMention(instance, { label: "A & B <C>" });

    const markdown = instance.getMarkdown();

    expect(markdown).toContain('label="A &amp; B &lt;C&gt;"');
  });

  it("restores a quoted label when it round-trips through markdown", () => {
    const instance = createEditor();
    setMention(instance, { label: 'Bob "B" Smith' });

    // Reload from the serialized markdown, exactly like the task view does.
    instance.commands.setContent(instance.getMarkdown(), {
      contentType: "markdown",
    });

    const paragraph = instance.getJSON().content?.[0];
    const mention = paragraph?.content?.[0];

    expect(mention?.type).toBe("kaneoMention");
    expect(mention?.attrs?.id).toBe("u1");
    expect(mention?.attrs?.label).toBe('Bob "B" Smith');
  });
});
