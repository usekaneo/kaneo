import { responseTimestamp, z } from "../openapi";

const activityTypeDescription =
  "Activity kind, such as comment, task, created, status_changed, priority_changed, assignee_changed, unassigned, due_date_changed, title_changed, description_changed or custom_field_changed.";

const customFieldChangeDescription =
  "For custom_field_changed, projectId, fieldId, fieldName and fieldType identify the field at the time of the change. oldValue and newValue are raw strings or null when unset. Multiselect values are JSON array strings.";

export const activitySchema = z
  .object({
    id: z.string(),
    taskId: z.string(),
    type: z.string().openapi({ description: activityTypeDescription }),
    createdAt: responseTimestamp,
    updatedAt: responseTimestamp,
    userId: z.string().nullable(),
    content: z.string().nullable(),
    eventData: z.unknown().openapi({
      description: `Type-specific payload, e.g. { oldStatus, newStatus } for status_changed. Null for plain comments. ${customFieldChangeDescription}`,
    }),
    externalUserName: z.string().nullable().openapi({
      description:
        "External author of an imported or synced comment. For a status change, the display name includes the provider and the person who moved the task.",
    }),
    externalUserAvatar: z.string().nullable(),
    externalSource: z.string().nullable().openapi({
      description:
        "Source of the activity, such as planka, trello, jira, plane, linear, kaneo, github, gitea, or gitlab.",
    }),
    externalUrl: z.string().nullable(),
  })
  .openapi("Activity");

export const activityListSchema = z.array(activitySchema);

export const workspaceActivityListSchema = z.array(
  z
    .object({
      id: z.string(),
      type: z.string().openapi({ description: activityTypeDescription }),
      createdAt: responseTimestamp,
      eventData: z.unknown().openapi({
        description: `Type-specific payload. For status_changed, oldStatus/newStatus are slugs and oldStatusName/newStatusName carry current configured column names when available. ${customFieldChangeDescription}`,
      }),
      excerpt: z.string().nullable().openapi({
        description:
          "Plain-text preview of the stored content, at most 240 characters: the comment body, or the description older system events carry instead of eventData.",
      }),
      userId: z.string().nullable(),
      userName: z.string().nullable(),
      userImage: z.string().nullable(),
      externalUserName: z.string().nullable(),
      externalUserAvatar: z.string().nullable(),
      taskId: z.string(),
      taskTitle: z.string(),
      taskNumber: z.number().nullable(),
      projectId: z.string(),
      projectSlug: z.string(),
    })
    .openapi("WorkspaceActivity"),
);
