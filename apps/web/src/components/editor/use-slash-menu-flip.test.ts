import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { useSlashMenuFlip } from "./use-slash-menu-flip";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderMenu(top: number, height = 700) {
  const viewport = vi
    .spyOn(document.documentElement, "clientHeight", "get")
    .mockReturnValue(height);
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(386);
  const coordsAtPos = vi.fn(() => ({ top, bottom: top + 20, left: 40 }));
  const editor = {
    view: {
      dom: document.body,
      coordsAtPos,
      state: { selection: { from: 2 } },
    },
  } as unknown as Editor;

  function Menu() {
    const ref = useSlashMenuFlip(editor, { to: 2, query: "" });
    return createElement("div", {
      ref,
      role: "menu",
      style: { position: "absolute" },
    });
  }
  const { getByRole, unmount } = render(createElement(Menu));
  return { menu: getByRole("menu"), viewport, coordsAtPos, unmount };
}

describe("useSlashMenuFlip", () => {
  it.each([
    { top: 100, expected: "128px" },
    { top: 590, expected: "196px" },
  ])("fits a menu at caret $top in the viewport", async ({ top, expected }) => {
    const { menu } = renderMenu(top);
    await waitFor(() => expect(menu.style.top).toBe(expected));
  });

  it("uses the larger side and limits the menu height when neither side fits", async () => {
    const { menu } = renderMenu(150, 420);
    await waitFor(() => expect(menu.style.top).toBe("178px"));
    expect(menu.style.maxHeight).toBe("242px");
  });

  it("updates the visible side on resize and stops measuring after close", async () => {
    const { menu, viewport, coordsAtPos, unmount } = renderMenu(300, 800);
    await waitFor(() => expect(menu.style.top).toBe("328px"));
    viewport.mockReturnValue(500);
    fireEvent.resize(window);
    await waitFor(() => expect(menu.style.maxHeight).toBe("292px"));

    unmount();
    coordsAtPos.mockClear();
    fireEvent.resize(window);
    expect(coordsAtPos).not.toHaveBeenCalled();
  });
});
