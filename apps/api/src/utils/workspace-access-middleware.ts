import { and, eq, inArray } from "drizzle-orm";
import type { Context, Next } from "hono";
import { HTTPException } from "hono/http-exception";
import db, { schema } from "../database";
import { assertProjectAccess } from "../project-access/assert-project-access";
import { isProjectAccessRestricted } from "../project-access/is-project-access-restricted";
import { expectedColumnSchema } from "../task/schema";
import { validateWorkspaceAccess } from "./validate-workspace-access";

type LookupResource =
  | "project"
  | "task"
  | "label"
  | "labelDeletion"
  | "timeEntry"
  | "activity"
  | "comment"
  | "column"
  | "workflowRule"
  | "customField";

type WorkspaceIdSource =
  | { type: "query"; key: string }
  | { type: "body"; key: string }
  | { type: "param"; key: string }
  | {
      type: "lookup";
      resource: LookupResource;
      idKey: string;
      projectParam?: string;
    }
  | {
      type: "lookupMany";
      resource: "task";
      idKey: string;
    };

const WORKSPACE_NOT_FOUND = "Workspace not found";
const TASKS_NOT_FOUND = "No tasks found";

const RESOURCE_NOT_FOUND: Record<LookupResource, string> = {
  project: "Project not found",
  task: "Task not found",
  label: "Label not found",
  labelDeletion: "Label not found",
  timeEntry: "Time entry not found",
  activity: "Activity not found",
  comment: "Comment not found",
  column: "Column not found",
  workflowRule: "Workflow rule not found",
  customField: "Custom field not found",
};

type WorkspaceAccessMiddlewareConfig = {
  sources: WorkspaceIdSource[];
  requireFullProjectAccessForWorkspaceLabel?: boolean;
};

type ResourceScope = { workspaceId: string; projectId: string | null };

async function readJsonObjectBody(
  c: Context,
): Promise<Record<string, unknown>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch (error) {
    if (error instanceof HTTPException) throw error;
    // Hono caches the text used by json(). Only JSON whitespace counts as empty.
    if (
      error instanceof SyntaxError &&
      /[^ \t\r\n]/.test(await c.req.text().catch(() => ""))
    ) {
      throw new HTTPException(400, {
        message: "Request body must be valid JSON",
      });
    }
    return {};
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {};
  }
  return raw as Record<string, unknown>;
}

export function workspaceAccessMiddleware(
  config: WorkspaceAccessMiddlewareConfig,
) {
  return async (c: Context, next: Next) => {
    const userId = c.get("userId");

    if (!userId) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }

    let workspaceId: string | null = null;
    let projectIds: string[] = [];
    let notFoundMessage = WORKSPACE_NOT_FOUND;

    for (const source of config.sources) {
      if (source.type === "query") {
        workspaceId = c.req.query(source.key) || null;
      } else if (source.type === "body") {
        const body = await readJsonObjectBody(c);
        const bodyValue = body[source.key];
        workspaceId = typeof bodyValue === "string" ? bodyValue : null;
      } else if (source.type === "param") {
        workspaceId = c.req.param(source.key) || null;
      } else if (source.type === "lookup") {
        // Only accept the id from the same place the handler will read it
        // (path param or JSON body). Accepting it from the query string let a
        // caller authorize against one resource (`?taskId=<mine>`) while the
        // handler acted on another (`{"taskId": "<someone else's>"}`).
        const id =
          c.req.param(source.idKey) ||
          (await readJsonObjectBody(c))[source.idKey];
        if (typeof id === "string" && id) {
          notFoundMessage = RESOURCE_NOT_FOUND[source.resource];
          const scope = await lookupScope(source.resource, id);
          if (
            !scope ||
            (source.projectParam !== undefined &&
              scope.projectId !== c.req.param(source.projectParam))
          ) {
            throw new HTTPException(404, { message: notFoundMessage });
          }
          workspaceId = scope.workspaceId;
          projectIds = scope.projectId ? [scope.projectId] : [];
        }
      } else if (source.type === "lookupMany") {
        const body = await readJsonObjectBody(c);
        // A guarded status change authorizes the confirmed project even if every task was
        // deleted. Its transaction rejects IDs outside that project.
        if (body.expectedColumn !== undefined) {
          const expected = expectedColumnSchema.safeParse(body.expectedColumn);
          if (body.operation !== "updateStatus" || !expected.success) {
            throw new HTTPException(400, {
              message: "Invalid column precondition",
            });
          }
          const scope = await lookupScope("project", expected.data.projectId);
          if (!scope)
            throw new HTTPException(404, { message: "Project not found" });
          workspaceId = scope.workspaceId;
          projectIds = [expected.data.projectId];
          break;
        }
        const ids = body[source.idKey];
        if (Array.isArray(ids)) {
          const taskIds = ids.filter(
            (id): id is string => typeof id === "string",
          );
          if (taskIds.length > 0) {
            notFoundMessage = TASKS_NOT_FOUND;
            const tasks = await db
              .select({
                workspaceId: schema.projectTable.workspaceId,
                projectId: schema.projectTable.id,
              })
              .from(schema.taskTable)
              .innerJoin(
                schema.projectTable,
                eq(schema.taskTable.projectId, schema.projectTable.id),
              )
              .where(inArray(schema.taskTable.id, taskIds));
            const workspaceIds = [
              ...new Set(tasks.map((task) => task.workspaceId)),
            ];
            if (workspaceIds.length === 0) {
              throw new HTTPException(404, { message: notFoundMessage });
            }
            if (workspaceIds.length > 1) {
              throw new HTTPException(400, {
                message: "All tasks must belong to the same workspace",
              });
            }
            workspaceId = workspaceIds[0] ?? null;
            projectIds = [...new Set(tasks.map((task) => task.projectId))];
          }
        }
      }

      if (workspaceId) {
        break;
      }
    }

    if (!workspaceId) {
      throw new HTTPException(400, {
        message: "Workspace ID could not be determined",
      });
    }

    const apiKey = c.get("apiKey");
    const apiKeyId = apiKey?.id;

    await validateWorkspaceAccess(userId, workspaceId, apiKeyId, {
      notFoundMessage,
    });
    await assertProjectAccess(userId, projectIds);
    if (
      config.requireFullProjectAccessForWorkspaceLabel &&
      projectIds.length === 0 &&
      (await isProjectAccessRestricted(workspaceId, userId))
    ) {
      throw new HTTPException(403, {
        message: "Full project access is required to change a workspace label",
      });
    }

    c.set("workspaceId", workspaceId);

    return next();
  };
}

