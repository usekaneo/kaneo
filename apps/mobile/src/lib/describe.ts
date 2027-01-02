import { formatCustomFieldChange } from "@i18n/format-custom-field-change";
import type { Json, Notification } from "./api/types";
import { displayDueDate } from "./display-due-date";
import { formatDate } from "./format";
import { i18n } from "./i18n";
import { toPlainText } from "./markdown";
import { priorityLabel } from "./style";

export function field(data: Json | undefined, key: string): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const value = data[key];
  return value == null ? null : String(value);
}

function statusName(
  slug: string | null,
  name: string | null,
  names: Record<string, string>,
) {
  return (
    name ??
    (slug ? names[slug] : undefined) ??
    (slug ? slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()) : "?")
  );
}

/** Sentence (without the actor) for a task activity entry, e.g. "moved this from To do to Done". */
export function describeActivity(
  type: string,
  data: Json | undefined,
  content?: string | null,
  statusNames: Record<string, string> = {},
): string {
  switch (type) {
    case "create":
    case "created":
      return i18n.t("mobile:notificationText.activity.created");
    case "comment":
      return i18n.t("mobile:notificationText.activity.commented", {
        text: toPlainText(content).slice(0, 240),
      });
    case "status_changed":
      return i18n.t("mobile:notificationText.activity.statusChanged", {
        from: statusName(
          field(data, "oldStatus"),
          field(data, "oldStatusName"),
          statusNames,
        ),
        to: statusName(
          field(data, "newStatus"),
          field(data, "newStatusName"),
          statusNames,
        ),
      });
    case "priority_changed":
      return i18n.t("mobile:notificationText.activity.priorityChanged", {
        from: priorityLabel(field(data, "oldPriority")),
        to: priorityLabel(field(data, "newPriority")),
      });
    case "assignee_changed": {
      const assignee = field(data, "newAssignee");
      if (!assignee)
        return i18n.t("mobile:notificationText.activity.assigneeChanged");
      return field(data, "isSelfAssigned") === "true"
        ? i18n.t("mobile:notificationText.activity.selfAssigned")
        : i18n.t("mobile:notificationText.activity.assignedTo", { assignee });
    }
    case "unassigned": {
      const name = field(data, "oldAssignee");
      return name
        ? i18n.t("activity:unassignedPerson", { name })
        : i18n.t("mobile:notificationText.activity.unassigned");
    }
    case "custom_field_changed": {
      const change = formatCustomFieldChange(data, {
        date: formatDate,
        checkbox: (checked) =>
          checked
            ? i18n.t("mobile:projectSettings.checked")
            : i18n.t("mobile:projectSettings.unchecked"),
      });
      if (!change) {
        return (
          content ||
          i18n.t("mobile:notificationText.activity.customFieldUpdated")
        );
      }
      if (!change.to) {
        return i18n.t(
          "mobile:notificationText.activity.customFieldCleared",
          change,
        );
      }
      return change.from
        ? i18n.t("mobile:notificationText.activity.customFieldChanged", change)
        : i18n.t("mobile:notificationText.activity.customFieldSet", change);
    }
    case "due_date_changed": {
      const due = displayDueDate({
        dueDate: field(data, "newDueDate"),
        dueDateTimeZone: field(data, "newDueDateTimeZone"),
      });
      return due
        ? i18n.t("mobile:notificationText.activity.dueDateSet", {
            date: formatDate(due),
          })
        : i18n.t("mobile:notificationText.activity.dueDateRemoved");
    }
    case "title_changed": {
      const title = field(data, "newTitle");
      return title
        ? i18n.t("mobile:notificationText.activity.renamed", { title })
        : i18n.t("mobile:notificationText.activity.titleChanged");
    }
    case "description_changed":
      return i18n.t("mobile:notificationText.activity.descriptionChanged");
    case "task":
      return content
        ? toPlainText(content)
        : i18n.t("mobile:notificationText.activity.taskUpdated");
    default:
      return (
        (content ? toPlainText(content).slice(0, 240) : "") ||
        type.replace(/_/g, " ")
      );
  }
}

type NotificationText = { title: string; body: string | null };

export function describeNotification(n: Notification): NotificationText {
  const data = n.eventData;
  const taskTitle = field(data, "taskTitle");
  const actor = notificationActor(n);
  switch (n.type) {
    case "task_created":
      return {
        title: i18n.t("mobile:notificationText.taskCreated"),
        body: taskTitle,
      };
    case "task_assignee_changed":
      return {
        title: actor
          ? i18n.t("mobile:notificationText.assignedByActor", { actor })
          : taskTitle
            ? i18n.t("mobile:notificationText.assignedToTask", {
                title: taskTitle,
              })
            : i18n.t("mobile:notificationText.assignedToUntitled"),
        body: taskTitle,
      };
    case "task_status_changed": {
      const from = field(data, "oldStatusName") ?? field(data, "oldStatus");
      const to = field(data, "newStatusName") ?? field(data, "newStatus");
      return {
        title: taskTitle
          ? i18n.t("mobile:notificationText.statusChangedOnTask", {
              title: taskTitle,
            })
          : i18n.t("mobile:notificationText.statusChangedOnUntitled"),
        body:
          from && to
            ? i18n.t("mobile:notificationText.statusTransition", { from, to })
            : null,
      };
    }
    case "task_comment":
    case "task_mention": {
      const body =
        toPlainText(
          field(data, "comment") ?? field(data, "excerpt") ?? n.content,
        ) || taskTitle;
      if (n.type === "task_mention")
        return {
          title: actor
            ? i18n.t("mobile:notificationText.mentionedByActor", { actor })
            : i18n.t("mobile:notificationText.mentioned"),
          body,
        };
      return {
        title: actor
          ? i18n.t("mobile:notificationText.commentedByActor", { actor })
          : i18n.t("mobile:notificationText.newComment"),
        body,
      };
    }
    case "time_entry_created":
      return {
        title: taskTitle
          ? i18n.t("mobile:notificationText.timeLoggedOnTask", {
              title: taskTitle,
            })
          : i18n.t("mobile:notificationText.timeLoggedOnUntitled"),
        body: null,
      };
    case "workspace_created":
      return {
        title: i18n.t("mobile:notificationText.workspaceCreated", {
          name: field(data, "workspaceName") ?? "",
        }),
        body: null,
      };
    default:
      return {
        title:
          n.title ??
          n.type.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()),
        body: n.content ? toPlainText(n.content) : null,
      };
  }
}

export function notificationActor(n: Notification): string | null {
  return (
    field(n.eventData, "userName") ??
    field(n.eventData, "authorName") ??
    field(n.eventData, "actorName")
  );
}
