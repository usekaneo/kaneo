import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const mobileRequire = createRequire(
  new URL("../../apps/mobile/package.json", import.meta.url),
);
const rendererRequire = createRequire(
  mobileRequire.resolve("react-native-markdown-display"),
);
const MarkdownIt = rendererRequire("markdown-it");

test("mobile Markdown exposes HTTPS links but rejects executable links", () => {
  const parser = new MarkdownIt({ typographer: true });
  const tokens = parser.parse(
    "[Kaneo](https://kaneo.app) [unsafe](javascript:alert(1))",
    {},
  );
  const inline = tokens.find((token) => token.type === "inline");
  const links = inline.children.filter((token) => token.type === "link_open");
  assert.equal(links.length, 1);
  assert.deepEqual(links[0].attrs, [["href", "https://kaneo.app"]]);
});
