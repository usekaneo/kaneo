import { useDroppable } from "@dnd-kit/core";
import { cva } from "class-variance-authority";
import { memo, useState } from "react";
import { cn } from "@/lib/cn";
import { useBackgroundStore } from "@/store/background";
import type { ProjectWithTasks } from "@/types/project";
import { columnKey } from "../column-key";
import ColumnDropzone from "./column-dropzone";
import { ColumnHeader } from "./column-header";
import { ColumnSortHint } from "./column-sort-hint";

type ColumnProps = {
  projectId: string;
  workspaceId: string;
  archiveTasks: ProjectWithTasks["columns"][number]["tasks"];
  column: ProjectWithTasks["columns"][number];
  activeTaskId: string | null;
  sortHint?: string;
  disableDragDrop?: boolean;
  disableSorting?: boolean;
  disableCollectionActions?: boolean;
  animateEntries?: boolean;
  disableTaskCreation?: boolean;
};

export const columnVariants = cva(
  "group relative flex h-full min-h-0 w-full flex-col rounded-xl transition-colors duration-150",
  {
    defaultVariants: {
      isDropzoneOver: false,
      backgroundImage: false,
    },
    variants: {
      isDropzoneOver: {
        true: "",
        false: "",
      },
      backgroundImage: {
        true: "border border-border/70 bg-background/75 shadow-md",
        false: "bg-board-lane",
      },
    },
    compoundVariants: [
      {
        isDropzoneOver: true,
        backgroundImage: false,
        class: "ring-2 ring-board-card-ring",
      },
      {
        isDropzoneOver: true,
        backgroundImage: true,
        class:
          "bg-linear-to-b from-primary/10 to-primary/10 ring-2 ring-primary/60",
      },
    ],
  },
);

function Column({
  projectId,
  workspaceId,
  column,
  archiveTasks,
  activeTaskId,
  sortHint,
  disableDragDrop = false,
  disableSorting = false,
  disableCollectionActions = false,
  animateEntries = true,
  disableTaskCreation = false,
}: ColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: columnKey(column),
    data: { type: "column", column },
  });
  const { background } = useBackgroundStore();
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null,
  );

  return (
    <div
      ref={setNodeRef}
      className={columnVariants({
        isDropzoneOver: isOver && !disableDragDrop,
        backgroundImage: !!background,
      })}
    >
      <div
        className={cn(
          "shrink-0 pt-1 pr-2 pl-3",
          background && "rounded-t-[calc(var(--radius-xl)-1px)] bg-background",
        )}
      >
        <ColumnHeader
          workspaceId={workspaceId}
          projectId={projectId}
          column={column}
          archiveTasks={archiveTasks}
          disableCollectionActions={disableCollectionActions}
          disableTaskCreation={disableTaskCreation}
        />
      </div>
      <div
        ref={setScrollElement}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1.5 pt-1.5 pb-1.5 [-webkit-overflow-scrolling:touch]"
      >
        <ColumnDropzone
          scrollElement={scrollElement}
          column={column}
          activeTaskId={activeTaskId}
          disableDragDrop={disableDragDrop}
          disableSorting={disableSorting}
          animateEntries={animateEntries}
        />
      </div>
      {sortHint && <ColumnSortHint label={sortHint} />}
    </div>
  );
}

export default memo(Column);
