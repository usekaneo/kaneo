import { describe, expect, it } from "vite-plus/test";
import { stringWidth } from "../render/width.js";
import { inlineText, plainDescription } from "./plain-description.js";

const plain = (source: string, width = 80) =>
  plainDescription(source, { width, unicode: true }).lines.map(
    (line) => line.text,
  );

describe("inlineText", () => {
  it("keeps snake_case words and lone stars", () => {
    expect(inlineText("set max_retry_count to 2 * 3 * 4")).toBe(
      "set max_retry_count to 2 * 3 * 4",
    );
  });

  it("shows code spans literally", () => {
    expect(inlineText("run `pnpm **dev**` now")).toBe("run pnpm **dev** now");
  });

  it("unescapes markdown punctuation without formatting it", () => {
    expect(inlineText("\\*not italic\\* and \\[x\\] and a\\_b")).toBe(
      "*not italic* and [x] and a_b",
    );
  });

  it("decodes entities", () => {
    expect(inlineText("Unknown &constructor;")).toBe("Unknown &constructor;");
    expect(inlineText("Option&lt;string&gt; &amp; &#x1F600; &#99999999;")).toBe(
      "Option<string> & \u{1F600} &#99999999;",
    );
  });

  it("reads the same quoted attributes as image extraction", () => {
    expect(inlineText("<img alt='Tom &amp; Jerry' src='/api/asset/1'>")).toBe(
      "[image: Tom & Jerry]",
    );
  });

  it("writes links as text and url", () => {
    expect(
      inlineText(
        "see [the docs](https://kaneo.app/docs_page_x) or <https://kaneo.app>",
      ),
    ).toBe("see the docs (https://kaneo.app/docs_page_x) or https://kaneo.app");
    expect(inlineText("[ada@example.com](mailto:ada@example.com)")).toBe(
      "ada@example.com",
    );
  });

  it("names images and attachments", () => {
    expect(
      inlineText("![diagram](https://cdn/x.png) ![](https://cdn/y.png)"),
    ).toBe("[image: diagram] [image]");
    expect(
      inlineText(
        '<kaneo-attachment url="https://cdn/r.pdf" filename="report.pdf" mime-type="application/pdf" size="10" />',
      ),
    ).toBe("[attachment: report.pdf]");
  });

  it("reads Kaneo mentions, issue links and embeds", () => {
    expect(
      inlineText(
        'ping <kaneo-mention id="u1" label="Ada Lovelace"></kaneo-mention>',
      ),
    ).toBe("ping @Ada Lovelace");
    expect(
      inlineText(
        '<kaneo-issue-link url="https://app/task/1" issue-key="KAN-3" task-id="1" />',
      ),
    ).toBe("KAN-3");
    expect(
      inlineText('<kaneo-embed url="https://youtu.be/x" mode="embed" />'),
    ).toBe("https://youtu.be/x");
  });

  it("strips known html tags but keeps generic angle brackets", () => {
    expect(inlineText("<strong>Hi</strong><br>there, Vec<String> stays")).toBe(
      "Hi there, Vec<String> stays",
    );
  });
});

describe("plainDescription", () => {
  it("renders headings, paragraphs and lists", () => {
    const source = [
      "## Steps",
      "",
      "",
      "Open the **board** and drag a card.",
      "",
      "- First",
      "  - Nested",
      "1. Numbered",
      "- [ ] Todo",
      "- [x] Done",
    ].join("\n");
    const result = plainDescription(source, { width: 80, unicode: true });
    expect(result.lines.map((line) => line.text)).toEqual([
      "Steps",
      "",
      "Open the board and drag a card.",
      "",
      "• First",
      "  • Nested",
      "1. Numbered",
      "[ ] Todo",
      "[x] Done",
    ]);
    expect(result.lines[0]?.kind).toBe("heading");
  });

  it("keeps hard breaks as separate lines", () => {
    expect(plain("first line  \nsecond line\\\nthird")).toEqual([
      "first line",
      "second line",
      "third",
    ]);
  });

  it("wraps prose to the width with hanging list indents", () => {
    const lines = plain(
      "- This list item is long enough that it needs to wrap onto a second line here.",
      40,
    );
    expect(lines).toEqual([
      "• This list item is long enough that it",
      "  needs to wrap onto a second line here.",
    ]);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(40);
  });

  it("keeps code blocks verbatim and truncates instead of wrapping", () => {
    const source = [
      "```ts",
      "const value = **not bold**;",
      "const long = 'abcdefghijklmnopqrstuvwxyz abcdefghijklmnopqrstuvwxyz';",
      "```",
    ].join("\n");
    expect(plain(source, 40)).toEqual([
      "  const value = **not bold**;",
      "  const long = 'abcdefghijklmnopqrstuvw…",
    ]);
  });

  it("aligns tables and never wraps them", () => {
    const source = [
      "| Name | Role |",
      "| --- | --- |",
      "| Ada Lovelace | Engineer |",
      "| Grace \\| Hopper | Admiral of the fleet with a very long title |",
    ].join("\n");
    const lines = plain(source, 40);
    expect(lines).toEqual([
      "Name            Role",
      "──────────────  ───────────────────────…",
      "Ada Lovelace    Engineer",
      "Grace | Hopper  Admiral of the fleet wi…",
    ]);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(40);
  });

  it("drops html comments", () => {
    expect(plain("before <!-- hidden\nstill hidden --> after")).toEqual([
      "before after",
    ]);
  });
});
