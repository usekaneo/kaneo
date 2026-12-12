import { UserRound, Users } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { getInitials } from "@/lib/get-initials";
import { countValues } from "@/lib/task-filters/count-values";
import { UNASSIGNED_ASSIGNEE_ID } from "@/lib/task-filters/unassigned-assignee";
import type { BoardGroupBy } from "@/store/user-preferences";
import type Task from "@/types/task";

export type QuickAssigneeMember = {
  userId: string;
  user?: {
    name?: string | null;
    image?: string | null;
  } | null;
};

type QuickAssigneeBarProps = {
  members: QuickAssigneeMember[];
  tasks: Task[];
  selectedAssignees: string[] | null;
  isNegated?: boolean;
  onToggleAssignee: (assigneeId: string) => void;
  onClearAssignee: () => void;
  groupBy: BoardGroupBy;
  onToggleGroupBy: () => void;
};

function chipStateClass(selected: boolean, negated: boolean) {
  if (!selected) {
    return "border-border/80 bg-background text-muted-foreground hover:border-border hover:bg-accent/60 hover:text-foreground";
  }
  return negated
    ? "border-destructive/60 bg-destructive/10 text-destructive ring-1 ring-destructive/40"
    : "border-primary/60 bg-primary/10 text-foreground ring-1 ring-primary/40";
}

export function QuickAssigneeBar({
  members,
  tasks,
  selectedAssignees,
  isNegated = false,
  onToggleAssignee,
  onClearAssignee,
  groupBy,
  onToggleGroupBy,
}: QuickAssigneeBarProps) {
  const { t } = useTranslation();
  const counts = useMemo(
    () => countValues(tasks, (task) => [task.userId || UNASSIGNED_ASSIGNEE_ID]),
    [tasks],
  );
  const selected = useMemo(
    () => new Set(selectedAssignees ?? []),
    [selectedAssignees],
  );
  const unassignedCount = counts[UNASSIGNED_ASSIGNEE_ID] ?? 0;

  return (
    <section
      aria-label={t("tasks:kanban.quickFilterByAssignee")}
      className="flex shrink-0 items-center justify-between gap-2 border-border/80 border-b px-2 py-1.5 sm:px-3"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={onClearAssignee}
          aria-pressed={selected.size === 0}
          className={cn(
            "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
            selected.size === 0
              ? "border-foreground/20 bg-accent text-foreground"
              : "border-border bg-background text-muted-foreground hover:bg-accent/60 hover:text-foreground",
          )}
        >
          {t("tasks:kanban.allAssignees")}
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {tasks.length}
          </span>
        </button>

        {members.map((member) => {
          const name = member.user?.name || t("common:people.unknown");
          const count = counts[member.userId] ?? 0;
          const isSelected = selected.has(member.userId);
          return (
            <Tooltip key={member.userId}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => onToggleAssignee(member.userId)}
                  aria-label={`${name} (${count})`}
                  aria-pressed={isSelected}
                  className={cn(
                    "relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border py-0.5 pr-2 pl-0.5 text-xs transition-all",
                    chipStateClass(isSelected, isNegated),
                  )}
                >
                  <Avatar className="size-5.5">
                    <AvatarImage src={member.user?.image ?? ""} alt={name} />
                    <AvatarFallback className="border border-border/30 text-[9px] font-medium">
                      {getInitials(name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden max-w-24 truncate font-medium sm:inline">
                    {name.split(" ")[0]}
                  </span>
                  <span className="text-[11px] tabular-nums opacity-75">
                    {count}
                  </span>
                </button>
              </TooltipTrigger>
              <TooltipContent>
                <p className="text-xs">
                  {name} · {count}
                </p>
              </TooltipContent>
            </Tooltip>
          );
        })}

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => onToggleAssignee(UNASSIGNED_ASSIGNEE_ID)}
              aria-label={`${t("tasks:assignee.unassigned")} (${unassignedCount})`}
              aria-pressed={selected.has(UNASSIGNED_ASSIGNEE_ID)}
              className={cn(
                "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-dashed px-2 text-xs transition-all",
                chipStateClass(selected.has(UNASSIGNED_ASSIGNEE_ID), isNegated),
              )}
            >
              <UserRound className="size-3.5" />
              <span className="hidden sm:inline">
                {t("tasks:assignee.unassigned")}
              </span>
              <span className="text-[11px] tabular-nums opacity-75">
                {unassignedCount}
              </span>
            </button>
          </TooltipTrigger>
          <TooltipContent>
            <p className="text-xs">
              {t("tasks:assignee.unassigned")} · {unassignedCount}
            </p>
          </TooltipContent>
        </Tooltip>
      </div>

      <Button
        type="button"
        variant={groupBy === "assignee" ? "secondary" : "outline"}
        size="xs"
        onClick={onToggleGroupBy}
        aria-pressed={groupBy === "assignee"}
        aria-label={t("tasks:kanban.groupByAssignee")}
        title={t("tasks:kanban.groupByAssignee")}
        className={cn(
          "h-7 shrink-0 gap-1.5",
          groupBy === "assignee" &&
            "border-primary/40 bg-primary/10 text-foreground hover:bg-primary/15",
        )}
      >
        <Users className="size-3.5" />
        <span className="hidden sm:inline">
          {t("tasks:kanban.groupByAssignee")}
        </span>
      </Button>
    </section>
  );
}
