import { describe, expect, it } from "vite-plus/test";
import { createHtmlToMarkdown } from "./html.js";

const toMarkdown = createHtmlToMarkdown({
  mentionName: (id) => (id === "user-1" ? "jane" : undefined),
});

describe("createHtmlToMarkdown", () => {
  it("treats empty editor HTML as an empty description", () => {
    expect(toMarkdown('<p class="editor-paragraph-block"></p>')).toBe("");
    expect(toMarkdown("<p><br></p>")).toBe("");
  });

  it("writes tight bullet and numbered lists from editor paragraphs", () => {
    expect(
      toMarkdown(
        "<ul><li><p>one</p><ul><li><p>nested</p></li></ul></li><li><p>two</p></li></ul><ol><li><p>first</p></li><li><p>second</p></li></ol>",
      ),
    ).toBe("- one\n  - nested\n- two\n\n1. first\n2. second");
  });

  it("indents nested task lists under their parent item", () => {
    expect(
      toMarkdown(
        '<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>parent</p><ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>child</p></div></li></ul></div></li></ul>',
      ),
    ).toBe("- [ ] parent\n  - [x] child");
  });

  it("degrades mentions to plain text", () => {
    expect(
      toMarkdown(
        '<p>Ping <mention-component id="m1" entity_identifier="user-1" entity_name="user_mention"></mention-component> and <mention-component label="Bob" entity_identifier="user-2"></mention-component></p>',
      ),
    ).toBe("Ping @jane and @Bob");
    expect(
      toMarkdown(
        '<p>Ping <span data-type="mention" data-id="user-9">@Sam</span> <mention-component entity_identifier="user-9" entity_name="user_mention"></mention-component>now</p>',
      ),
    ).toBe("Ping @Sam now");
  });

  it("escapes resolved mention names", () => {
    const convert = createHtmlToMarkdown({ mentionName: () => "<R&D>" });
    expect(
      convert(
        '<p>Hi <mention-component entity_identifier="x" entity_name="user_mention"></mention-component></p>',
      ),
    ).toBe("Hi @<R&D>");
  });

  it("drops images that only live inside Plane", () => {
    expect(
      toMarkdown(
        '<p>Before</p><image-component src="asset-id" width="300"></image-component><img src="/api/assets/v2/abc/" alt=""><img src="https://cdn.example.com/a.png" alt="chart"><p>After</p>',
      ),
    ).toBe("Before\n\n![chart](https://cdn.example.com/a.png)\n\nAfter");
  });

  it("converts tables with a header row", () => {
    expect(
      toMarkdown(
        "<table><tbody><tr><th><p>Name</p></th><th><p>Owner</p></th></tr><tr><td><p>API</p></td><td><p>Jane</p></td></tr></tbody></table>",
      ),
    ).toBe("| Name | Owner |\n| --- | --- |\n| API | Jane |");
  });
});