async function lookupScope(
  resource: LookupResource,
  id: string,
): Promise<ResourceScope | null> {
  switch (resource) {
    case "project": {
      const [project] = await db
        .select({
          workspaceId: schema.projectTable.workspaceId,
          projectId: schema.projectTable.id,
        })
        .from(schema.projectTable)
        .where(eq(schema.projectTable.id, id))
        .limit(1);
      return project ?? null;
    }

    case "task": {
      const [task] = await db
        .select({
          workspaceId: schema.projectTable.workspaceId,
          projectId: schema.projectTable.id,
        })
        .from(schema.taskTable)
        .innerJoin(
          schema.projectTable,
          eq(schema.taskTable.projectId, schema.projectTable.id),
        )
        .where(eq(schema.taskTable.id, id))
        .limit(1);
      return task ?? null;
    }

    case "label": {
      const [label] = await db
        .select({
          workspaceId: schema.labelTable.workspaceId,
          taskId: schema.labelTable.taskId,
          taskWorkspaceId: schema.projectTable.workspaceId,
          taskProjectId: schema.projectTable.id,
        })
        .from(schema.labelTable)
        .leftJoin(
          schema.taskTable,
          eq(schema.labelTable.taskId, schema.taskTable.id),
        )
        .leftJoin(
          schema.projectTable,
          eq(schema.taskTable.projectId, schema.projectTable.id),
        )
        .where(eq(schema.labelTable.id, id))
        .limit(1);
      const labelOutsideTaskWorkspace =
        label?.taskId && label.taskWorkspaceId !== label.workspaceId;
      if (labelOutsideTaskWorkspace || !label?.workspaceId) return null;
      return {
        workspaceId: label.workspaceId,
        projectId: label.taskProjectId ?? null,
      };
    }

    case "labelDeletion": {
      const label = await lookupScope("label", id);
      if (label) return label;
      const [pending] = await db
        .select({
          workspaceId: schema.labelDeletionTable.workspaceId,
          taskWorkspaceId: schema.projectTable.workspaceId,
          projectId: schema.projectTable.id,
        })
        .from(schema.labelDeletionTable)
        .innerJoin(
          schema.taskTable,
          eq(schema.labelDeletionTable.taskId, schema.taskTable.id),
        )
        .innerJoin(
          schema.projectTable,
          eq(schema.taskTable.projectId, schema.projectTable.id),
        )
        .where(
          and(
            eq(schema.labelDeletionTable.id, id),
            eq(schema.labelDeletionTable.deletionId, id),
          ),
        )
        .limit(1);
      if (
        !pending?.workspaceId ||
        pending.workspaceId !== pending.taskWorkspaceId
      )
        return null;
      return { workspaceId: pending.workspaceId, projectId: pending.projectId };
    }

    case "timeEntry": {
      const [timeEntry] = await db
        .select({
          workspaceId: schema.projectTable.workspaceId,
          projectId: schema.projectTable.id,
        })
        .from(schema.timeEntryTable)
        .innerJoin(
          schema.taskTable,
          eq(schema.timeEntryTable.taskId, schema.taskTable.id),
        )
        .innerJoin(
          schema.projectTable,
          eq(schema.taskTable.projectId, schema.projectTable.id),
        )
        .where(eq(schema.timeEntryTable.id, id))
        .limit(1);
      return timeEntry ?? null;
    }

    case "activity": {
      const [activity] = await db
        .select({
          workspaceId: schema.projectTable.workspaceId,
          projectId: schema.projectTable.id,
        })
        .from(schema.activityTable)
        .innerJoin(
          schema.taskTable,
          eq(schema.activityTable.taskId, schema.taskTable.id),
        )
        .innerJoin(
          schema.projectTable,
          eq(schema.taskTable.projectId, schema.projectTable.id),
        )
        .where(eq(schema.activityTable.id, id))
        .limit(1);
      return activity ?? null;
    }

    case "comment": {
      const [comment] = await db
        .select({
          workspaceId: schema.projectTable.workspaceId,
          projectId: schema.projectTable.id,
        })
        .from(schema.activityTable)
        .innerJoin(
          schema.taskTable,
          eq(schema.activityTable.taskId, schema.taskTable.id),
        )
        .innerJoin(
          schema.projectTable,
          eq(schema.taskTable.projectId, schema.projectTable.id),
        )
        .where(
          and(
            eq(schema.activityTable.id, id),
            eq(schema.activityTable.type, "comment"),
          ),
        )
        .limit(1);
      return comment ?? null;
    }

    case "column": {
      const [column] = await db
        .select({
          workspaceId: schema.projectTable.workspaceId,
          projectId: schema.projectTable.id,
        })
        .from(schema.columnTable)
        .innerJoin(
          schema.projectTable,
          eq(schema.columnTable.projectId, schema.projectTable.id),
        )
        .where(eq(schema.columnTable.id, id))
        .limit(1);
      return column ?? null;
    }

    case "workflowRule": {
      const [workflowRule] = await db
        .select({
          workspaceId: schema.projectTable.workspaceId,
          projectId: schema.projectTable.id,
        })
        .from(schema.workflowRuleTable)
        .innerJoin(
          schema.projectTable,
          eq(schema.workflowRuleTable.projectId, schema.projectTable.id),
        )
        .where(eq(schema.workflowRuleTable.id, id))
        .limit(1);
      return workflowRule ?? null;
    }

    case "customField": {
      const [field] = await db
        .select({
          workspaceId: schema.projectTable.workspaceId,
          projectId: schema.projectTable.id,
        })
        .from(schema.customFieldDefinitionTable)
        .innerJoin(
          schema.projectTable,
          eq(
            schema.customFieldDefinitionTable.projectId,
            schema.projectTable.id,
          ),
        )
        .where(eq(schema.customFieldDefinitionTable.id, id))
        .limit(1);
      return field ?? null;
    }

    default:
      return null;
  }
}

