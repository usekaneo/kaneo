import { expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { renderPlaceholder } from "./placeholder.js";

it("closes the image hyperlink even without an alt label", () => {
  const ui = makeUi({ ...plainCapabilities, hyperlinks: true });
  const image = { url: "https://kaneo.test/api/asset/a1", alt: "" };
  expect(renderPlaceholder(ui, image, 60)).toBe(
    "\u001b]8;;https://kaneo.test/api/asset/a1\u001b\\[image]\u001b]8;;\u001b\\",
  );
});
