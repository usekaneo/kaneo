import { LayoutGrid } from "lucide-react";
import { type KeyboardEvent, useMemo } from "react";
import { useTranslation } from "react-i18next";
import TaskCardContent from "@/components/kanban-board/task-card/task-card-content";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getInitials } from "@/lib/get-initials";
import type { ProjectWithTasks } from "@/types/project";
import { type GroupBy, groupTasks } from "./group-tasks";

type GroupBoardProps = {
  columns: ProjectWithTasks["columns"];
  groupBy: GroupBy;
  currentUserId?: string;
  projectNames: Map<string, string>;
};

// The card only handles clicks; Enter is otherwise a board shortcut.
function openOnEnter(event: KeyboardEvent<HTMLDivElement>) {
  const target = event.target as HTMLElement;
  if (event.key !== "Enter" || event.shiftKey) return;
  if (!target.hasAttribute("data-task-id")) return;
  event.preventDefault();
  target.click();
}

const cardAttributes = {
  role: "button",
  tabIndex: 0,
  "aria-disabled": false,
  "aria-pressed": undefined,
  "aria-roledescription": "task",
  "aria-describedby": "",
};

/** One column per person or project. Cards are not draggable here. */
export default function GroupBoard({
  columns,
  groupBy,
  currentUserId,
  projectNames,
}: GroupBoardProps) {
  const { t } = useTranslation();
  const groups = useMemo(
    () => groupTasks(columns, groupBy, { currentUserId, projectNames }),
    [columns, groupBy, currentUserId, projectNames],
  );

  return (
    <div className="h-full w-full overflow-x-auto">
      <div className="flex h-full min-w-max gap-x-4 px-4 py-4 md:px-5">
        {groups.map((group) => {
          const name =
            group.key === null
              ? t("tasks:boardFilters.unassigned")
              : group.name || t("common:people.unknown");
          return (
            <section
              key={group.key ?? "unassigned"}
              aria-label={name}
              className="flex h-full min-h-0 w-80 shrink-0 flex-col rounded-xl bg-board-lane"
            >
              <div className="flex h-9 shrink-0 items-center gap-2 px-3 pt-1">
                {groupBy === "person" ? (
                  <Avatar className="size-5">
                    <AvatarImage src={group.image ?? ""} alt="" />
                    <AvatarFallback className="text-[9px] font-medium">
                      {getInitials(name)}
                    </AvatarFallback>
                  </Avatar>
                ) : (
                  <LayoutGrid className="size-4 text-chip-icon" />
                )}
                <span className="truncate font-medium text-[13px] text-board-title">
                  {name}
                </span>
                <span className="text-board-id text-xs tabular-nums">
                  {group.total}
                </span>
              </div>
              <div
                role="presentation"
                className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5"
                onKeyDown={openOnEnter}
              >
                {group.statuses.map(({ column, tasks }) => (
                  <div key={column.id} className="mb-3 flex flex-col gap-1.5">
                    <h3 className="px-1.5 text-board-id text-xs">
                      {column.name} · {tasks.length}
                    </h3>
                    {tasks.map((task) => (
                      <TaskCardContent
                        key={task.id}
                        task={task}
                        attributes={cardAttributes}
                        isFinalColumn={column.isFinal}
                        disableDragDrop
                        isDragging={false}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
