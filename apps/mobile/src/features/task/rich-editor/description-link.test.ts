import { expect, it } from "vite-plus/test";

import { isDescriptionLink } from "./description-link";

it.each([
  "https://example.com/a?b=1&c=2#section",
  "HTTP://intranet:3000/page",
  "https://example.com/" + "a".repeat(3000),
])("allows a full web destination", (href) => {
  expect(isDescriptionLink(href)).toBe(true);
});

it.each([
  "javascript:alert(1)",
  "intent://example.org",
  "file:///tmp/file",
  "data:text/html,test",
  "//example.org",
  "/path",
  "https:///example.org",
  "https://example.org@other.org",
  "https://example.org\\@other.org",
  "https://example.org\n/next",
  "https://example.org:abc",
  "https://example.org/a\u0000b",
])("blocks %s", (href) => {
  expect(isDescriptionLink(href)).toBe(false);
});
