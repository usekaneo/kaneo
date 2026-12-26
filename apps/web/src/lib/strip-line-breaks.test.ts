import { describe, expect, it } from "vite-plus/test";
import { stripLineBreaks } from "./strip-line-breaks";

describe("stripLineBreaks", () => {
  it("joins lines without changing other spacing", () => {
    expect(stripLineBreaks("  Fix  the\n  drawer\r\non phones ")).toBe(
      "  Fix  the drawer on phones ",
    );
  });
});
