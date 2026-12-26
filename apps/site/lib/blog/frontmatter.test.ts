import { expect, test } from "vite-plus/test";
import { parseFrontmatter } from "./frontmatter";

test("blog metadata accepts Windows line endings and a byte order mark", () => {
  const source =
    '\uFEFF---\r\ntitle: "One: Two"\r\nfeatured: true\r\n---\r\nBody';
  expect(parseFrontmatter(source, "post.md")).toEqual({
    data: { title: "One: Two", featured: true },
    content: "Body",
  });
});

test("a key starting with three dashes does not end the header", () => {
  expect(() =>
    parseFrontmatter("---\ntitle: Title\n---draft: true\n", "post.md"),
  ).toThrow(/unterminated/);
});
