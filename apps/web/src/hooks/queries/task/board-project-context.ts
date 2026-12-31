import { createContext } from "react";
import type { ProjectWithTasks } from "@/types/project";

/**
 * The board on screen when it is not the route's project. Cards, rows and
 * context menus read it through `useCachedProject`; cross-project boards have
 * no project id in the URL to look their board up by.
 */
export const BoardProjectContext = createContext<ProjectWithTasks | undefined>(
  undefined,
);
