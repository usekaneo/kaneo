import { expect, test } from "vite-plus/test";
import { renderMarkdown } from "./markdown";

test("explicit heading suffixes cannot collide with auto-numbered headings", () => {
  const { html, toc } = renderMarkdown(
    "## Setup\n## Setup\n### Setup 2\n## Setup",
  );
  const ids = toc.map((entry) => entry.id);
  expect(ids).toEqual(["setup", "setup-2", "setup-2-2", "setup-3"]);
  expect([...html.matchAll(/id="([^"]+)"/g)].map((match) => match[1])).toEqual(
    ids,
  );
});

test("only external web links open another tab", () => {
  for (const link of [
    "/docs",
    "#setup",
    "https://KANEO.APP:443/blog",
    "mailto:a@example.com",
  ]) {
    expect(renderMarkdown(`[link](${link})`).html).not.toContain(
      'target="_blank"',
    );
  }
  for (const link of ["https://kaneo.app.example.com", "//example.com/path"]) {
    expect(renderMarkdown(`[link](${link})`).html).toContain(
      'target="_blank" rel="noreferrer noopener"',
    );
  }
});
