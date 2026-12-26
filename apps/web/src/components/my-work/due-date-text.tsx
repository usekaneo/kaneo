import { differenceInCalendarDays } from "date-fns";
import { useTranslation } from "react-i18next";
import { useLocalDay } from "@/hooks/use-local-day";
import { cn } from "@/lib/cn";
import { formatDate, formatDateShort } from "@/lib/format";
import { parseTaskDate } from "@/lib/task-schedule";

type DueDateTextProps = {
  dueDate: string | null;
  dueDateTimeZone?: string | null;
  className?: string;
};

export function DueDateText({
  dueDate,
  dueDateTimeZone,
  className,
}: DueDateTextProps) {
  const { t } = useTranslation();
  const day = useLocalDay(dueDateTimeZone);

  const due = parseTaskDate(dueDate);
  if (!due) return null;

  const days = differenceInCalendarDays(due, day);
  const text =
    days === 0
      ? t("workspace:myWork.due.today")
      : days === 1
        ? t("workspace:myWork.due.tomorrow")
        : days > 1 && days <= 6
          ? formatDate(due, { weekday: "long" })
          : formatDateShort(due);

  return (
    <span
      className={cn(
        "text-xs tabular-nums",
        days < 0
          ? "font-medium text-destructive-foreground"
          : days === 0
            ? "font-medium text-foreground"
            : "text-muted-foreground",
        className,
      )}
    >
      {text}
    </span>
  );
}
