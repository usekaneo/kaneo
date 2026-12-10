import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { shouldFlipAbove, useSlashMenuFlip } from "./use-slash-menu-flip";

describe("shouldFlipAbove", () => {
  it("stays below when the menu fits under the caret", () => {
    expect(shouldFlipAbove({ top: 100, bottom: 120 }, 300, 700)).toBe(false);
  });

  it("flips above when the menu runs past the bottom and there is more room above", () => {
    expect(shouldFlipAbove({ top: 590, bottom: 610 }, 386, 700)).toBe(true);
  });

  it("stays below when neither side has more room", () => {
    expect(shouldFlipAbove({ top: 150, bottom: 170 }, 386, 420)).toBe(false);
  });
});

describe("useSlashMenuFlip", () => {
  const menuRef = { current: { offsetHeight: 386 } as HTMLElement };

  beforeEach(() => {
    window.innerHeight = 700;
  });

  it("places the menu under the caret when it fits", () => {
    const { result } = renderHook(() =>
      useSlashMenuFlip(menuRef, { top: 100, bottom: 120 }, 9),
    );

    expect(result.current(128)).toEqual({ top: 128 });
  });

  it("places the menu above the caret near the bottom of the window", () => {
    const { result } = renderHook(() =>
      useSlashMenuFlip(menuRef, { top: 590, bottom: 610 }, 9),
    );

    expect(result.current(618)).toEqual({
      top: 582,
      transform: "translateY(-100%)",
    });
  });

  it("moves the menu above the caret when the window shrinks while it is open", () => {
    const { result } = renderHook(() =>
      useSlashMenuFlip(menuRef, { top: 300, bottom: 320 }, 9),
    );
    expect(result.current(328)).toEqual({ top: 328 });

    act(() => {
      window.innerHeight = 500;
      window.dispatchEvent(new Event("resize"));
    });

    expect(result.current(328)).toEqual({
      top: 292,
      transform: "translateY(-100%)",
    });
  });
});
