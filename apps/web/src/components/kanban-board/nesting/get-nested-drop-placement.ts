import { arrayMove } from "@dnd-kit/sortable";
import type { CardRow } from "./nest-column-tasks";

/**
 * Turn a drop on any card into a place beside a sibling. Dropping never
 * changes a task's parent: a top-level card lands around whole groups and a
 * nested card stays within its parent. Returns null when the card has no
 * sibling to land beside.
 */
export function getNestedDropPlacement(
  rows: readonly CardRow[],
  activeId: string,
  overId: string,
) {
  const from = rows.findIndex((row) => row.task.id === activeId);
  const over = rows.findIndex((row) => row.task.id === overId);
  if (from < 0) return null;
  const { parentId } = rows[from];
  const siblings = arrayMove([...rows], from, over < 0 ? from : over).filter(
    (row) => row.parentId === parentId,
  );
  const index = siblings.findIndex((row) => row.task.id === activeId);
  const next = siblings[index + 1];
  if (next) return { overId: next.task.id, insertAfterTarget: false };
  const previous = siblings[index - 1];
  if (previous) return { overId: previous.task.id, insertAfterTarget: true };
  return null;
}