export const workspaceAccess = {
  fromQuery: (key = "workspaceId") =>
    workspaceAccessMiddleware({ sources: [{ type: "query", key }] }),

  fromBody: (key = "workspaceId") =>
    workspaceAccessMiddleware({ sources: [{ type: "body", key }] }),

  fromParam: (key = "workspaceId") =>
    workspaceAccessMiddleware({ sources: [{ type: "param", key }] }),

  fromProject: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [{ type: "lookup", resource: "project", idKey }],
    }),

  fromTask: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [
        { type: "lookup", resource: "task", idKey },
        { type: "query", key: "workspaceId" },
      ],
    }),

  fromTaskId: (idKey = "taskId") =>
    workspaceAccessMiddleware({
      sources: [
        { type: "lookup", resource: "task", idKey },
        { type: "query", key: "workspaceId" },
      ],
    }),

  fromTasks: (idKey = "taskIds") =>
    workspaceAccessMiddleware({
      sources: [{ type: "lookupMany", resource: "task", idKey }],
    }),

  fromLabel: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [
        { type: "lookup", resource: "label", idKey },
        { type: "query", key: "workspaceId" },
      ],
    }),

  fromLabelDeletion: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [{ type: "lookup", resource: "labelDeletion", idKey }],
      requireFullProjectAccessForWorkspaceLabel: true,
    }),

  fromLabelForUpdate: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [{ type: "lookup", resource: "label", idKey }],
      requireFullProjectAccessForWorkspaceLabel: true,
    }),

  fromTimeEntry: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [
        { type: "lookup", resource: "timeEntry", idKey },
        { type: "query", key: "workspaceId" },
      ],
    }),

  fromActivity: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [
        { type: "lookup", resource: "activity", idKey },
        { type: "query", key: "workspaceId" },
      ],
    }),

  fromComment: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [
        { type: "lookup", resource: "comment", idKey },
        { type: "query", key: "workspaceId" },
      ],
    }),

  fromColumn: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [
        { type: "lookup", resource: "column", idKey },
        { type: "query", key: "workspaceId" },
      ],
    }),

  fromWorkflowRule: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [
        { type: "lookup", resource: "workflowRule", idKey },
        { type: "query", key: "workspaceId" },
      ],
    }),

  fromCustomField: (idKey = "id") =>
    workspaceAccessMiddleware({
      sources: [{ type: "lookup", resource: "customField", idKey }],
    }),

  fromProjectId: (idKey = "projectId") =>
    workspaceAccessMiddleware({
      sources: [
        { type: "lookup", resource: "project", idKey },
        { type: "query", key: "workspaceId" },
      ],
    }),
};
