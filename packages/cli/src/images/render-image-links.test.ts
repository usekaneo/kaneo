import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { renderImageLinks } from "./render-image-links.js";

const ui = makeUi({ ...plainCapabilities, columns: 40 });

describe("renderImageLinks", () => {
  it("aligns double-digit numbers without truncating links", () => {
    const images = Array.from({ length: 10 }, (_, index) => ({
      url: `https://kaneo.test/api/asset/a-very-long-identifier-${index}`,
      alt: "",
    }));
    const lines = renderImageLinks(ui, images, { indent: 0, hidden: 0 });
    expect(lines[0]).toBe(" 1. Image");
    expect(lines[18]).toBe("10. Image");
    expect(lines[19]).toBe(
      "    https://kaneo.test/api/asset/a-very-long-identifier-9",
    );
  });
});
