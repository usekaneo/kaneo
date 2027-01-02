import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { sectionIdClass, sectionRowClass } from "./section-row-class";

type TaskReferenceRowProps = ComponentProps<"div"> & {
  status: ReactNode;
  displayId: string | null;
  projectName?: string;
  title: string;
  done: boolean;
  onOpen: () => void;
  tag?: ReactNode;
  assignee: ReactNode;
  action?: ReactNode;
};

export function TaskReferenceRow({
  status,
  displayId,
  projectName,
  title,
  done,
  onOpen,
  tag,
  assignee,
  action,
  className,
  ...props
}: TaskReferenceRowProps) {
  return (
    <div
      className={cn(sectionRowClass, "cursor-default", className)}
      {...props}
    >
      {status}
      <span className={sectionIdClass}>{displayId}</span>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "min-w-0 flex-1 text-left text-[13px] outline-none focus-visible:underline max-sm:line-clamp-2 sm:truncate",
          done
            ? "text-muted-foreground line-through"
            : "text-foreground/85 group-hover:text-foreground",
        )}
      >
        {title}
      </button>
      {projectName && (
        <span
          title={projectName}
          className="flex max-w-1/3 shrink-0 flex-col text-muted-foreground text-xs"
        >
          {/* The key column is hidden on phones. */}
          <span className="truncate font-mono sm:hidden">{displayId}</span>
          <span className="truncate">{projectName}</span>
        </span>
      )}
      {tag}
      {assignee}
      {action}
    </div>
  );
}
