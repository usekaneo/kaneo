import { type RefObject, useLayoutEffect, useState } from "react";

const GAP = 8;

type Caret = { top: number; bottom: number };

export function shouldFlipAbove(
  caret: Caret,
  menuHeight: number,
  viewportHeight: number,
) {
  const spaceBelow = viewportHeight - caret.bottom - GAP;
  const spaceAbove = caret.top - GAP;
  return menuHeight > spaceBelow && spaceAbove > spaceBelow;
}

export function useSlashMenuFlip(
  menuRef: RefObject<HTMLElement | null>,
  caret: Caret | null,
  itemCount: number,
) {
  const [flipped, setFlipped] = useState(false);
  const caretTop = caret?.top;
  const caretBottom = caret?.bottom;

  useLayoutEffect(() => {
    if (caretTop === undefined || caretBottom === undefined) return;
    const place = () => {
      if (!menuRef.current) return;
      setFlipped(
        shouldFlipAbove(
          { top: caretTop, bottom: caretBottom },
          menuRef.current.offsetHeight,
          window.innerHeight,
        ),
      );
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [caretTop, caretBottom, itemCount, menuRef]);

  return (top: number) =>
    flipped && caret
      ? {
          top: top - (caret.bottom - caret.top) - 2 * GAP,
          transform: "translateY(-100%)",
        }
      : { top };
}
