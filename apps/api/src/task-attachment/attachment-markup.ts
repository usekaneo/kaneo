import { tryDecodeURI } from "hono/utils/url";
import { Parser } from "htmlparser2";
import { marked, type Token } from "marked";

const literalTags = new Set(["pre", "code", "script", "style", "textarea"]);

type Span = [number, number];

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

// The test in apps/mobile/src/lib/legacy-html.ts: editors read such text as HTML.
export const isLegacyHtml = (text: string) =>
  /^\s*<(p|h[1-6]|ul|ol|blockquote|pre|div|table)\b/i.test(text);

/**
 * Adds an embed to a description as its own final block.
 *
 * @param content - Current description, possibly empty or unset.
 * @param embed - Rendered embed to add.
 * @returns The description with the embed after one blank line.
 */
export const appendEmbed = (content: string | null, embed: string) =>
  content ? `${content}\n\n${embed}` : embed;

// Emits the same forms as the editor and the CLI.
export function renderAttachmentEmbed(file: {
  url: string;
  filename: string;
  mimeType: string;
  size: number;
  kind: string;
  asHtml?: boolean;
}) {
  if (file.kind !== "image") {
    const card = `<kaneo-attachment url="${escapeHtml(file.url)}" filename="${escapeHtml(file.filename)}" mime-type="${escapeHtml(file.mimeType)}" size="${file.size}"`;
    // HTML parsers ignore "/>", so a later card would nest inside this one.
    return file.asHtml ? `${card}>\n</kaneo-attachment>` : `${card} />`;
  }
  const alt = file.filename
    .replace(/\.[^/.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  if (file.asHtml)
    return `<img src="${escapeHtml(file.url)}" alt="${escapeHtml(alt)}">`;
  return `![${alt.replace(/[\\[\]]/g, (character) => `\\${character}`)}](${file.url})`;
}

/**
 * Whether a URL reaches the asset, resolved as a browser does and decoded once
 * as the route does. Undefined when it cannot be parsed.
 */
function opensAsset(url: string, assetId: string, apiBaseUrl: string) {
  const base = new URL(apiBaseUrl);
  const path = URL.parse(url, base)?.pathname;
  if (path === undefined) return undefined;
  // Any origin: saved embeds carry whichever address the uploader reached.
  return [
    `/api/asset/${assetId}`,
    `${base.pathname}/asset/${assetId}`,
  ].includes(tryDecodeURI(path));
}

function pointsAt(
  destination: string | undefined,
  assetId: string,
  apiBaseUrl: string,
) {
  // Relative paths resolve differently per page, so they are never certain.
  if (!destination || !/^(\/(?!\/)|https?:\/\/)/i.test(destination))
    return false;
  return opensAsset(destination, assetId, apiBaseUrl) === true;
}

/** Whether the content names the asset's path, or has any URL that opens it. */
export function referencesAsset(
  content: string,
  assetId: string,
  apiBaseUrl: string,
) {
  if (new RegExp(`/api/asset/${assetId}(?![a-z0-9])`, "i").test(content))
    return true;
  const urls: string[] = [];
  marked.walkTokens(marked.lexer(content), (token) => {
    // Attribute values come out entity-decoded. marked leaves hrefs encoded.
    const html =
      token.type === "html"
        ? token.raw
        : token.type === "link" || token.type === "image"
          ? `<a href="${token.href.replaceAll('"', "&quot;")}">`
          : "";
    new Parser({ onattribute: (_, value) => urls.push(value) }).end(html);
  });
  return urls.some((value) => {
    // Browsers read a numeric entity without its semicolon; htmlparser2 does not.
    const url = value.replace(/&#(x[\da-f]+|\d+);?/gi, (_, code) =>
      String.fromCharCode(Number(`0${code}`)),
    );
    return opensAsset(url, assetId, apiBaseUrl) ?? url.includes(assetId);
  });
}

/** The source text of each real embed of the asset, with its occurrence count. */
function embedSnippets(content: string, assetId: string, apiBaseUrl: string) {
  const snippets = new Map<string, number>();
  const add = (snippet: string) =>
    snippets.set(snippet, (snippets.get(snippet) ?? 0) + 1);
  let literalDepth = 0;
  let html = "";
  let offset = 0;
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (literalTags.has(name)) literalDepth++;
        if (literalDepth) return;
        const destination =
          name === "img"
            ? attrs.src
            : name === "kaneo-attachment"
              ? attrs.url
              : undefined;
        if (!pointsAt(destination, assetId, apiBaseUrl)) return;
        const start = parser.startIndex - offset;
        const end = parser.endIndex - offset + 1;
        add(html.slice(start, end));
      },
      onclosetag(name) {
        if (literalTags.has(name)) literalDepth--;
      },
    },
    { recognizeSelfClosing: true },
  );
  // An image in another image's alt text renders as text, not as an embed.
  const altText = new Set<Token>();
  marked.walkTokens(marked.lexer(content), (token) => {
    if (altText.has(token)) return;
    if (token.type === "image")
      marked.walkTokens(token.tokens ?? [], (child) => {
        altText.add(child);
      });
    if (token.type === "html") {
      offset += html.length;
      html = token.raw;
      parser.write(html);
    } else if (
      token.type === "image" &&
      !literalDepth &&
      pointsAt(token.href, assetId, apiBaseUrl)
    ) {
      add(token.raw);
    }
  });
  parser.end();
  return snippets;
}

