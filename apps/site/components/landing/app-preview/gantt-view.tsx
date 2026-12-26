import {
  addDays,
  eachDayOfInterval,
  format,
  isSameMonth,
  isToday,
  isWeekend,
  subDays,
} from "date-fns";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  SearchIcon,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import messages from "../../../../../i18n/en-US.json";
import { GanttTaskBar } from "./gantt-task-bar";
import { parseTaskDate, scheduledTasks } from "./schedule";

export function PreviewGantt({
  project,
  onTaskClick,
}: {
  project: ProjectWithTasks;
  onTaskClick: (task: Task) => void;
}) {
  const [search, setSearch] = useState("");
  const [rangeStart, setRangeStart] = useState(() => subDays(new Date(), 4));
  const scrollArea = useRef<HTMLDivElement>(null);
  const tasks = useMemo(
    () =>
      scheduledTasks(project.columns).sort(
        (left, right) =>
          left.scheduleStart.getTime() - right.scheduleStart.getTime(),
      ),
    [project.columns],
  );
  const query = search.trim().toLowerCase();
  const visibleTasks = query
    ? tasks.filter((task) =>
        `${project.slug}-${task.number} ${task.title}`
          .toLowerCase()
          .includes(query),
      )
    : tasks;
  const dayColumnWidthRem = 2.75;
  const taskColumnWidthRem = 20;
  const timeline = useMemo(() => {
    const rangeEnd = addDays(rangeStart, 41);
    const days = eachDayOfInterval({ start: rangeStart, end: rangeEnd });

    return {
      days,
      rangeStart,
      gridTemplateColumns: `repeat(${days.length}, minmax(${dayColumnWidthRem}rem, ${dayColumnWidthRem}rem))`,
      timelineMinWidthRem: days.length * dayColumnWidthRem,
    };
  }, [rangeStart]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="border-b border-border/80 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground">
              {messages.tasks.gantt.title}
            </h2>
          </div>

          <div className="relative w-full max-w-52">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label={messages.tasks.gantt.searchPlaceholder}
              placeholder={messages.tasks.gantt.searchPlaceholder}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-8 [&_[data-slot=input]]:pl-8 [&_[data-slot=input]]:text-xs"
            />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              size="icon-xs"
              aria-label={messages.tasks.gantt.previousPeriod}
              onClick={() => setRangeStart((date) => subDays(date, 28))}
            >
              <ChevronLeft />
            </Button>
            <input
              type="date"
              aria-label={messages.tasks.gantt.periodStart}
              value={format(rangeStart, "yyyy-MM-dd")}
              onChange={(event) => {
                const date = parseTaskDate(event.target.value);
                if (date) setRangeStart(date);
              }}
              className="h-8 rounded-md border border-border bg-background px-2 text-xs"
            />
            <Button
              variant="outline"
              size="icon-xs"
              aria-label={messages.tasks.gantt.nextPeriod}
              onClick={() => setRangeStart((date) => addDays(date, 28))}
            >
              <ChevronRight />
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                setRangeStart(subDays(new Date(), 4));
                if (scrollArea.current) scrollArea.current.scrollLeft = 0;
              }}
            >
              <CalendarDays className="size-3.5" />
              {messages.tasks.gantt.jumpToToday}
            </Button>
          </div>
        </div>
      </div>

      <div
        ref={scrollArea}
        className="min-h-0 flex-1 overflow-auto overscroll-x-contain"
      >
        <div className="relative min-w-max">
          <div className="sticky top-0 z-20 flex border-b border-border bg-background/95 backdrop-blur">
            <div
              className="sticky left-0 z-30 shrink-0 border-r border-border bg-background px-4 py-3"
              style={{ width: `${taskColumnWidthRem}rem` }}
            >
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Task
              </p>
            </div>
            <div
              className="grid shrink-0"
              style={{
                gridTemplateColumns: timeline.gridTemplateColumns,
                minWidth: `${timeline.timelineMinWidthRem}rem`,
              }}
            >
              {timeline.days.map((day, index) => {
                const showMonth =
                  index === 0 ||
                  !isSameMonth(day, timeline.days[index - 1] ?? day);

                return (
                  <div
                    key={day.toISOString()}
                    className={cn(
                      "border-r border-border/70 px-1 py-2 text-center",
                      isWeekend(day) && "bg-muted/25",
                    )}
                  >
                    <div className="h-4 text-[10px] font-medium text-muted-foreground">
                      {showMonth ? format(day, "MMM") : ""}
                    </div>
                    <div
                      className={cn(
                        "mx-auto flex size-6 items-center justify-center rounded-full text-xs font-medium",
                        isToday(day) && "bg-primary text-primary-foreground",
                      )}
                    >
                      {format(day, "d")}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="relative">
            <div
              className="absolute inset-y-0 z-0 grid"
              style={{
                left: `${taskColumnWidthRem}rem`,
                gridTemplateColumns: timeline.gridTemplateColumns,
                width: `${timeline.timelineMinWidthRem}rem`,
              }}
            >
              {timeline.days.map((day) => (
                <div
                  key={`bg-line-${day.toISOString()}`}
                  className={cn(
                    "h-full min-h-0 border-r border-border/60",
                    isWeekend(day) && "bg-muted/25",
                  )}
                />
              ))}
            </div>

            <div className="relative z-10 flex flex-col">
              {visibleTasks.length === 0 && (
                <p className="sticky left-0 w-80 p-4 text-sm text-muted-foreground">
                  {messages.tasks.gantt.noTasksFound}
                </p>
              )}
              {visibleTasks.map((task) => (
                <div
                  key={task.id}
                  className="grid items-stretch border-b border-border/70"
                  style={{
                    gridTemplateColumns: `${taskColumnWidthRem}rem max-content`,
                  }}
                >
                  <div className="sticky left-0 z-[11] h-full border-r border-border bg-background">
                    <button
                      type="button"
                      onClick={() => onTaskClick(task)}
                      className="flex w-full min-w-0 flex-col items-start justify-center gap-0.5 px-3 py-1.5 text-left transition-colors hover:bg-muted"
                    >
                      <div className="flex w-full items-center gap-1.5">
                        <span className="truncate rounded-full bg-secondary px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-secondary-foreground">
                          {task.statusName}
                        </span>
                        <span className="truncate text-[10px] text-muted-foreground">
                          {project.slug}-{task.number}
                        </span>
                      </div>
                      <p className="w-full line-clamp-1 text-xs font-medium leading-tight text-foreground">
                        {task.title}
                      </p>
                      <p className="w-full truncate text-[11px] leading-tight text-muted-foreground">
                        {format(task.scheduleStart, "MMM d")} -{" "}
                        {format(task.scheduleEnd, "MMM d")}
                        {task.assigneeName ? ` • ${task.assigneeName}` : ""}
                      </p>
                    </button>
                  </div>

                  <div
                    className="relative h-[50px] shrink-0 select-none"
                    style={{ minWidth: `${timeline.timelineMinWidthRem}rem` }}
                  >
                    <GanttTaskBar
                      task={task}
                      timeline={timeline}
                      onTaskClick={onTaskClick}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
