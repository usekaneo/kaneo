import { createContext } from "react";

export const BlockedTasksContext = createContext<ReadonlySet<string>>(
  new Set(),
);
