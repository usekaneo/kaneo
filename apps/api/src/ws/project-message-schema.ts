import * as v from "valibot";

const projectMessageFields = v.object({
  projectId: v.string(),
  taskId: v.optional(v.string()),
  sourceTaskId: v.optional(v.string()),
  targetTaskId: v.optional(v.string()),
  linksChanged: v.optional(v.boolean()),
  taskTitleChanged: v.optional(v.boolean()),
  statusChangeId: v.optional(v.string()),
  statusTaskId: v.optional(v.string()),
  resync: v.optional(v.boolean()),
  parentIndicatorOnly: v.optional(v.boolean()),
});

export const projectMessageSchema = v.union([
  v.object({
    type: v.literal("WORKSPACE_PROJECTS_CHANGED"),
    projectId: v.pipe(v.string(), v.nonEmpty()),
    workspaceId: v.pipe(v.string(), v.nonEmpty()),
  }),
  v.object({
    type: v.literal("TASK_CUSTOM_FIELD_UPDATED"),
    projectId: v.pipe(v.string(), v.nonEmpty()),
    taskId: v.pipe(v.string(), v.nonEmpty()),
  }),
  v.object({
    ...projectMessageFields.entries,
    type: v.picklist([
      "COMMENT_UPDATED",
      "PROJECT_MEMBERS_UPDATED",
      "PROJECT_MOVED",
      "PROJECT_UPDATED",
      "TASK_CREATED",
      "TASK_DELETED",
      "TASK_LABEL_UPDATED",
      "TASK_MOVED",
      "TASK_RELATION_UPDATED",
      "TASK_UPDATED",
    ]),
  }),
  v.object({
    ...projectMessageFields.entries,
    type: v.literal("TASKS_REORDERED"),
    tasks: v.array(
      v.object({
        id: v.string(),
        position: v.nullable(v.number()),
        status: v.optional(v.string()),
      }),
    ),
  }),
]);

export type ProjectBroadcastMessage = v.InferOutput<
  typeof projectMessageSchema
> &
  v.InferOutput<typeof projectMessageFields>;
