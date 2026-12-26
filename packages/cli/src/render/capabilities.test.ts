import { describe, expect, it } from "vite-plus/test";
import {
  detectCapabilities,
  detectColorLevel,
  detectHyperlinks,
  detectUnicode,
} from "./capabilities.js";

const tty = { isTTY: true, columns: 100 };
const pipe = { isTTY: false, columns: undefined };

describe("detectColorLevel", () => {
  it("respects NO_COLOR", () => {
    expect(
      detectColorLevel(
        { NO_COLOR: "1", COLORTERM: "truecolor" },
        tty,
        "darwin",
      ),
    ).toBe(0);
  });

  it("lets FORCE_COLOR win over NO_COLOR and pipes", () => {
    expect(
      detectColorLevel({ NO_COLOR: "1", FORCE_COLOR: "3" }, pipe, "darwin"),
    ).toBe(3);
    expect(detectColorLevel({ FORCE_COLOR: "0" }, tty, "darwin")).toBe(0);
    expect(detectColorLevel({ FORCE_COLOR: "" }, pipe, "darwin")).toBe(1);
  });

  it("detects truecolor and 256 colors", () => {
    expect(detectColorLevel({ COLORTERM: "truecolor" }, tty, "linux")).toBe(3);
    expect(detectColorLevel({ TERM: "xterm-256color" }, tty, "linux")).toBe(2);
    expect(detectColorLevel({ TERM: "xterm" }, tty, "linux")).toBe(1);
  });
});

describe("detectUnicode", () => {
  it("only enables Unicode in a UTF-8 locale", () => {
    expect(detectUnicode({ LANG: "C" }, "linux")).toBe(false);
    expect(detectUnicode({ LANG: "en_US.UTF-8" }, "linux")).toBe(true);
  });

  it("needs a modern Windows terminal", () => {
    expect(detectUnicode({}, "win32")).toBe(false);
    expect(detectUnicode({ WT_SESSION: "1" }, "win32")).toBe(true);
  });
});

describe("detectHyperlinks", () => {
  it("only enables known terminals", () => {
    expect(detectHyperlinks({ TERM_PROGRAM: "Apple_Terminal" }, tty)).toBe(
      false,
    );
    expect(detectHyperlinks({ TERM: "xterm-kitty" }, tty)).toBe(true);
  });

  it("can be forced either way", () => {
    expect(detectHyperlinks({ FORCE_HYPERLINK: "1" }, pipe)).toBe(true);
    expect(
      detectHyperlinks(
        { FORCE_HYPERLINK: "0", TERM_PROGRAM: "iTerm.app" },
        tty,
      ),
    ).toBe(false);
  });
});

describe("detectCapabilities", () => {
  it("keeps escape sequences off pipes and uses the configured width", () => {
    const env = { TERM_PROGRAM: "iTerm.app", COLUMNS: "132" };
    expect(detectCapabilities(env, pipe, "linux")).toEqual({
      color: 0,
      unicode: true,
      hyperlinks: false,
      animate: false,
      columns: 132,
    });
    expect(detectCapabilities({}, pipe, "linux").columns).toBe(80);
  });

  it("disables graphics and animation on dumb terminals", () => {
    const env = { TERM: "dumb", TERM_PROGRAM: "iTerm.app" };
    expect(detectCapabilities(env, tty, "linux")).toMatchObject({
      color: 0,
      unicode: false,
      hyperlinks: false,
      animate: false,
    });
  });

  it("suppresses animation on CI even in an interactive terminal", () => {
    const env = { TERM_PROGRAM: "iTerm.app" };
    expect(detectCapabilities(env, tty, "darwin")).toMatchObject({
      color: 3,
      hyperlinks: true,
      animate: true,
    });
    expect(detectCapabilities({ ...env, CI: "1" }, tty, "darwin").animate).toBe(
      false,
    );
  });
});
