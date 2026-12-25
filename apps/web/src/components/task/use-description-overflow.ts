import { useLayoutEffect, useState } from "react";

// Roughly ten lines of description text at the editor's line height, plus the
// space the editor keeps at the bottom for its attach button.
export const DESCRIPTION_COLLAPSED_HEIGHT = 320;

// The editor keeps its full height while the wrapper clips it, so measuring the
// editor itself works whether the description is open or closed.
export function useDescriptionOverflow(element: HTMLElement | null) {
  const [isOverflowing, setIsOverflowing] = useState(false);

  useLayoutEffect(() => {
    if (!element) {
      setIsOverflowing(false);
      return;
    }

    const measure = () => {
      setIsOverflowing(element.scrollHeight > DESCRIPTION_COLLAPSED_HEIGHT);
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return isOverflowing;
}
