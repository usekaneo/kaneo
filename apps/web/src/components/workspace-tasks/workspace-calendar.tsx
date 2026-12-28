import { addMonths, startOfMonth, subMonths } from "date-fns";
import { useMemo, useState } from "react";
import CalendarToolbar from "@/components/calendar/calendar-toolbar";
import MonthAgenda from "@/components/calendar/month-agenda";
import MonthGrid from "@/components/calendar/month-grid";
import { buildMonthWeeks } from "@/components/calendar/month-grid-model";
import { MOBILE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { toCalendarTasks } from "@/lib/calendar-tasks";
import { useUserPreferencesStore } from "@/store/user-preferences";
import type { ProjectWithTasks } from "@/types/project";

type WorkspaceCalendarProps = {
  board: ProjectWithTasks;
  onOpenTask: (taskId: string) => void;
};

const NO_RELATIONS = [] as const;
const MAX_LANES = 3;

/** Every project's tasks on one month. Dates are changed from the task. */
export default function WorkspaceCalendar({
  board,
  onOpenTask,
}: WorkspaceCalendarProps) {
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const weekStartsOn = useUserPreferencesStore((state) => state.weekStartsOn);
  const wrapTaskTitles = useUserPreferencesStore(
    (state) => state.calendarWrapTaskTitles,
  );
  const showAllTasks = useUserPreferencesStore(
    (state) => state.calendarShowAllTasks,
  );
  const [visibleMonth, setVisibleMonth] = useState(() =>
    startOfMonth(new Date()),
  );
  // A team calendar has to say whose task each bar is; the name leads so it
  // survives truncation.
  const tasks = useMemo(
    () =>
      toCalendarTasks(board, NO_RELATIONS).map((task) => {
        const [firstName] = task.assigneeName?.split(" ") ?? [];
        return firstName
          ? { ...task, title: `${firstName}: ${task.title}` }
          : task;
      }),
    [board],
  );
  const weeks = useMemo(
    () => buildMonthWeeks(visibleMonth, weekStartsOn),
    [visibleMonth, weekStartsOn],
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <CalendarToolbar
        visibleMonth={visibleMonth}
        onPreviousMonth={() => setVisibleMonth((month) => subMonths(month, 1))}
        onNextMonth={() => setVisibleMonth((month) => addMonths(month, 1))}
        onToday={() => setVisibleMonth(startOfMonth(new Date()))}
      />
      {isMobile ? (
        <MonthAgenda
          tasks={tasks}
          visibleMonth={visibleMonth}
          onOpenTask={onOpenTask}
        />
      ) : (
        <MonthGrid
          weeks={weeks}
          tasks={tasks}
          visibleMonth={visibleMonth}
          maxLanes={MAX_LANES}
          wrapTaskTitles={wrapTaskTitles}
          showAllTasks={showAllTasks}
          onOpenTask={onOpenTask}
        />
      )}
    </div>
  );
}
