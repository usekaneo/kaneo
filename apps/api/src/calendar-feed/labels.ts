import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { alias } from "drizzle-orm/pg-core";
import db from "../database";
import { labelTable, taskTable } from "../database/schema";
import { visibleWorkspaceLabel } from "../label/visible-workspace-label";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const projectPrefix = "project:";
// Bare IDs in existing subscriptions mean "match this definition's name".
// Mark only new catalog selections, keeping the public picker IDs unchanged.
const workspacePrefix = "workspace:";

export function calendarLabelId(selector: string) {
  return selector.startsWith(workspacePrefix)
    ? selector.slice(workspacePrefix.length)
    : selector;
}

// Project-only labels have no persistent definition. Identify the exact name
// within this project and workspace, independently of any one assignment.
// Keep the name out of stored feed IDs, including after a project transfer.
function projectLabelId(projectId: string) {
  return sql<string>`${projectPrefix}::text || encode(sha256(convert_to(
    jsonb_build_array(${labelTable.workspaceId}, ${projectId}::text, ${labelTable.name})::text,
    'UTF8')), 'hex')`;
}

export async function listCalendarLabels(
  projectId: string,
  workspaceId: string,
  database: typeof db | Transaction = db,
  selected?: string[],
) {
  const workspaceIds = selected?.filter((id) => !id.startsWith(projectPrefix));
  const projectIds = selected?.filter((id) => id.startsWith(projectPrefix));
  const shared = and(
    eq(labelTable.workspaceId, workspaceId),
    isNull(labelTable.deletionStartedAt),
  );
  const definitions =
    workspaceIds?.length === 0
      ? []
      : await database
          .select({
            id: labelTable.id,
            name: labelTable.name,
            color: labelTable.color,
          })
          .from(labelTable)
          .where(
            and(
              shared,
              isNull(labelTable.taskId),
              workspaceIds && inArray(labelTable.id, workspaceIds),
            ),
          );
  const selector = projectLabelId(projectId);
  const local =
    projectIds?.length === 0
      ? []
      : await database
          .selectDistinctOn([labelTable.name], {
            id: selector,
            name: labelTable.name,
            color: labelTable.color,
          })
          .from(labelTable)
          .innerJoin(taskTable, eq(taskTable.id, labelTable.taskId))
          .where(
            and(
              shared,
              eq(taskTable.projectId, projectId),
              isNull(labelTable.workspaceLabelId),
              projectIds && inArray(selector, projectIds),
            ),
          )
          .orderBy(asc(labelTable.name), asc(labelTable.id));
  return [
    ...definitions.map((label) => ({ ...label, scope: "workspace" as const })),
    ...local.map((label) => ({ ...label, scope: "project" as const })),
  ];
}

export async function resolveCalendarLabels(
  tx: Transaction,
  projectId: string,
  workspaceId: string,
  userId: string,
  labelIds: string[],
) {
  const ids = [...new Set(labelIds)];
  const references = ids.filter((id) => !id.startsWith(projectPrefix));
  // Older pickers send a visible assignment from anywhere in the workspace.
  // Resolve its identity first, then require a match in the target project.
  const labels = references.length
    ? await tx
        .select({
          id: labelTable.id,
          taskId: labelTable.taskId,
          definition: labelTable.workspaceLabelId,
          local: projectLabelId(projectId),
        })
        .from(labelTable)
        .where(
          and(
            visibleWorkspaceLabel(workspaceId, userId),
            inArray(labelTable.id, references),
            isNull(labelTable.deletionStartedAt),
          ),
        )
    : [];
  const selected = new Set(ids.filter((id) => id.startsWith(projectPrefix)));
  for (const label of labels)
    selected.add(
      label.taskId === null ? label.id : (label.definition ?? label.local),
    );
  const available = await listCalendarLabels(projectId, workspaceId, tx, [
    ...selected,
  ]);
  if (
    labels.length !== references.length ||
    available.length !== selected.size
  ) {
    throw new HTTPException(400, {
      message: "Select labels available in this project",
    });
  }
  return available.map(({ id, scope }) =>
    scope === "workspace" ? workspacePrefix + id : id,
  );
}

export function calendarAssignmentFilter(
  labelIds: string[],
  projectId: string,
  workspaceId: string,
) {
  const workspaceIds = labelIds
    .filter((id) => id.startsWith(workspacePrefix))
    .map(calendarLabelId);
  const legacyIds = labelIds.filter(
    (id) => !id.startsWith(projectPrefix) && !id.startsWith(workspacePrefix),
  );
  const projectIds = labelIds.filter((id) => id.startsWith(projectPrefix));
  const definition = alias(labelTable, "calendar_definition");
  const active = (ids: string[]) =>
    and(
      eq(definition.workspaceId, workspaceId),
      inArray(definition.id, ids),
      isNull(definition.taskId),
      isNull(definition.deletionStartedAt),
    );
  return (
    or(
      workspaceIds.length
        ? inArray(
            labelTable.workspaceLabelId,
            db
              .select({ id: definition.id })
              .from(definition)
              .where(active(workspaceIds)),
          )
        : undefined,
      legacyIds.length
        ? inArray(
            labelTable.name,
            db
              .select({ name: definition.name })
              .from(definition)
              .where(active(legacyIds)),
          )
        : undefined,
      projectIds.length
        ? and(
            isNull(labelTable.workspaceLabelId),
            inArray(projectLabelId(projectId), projectIds),
          )
        : undefined,
    ) ?? sql`false`
  );
}
