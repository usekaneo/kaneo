import { pagingNumber, z } from "../openapi";
import { parseValidDate } from "../utils/parse-valid-date";
import { MAX_TASK_POSITION } from "./controllers/next-task-position";
import { isTimeZone } from "./is-time-zone";
import { assigneeIdsSchema } from "./assignees/schema";
import { taskRecurrenceSchema } from "./recurrence/schema";
import { moveSubtasks } from "./subtask-moves/schema";
import { TICKET_ID_PATTERN } from "./ticket-id";
import { VALID_PRIORITIES } from "./validate-task-fields";

export const taskParam = z.object({ id: z.string() });

export const ticketIdParam = z.object({
  ticketId: z
    .string()
    .max(128)
    .refine((value) => TICKET_ID_PATTERN.test(value), "Invalid task ticket ID")
    .openapi({
      description: "Project key and task number, e.g. KAN-12.",
    }),
});

export const ticketIdQuery = z.object({
  workspaceId: z.string().min(1).optional().openapi({
    description: "Select a workspace if the ticket ID exists in more than one.",
  }),
  workspaceSlug: z.string().min(1).max(128).optional().openapi({
    description: "Select a workspace by its slug instead of its ID.",
  }),
  projectId: z.string().min(1).optional().openapi({
    description: "Select a project if the ticket ID exists more than once.",
  }),
});

export const projectIdParam = z.object({ projectId: z.string() });

export const assignedTasksQuery = z.object({
  workspaceId: z.string().min(1),
  countOnly: z.enum(["true", "false"]).optional().openapi({
    description:
      "Return only the total, with an empty tasks array, without loading task rows or labels.",
  }),
});

const priority = z.enum(VALID_PRIORITIES);

const dueDateFilterTimeZone = z
  .string()
  .max(100)
  .refine(isTimeZone, { message: "Unknown time zone" })
  .optional()
  .openapi({
    description:
      "IANA viewer time zone. When set, filters and sorting compare calendar due dates at midnight in this zone. Timestamps without a recorded zone keep their exact instant.",
  });

const validDateFilter = z
  .string()
  .refine(
    (value) => value.trim() !== "" && parseValidDate(value) !== null,
    "Expected a valid date string",
  );

// Required object of optional filters: a RouteParameter cannot itself be optional.
export const publicBoardQuery = z.object({
  status: z.string().optional(),
  priority: z.string().optional(),
  assigneeId: z.string().optional(),
  // Number("abc") is NaN, which used to reach the limit/offset clause unchecked.
  page: pagingNumber(1, 1_000_000).optional(),
  relatedPage: pagingNumber(1, 1_000_000).optional(),
  limit: pagingNumber(1, 100).optional(),
  sortBy: z
    .enum(["createdAt", "priority", "dueDate", "position", "title", "number"])
    .optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  dueBefore: validDateFilter.optional(),
  dueAfter: validDateFilter.optional(),
  dueDateFilterTimeZone,
});

export const listTasksQuery = publicBoardQuery.extend({
  includeDescriptions: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional()
    .openapi({
      type: "string",
      enum: ["true", "false"],
      default: "true",
      description:
        "Set to false to return null for all task descriptions and mark nonempty ones with descriptionDeferred=true. The project description is unchanged.",
    }),
});

export const expectedColumnSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string(),
  slug: z.string().min(1),
  projectId: z.string().min(1),
  columnId: z.string().min(1),
});

const dueDateZoneName = z.string().max(100).openapi({
  description:
    "IANA time zone for the selected due day. Send with dueDate (value for bulk edits). The day expires at the next local midnight. A same-day selection before the start time uses the start time. Without a zone, YYYY-MM-DD uses UTC and timestamps retain their instant and 24-hour duration.",
});
const dueDateTimeZone = dueDateZoneName
  .refine(isTimeZone, { message: "Unknown time zone" })
  .optional();

export const bulkUpdateBody = z.object({
  dueDateTimeZone,
  taskIds: z.array(z.string()).min(1),
  operation: z.enum([
    "updateStatus",
    "updatePriority",
    "updateAssignee",
    "addAssignee",
    "removeAssignee",
    "delete",
    "addLabel",
    "removeLabel",
    "updateDueDate",
  ]),
  value: z.string().nullable().optional().openapi({
    description:
      "The new value for the chosen operation. Unused by `delete`; null clears the assignees or due date. addAssignee and removeAssignee take one user ID and leave the other assignees in place. updateAssignee replaces all of them, unless the value is already the first assignee.",
  }),
  expectedColumn: expectedColumnSchema.optional().openapi({
    description:
      "For updateStatus, require planned tasks and the first open column with a unique status slug, or archive tasks from the confirmed final column. Return 409 on a stale selection or workflow. Repeated IDs count once.",
  }),
  moveSubtasks,
});

