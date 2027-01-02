import { z } from "../openapi";

const MAX_FILTER_VALUES = 500;

const values = z
  .array(z.string().min(1).max(2000))
  .max(MAX_FILTER_VALUES)
  .nullable();

const filtersSchema = z
  .object({
    status: values.openapi({ description: "Column slugs." }),
    priority: values,
    assignee: values.openapi({
      description:
        'User IDs, or "unassigned". A task matches when any value matches.',
    }),
    dueDate: values,
    startDate: values,
    labels: values.openapi({ description: "Label IDs." }),
    customFields: z
      .record(
        z.string().min(1).max(100),
        z.array(z.string().max(2000)).max(MAX_FILTER_VALUES),
      )
      .nullable()
      .openapi({ description: "Selected values by custom field ID." }),
    negated: values.openapi({
      description:
        'Filters that exclude matches instead: a filter name such as "status", or "customField:{fieldId}".',
    }),
  })
  .openapi("SavedViewFilters");

export const savedViewConfigSchema = z
  .object({
    layout: z.enum(["board", "list"]),
    sort: z.object({
      field: z.enum([
        "position",
        "createdAt",
        "updatedAt",
        "priority",
        "startDate",
        "dueDate",
        "title",
        "number",
      ]),
      direction: z.enum(["asc", "desc"]),
    }),
    filters: filtersSchema,
    includeSubtasks: z.boolean().nullable().openapi({
      description: "Null follows the project default.",
    }),
    display: z.object({
      showTaskNumbers: z.boolean(),
      showAssignees: z.boolean(),
      showDueDates: z.boolean(),
      showLabels: z.boolean(),
      showPriority: z.boolean(),
      showTaskItemCounts: z.boolean(),
      hiddenCardFieldIds: z
        .array(z.string().min(1).max(100))
        .max(MAX_FILTER_VALUES)
        .openapi({ description: "Custom fields hidden on cards and rows." }),
    }),
  })
  .openapi("SavedViewConfig", {
    description:
      "IDs are stored as given. They can name labels, members, columns or fields that were deleted later, so ignore the ones you cannot find.",
  });

export type SavedViewConfig = z.infer<typeof savedViewConfigSchema>;
