import {
  Calendar,
  CalendarClock,
  CalendarX,
  ExternalLink as ExternalLinkIcon,
  GitBranch,
  GitPullRequest,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { PullRequestStatusIcon } from "@/components/task/task-pull-requests/pull-request-status-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogClose, DialogPopup } from "@/components/ui/dialog";
import { usePublicTaskDescription } from "@/hooks/queries/task/use-public-task-description";
import { displayDueDate } from "@/lib/display-due-date";
import { useLocalDay } from "@/hooks/use-local-day";
import {
  dueDateStatusColors,
  getDueDateStatus,
  isTaskCompleted,
} from "@/lib/due-date-status";
import { formatDateMedium, formatDateShort } from "@/lib/format";
import { getExternalWebUrl } from "@/lib/external-url";
import { getStatusDisplayLabel } from "@/lib/i18n/domain";
import { getLinkRepository } from "@/lib/get-link-repository";
import {
  getPullRequests,
  getPullRequestStatus,
  pullRequestStatusLabels,
} from "@/lib/pull-request";
import { getInitials } from "@/lib/get-initials";
import { getPriorityIcon } from "@/lib/priority";
import type { ExternalLink } from "@/types/external-link";
import type Task from "@/types/task";
import { MarkdownRenderer } from "./markdown-renderer";
import { PublicTaskLabels } from "./public-task-labels";

type PublicTaskDetailModalProps = {
  task:
    | (Task & {
        labels?: Array<{ id: string; name: string; color: string }>;
        externalLinks?: Array<ExternalLink>;
      })
    | null;
  projectSlug: string;
  column?: { name: string; isFinal: boolean };
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function PublicTaskDetailModal({
  task,
  projectSlug,
  column,
  open,
  onOpenChange,
}: PublicTaskDetailModalProps) {
  const { t } = useTranslation();
  const descriptionQuery = usePublicTaskDescription(task, open);
  const today = useLocalDay(task?.dueDateTimeZone);
  const description = task?.descriptionDeferred
    ? descriptionQuery.isError
      ? undefined
      : descriptionQuery.data
    : task?.description;

  if (!task) return null;

  const labels = task.labels || [];
  const externalLinks = task.externalLinks || [];

  const pullRequests = getPullRequests(externalLinks);
  const issues = externalLinks.filter(
    (link) => link.resourceType === "issue" && getExternalWebUrl(link.url),
  );
  const branches = externalLinks.filter(
    (link) => link.resourceType === "branch" && getExternalWebUrl(link.url),
  );

  const statusLabel = task.status
    ? getStatusDisplayLabel(task.status, column?.name)
    : "";
  const dueDate = displayDueDate(task);
  const dueStatus = getDueDateStatus(
    dueDate,
    column?.isFinal ?? isTaskCompleted(task.status),
    today,
  );
  const priorityLabel =
    task.priority != null && task.priority !== ""
      ? t(`tasks:priority.${task.priority}`)
      : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        className="w-full max-w-4xl max-h-[85vh] p-0"
        showCloseButton={false}
      >
        <div className="bg-background border border-border rounded-xl flex flex-col max-h-[85vh] shadow-lg">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border/70 shrink-0">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="text-sm font-medium text-muted-foreground shrink-0">
                {projectSlug.toUpperCase()}-{task.number}
              </span>
              {statusLabel ? (
                <span className="text-xs text-muted-foreground px-1.5 py-0.5 bg-muted rounded-md shrink-0">
                  {statusLabel}
                </span>
              ) : null}
            </div>
            <DialogClose
              aria-label={t("common:actions.close")}
              className="shrink-0 p-1.5 hover:bg-muted rounded transition-colors"
              render={<button type="button" />}
            >
              <X className="w-4 h-4 text-muted-foreground" />
            </DialogClose>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
            <div className="space-y-3">
              <h2 className="text-2xl font-heading font-semibold leading-tight text-foreground">
                {task.title}
              </h2>

              <div className="flex flex-wrap gap-2">
                {task.priority && priorityLabel && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 text-xs bg-muted text-muted-foreground rounded-md">
                    {getPriorityIcon(task.priority)}
                    <span>{priorityLabel}</span>
                  </div>
                )}

                {dueDate && dueStatus !== "no-due-date" && (
                  <div
                    className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md ${dueDateStatusColors[dueStatus]}`}
                  >
                    {dueStatus === "overdue" && (
                      <CalendarX className="w-3 h-3" />
                    )}
                    {dueStatus === "due-soon" && (
                      <CalendarClock className="w-3 h-3" />
                    )}
                    {dueStatus === "far-future" && (
                      <Calendar className="w-3 h-3" />
                    )}
                    <span>
                      {t("publicProject:taskDetail.dueWithDate", {
                        date: formatDateShort(dueDate),
                      })}
                    </span>
                  </div>
                )}

                {task.assigneeName && (
                  <div className="flex items-center gap-2 px-2.5 py-1 text-xs bg-muted text-muted-foreground rounded-md">
                    <Avatar className="h-4 w-4">
                      <AvatarImage
                        src={task.assigneeImage ?? ""}
                        alt={task.assigneeName ?? ""}
                      />
                      <AvatarFallback className="text-[10px]">
                        {getInitials(task.assigneeName)}
                      </AvatarFallback>
                    </Avatar>
                    <span>{task.assigneeName}</span>
                  </div>
                )}
              </div>
            </div>

            {task.descriptionDeferred && descriptionQuery.isLoading && (
              <p role="status">{t("tasks:descriptionLoading")}</p>
            )}
            {task.descriptionDeferred && descriptionQuery.isError && (
              <p role="alert">
                {t("tasks:descriptionLoadError")}{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => void descriptionQuery.refetch()}
                >
                  {t("tasks:descriptionRetry")}
                </button>
              </p>
            )}
            {description && (
              <div className="pt-1">
                <MarkdownRenderer content={description} />
              </div>
            )}

            {labels.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {t("publicProject:taskDetail.labels")}
                </h3>
                <PublicTaskLabels labels={labels} />
              </div>
            )}

            {pullRequests.length + issues.length + branches.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {t("publicProject:taskDetail.externalLinks")}
                </h3>

                {pullRequests.length > 0 && (
                  <div className="space-y-2">
                    {pullRequests.map((pr) => {
                      const status = getPullRequestStatus(pr);
                      const repoName = getLinkRepository(pr.url);
                      return (
                        <a
                          key={pr.id}
                          href={pr.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between p-3 bg-muted/50 hover:bg-muted rounded-md border border-border/50 transition-colors group"
                        >
                          <div className="flex items-center gap-2.5 flex-1 min-w-0">
                            <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                              <span className="text-sm font-medium text-foreground truncate">
                                {pr.title || t("tasks:pr.label")}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {repoName}#{pr.externalId}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-medium flex items-center gap-1">
                              <PullRequestStatusIcon
                                status={status}
                                className="size-3.5"
                              />
                              {t(pullRequestStatusLabels[status])}
                            </span>
                            <ExternalLinkIcon className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                        </a>
                      );
                    })}
                  </div>
                )}

                {issues.length > 0 && (
                  <div className="space-y-2">
                    {issues.map((issue) => (
                      <a
                        key={issue.id}
                        href={issue.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between p-3 bg-muted/50 hover:bg-muted rounded-md border border-border/50 transition-colors group"
                      >
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          <GitPullRequest className="w-3.5 h-3.5 text-muted-foreground" />
                          <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                            <span className="text-sm font-medium text-foreground truncate">
                              {issue.title ||
                                t("publicProject:taskDetail.issueFallback")}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {getLinkRepository(issue.url)}#{issue.externalId}
                            </span>
                          </div>
                        </div>
                        <ExternalLinkIcon className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                      </a>
                    ))}
                  </div>
                )}

                {branches.length > 0 && (
                  <div className="space-y-2">
                    {branches.map((branch) => (
                      <a
                        key={branch.id}
                        href={branch.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between p-3 bg-muted/50 hover:bg-muted rounded-md border border-border/50 transition-colors group"
                      >
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          <GitBranch className="w-3.5 h-3.5 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground truncate">
                            {branch.title || branch.externalId}
                          </span>
                        </div>
                        <ExternalLinkIcon className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-border/50">
              <div>
                <div className="text-xs text-muted-foreground mb-1">
                  {t("publicProject:taskDetail.created")}
                </div>
                <div className="text-sm text-foreground">
                  {formatDateMedium(task.createdAt)}
                </div>
              </div>
              {dueDate && dueStatus !== "no-due-date" && (
                <div>
                  <div className="text-xs text-muted-foreground mb-1">
                    {t("publicProject:taskDetail.dueDateLabel")}
                  </div>
                  <div className="text-sm text-foreground">
                    {formatDateMedium(dueDate)}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
