import type { BaseUIEvent } from "@base-ui/react/types";
import type { SyntheticEvent } from "react";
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
