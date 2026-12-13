import { describe, expect, it } from "vite-plus/test";
import { parseMentionIds } from "./parse-mentions";

const tag = '<kaneo-mention id="alex" label="Alex"></kaneo-mention>';

describe("parseMentionIds", () => {
  it("only counts visible mentions, including those in legacy rich text", () => {
    expect(
      parseMentionIds(
        `**${tag}** ${tag} <kaneo-mention id="lee">Lee</kaneo-mention>`,
      ),
    ).toEqual(["alex", "lee"]);
    expect(parseMentionIds(`<p>${tag}</p>`)).toEqual(["alex"]);
  });

  it("recognizes the exact legacy HTML representation", () => {
    const span = '<span data-type="kaneo-mention" data-id="alex">@Alex</span>';
    expect(parseMentionIds(span)).toEqual(["alex"]);
    expect(parseMentionIds(span + tag)).toEqual(["alex"]);
    expect(parseMentionIds('<span data-id="alex">@Alex</span>')).toEqual([]);
    expect(parseMentionIds("<code>" + span + "</code>")).toEqual([]);
  });

  it("skips oversized documents before invoking the Markdown lexer", () => {
    expect(parseMentionIds(tag + " ".repeat(65536))).toBeNull();
  });

  it.each([
    `\`${tag}\``,
    `~~~html\n${tag}\n~~~`,
    `    ${tag}`,
    `> \`\`\`\n> ${tag}\n> \`\`\``,
    `\\${tag}`,
    `<!-- ${tag} -->`,
    `<pre><code>${tag}</code></pre>`,
    '<kaneo-mention data-id="alex"></kaneo-mention>',
    '<kaneo-mention-invalid id="alex"></kaneo-mention-invalid>',
  ])("ignores literal examples or invalid markup in %s", (source) => {
    expect(parseMentionIds(source)).toEqual([]);
  });
});
