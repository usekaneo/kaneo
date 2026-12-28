import { formatDateShort } from "@/lib/format";
import CalendarSubtasks from "./calendar-subtasks";
import type { CalendarTask } from "./calendar-task-bar";

type DayOverflowTaskListProps = {
  tasks: CalendarTask[];
  projectSlug?: string;
  onSelectTask: (taskId: string) => void;
};

export default function DayOverflowTaskList({
  tasks,
  projectSlug,
  onSelectTask,
}: DayOverflowTaskListProps) {
  return (
    <div className="max-h-64 space-y-0.5 overflow-y-auto">
      {tasks.map((task) => (
        <button
          key={task.id}
          type="button"
          onClick={() => onSelectTask(task.id)}
          className="flex w-full min-w-0 flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {(task.projectSlug ?? projectSlug) && task.number != null ? (
            <span className="truncate text-[10px] text-muted-foreground">
              {task.projectSlug ?? projectSlug}-{task.number}
            </span>
          ) : null}
          <span className="w-full truncate text-xs font-medium text-foreground">
            {task.title}
          </span>
          <span className="w-full truncate text-[11px] text-muted-foreground">
            {formatDateShort(task.scheduleStart)} –{" "}
            {formatDateShort(task.scheduleEnd)}
          </span>
          <CalendarSubtasks subtasks={task.subtasks} />
        </button>
      ))}
    </div>
  );
}
