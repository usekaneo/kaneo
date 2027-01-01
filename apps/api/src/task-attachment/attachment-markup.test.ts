import { describe, expect, it } from "vite-plus/test";
import {
  appendEmbed,
  findAttachmentEmbeds,
  referencesAsset,
  removeAttachmentEmbeds,
  renderAttachmentEmbed,
} from "./attachment-markup";

const api = "https://kaneo.example.test/api";
const id = "abc123";
const url = `${api}/asset/${id}`;
const image = `![a](${url})`;
const card = `<kaneo-attachment url="${url}" filename="a.pdf" mime-type="application/pdf" size="3" />`;

const remove = (content: string) => removeAttachmentEmbeds(content, id, api);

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
    expect(findAttachmentEmbeds(embed, id, api)).toHaveLength(1);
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
    ["a title", `x ![a](${url} "The \\"title\\"") y`, "x  y"],
    ["escaped alt text", `![a \\[1\\] \\\\](${url})`, ""],
    ["an angle URL", `![a](<${url}>)`, ""],
    ["a root-relative URL", `![a](/api/asset/${id})`, ""],
    ["a percent-encoded id", `![a](/api/asset/%61bc123)`, ""],
    [
      "an embed saved under another origin",
      `![a](http://192.168.1.5:1337/api/asset/${id})`,
      "",
    ],
    [
      "an image whose alt text embeds it again",
      `a\n\n![outer ![inner](${url})](${url})\n\nb`,
      "a\n\nb",
    ],
    ["an HTML image", `<img src="${url}" alt="a &amp; b" width="10" />`, ""],
    ["an unclosed HTML image", `<img src="${url}">`, ""],
    ["a file card", `text\n${card}\nmore`, "text\nmore"],
    [
      "a paired file card",
      `<kaneo-attachment url="${url}"></kaneo-attachment>`,
      "",
    ],
    ["inline CRLF", `one ${image} two\r\nthree`, "one  two\r\nthree"],
    ["a standalone CRLF line", `one\r\n${image}\r\ntwo`, "one\r\ntwo"],
    ["adjacent embeds", `one\n${image}${image}\ntwo`, "one\ntwo"],
    ["repeated embeds", `${image}\nx ${image}\n${card}`, "x "],
    ["spaced embeds inline", `x ${image} ${image} y`, "x   y"],
    ["a list item", `- ${image}\n- keep`, "- \n- keep"],
    [
      "an embed beside an existing definition",
      `[r]: https://x.test\n\n${image}`,
      "[r]: https://x.test",
    ],
    [
      "an embed before bracketed prose",
      `${image} [status]: pending review today`,
      " [status]: pending review today",
    ],
    ["an ending paragraph", `a\n\n${image}`, "a"],
    ["an ending paragraph with a newline", `a\n\n${image}\n`, "a\n"],
    ["a leading paragraph", `${image}\n\nb`, "b"],
    ["a CRLF ending paragraph", `a\r\n\r\n${image}`, "a"],
    ["a CRLF middle paragraph", `a\r\n\r\n${image}\r\n\r\nb`, "a\r\n\r\nb"],
    ["a CRLF leading paragraph", `${image}\r\n\r\nb`, "b"],
    ["two ending paragraphs", `a\n\n${image}\n\n${card}`, "a"],
    ["an HTML image paragraph", `<p>a</p>\n\n<img src="${url}">`, "<p>a</p>"],
    [
      "a paired card paragraph",
      `a\n\n<kaneo-attachment url="${url}">\n</kaneo-attachment>\n\nb`,
      "a\n\nb",
    ],
    [
      "a paragraph after a fence",
      `\`\`\`\nx\n\n\n\`\`\`\n\n${image}`,
      "```\nx\n\n\n```",
    ],
    ["an ending paragraph before a blank line", `a\n\n${image}\n\n`, "a\n"],
    ["consecutive ending embeds", `a\n\n${image}\n${image}`, "a"],
    ["consecutive CRLF ending embeds", `a\r\n\r\n${image}\r\n${image}`, "a"],
    ["a long blank run before the end", `  keep  \n\n\n${image}`, "  keep  "],
    ["a CRLF blank run", `a\r\n\r\n \t\r\n\r\n${image}\r\n`, "a\r\n"],
    ["a non-breaking space paragraph", `a\n\n${image}\n\u00a0`, "a\n\n\u00a0"],
  ])("removes %s", (_name, content, expected) => {
    expect(remove(content)).toBe(expected);
  });

  it("undoes an append to a description ending in a newline", () => {
    expect(remove(appendEmbed("keep\n", image))).toBe("keep");
  });

  it("leaves other assets, including ids sharing a prefix", () => {
    const other = `![b](${api}/asset/${id}4)\n![c](${api}/asset/zzz)`;
    expect(remove(`${other}\n${image}`)).toBe(other);
    expect(remove(other)).toBe(other);
  });

  it.each([
    ["an embed only inside another image's alt", `![x ![y](${url})](/x.png)`],
    ["an entity-encoded destination", `![a](/api/asset/&#97;bc123)`],
    ["an encoded link beside an embed", `${image} [a](/api/asset/%61bc123)`],
    ["a protocol-relative host", `![a](//evil.test/api/asset/${id})`],
    ["a relative path", `![a](./api/asset/${id})`],
    ["another path", `![a](${api}/x/api/asset/${id})`],
    ["a plain link", `[a](${url})`],
    ["a bare URL", url],
    ["an image inside a link", `[${image}](${url})`],
    ["a reference image", `![a][r]\n\n[r]: ${url}`],
    ["a code span", `\`${image}\``],
    ["a fence", `\`\`\`\n${image}\n\`\`\``],
    ["an unclosed fence", `\`\`\`\n${image}`],
    ["indented code", `    ${image}`],
    ["a literal copy beside an embed", `\`${image}\` ${image}`],
    ["a fenced copy beside a card", `${card}\n\n\`\`\`\n${card}\n\`\`\``],
    ["a mixed link and embed", `${image} and ${url}`],
    ["a code element", `<code>${image}</code>`],
    ["a pre block", `<pre><img src="${url}"></pre>`],
    ["an HTML comment", `<!-- <img src="${url}"> -->`],
    ["a malformed tag", `<img src="${url}"`],
    ["a reference in an alt", `<img src="/x.png" alt="${url}">`],
    [
      "a card span",
      `<span data-type="attachment-card" data-url="${url}">x</span>`,
    ],
    [
      "a card with content",
      `<kaneo-attachment url="${url}">x</kaneo-attachment>`,
    ],
    [
      "text that would become a link definition",
      `${image} [status]: pending\n\nSee [status].`,
    ],
    ["a quoted line that would become one", `> ${image} [status]: pending`],
    [
      "a next line that would become one",
      `${image}\n[status]: pending\n\nSee [status].`,
    ],
    [
      "a line that would take over a definition",
      `${image}\n[status]: pending\n\n[status]: https://x.test`,
    ],
  ])("refuses %s", (_name, content) => {
    expect(remove(content)).toBeNull();
  });
});