export const createTaskBody = z
  .object({
    title: z.string(),
    description: z.string(),
    startDate: z.string().optional(),
    dueDate: z.string().optional(),
    dueDateTimeZone: dueDateTimeZone.nullable(),
    priority,
    status: z.string().openapi({ description: "The target column's slug." }),
    userId: z.string().optional().openapi({
      description: "A single assignee. Ignored when assigneeIds is set.",
    }),
    assigneeIds: assigneeIdsSchema.optional().openapi({
      description: "Everyone to assign, in order.",
    }),
    recurrence: taskRecurrenceSchema
      .optional()
      .openapi({ description: "Omit to create a task that does not repeat." }),
    draftAssetIds: z.array(z.string()).max(100).optional(),
    parentTaskId: z.string().min(1).optional().openapi({
      description: "Create a subtask of this task in the same project.",
    }),
    creationId: z
      .string()
      .regex(/^[a-f0-9]{32}$/)
      .optional()
      .openapi({
        description:
          "Client-generated 128-bit hexadecimal task ID for safely retrying subtask creation. Requires parentTaskId; reusing an existing ID returns 409.",
      }),
    customFields: z
      .array(z.object({ fieldId: z.string(), value: z.string() }))
      .optional(),
  })
  .refine((body) => !body.creationId || !!body.parentTaskId, {
    message: "creationId requires parentTaskId",
  });

export const updateTaskBody = z.object({
  title: z.string(),
  description: z.string().optional().openapi({
    description:
      "Omit to preserve the existing description when updating a list summary.",
  }),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
  dueDateTimeZone: dueDateTimeZone.nullable(),
  priority,
  status: z.string(),
  projectId: z.string(),
  position: z.number().int().min(0).max(MAX_TASK_POSITION),
  userId: z.string().optional().openapi({
    description:
      "The first assignee. Repeating it keeps the other assignees. Another value replaces all of them, and omitting it clears them.",
  }),
});

export const patchTaskBody = updateTaskBody
  .pick({ title: true, status: true, priority: true })
  .extend({
    description: z.string().nullable(),
    startDate: z.string().nullable(),
    dueDate: z.string().nullable(),
    dueDateTimeZone,
    userId: z.string().nullable().openapi({
      description:
        "A single assignee, or null for none. Repeating the first assignee keeps the others; another value replaces all of them. Ignored when assigneeIds is set.",
    }),
    assigneeIds: assigneeIdsSchema.openapi({
      description: "Everyone who should be assigned, in order.",
    }),
  })
  .partial()
  .refine(
    (changes) => Object.keys(changes).length > 0,
    "Provide at least one task field",
  );

export const moveTaskBody = z.object({
  destinationProjectId: z.string(),
  destinationStatus: z.string().optional().openapi({
    description: "Defaults to the destination project's first column.",
  }),
});

export const importTasksBody = z.object({
  tasks: z.array(
    z.object({
      title: z.string(),
      description: z.string().optional(),
      status: z.string().openapi({
        description:
          "Column slug, current column name, or slugified current name. Unknown values map to planned with a warning; ambiguous names fail the task import.",
      }),
      priority: z.string().optional(),
      startDate: z.string().nullable().optional(),
      dueDate: z.string().nullable().optional(),
      // Check unknown zones per row, just like invalid dates.
      dueDateTimeZone: dueDateZoneName.nullable().optional(),
      userId: z.string().nullable().optional().openapi({
        description:
          "Assignable user's ID or email address. Emails match case-insensitively. Null, empty, or omitted leaves the task unassigned. Ignored when assigneeIds is set.",
      }),
      assigneeIds: assigneeIdsSchema.optional().openapi({
        description: "IDs or email addresses of everyone to assign, in order.",
      }),
      labels: z
        .array(
          z.object({
            name: z.string().trim().min(1).max(1024),
            color: z.string().trim().min(1).max(64).optional(),
          }),
        )
        .max(50)
        .optional()
        .openapi({
          description:
            "Optional labels, matched to workspace labels by name. An existing label is reused in its own color; a new one is created only when the caller has label:create permission, otherwise that label is skipped with a warning. Blank names are ignored and repeated names count once.",
        }),
    }),
  ),
});