/**
 * Source spans of every embed of the asset, or null when the content references
 * it in any way that cannot be edited safely.
 */
export function findAttachmentEmbeds(
  content: string,
  assetId: string,
  apiBaseUrl: string,
): Span[] | null {
  const spans: Span[] = [];
  for (const [snippet, count] of embedSnippets(content, assetId, apiBaseUrl)) {
    const found: Span[] = [];
    for (
      let at = content.indexOf(snippet);
      at !== -1;
      at = content.indexOf(snippet, at + snippet.length)
    ) {
      let end = at + snippet.length;
      // A card that is not self-closed is removed with its closing tag.
      if (/^<kaneo-attachment\b/i.test(snippet) && !snippet.endsWith("/>")) {
        const close = /^\s*<\/kaneo-attachment\s*>/i.exec(content.slice(end));
        if (!close) return null;
        end += close[0].length;
      }
      found.push([at, end]);
    }
    // A literal copy of an embed makes it unclear which one to edit.
    if (found.length !== count) return null;
    spans.push(...found);
  }
  const references = content.matchAll(
    new RegExp(`/api/asset/${assetId}(?![a-z0-9])`, "gi"),
  );
  for (const { index } of references)
    if (!spans.some(([start, end]) => index >= start && index < end))
      return null;
  return spans.sort(([left], [right]) => left - right);
}

const definitions = (content: string) =>
  JSON.stringify(marked.lexer(content).links);

/**
 * Drops the line breaks and blank lines that end content.
 *
 * @param content - Content left before a removed final block.
 * @param finalEol - Line break to end the result with, or an empty string.
 * @returns The content up to its last non-blank line, or an empty string. Only
 * spaces, tabs, CR and LF count as blank, as in Markdown.
 */
function trimBlankEnd(content: string, finalEol: string) {
  let end = content.length;
  while (end && " \t\r\n".includes(content.charAt(end - 1))) end--;
  if (!end) return "";
  const newline = content.indexOf("\n", end);
  const kept = newline === -1 ? content : content.slice(0, newline);
  return kept.replace(/\r$/, "") + finalEol;
}

/**
 * Takes the blank lines a removed paragraph owned: all of them before a final
 * one, otherwise one separator.
 *
 * @param head - Content before the removed lines.
 * @param tail - Content after them.
 * @param finalEol - Line break the original content ended with, or an empty string.
 * @returns The two sides to join.
 */
function dropSeparator(
  head: string,
  tail: string,
  finalEol: string,
): [string, string] {
  if (/^[ \t\r\n]*$/.test(tail)) return [trimBlankEnd(head, finalEol), ""];
  if (head && !/\n[ \t]*\r?\n$/.test(head)) return [head, tail];
  return [head, tail.replace(/^[ \t]*\r?\n/, "")];
}

/**
 * Removes every embed of the asset, with the blank lines a standalone one owned,
 * and leaves all other bytes alone.
 *
 * @param content - Markdown or legacy HTML to edit.
 * @param assetId - Asset whose embeds are removed.
 * @param apiBaseUrl - Public API address the embeds resolve against.
 * @returns The new content, or null when it cannot be edited safely.
 */
export function removeAttachmentEmbeds(
  content: string,
  assetId: string,
  apiBaseUrl: string,
): string | null {
  const spans = findAttachmentEmbeds(content, assetId, apiBaseUrl);
  if (!spans) return null;
  const groups: [Span, ...Span[]][] = [];
  for (const span of spans) {
    const group = groups.at(-1);
    const previous = group?.at(-1);
    if (
      group &&
      previous &&
      /^[ \t]*$/.test(content.slice(previous[1], span[0]))
    )
      group.push(span);
    else groups.push([span]);
  }
  // A line holding nothing but embeds goes with them.
  const cuts = groups.flatMap((group): [number, number, boolean?][] => {
    const start = group[0][0];
    const [, end] = group.at(-1) ?? group[0];
    const lineStart = content.lastIndexOf("\n", start - 1) + 1;
    const newline = content.indexOf("\n", end);
    const lineEnd = newline === -1 ? content.length : newline;
    const alone =
      !content.slice(lineStart, start).trim() &&
      !content.slice(end, lineEnd).trim();
    return alone
      ? [[lineStart, newline === -1 ? content.length : newline + 1, true]]
      : group;
  });
  const finalEol = /\r?\n$/.exec(content)?.[0] ?? "";
  // Last first: each cut sees what follows it, and slice clamps a shortened range.
  const result = cuts.reduceRight((text, [start, end, alone]) => {
    const head = text.slice(0, start);
    const tail = text.slice(end);
    if (!alone) return head + tail;
    return dropSeparator(head, tail, finalEol).join("");
  }, content);
  // A cut can turn the rest of a line into a definition, which renders as nothing.
  return definitions(result) !== definitions(content) ||
    referencesAsset(result, assetId, apiBaseUrl)
    ? null
    : result;
}
