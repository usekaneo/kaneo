import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createBaseExtensions } from "./base-extensions";

let editor: Editor | null = null;

function createEditor(content = "") {
  editor = new Editor({
    extensions: createBaseExtensions({
      placeholder: "Write something",
    }),
    content,
  });
  return editor;
}

function typeText(instance: Editor, text: string) {
  for (const ch of text) {
    const { from, to } = instance.state.selection;
    const handled = instance.view.someProp("handleTextInput", (fn) =>
      fn(instance.view, from, to, ch, () =>
        instance.state.tr.insertText(ch, from, to),
      ),
    );
    if (!handled) {
      instance.view.dispatch(instance.state.tr.insertText(ch, from, to));
    }
  }
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe("InlineCodeInputRule", () => {
  it("formats text typed between paired backticks on Space", () => {
    const instance = createEditor();
    instance.commands.focus("end");

    typeText(instance, "``");
    const posAfterPair = instance.state.selection.from;
    instance.commands.setTextSelection(posAfterPair - 1);
    typeText(instance, "hi");
    const posInside = instance.state.selection.from;
    instance.commands.setTextSelection(posInside + 1);
    typeText(instance, " ");

    expect(instance.getHTML()).toBe("<p><code>hi</code> </p>");
  });

  it("keeps the caret after the space when text input arrives before the selection update", () => {
    const instance = createEditor("<p>`hi`</p>");
    instance.commands.setTextSelection(4);

    const inputPosition = 5;
    const handled = instance.view.someProp("handleTextInput", (fn) =>
      fn(instance.view, inputPosition, inputPosition, " ", () =>
        instance.state.tr.insertText(" ", inputPosition, inputPosition),
      ),
    );

    expect(handled).toBe(true);
    typeText(instance, "x");
    expect(instance.getHTML()).toBe("<p><code>hi</code> x</p>");
  });

  it("still formats inline code when typing closing backtick directly", () => {
    const instance = createEditor();
    instance.commands.focus("end");

    typeText(instance, "`hi`");

    expect(instance.getHTML()).toBe("<p><code>hi</code></p>");
  });

  it.each([
    { shiftKey: false, html: "<p>`hi`</p><p></p>" },
    { shiftKey: true, html: "<p>`hi`<br></p>" },
  ])(
    "keeps literal text when Enter is pressed with Shift=$shiftKey",
    ({ shiftKey, html }) => {
      const instance = createEditor("<p>`hi`</p>");
      instance.commands.setTextSelection(5);

      const event = new KeyboardEvent("keydown", { key: "Enter", shiftKey });
      instance.view.someProp("handleKeyDown", (fn) => fn(instance.view, event));

      expect(instance.getHTML()).toBe(html);
    },
  );

  it("does not format double-backtick fenced prefixes followed by space", () => {
    const instance = createEditor();
    instance.commands.focus("end");

    typeText(instance, "``hi` ");

    expect(instance.getHTML()).toBe("<p>``hi` </p>");
  });

  it("keeps literal backticks and active code mark intact inside existing inline code", () => {
    const instance = createEditor();
    instance.commands.focus("end");
    instance.commands.setCode();

    typeText(instance, "`hi` x");

    expect(instance.getHTML()).toBe("<p><code>`hi` x</code></p>");
  });
});
