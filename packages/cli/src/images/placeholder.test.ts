import { describe, expect, it } from "vite-plus/test";
import { makeUi } from "../render/ui.js";
import { renderCaption, renderPlaceholder } from "./placeholder.js";

const ui = makeUi({
  color: 0,
  unicode: true,
  hyperlinks: false,
  animate: false,
  columns: 80,
});

const image = { url: "https://kaneo.test/api/asset/a1", alt: "Diagram" };

describe("renderPlaceholder", () => {
  it("labels images without alt text", () => {
    expect(renderPlaceholder(ui, { ...image, alt: "" }, 60)).toBe("[image]");
  });

  it("links the label to the image", () => {
    const linked = makeUi({ ...ui.caps, hyperlinks: true });
    expect(renderPlaceholder(linked, image, 60)).toBe(
      "\u001b]8;;https://kaneo.test/api/asset/a1\u001b\\[image: Diagram]\u001b]8;;\u001b\\",
    );
  });
});

describe("renderCaption", () => {
  it("truncates long captions", () => {
    expect(renderCaption(ui, { ...image, alt: "x".repeat(30) }, 10)).toBe(
      "xxxxxxxxx…",
    );
  });
});
