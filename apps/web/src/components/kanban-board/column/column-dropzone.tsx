import {
  SortableContext,
  type SortingStrategy,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { AnimatePresence, useReducedMotion } from "motion/react";
import { memo, useContext, useMemo } from "react";
import type { ProjectWithTasks } from "@/types/project";
import { BoardNestingContext } from "../nesting/board-nesting-context";
import { nestColumnTasks } from "../nesting/nest-column-tasks";
import DropzoneCard from "./dropzone-card";
import { VirtualCardList } from "./virtual-card-list";

const keepOrder: SortingStrategy = () => null;
const VIRTUALIZE_AFTER = 40;

type ColumnDropzoneProps = {
  column: ProjectWithTasks["columns"][number];
  activeTaskId: string | null;
  disableDragDrop?: boolean;
  disableSorting?: boolean;
  animateEntries?: boolean;
  scrollElement: HTMLDivElement | null;
};

function ColumnDropzone({
  column,
  activeTaskId,
  disableDragDrop = false,
  disableSorting = false,
  animateEntries = true,
  scrollElement,
}: ColumnDropzoneProps) {
  const reduceMotion = Boolean(useReducedMotion());
  const { isExpanded, hiddenIds } = useContext(BoardNestingContext);
  const { tasks } = column;
  const rows = useMemo(
    () => nestColumnTasks(tasks, { isExpanded, hiddenIds, activeTaskId }),
    [tasks, isExpanded, hiddenIds, activeTaskId],
  );
  const shownIds = useMemo(() => rows.map((row) => row.task.id), [rows]);

  return (
    <SortableContext
      items={shownIds}
      strategy={disableSorting ? keepOrder : verticalListSortingStrategy}
    >
      {rows.length > VIRTUALIZE_AFTER ? (
        <VirtualCardList
          rows={rows}
          isFinalColumn={column.isFinal}
          activeTaskId={activeTaskId}
          disableDragDrop={disableDragDrop}
          scrollElement={scrollElement}
        />
      ) : (
        <div className="flex flex-col gap-1.5">
          <AnimatePresence initial={false} mode="popLayout">
            {rows.map(({ task, depth, nestedCount, isExpanded }) => (
              <DropzoneCard
                key={task.id}
                task={task}
                depth={depth}
                nestedCount={nestedCount}
                isExpanded={isExpanded}
                isActive={task.id === activeTaskId}
                animateEntry={animateEntries}
                reduceMotion={reduceMotion}
                disableDragDrop={disableDragDrop}
                isFinalColumn={column.isFinal}
              />
            ))}
          </AnimatePresence>
        </div>
      )}
    </SortableContext>
  );
}

export default memo(ColumnDropzone);
