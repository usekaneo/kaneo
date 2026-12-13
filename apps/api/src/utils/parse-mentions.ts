import { Parser } from "htmlparser2";
import { marked } from "marked";

const literalTags = new Set(["pre", "code", "script", "style", "textarea"]);

export function parseMentionIds(content: string | null | undefined): string[] {
  if (!content || !/<kaneo-mention\s/i.test(content)) return [];

  const ids = new Set<string>();
  let literalDepth = 0;
  // Markdown decides which tags are literal. A single HTML parser also tracks
  // legacy <pre>/<code> wrappers split across inline tokens.
  const parser = new Parser({
    onopentag(name, attrs) {
      if (literalTags.has(name)) literalDepth++;
      if (literalDepth === 0 && name === "kaneo-mention" && attrs.id)
        ids.add(attrs.id);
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
    return [];
  }
  return [...ids];
}
