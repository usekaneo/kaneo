import type { BaseUIEvent } from "@base-ui/react/types";
import type { KeyboardEvent, SyntheticEvent } from "react";
import { isOwnDomEvent } from "@/lib/is-own-dom-event";

export function guardBoardContextMenu(event: BaseUIEvent<SyntheticEvent>) {
  if (
    !isOwnDomEvent(event) ||
    (event.target instanceof Element &&
      event.target.closest("[data-task-id]") !==
        event.currentTarget.closest("[data-task-id]"))
  ) {
    event.preventBaseUIHandler();
  }
}

// Some browsers do not fire contextmenu for keyboard shortcuts on a div.
export function openBoardContextMenu(event: KeyboardEvent<HTMLElement>) {
  if (
    event.defaultPrevented ||
    event.target !== event.currentTarget ||
    (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey))
  )
    return;

  event.preventDefault();
  const { left, top } = event.currentTarget.getBoundingClientRect();
  event.currentTarget.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: left + 10,
      clientY: top + 10,
    }),
  );
}
