import { describe, expect, it } from "vite-plus/test";
import type { ImageContext } from "./image-protocol.js";
import { resolveImageTarget } from "./image-target.js";

const tty = { isTTY: true, columns: 80 };
const piped = { isTTY: false, columns: undefined };
const truecolor: ImageContext = { json: false, color: 3, unicode: true };

describe("resolveImageTarget", () => {
  it("recognizes Kitty and Ghostty graphics", () => {
    expect(
      resolveImageTarget({ TERM: "xterm-kitty" }, tty, truecolor).protocol,
    ).toBe("kitty");
    expect(
      resolveImageTarget({ TERM_PROGRAM: "ghostty" }, tty, truecolor).protocol,
    ).toBe("kitty");
    expect(
      resolveImageTarget({ KITTY_WINDOW_ID: "1" }, tty, truecolor).protocol,
    ).toBe("kitty");
  });

  it("uses iTerm2 graphics and ignores unrecognized overrides in WezTerm", () => {
    expect(
      resolveImageTarget({ LC_TERMINAL: "iTerm2" }, tty, truecolor).protocol,
    ).toBe("iterm");
    expect(
      resolveImageTarget({ TERM_PROGRAM: "iTerm.app" }, tty, truecolor)
        .protocol,
    ).toBe("iterm");
    const env = { TERM_PROGRAM: "WezTerm", KANEO_IMAGES: "sixel" };
    expect(resolveImageTarget(env, tty, truecolor).protocol).toBe("iterm");
  });

  it("only falls back to blocks with Unicode and enough colors", () => {
    const env = { TERM_PROGRAM: "vscode", COLORFGBG: "0;15" };
    expect(resolveImageTarget(env, tty, { ...truecolor, color: 2 })).toEqual({
      protocol: "blocks",
      level: 2,
      tmux: false,
      background: [255, 255, 255],
    });
    expect(
      resolveImageTarget(env, tty, { ...truecolor, color: 1 }).protocol,
    ).toBe("none");
    expect(
      resolveImageTarget(env, tty, { ...truecolor, unicode: false }).protocol,
    ).toBe("none");
  });

  it("uses plain blocks in tmux but wraps explicitly requested graphics", () => {
    const env = { TMUX: "/tmp/tmux", TERM: "xterm-kitty" };
    expect(resolveImageTarget(env, tty, truecolor)).toEqual({
      protocol: "blocks",
      level: 3,
      tmux: false,
      background: null,
    });
    expect(
      resolveImageTarget({ ...env, KANEO_IMAGES: "kitty" }, tty, truecolor),
    ).toMatchObject({
      protocol: "kitty",
      tmux: true,
    });
  });

  it("suppresses graphics on pipes and dumb or disabled terminals", () => {
    const env = { TERM_PROGRAM: "iTerm.app" };
    expect(resolveImageTarget(env, piped, truecolor).protocol).toBe("none");
    expect(
      resolveImageTarget({ ...env, TERM: "dumb" }, tty, truecolor).protocol,
    ).toBe("none");
    expect(
      resolveImageTarget({ ...env, KANEO_IMAGES: " OFF " }, tty, truecolor)
        .protocol,
    ).toBe("none");
  });

  it("explicit overrides work on pipes but cannot pollute JSON", () => {
    const env = { KANEO_IMAGES: "iterm" };
    expect(resolveImageTarget(env, piped, truecolor).protocol).toBe("iterm");
    expect(
      resolveImageTarget(env, tty, { ...truecolor, json: true }).protocol,
    ).toBe("none");
  });
});