export const updateStatusBody = z.object({ status: z.string() });
export const updatePriorityBody = z.object({ priority });
export const updateAssigneeBody = z.object({
  userId: z.string().nullable().openapi({
    description:
      "Null unassigns everyone. Repeating the first assignee keeps the others; another value replaces all of them.",
  }),
});
export const taskAssigneeParam = taskParam.extend({ userId: z.string() });
export const updateDueDateBody = z.object({
  dueDate: z.string().optional(),
  dueDateTimeZone,
});
export const updateRecurrenceBody = z.object({
  recurrence: z
    .union([taskRecurrenceSchema, z.null()])
    .openapi({ description: "Null stops the task from repeating." }),
});
export const updateTitleBody = z.object({ title: z.string() });
export const updateDescriptionBody = z.object({ description: z.string() });

const surface = z.enum(["description", "comment"]).openapi({
  description: "Where the image is used, which decides how it is scoped.",
});

export const imageUploadBody = z.object({
  filename: z.string(),
  contentType: z.string(),
  size: z.number(),
  surface,
});

export const finalizeImageUploadBody = z.object({
  key: z
    .string()
    .openapi({ description: "The key returned when the URL was issued." }),
  filename: z.string(),
  contentType: z.string(),
  size: z.number(),
  surface,
});

export const descriptionPageQuery = z.object({
  offset: pagingNumber(0, 2_000_000_000, 0),
  version: z
    .string()
    .regex(/^[0-9]{1,10}$/)
    .optional(),
});
export const descriptionMatchesQuery = z.object({
  query: z.string().trim().min(1).max(256),
  after: z.string().min(1).max(128).optional(),
});

export const duplicateTaskBody = z.object({ title: z.string().optional() });

export const stagedImageUploadBody = imageUploadBody.extend({
  surface: z.literal("description"),
});
export const finalizeStagedImageUploadBody = finalizeImageUploadBody.extend({
  surface: z.literal("description"),
});

const MAX_REORDER_TASKS = 10_000;

export const reorderTasksBody = z.object({
  projectId: z.string(),
  moveSubtasks,
  expectedTasks: z
    .union([
      z
        .array(
          z.object({
            id: z.string(),
            // A snapshot can include positions saved before the write limit existed.
            position: z
              .number()
              .int()
              .min(-2_147_483_648)
              .max(2_147_483_647)
              .nullable(),
            status: z.string(),
          }),
        )
        .max(MAX_REORDER_TASKS),
      z.strictObject({
        statuses: z.array(z.string().min(1).max(1024)).min(1).max(2),
        count: z.number().int().min(1).max(2_147_483_647),
        sha256: z
          .string()
          .regex(/^[0-9a-f]{64}$/)
          .describe(
            "SHA-256 of the UTF-8 snapshot. JSON-stringify each [id, position, status] tuple without spaces, sort the strings by UTF-16 code unit and join with a single newline, without a trailing newline.",
          ),
      }),
    ])
    .optional()
    .describe(
      "Complete previous contents of affected columns or their digest for a large move. Stale snapshots return 409.",
    ),
  tasks: z
    .array(
      z.object({
        id: z.string(),
        position: z.number().int().min(0).max(MAX_TASK_POSITION),
        status: z.string().optional(),
      }),
    )
    .min(1)
    .max(MAX_REORDER_TASKS),
});

// Comma-separated ids in a query string; duplicates and blanks are dropped.
const idList = z
  .string()
  .max(4096)
  .transform((value) => [
    ...new Set(
      value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ])
  .pipe(z.array(z.string().min(1).max(128)).max(100))
  .openapi({ type: "string" });

export const UNASSIGNED_FILTER = "unassigned";

export const WORKSPACE_BOARD_SCOPES = ["workspace", "all"] as const;

export const workspaceBoardQuery = z.object({
  workspaceId: z.string().min(1),
  scope: z.enum(WORKSPACE_BOARD_SCOPES).optional().openapi({
    description:
      "workspace (default): only workspaceId. all: every active workspace the caller is a member of and may read projects and tasks in.",
  }),
  projectIds: idList.optional().openapi({
    description:
      "Comma-separated project ids. Omit for every accessible project.",
  }),
  assigneeIds: idList.optional().openapi({
    description: `Comma-separated user ids. Use "${UNASSIGNED_FILTER}" for tasks without an assignee.`,
  }),
  status: idList.optional().openapi({
    description: "Comma-separated column slugs.",
  }),
  priority: idList.optional().openapi({
    description: "Comma-separated priorities.",
  }),
  labelIds: idList.optional().openapi({
    description:
      "Comma-separated label ids; a task matches when it carries a label from a workspace on the board with the same name and color as any of them.",
  }),
  dueBefore: z.string().optional(),
  dueAfter: z.string().optional(),
  dueDateFilterTimeZone,
  includeCompleted: z.enum(["true", "false"]).optional().openapi({
    description:
      "Include tasks sitting in a final column. Archived and planned tasks are never returned.",
  }),
  page: pagingNumber(1, 1_000_000).optional(),
  limit: pagingNumber(1, 100).optional(),
});
