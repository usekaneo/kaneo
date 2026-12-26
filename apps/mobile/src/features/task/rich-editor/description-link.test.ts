import { expect, it } from "vite-plus/test";

import { isDescriptionLink } from "./description-link";

it.each([
  ["a query and fragment", "https://example.com/a?b=1&c=2#section"],
  ["an intranet port", "HTTP://intranet:3000/page"],
  ["a long path", "https://example.com/" + "a".repeat(3000)],
])("allows a web destination with %s", (_, href) => {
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
])("blocks %j", (href) => {
  expect(isDescriptionLink(href)).toBe(false);
});
