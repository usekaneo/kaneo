import { describe, expect, it } from "vite-plus/test";
import {
  appendEmbed,
  removeAttachmentEmbeds,
  renderAttachmentEmbed,
} from "./attachment-markup";

const api = "https://kaneo.example.test/api";
const id = "abc123";
const url = `${api}/asset/${id}`;
const image = `![a](${url})`;
const card = `<kaneo-attachment url="${url}" filename="a.pdf" mime-type="application/pdf" size="3" />`;

const remove = (content: string) => removeAttachmentEmbeds(content, id);

describe("renderAttachmentEmbed", () => {
  it.each([
    ["image", "shot [final]\\v_2.png"],
    ["image", ".png"],
    ["image", "a<b>`c`&d.png"],
    ["attachment", 'quoted "name" <x> & co.pdf'],
  ])("renders a %s named %s as a removable embed", (kind, filename) => {
    const embed = renderAttachmentEmbed({
      url,
      filename,
      mimeType: kind === "image" ? "image/png" : "application/pdf",
      size: 3,
      kind,
    });
    expect(remove(embed)).toBe("");
  });
});

describe("renderAttachmentEmbed for a legacy HTML description", () => {
  const file = { url, mimeType: "image/png", size: 3 };

  it("writes an image tag with escaped attributes", () => {
    const embed = renderAttachmentEmbed({
      ...file,
      filename: 'a "b" & <c>.png',
      kind: "image",
      asHtml: true,
    });
    expect(embed).toBe(
      `<img src="${url}" alt="a &quot;b&quot; &amp; &lt;c&gt;">`,
    );
    expect(remove(embed)).toBe("");
  });

  it("closes a file card, so that a later card does not nest inside it", () => {
    const embed = renderAttachmentEmbed({
      ...file,
      filename: "a.pdf",
      kind: "attachment",
      asHtml: true,
    });
    expect(embed).toMatch(
      /^<kaneo-attachment [^>]*[^/]>\n<\/kaneo-attachment>$/,
    );
    expect(remove(`<p>x</p>\n\n${embed}`)).toBe("<p>x</p>");
  });
});

describe("removeAttachmentEmbeds", () => {
  it.each([
    ["a Markdown image", `before\n\n${image}\n\nafter`, "before\n\nafter"],
    ["a titled image", `x ![a](${url} "The \\"title\\"") y`, "x  y"],
    ["escaped alt text", `![a \\[1\\] \\\\](${url})`, ""],
    ["unescaped brackets", `![[draft] logo [final]](${url})`, ""],
    ["an angle URL", `![a](<${url}>)`, ""],
    ["a root-relative URL", `![a](/api/asset/${id})`, ""],
    [
      "an embed saved under another origin",
      `![a](http://192.168.1.5:1337/api/asset/${id})`,
      "",
    ],
    ["a resized image", `<img src="${url}" alt="a &amp; b" width="10" />`, ""],
    [
      "an old HTML card",
      `<p>a <kaneo-attachment data-url="${url}" url="${url}"></kaneo-attachment></p>`,
      "<p>a </p>",
    ],
    ["a file card between lines", `text\n${card}\nmore`, "text\nmore"],
    ["a CRLF line", `one\r\n${image}\r\ntwo`, "one\r\ntwo"],
    ["a line before a paragraph", `a\n${image}\n\nb`, "a\n\nb"],
    ["an embed after a stray opening", `type ![ then ${image}`, "type ![ then"],
    ["an embed between spans", `\`\`a\`\` ${image} \`b\``, "``a``  `b`"],
    [
      "an embed after a span that starts a line",
      `\`\`\`ls\`\`\` runs\n\n${image}`,
      "```ls``` runs",
    ],
    ["an embed after digits and backticks", `1\`\`\`\n\n${image}`, "1```"],
    [
      "an embed after a fence named in text",
      `type \`\`\`\n\n${image}`,
      `type \`\`\``,
    ],
    [
      "an embed between fences",
      `\`\`\`\na\n\`\`\`\n${image}\n\`\`\`\nb\n\`\`\``,
      `\`\`\`\na\n\`\`\`\n\`\`\`\nb\n\`\`\``,
    ],
    ["embeds within text", `x ${image} ${image} y`, "x   y"],
    ["every embed", `${image}\nx ${image}\n${card}`, "x"],
    ["a leading paragraph", `${image}\n\n    code`, "    code"],
    ["neighbouring paragraphs", `a\n\n${image}\n\n${card}\n\nb`, "a\n\nb"],
    ["a CRLF paragraph", `a\r\n\r\n${image}\r\n\r\nb`, "a\r\n\r\nb"],
  ])("removes %s", (_name, content, expected) => {
    expect(remove(content)).toBe(expected);
  });

  it("undoes an append", () => {
    expect(remove(appendEmbed("keep\n", image))).toBe("keep");
  });

  it("leaves other assets, including ids sharing a prefix", () => {
    const other = `![b](${api}/asset/${id}4)\n![c](${api}/asset/zzz)`;
    expect(remove(`${other}\n${image}`)).toBe(other);
  });

  it.each([
    ["a plain link", `[a](${url})`],
    ["a bare URL beside an embed", `${image} and ${url}`],
    ["an image that links to itself", `[${image}](${url})`],
    ["a reference image", `![a][r]\n\n[r]: ${url}`],
    ["a quoted copy beside an embed", `\`${image}\` ${image}`],
    ["a fenced copy beside a card", `${card}\n\n\`\`\`md\n${card}\n\`\`\``],
    ["a copy in a longer span", `\`\` \` ${image} \` \`\``],
    ["a copy in a span over two lines", `\`see\n${image}\``],
    [
      "a copy in a longer fence",
      `\`\`\`\`\n\`\`\`\n${image}\n\`\`\`\n\`\`\`\``,
    ],
    ["a copy below a nested opening", `\`\`\`md\n\`\`\`js\n${image}\n\`\`\``],
    [
      "a copy below a fence named in code",
      `\`\`\`\nuse \`\`\`\n\n${image}\n\`\`\``,
    ],
    ["a copy in a list item's fence", `1. ~~~\n\n   ${image}\n   ~~~`],
    ["a copy in a quoted fence", `> ~~~\n> ${image}\n> ~~~`],
    ["a fence left open", `~~~\n${image}`],
    ["a link after an unclosed bracket", `![draft [x](${url})`],
    ["a card with content", card.replace(" />", ">x</kaneo-attachment>")],
  ])("refuses %s", (_name, content) => {
    expect(remove(content)).toBeNull();
  });

  it.each([
    "> ",
    "![",
    " \n",
    `<img src="${url}" `,
    `<img src="${url}" src="${url}">`,
    `![[a](${url})`,
    `${card.replace(" />", ` url="${url}" />`)}`,
  ])("handles a long run of %j quickly", (text) => {
    const start = performance.now();
    remove(`\n\n${text.repeat(100_000 / text.length)} x`);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});
