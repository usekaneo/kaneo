import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  size,
} from "@floating-ui/dom";
import type { Editor } from "@tiptap/core";
import { useLayoutEffect, useRef } from "react";

export function useSlashMenuFlip(
  editor: Editor | null,
  anchor: { to: number; query: string } | null,
  strategy: "absolute" | "fixed" = "absolute",
) {
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu || !editor || editor.isDestroyed || anchor?.to === undefined)
      return;
    const { view } = editor;
    let revision = 0;
    const place = async () => {
      if (editor.isDestroyed) return;
      const current = ++revision;
      const { left, top, bottom } = view.coordsAtPos(view.state.selection.from);
      const caret = {
        contextElement: view.dom,
        getBoundingClientRect: () => new DOMRect(left, top, 0, bottom - top),
      };
      const { x, y } = await computePosition(caret, menu, {
        strategy,
        placement: "bottom-start",
        middleware: [
          offset(8),
          flip({ crossAxis: false, fallbackPlacements: ["top-start"] }),
          shift(),
          size({
            apply({ availableHeight }) {
              if (current === revision)
                menu.style.maxHeight = `${Math.max(0, availableHeight)}px`;
            },
          }),
        ],
      });
      if (current !== revision) return;
      menu.style.left = `${x}px`;
      menu.style.top = `${y}px`;
    };

    const stop = autoUpdate(view.dom, menu, place);
    view.dom.addEventListener("scroll", place);
    return () => {
      revision++;
      stop();
      view.dom.removeEventListener("scroll", place);
    };
  }, [editor, anchor?.to, anchor?.query, strategy]);

  return menuRef;
}
