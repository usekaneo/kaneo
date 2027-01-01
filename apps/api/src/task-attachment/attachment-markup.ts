import { contentReferencesAsset } from "../storage/cleanup-assets";

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

// The test in apps/mobile/src/lib/legacy-html.ts: editors read such text as HTML.
export const isLegacyHtml = (text: string) =>
  /^\s*<(p|h[1-6]|ul|ol|blockquote|pre|div|table)\b/i.test(text);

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

// PostgreSQL text cannot hold NUL, so it can stand for an embed until the blank
// lines around it are gone. One pattern for both would backtrack exponentially.
const REMOVED = "\0";
const removedLines = new RegExp(
  [
    // Extra blank lines would show as empty paragraphs in the editor.
    String.raw`(?<=^|\n[ \t]*\r?\n)[ \t]*${REMOVED}[\s${REMOVED}]*(?:\n|$)`,
    String.raw`(?<=\n)[ \t]*${REMOVED}[ \t${REMOVED}]*(?:\r?\n|$)`,
    REMOVED,
  ].join("|"),
  "g",
);

// A fence opens a line, a quote or a list item, and ends at one at least as long.
// An unclosed one runs on.
const fencedBlocks =
  /(?<=^|\n)[ \t>]*(?:(?:[*+-]|\d+[.)])[ \t>]+)*(`{3,}(?!`)(?![^\n]*`)|~{3,})[\s\S]*?(?:\n[ \t>]*\1[`~ \t\r]*(?=\n|$)|$)/g;
// A span ends at a run of the same length and crosses no blank line or fence. The
// limit keeps runs that never close from each scanning the rest of the text.
const codeSpans =
  /(?<!`)(`+)(?!`)(?:[^\n]|\n(?!\s*(?:\n|```|~~~))){1,2000}?(?<!`)\1(?!`)/g;

/**
 * Removes every embed of the asset that the editor, the CLI or this API wrote,
 * with the blank lines a standalone one leaves. Null when fenced or inline code
 * quotes the asset, or another reference to it remains. Matches text, because
 * parsing Markdown of any length under the task lock can stall the process.
 */
export function removeAttachmentEmbeds(content: string, assetId: string) {
  for (const code of [fencedBlocks, codeSpans])
    for (const [sample] of content.matchAll(code))
      if (contentReferencesAsset(sample, assetId)) return null;
  // Any origin: saved embeds carry whichever address the uploader reached.
  const url = `(?:https?://[^\\s"'<>()]*)?/api/asset/${assetId}`;
  // Only the first such attribute can match, which keeps a long tag linear.
  const attributes = (name: string) =>
    String.raw`\b(?:(?!\s${name}=)[^<>])*\s${name}="${url}"[^<>]*`;
  const title = String.raw`(?: "(?:\\.|[^"\\\n]){0,300}")?`;
  // The comment editor leaves brackets in alt text unescaped. Only a closed pair
  // counts, or a stray "![" earlier on the line would take the text after it.
  const alt = String.raw`(?:\\.|\[[^[\]\\\n]*\]|[^[\]\\\n]){0,300}`;
  const embed = [
    String.raw`!\[${alt}\]\(<?${url}>?${title}\)`,
    `<img${attributes("src")}>`,
    String.raw`<kaneo-attachment${attributes("url")}(?:>\s*</kaneo-attachment>|/>)`,
  ].join("|");
  const result = content
    .replace(new RegExp(embed, "gi"), REMOVED)
    .replace(removedLines, "")
    .trimEnd();
  return contentReferencesAsset(result, assetId) ? null : result;
}
