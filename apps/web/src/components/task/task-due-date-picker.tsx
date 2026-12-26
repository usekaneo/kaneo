import { wallTime } from "@kaneo/calendar";
import { Repeat } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DatePickerMenu } from "@/components/common/date-picker/date-picker-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { defaultRecurrence } from "@/lib/default-recurrence";
import { displayDueDate } from "@/lib/display-due-date";
import { upcomingOccurrences } from "@/lib/next-occurrence-date";
import { parseTaskDate } from "@/lib/task-schedule";
import type { TaskRecurrence } from "@/types/task/recurrence";
import TaskRecurrenceSettings from "./task-recurrence-settings";

type TaskDueDatePickerProps = {
  label: string;
  clearLabel: string;
  dueDate: Date | null;
  dueDateTimeZone?: string | null;
  startDate?: Date;
  recurrence: TaskRecurrence | null;
  onDateChange: (date: Date | null) => void;
  onRecurrenceChange: (recurrence: TaskRecurrence | null) => void;
  canSetRecurrence?: boolean;
};

// Shared by an existing task's due date popover and the create task modal.
export default function TaskDueDatePicker({
  label,
  clearLabel,
  dueDate,
  dueDateTimeZone,
  startDate,
  recurrence,
  onDateChange,
  onRecurrenceChange,
  canSetRecurrence = true,
}: TaskDueDatePickerProps) {
  const { t } = useTranslation();
  // Recurrence uses real instants. Only translate days as they enter the picker.
  const { selected, upcoming, defaultWeekday } = useMemo(() => {
    const localDay = (date: Date, zone?: string | null) =>
      zone
        ? (parseTaskDate(
            displayDueDate({
              dueDate: date.toISOString(),
              dueDateTimeZone: zone,
            }),
          ) ?? date)
        : date;
    const rule = recurrence && {
      ...recurrence,
      timeZone: dueDateTimeZone ?? recurrence.timeZone,
    };
    const weekday =
      dueDate && rule
        ? wallTime(dueDate, rule.timeZone).getUTCDay()
        : undefined;
    return {
      defaultWeekday: Number.isFinite(weekday) ? weekday : undefined,
      selected: dueDate && localDay(dueDate, dueDateTimeZone),
      upcoming:
        dueDate && rule
          ? upcomingOccurrences(dueDate, rule, 8).map((date) =>
              localDay(date, rule.timeZone),
            )
          : [],
    };
  }, [dueDate, recurrence, dueDateTimeZone]);

  return (
    <>
      <DatePickerMenu
        label={label}
        placeholder={t("tasks:datePicker.dueDatePlaceholder")}
        clearLabel={clearLabel}
        value={selected}
        onChange={onDateChange}
        bounds={startDate ? { before: startDate } : undefined}
        formatLimit={(date) => t("tasks:datePicker.startsOn", { date })}
        highlighted={upcoming}
      />
      {recurrence && canSetRecurrence && (
        <TaskRecurrenceSettings
          recurrence={recurrence}
          defaultWeekday={defaultWeekday}
          onChange={onRecurrenceChange}
        />
      )}
      {(canSetRecurrence || recurrence) && (
        <div className="border-t border-border p-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={Boolean(recurrence)}
            className={cn(
              "gap-2 text-muted-foreground hover:text-foreground",
              recurrence && "bg-accent text-foreground",
            )}
            onClick={() =>
              onRecurrenceChange(recurrence ? null : defaultRecurrence())
            }
          >
            <Repeat className="h-4 w-4" />
            {t("tasks:popover.recurrence.toggle")}
          </Button>
        </div>
      )}
    </>
  );
}
