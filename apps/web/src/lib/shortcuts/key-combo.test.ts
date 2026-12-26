import { describe, expect, it } from "vite-plus/test";
import { matchesCombo, parseCombo } from "./key-combo";

const event = (key: string, code: string, mods: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key, code, ...mods });

describe("matchesCombo", () => {
  it("maps mod to Command on Mac and Control elsewhere", () => {
    const combo = parseCombo("mod+k");
    expect(
      matchesCombo(combo, event("k", "KeyK", { metaKey: true }), true),
    ).toBe(true);
    expect(
      matchesCombo(combo, event("k", "KeyK", { ctrlKey: true }), true),
    ).toBe(false);
    expect(
      matchesCombo(combo, event("k", "KeyK", { ctrlKey: true }), false),
    ).toBe(true);
  });

  it("requires exact modifiers", () => {
    expect(
      matchesCombo(
        parseCombo("c"),
        event("c", "KeyC", { shiftKey: true }),
        true,
      ),
    ).toBe(false);
    expect(
      matchesCombo(
        parseCombo("shift+d"),
        event("D", "KeyD", { shiftKey: true }),
        true,
      ),
    ).toBe(true);
    expect(matchesCombo(parseCombo("shift+d"), event("d", "KeyD"), true)).toBe(
      false,
    );
  });

  it("uses the physical key when Option changes the typed character", () => {
    expect(
      matchesCombo(
        parseCombo("alt+u"),
        event("¨", "KeyU", { altKey: true }),
        true,
      ),
    ).toBe(true);
  });

  it("matches shifted punctuation by its unshifted key", () => {
    expect(
      matchesCombo(
        parseCombo("mod+shift+,"),
        event("<", "Comma", { metaKey: true, shiftKey: true }),
        true,
      ),
    ).toBe(true);
    expect(
      matchesCombo(
        parseCombo("ctrl+shift+1"),
        event("!", "Digit1", { ctrlKey: true, shiftKey: true }),
        true,
      ),
    ).toBe(true);
  });

  it("lets symbol bindings ignore the Shift needed to type them", () => {
    expect(
      matchesCombo(
        parseCombo("?"),
        event("?", "Slash", { shiftKey: true }),
        true,
      ),
    ).toBe(true);
  });
});
