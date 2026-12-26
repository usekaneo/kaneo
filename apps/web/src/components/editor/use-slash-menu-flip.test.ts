import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useSlashMenuFlip } from "./use-slash-menu-flip";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("limits the menu to the larger side on resize and stops measuring after close", async () => {
  const viewport = vi
    .spyOn(document.documentElement, "clientHeight", "get")
    .mockReturnValue(800);
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(386);
  const coordsAtPos = vi.fn(() => ({ top: 300, bottom: 320, left: 40 }));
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
  const menu = getByRole("menu");
  await waitFor(() => expect(menu.style.top).toBe("328px"));
  viewport.mockReturnValue(500);
  fireEvent.resize(window);
  await waitFor(() => expect(menu.style.maxHeight).toBe("292px"));

  unmount();
  coordsAtPos.mockClear();
  fireEvent.resize(window);
  expect(coordsAtPos).not.toHaveBeenCalled();
});
