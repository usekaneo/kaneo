import { useRestoreTaskFocus } from "@/components/project/task-view-keys/use-restore-task-focus";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  type CSSProperties,
  type TouchEvent,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from "react";
import useBulkSelectionStore from "@/store/bulk-selection";
import type Task from "@/types/task";
import { BlockedTasksContext } from "../blocked-tasks-context";
import { NestedSubtasksToggle } from "../nesting/nested-subtasks-toggle";
import TaskCardContent from "./task-card-content";
import { useTaskHoverPrefetch } from "@/hooks/use-task-hover-prefetch";
import { EASE_OUT_CSS } from "@/lib/motion";

const INDENT = 16;
const MAX_INDENT = 4;

type TaskCardProps = {
  task: Task;
  depth?: number;
  nestedCount?: number;
  isExpanded?: boolean;
  disableDragDrop?: boolean;
  isFinalColumn?: boolean;
};

function TaskCard({
  task,
  depth = 0,
  nestedCount = 0,
  isExpanded = true,
  disableDragDrop = false,
  isFinalColumn,
}: TaskCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    disabled: disableDragDrop,
    data: { isFinalColumn },
    transition: { duration: 200, easing: EASE_OUT_CSS },
  });
  // The context menu trigger inside the card stops touchstart from bubbling,
  // so the TouchSensor listens on that trigger instead of this wrapper.
  // Enter and Space belong to the board shortcuts, including range selection.
  const {
    onTouchStart,
    onKeyDown: _onKeyDown,
    ...dragListeners
  } = listeners ?? {};
  const touchStartRef = useRef(onTouchStart);
  useEffect(() => {
    touchStartRef.current = onTouchStart;
  });
  const handleDragTouchStart = useCallback(
    (event: TouchEvent<HTMLElement>) => touchStartRef.current?.(event),
    [],
  );
  const isBlocked = useContext(BlockedTasksContext).has(task.id);
  const hoverPrefetch = useTaskHoverPrefetch(task.id);
  useRestoreTaskFocus(task.id, useBulkSelectionStore);

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
    touchAction: isDragging ? "none" : "auto",
    zIndex: isDragging ? 999 : "auto",
    paddingInlineStart: Math.min(depth, MAX_INDENT) * INDENT || undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-kaneo-sortable
      {...dragListeners}
      {...hoverPrefetch}
      className="select-none"
    >
      <TaskCardContent
        task={task}
        attributes={attributes}
        disableDragDrop={disableDragDrop}
        isFinalColumn={isFinalColumn}
        isBlocked={isBlocked}
        isDragging={isDragging}
        onDragTouchStart={handleDragTouchStart}
      />
      {nestedCount > 0 && (
        <NestedSubtasksToggle
          task={task}
          count={nestedCount}
          isExpanded={isExpanded}
        />
      )}
    </div>
  );
}

export default TaskCard;
