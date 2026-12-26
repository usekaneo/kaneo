import { describe, expect, it } from "vite-plus/test";
import { logo } from "./logo.js";
import { makeUi } from "./ui.js";

const make = (unicode: boolean, columns: number) =>
  makeUi({ color: 0, unicode, hyperlinks: false, animate: false, columns });

describe("logo", () => {
  it("collapses to one line on narrow terminals", () => {
    expect(logo(make(true, 40))).toEqual(["  ▅▆▇ kaneo"]);
  });

  it("uses plain text without unicode", () => {
    expect(logo(make(false, 120))).toEqual(["  kaneo"]);
  });
});
