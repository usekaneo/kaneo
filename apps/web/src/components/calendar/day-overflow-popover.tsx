import type { PopoverRootActions } from "@base-ui/react/popover";
import { type JSX, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { formatDate } from "@/lib/format";
import type { CalendarTask } from "./calendar-task-bar";
import DayOverflowTaskList from "./day-overflow-task-list";

type DayOverflowPopoverProps = {
  day: Date;
  /** Every task on this day, not just the ones the lane cap hid. */
  tasks: CalendarTask[];
  hiddenCount: number;
  projectSlug?: string;
  onOpenTask: (taskId: string) => void;
};

export default function DayOverflowPopover({
  day,
  tasks,
  hiddenCount,
  projectSlug,
  onOpenTask,
}: DayOverflowPopoverProps): JSX.Element {
  const { t } = useTranslation();
  // Let Base UI close the popup without rebuilding the rows for its exit transition.
  const actionsRef = useRef<PopoverRootActions>(null);

  const dayLabel = formatDate(day, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const handleSelectTask = (taskId: string) => {
    actionsRef.current?.close();
    onOpenTask(taskId);
  };

  return (
    <Popover actionsRef={actionsRef}>
      <PopoverTrigger
        aria-label={t("tasks:calendar.dayTasksAriaLabel", { date: dayLabel })}
        className="touch-hitbox relative w-full truncate rounded-sm px-1.5 pb-1 text-left text-[10px] leading-tight text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {t("tasks:calendar.moreTasks", { count: hiddenCount })}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2">
        <div className="space-y-1">
          <p className="px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {dayLabel}
          </p>
          <DayOverflowTaskList
            tasks={tasks}
            projectSlug={projectSlug}
            onSelectTask={handleSelectTask}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
