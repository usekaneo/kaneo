import { Parser } from "htmlparser2";
import { marked } from "marked";

// Only mention delivery is bounded. A larger document can still be saved.
const MAX_MENTION_CHARACTERS = 64 * 1024;
const literalTags = new Set(["pre", "code", "script", "style", "textarea"]);

/** Null means the document could not be fully compared with another version. */
export function parseMentionIds(
  content: string | null | undefined,
): string[] | null {
  if (!content) return [];
  if (content.length > MAX_MENTION_CHARACTERS) return null;
  if (!/kaneo-mention/i.test(content)) return [];

  const ids = new Set<string>();
  let literalDepth = 0;
  // Markdown decides which tags are literal. A single HTML parser also tracks
  // legacy <pre>/<code> wrappers split across inline tokens.
  const parser = new Parser({
    onopentag(name, attrs) {
      if (literalTags.has(name)) literalDepth++;
      if (literalDepth) return;
      if (name === "kaneo-mention" && attrs.id) ids.add(attrs.id);
      if (name === "span" && attrs["data-type"] === "kaneo-mention") {
        const id = attrs.id || attrs["data-id"];
        if (id) ids.add(id);
      }
    },
    onclosetag(name) {
      if (literalTags.has(name)) literalDepth--;
    },
  });
  try {
    marked.walkTokens(marked.lexer(content), (token) => {
      if (token.type === "html") parser.write(token.raw);
    });
    parser.end();
  } catch {
    // A malformed document must not fail the save or notify a partial list.
    return null;
  }
  return [...ids];
}
