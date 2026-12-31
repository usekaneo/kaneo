import { byCreatedAt, toIsoDate } from "../dates.js";
import type { ImportedComment } from "../types.js";
import type { JiraComment } from "./api-types.js";
import type { HtmlToMarkdown } from "./html.js";
import { toPerson } from "./people.js";

const FALLBACK_AUTHOR = "Jira user";

export function mapComments(
  comments: JiraComment[],
  toMarkdown: HtmlToMarkdown,
): ImportedComment[] {
  const mapped: ImportedComment[] = [];
  for (const comment of comments) {
    const body = commentBody(comment, toMarkdown);
    if (!body) continue;
    const person = toPerson(comment.author);
    const createdAt = toIsoDate(comment.created);
    mapped.push({
      author: {
        name: person?.name ?? person?.email ?? FALLBACK_AUTHOR,
        ...(person?.email ? { email: person.email } : {}),
      },
      body,
      ...(createdAt ? { createdAt } : {}),
    });
  }
  return mapped.sort(byCreatedAt);
}

function commentBody(comment: JiraComment, toMarkdown: HtmlToMarkdown): string {
  if (typeof comment.renderedBody === "string") {
    return toMarkdown(comment.renderedBody);
  }
  return typeof comment.body === "string" ? comment.body.trim() : "";
}
