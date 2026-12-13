import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type db from "../../database";
import { columnTable, projectTable } from "../../database/schema";
import { findInaccessibleProjectIds } from "../../project-access/find-inaccessible-project-ids";
import { lockTaskUpdateAccess } from "./lock-task-update-access";
import { VIRTUAL_STATUSES } from "../validate-task-fields";

export type ExpectedBacklog = {
  projectId: string;
  columnId: string;
  workspaceId: string;
};

export function backlogChanged() {
  return new HTTPException(409, {
    message: "Backlog or destination changed. Refresh before moving tasks.",
  });
}

export async function lockBacklogDestination(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  { projectId, workspaceId, columnId }: ExpectedBacklog,
  status: string,
  userId: string,
) {
  await lockTaskUpdateAccess(tx, workspaceId, userId);
  // Use the same project-first lock order as task creation and reordering.
  // The foreign key also keeps new columns from appearing under this lock.
  const [project] = await tx
    .select({ id: projectTable.id })
    .from(projectTable)
    .where(
      and(
        eq(projectTable.id, projectId),
        eq(projectTable.workspaceId, workspaceId),
      ),
    )
    .for("update");
  if (!project || VIRTUAL_STATUSES.some((slug) => slug === status))
    throw backlogChanged();

  if ((await findInaccessibleProjectIds(userId, [projectId], tx)).length)
    throw new HTTPException(403, {
      message: "You don't have access to this project",
    });

  // Lock the whole workflow so a simultaneous rename cannot make the slug
  // ambiguous between checking it and moving the selected tasks.
  const columns = await tx
    .select({
      id: columnTable.id,
      isFinal: columnTable.isFinal,
      slug: columnTable.slug,
    })
    .from(columnTable)
    .where(eq(columnTable.projectId, projectId))
    .orderBy(columnTable.id)
    .for("share");
  const [column, duplicate] = columns.filter((row) => row.slug === status);
  if (!column || duplicate || column.id !== columnId || column.isFinal)
    throw backlogChanged();
  return columnId;
}
