import { expect, it } from "vite-plus/test";
import { mapComments } from "./comments.js";
import { createJiraHtmlToMarkdown } from "./html.js";

it("keeps wiki comments and author fallbacks but skips empty or unrendered documents", () => {
  expect(
    mapComments(
      [
        { author: null, body: " Wiki *text* " },
        { body: { type: "doc" } },
        { renderedBody: "<p></p>" },
        {
          author: { emailAddress: "bot@example.com" },
          renderedBody: "<p>Hi</p>",
        },
      ],
      createJiraHtmlToMarkdown("https://jira.example.com"),
    ),
  ).toEqual([
    { author: { name: "Jira user" }, body: "Wiki *text*" },
    {
      author: { name: "bot@example.com", email: "bot@example.com" },
      body: "Hi",
    },
  ]);
});
