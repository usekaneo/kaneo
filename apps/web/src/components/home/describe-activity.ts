import { describeCustomFieldChange } from "@/components/activity/describe-custom-field-change";
import { formatActivityDateText } from "@/components/activity/format-activity-date-text";
import type { WorkspaceActivity } from "@/fetchers/activity/get-workspace-activities";
import { getPriorityLabel, getStatusDisplayLabel } from "@/lib/i18n/domain";

type Translate = (key: string, options?: Record<string, unknown>) => string;

function eventDataOf(activity: WorkspaceActivity) {
  const { eventData } = activity;
  if (!eventData || typeof eventData !== "object" || Array.isArray(eventData)) {
    return null;
  }
  return eventData as Record<string, unknown>;
}

// What the actor did, phrased to follow their name: "Mira <changed status…>".
export function describeActivity(activity: WorkspaceActivity, t: Translate) {
  const eventData = eventDataOf(activity);

  switch (activity.type) {
    case "comment":
      return t("workspace:home.activity.commented");
    case "create":
    case "created":
    case "task":
      return t("activity:created");
    case "unassigned":
      return eventData?.oldAssignee
        ? t("activity:unassignedPerson", {
            name: String(eventData.oldAssignee),
          })
        : t("activity:unassigned");
    case "custom_field_changed":
      return describeCustomFieldChange(eventData, activity.excerpt, t);
    case "status_changed":
      if (eventData) {
        return t("activity:changedStatus", {
          from: getStatusDisplayLabel(
            String(eventData.oldStatus ?? ""),
            typeof eventData.oldStatusName === "string"
              ? eventData.oldStatusName
              : undefined,
          ),
          to: getStatusDisplayLabel(
            String(eventData.newStatus ?? ""),
            typeof eventData.newStatusName === "string"
              ? eventData.newStatusName
              : undefined,
          ),
        });
      }
      break;
    case "priority_changed":
      if (eventData) {
        return t("activity:changedPriority", {
          from: getPriorityLabel(String(eventData.oldPriority ?? "")),
          to: getPriorityLabel(String(eventData.newPriority ?? "")),
        });
      }
      break;
    case "assignee_changed":
      if (eventData) {
        return eventData.isSelfAssigned
          ? t("activity:assignedToSelf")
          : t("activity:assignedTo", {
              name: String(eventData.newAssignee ?? ""),
            });
      }
      break;
    case "due_date_changed":
      if (eventData) {
        if (!eventData.newDueDate) return t("activity:clearedDueDate");
        return eventData.oldDueDate
          ? t("activity:changedDueDate", {
              from: formatActivityDateText(
                eventData.oldDueDate,
                eventData.oldDueDateTimeZone,
              ),
              to: formatActivityDateText(
                eventData.newDueDate,
                eventData.newDueDateTimeZone,
              ),
            })
          : t("activity:setDueDate", {
              date: formatActivityDateText(
                eventData.newDueDate,
                eventData.newDueDateTimeZone,
              ),
            });
      }
      break;
    case "title_changed":
      if (eventData) {
        return t("activity:changedTitle", {
          from: String(eventData.oldTitle ?? ""),
          to: String(eventData.newTitle ?? ""),
        });
      }
      break;
    case "moved":
      if (eventData) {
        return eventData.fromProjectName
          ? t("activity:moved", {
              from: String(eventData.fromProjectName),
              to: String(eventData.toProjectName ?? ""),
            })
          : t("activity:movedFromOtherProject", {
              to: String(eventData.toProjectName ?? ""),
            });
      }
      break;
    default:
      break;
  }

  // Events recorded before eventData existed only have their English text.
  return activity.excerpt || t("workspace:home.activity.updated");
}
