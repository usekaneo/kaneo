import { useCallback, useMemo, useState } from "react";
import { useCollapsedSections } from "@/hooks/use-collapsed-sections";
import type { ProjectWithTasks } from "@/types/project";
import { columnKey } from "../column-key";
import { findTaskColumn } from "../drag-preview/find-task-column";
import { NOTHING_HIDDEN } from "./board-nesting-context";
import { getNestedDropPlacement } from "./get-nested-drop-placement";
import { getNestedIds } from "./get-nested-ids";
import { nestColumnTasks } from "./nest-column-tasks";

type Column = ProjectWithTasks["columns"][number];

export function useBoardNesting(projectId: string) {
  const { isExpanded, toggleSection: toggle } = useCollapsedSections(
    projectId,
    "board-subtasks",
  );
  const [hiddenIds, setHiddenIds] = useState(NOTHING_HIDDEN);
  const context = useMemo(
    () => ({ isExpanded, toggle, hiddenIds }),
    [isExpanded, toggle, hiddenIds],
  );

  const shownTaskIds = useCallback(
    (column: Column) =>
      nestColumnTasks(column.tasks, { isExpanded }).map((row) => row.task.id),
    [isExpanded],
  );

  return {
    context,
    shownTaskIds,
    siblingIds: (column: Column, taskId: string | null) => {
      const rows = nestColumnTasks(column.tasks, { isExpanded });
      const current = rows.find((row) => row.task.id === taskId);
      return current
        ? rows
            .filter((row) => row.parentId === current.parentId)
            .map((row) => row.task.id)
        : [];
    },
    startDrag: (board: ProjectWithTasks, taskId: string) => {
      const tasks = findTaskColumn(board, taskId)?.tasks ?? [];
      const nested = getNestedIds(tasks, taskId);
      setHiddenIds(nested.length ? new Set(nested) : NOTHING_HIDDEN);
    },
    endDrag: () => setHiddenIds(NOTHING_HIDDEN),
    /** Undefined when the target column has no nested cards. */
    resolveDrop: (
      board: ProjectWithTasks,
      shown: ProjectWithTasks,
      activeId: string,
      overId: string,
    ) => {
      const source = findTaskColumn(board, activeId);
      const target = findTaskColumn(shown, overId);
      if (!source || !target?.tasks.some((task) => task.id === activeId))
        return;
      const isSameColumn = columnKey(source) === columnKey(target);
      const rows = nestColumnTasks(target.tasks, {
        isExpanded,
        hiddenIds,
        activeTaskId: activeId,
      });
      const isNested = rows.some((row) => row.depth > 0) || hiddenIds.size > 0;
      if (!isNested || overId === columnKey(target)) return;
      // A card dropped where it started, or on the cards it carries, stays put.
      if (isSameColumn && (overId === activeId || hiddenIds.has(overId)))
        return { overId: activeId, insertAfterTarget: undefined };
      const parentId = rows.find((row) => row.task.id === activeId)?.parentId;
      // Do not let a card vanish into the collapsed parent it was dropped on.
      if (parentId && !isExpanded(parentId)) toggle(parentId);
      return (
        getNestedDropPlacement(rows, activeId, overId) ?? {
          overId: isSameColumn ? activeId : columnKey(target),
          insertAfterTarget: undefined,
        }
      );
    },
  };
}
