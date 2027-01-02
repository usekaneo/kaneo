import { cn } from "@/lib/cn";
import type { TaskAssignee } from "@/types/task";
import { AssigneeAvatar } from "./assignee-avatar";

const MAX_AVATARS = 3;

type AssigneeAvatarsProps = {
  assignees: TaskAssignee[];
  className?: string;
  fallbackClassName?: string;
};

export function AssigneeAvatars({
  assignees,
  className,
  fallbackClassName,
}: AssigneeAvatarsProps) {
  if (assignees.length < 2) {
    return (
      <AssigneeAvatar
        name={assignees[0]?.name}
        image={assignees[0]?.image}
        assigned={assignees.length > 0}
        className={className}
        fallbackClassName={fallbackClassName}
      />
    );
  }

  // "+1" would take the same room as the person it hides.
  const shown =
    assignees.length > MAX_AVATARS
      ? assignees.slice(0, MAX_AVATARS - 1)
      : assignees;
  const hidden = assignees.length - shown.length;

  return (
    <span className="flex shrink-0 -space-x-0.5">
      {shown.map((assignee) => (
        <AssigneeAvatar
          key={assignee.id}
          name={assignee.name}
          image={assignee.image}
          assigned
          className={className}
          fallbackClassName={fallbackClassName}
        />
      ))}
      {hidden > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            "relative flex size-4.5 shrink-0 items-center justify-center rounded-full border border-avatar-border bg-avatar font-semibold text-[8px] text-avatar-foreground",
            className,
            fallbackClassName,
          )}
        >
          +{hidden}
        </span>
      )}
    </span>
  );
}
