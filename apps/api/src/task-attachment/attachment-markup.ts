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

/**
 * Removes every embed of the asset that the editor, the CLI or this API wrote,
 * with the blank lines a standalone one leaves. Null when another reference to
 * the asset remains. Matches text, because parsing Markdown of any length under
 * the task lock can stall the process.
 */
export function removeAttachmentEmbeds(content: string, assetId: string) {
  // Any origin: saved embeds carry whichever address the uploader reached.
  const url = `(?:https?://[^\\s"'<>()]*)?/api/asset/${assetId}`;
  // Only the first such attribute can match. With a repeated one in play, each
  // tag would double the work.
  const attributes = (name: string) =>
    String.raw`\b(?:(?!\s${name}=)[^<>])*\s${name}="${url}"[^<>]*`;
  const title = String.raw`(?: "(?:\\.|[^"\\\n]){0,300}")?`;
  const embed = `(?:${[
    String.raw`!\[(?:\\.|[^\]\\\n]){0,300}\]\(<?${url}>?${title}\)`,
    `<img${attributes("src")}>`,
    String.raw`<kaneo-attachment${attributes("url")}(?:>\s*</kaneo-attachment>|/>)`,
  ].join("|")})`;
  const embeds = String.raw`${embed}(?:\s*${embed})*`;
  const removable = [
    // Extra blank lines would show as empty paragraphs in the editor.
    String.raw`(?<=^|\n[ \t]*\r?\n)[ \t]*${embeds}(?:[ \t]*(?:\r?\n|$))+`,
    String.raw`(?<=\n)[ \t]*${embeds}[ \t]*(?:\r?\n|$)`,
    embeds,
  ].join("|");
  const result = content.replace(new RegExp(removable, "gi"), "").trimEnd();
  return contentReferencesAsset(result, assetId) ? null : result;
}