describe("referencesAsset", () => {
  const references = (content: string) => referencesAsset(content, id, api);

  it.each([
    ["an encoded path", `[a](/api/%61sset/${id})`],
    ["an entity in an HTML attribute", `<img src="/api/asset/&#97;bc123">`],
    ["an entity in the path", `<img src="/api&sol;asset/${id}">`],
    ["an entity in a destination", `[a](/api/asset/&#x61;bc123)`],
    ["an unterminated reference", `<img src="/api/asset/&#97bc123">`],
    ["backslashes in HTML", `<img src="\\api\\asset\\${id}">`],
    ["backslashes in a destination", `![a](<\\api\\asset\\${id}>)`],
    ["a dot segment before the id", `![a](/api/asset/./${id})`],
    ["a dot segment in the path", `<img src="/api/./asset/${id}">`],
    ["a newline inside src", `<img src="/api/as\nset/${id}">`],
    ["a URL that cannot be parsed but names it", `<img src="http://[${id}">`],
  ])("sees %s", (_name, content) => {
    expect(references(content)).toBe(true);
  });

  it.each([
    ["plain text", `${id} &#97;`],
    ["an id sharing a prefix", `![a](/api/asset/${id}4)`],
    [
      "another asset with an entity in its URL",
      `![a](/api/asset/&#97;bc999) <img src="/api/asset/&#97;bc999">`,
    ],
  ])("ignores %s", (_name, content) => {
    expect(references(content)).toBe(false);
  });
});
