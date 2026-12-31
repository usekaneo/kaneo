import { Calendar } from "lucide-react";
import { useTranslation } from "react-i18next";
import TaskDueDatePopover from "@/components/task/task-due-date-popover";
import { cn } from "@/lib/cn";
import { useLocalDay } from "@/hooks/use-local-day";
import { displayDueDate } from "@/lib/display-due-date";
import { formatDateMedium } from "@/lib/format";
import { getRelativeDueDate } from "@/lib/relative-due-date";
import { parseTaskDate } from "@/lib/task-schedule";
import type Task from "@/types/task";
import { formatRelativeDueDate } from "./format-relative-due-date";
import { stopCardEvents } from "./stop-card-events";
import { taskChipClass } from "./task-chip-class";

type DueDateChipProps = {
  task: Task;
  isCompleted?: boolean;
};

export function DueDateChip({ task, isCompleted = false }: DueDateChipProps) {
  const { t } = useTranslation();
  const today = useLocalDay(task.dueDateTimeZone);
  const due = parseTaskDate(displayDueDate(task));
  if (!due) return null;

  const relative = getRelativeDueDate(due, new Date(today));
  const fullDate = formatDateMedium(due);
  const overdue = relative.kind === "overdue" && !isCompleted;

  return (
    <TaskDueDatePopover task={task}>
      <button
        type="button"
        title={t("tasks:due.fullDate", { date: fullDate })}
        className={cn(taskChipClass, overdue && "font-medium text-due-overdue")}
        {...stopCardEvents}
      >
        <Calendar className={cn(!overdue && "text-chip-icon")} />
        {isCompleted && relative.kind === "overdue"
          ? fullDate
          : formatRelativeDueDate(relative, due, t)}
      </button>
    </TaskDueDatePopover>
  );
}
