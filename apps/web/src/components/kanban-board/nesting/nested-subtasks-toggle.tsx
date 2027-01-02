import { ChevronRight } from "lucide-react";
import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { stopCardEvents } from "@/components/task-chips/stop-card-events";
import { cn } from "@/lib/cn";
import type Task from "@/types/task";
import { BoardNestingContext } from "./board-nesting-context";

type NestedSubtasksToggleProps = {
  task: Pick<Task, "id" | "title">;
  count: number;
  isExpanded: boolean;
};

export function NestedSubtasksToggle({
  task,
  count,
  isExpanded,
}: NestedSubtasksToggleProps) {
  const { t } = useTranslation();
  const { toggle } = useContext(BoardNestingContext);
  const label = t("tasks:subtasks.nestedCount", { count });

  return (
    <button
      type="button"
      aria-expanded={isExpanded}
      aria-label={`${label}: ${task.title}`}
      className="mt-1 flex h-6 cursor-pointer items-center gap-1 rounded-md px-1.5 text-board-id text-xs outline-none transition-colors hover:bg-chip-hover hover:text-board-title focus-visible:ring-2 focus-visible:ring-ring"
      {...stopCardEvents}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        toggle(task.id);
      }}
    >
      <ChevronRight
        aria-hidden="true"
        className={cn(
          "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
          isExpanded && "rotate-90",
        )}
      />
      {label}
    </button>
  );
}
