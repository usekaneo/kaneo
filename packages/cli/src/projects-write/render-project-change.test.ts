import { expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { renderProjectChange } from "./render-project-change.js";

it("keeps the key and move target visible when the name is truncated", () => {
  const [, line = ""] = renderProjectChange(makeUi(plainCapabilities), {
    verb: "Moved",
    name: "A very long project name ".repeat(5),
    key: "LONG",
    url: "https://kaneo.test/p",
    target: "Side Project",
  });
  expect(stringWidth(line)).toBeLessThanOrEqual(80);
  expect(line).toContain("… · LONG → Side Project");
});
