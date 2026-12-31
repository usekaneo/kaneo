import type Task from "@/types/task";
import { scheduleColumns, type ScheduledTask } from "./schedule";

export function GanttTaskBar({
  task,
  timeline,
  onTaskClick,
}: {
  task: ScheduledTask;
  onTaskClick: (task: Task) => void;
  timeline: {
    days: Date[];
    rangeStart: Date;
    gridTemplateColumns: string;
  };
}) {
  const span = scheduleColumns(task, timeline.rangeStart, timeline.days.length);
  if (!span) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-[1] grid items-center"
      style={{ gridTemplateColumns: timeline.gridTemplateColumns }}
    >
      <div
        style={{ gridColumn: `${span.columnStart} / ${span.columnEnd}` }}
        className="group pointer-events-auto relative mx-1 flex h-11 min-w-0 items-stretch overflow-hidden rounded-md border border-primary/25 bg-background text-left text-sm font-medium leading-none text-foreground shadow-sm transition-colors hover:border-primary/40"
      >
        <div className="relative z-20 w-2 shrink-0 border-r border-primary/15 bg-primary/8" />
        <button
          type="button"
          onClick={() => onTaskClick(task)}
          className="relative z-10 min-w-0 flex-1 cursor-pointer overflow-hidden px-2.5 text-left active:cursor-grabbing"
        >
          <div className="absolute inset-0 z-0 bg-primary/12 transition-colors group-hover:bg-primary/18" />
          <span className="relative z-10 block truncate">{task.title}</span>
        </button>
        <div className="relative z-20 w-2 shrink-0 border-l border-primary/15 bg-primary/8" />
      </div>
    </div>
  );
}
