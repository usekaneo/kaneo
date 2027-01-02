import { createContext } from "react";

type BoardNesting = {
  isExpanded: (taskId: string) => boolean;
  toggle: (taskId: string) => void;
  hiddenIds: ReadonlySet<string>;
};

export const NOTHING_HIDDEN: ReadonlySet<string> = new Set();

export const BoardNestingContext = createContext<BoardNesting>({
  isExpanded: () => true,
  toggle: () => undefined,
  hiddenIds: NOTHING_HIDDEN,
});
