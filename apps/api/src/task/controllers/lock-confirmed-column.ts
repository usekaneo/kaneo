import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { expectedColumnSchema } from "../schema";
import { HTTPException } from "hono/http-exception";
import type db from "../../database";
import { columnTable, projectTable } from "../../database/schema";
import { findInaccessibleProjectIds } from "../../project-access/find-inaccessible-project-ids";
import { lockTaskUpdateAccess } from "./lock-task-update-access";
import { VIRTUAL_STATUSES } from "../validate-task-fields";

export type ExpectedColumn = z.infer<typeof expectedColumnSchema>;

export function selectionChanged() {
  return new HTTPException(409, {
    message: "Selected tasks or workflow changed. Refresh before moving tasks.",
  });
}

export async function lockConfirmedColumn(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  { projectId, workspaceId, columnId, name, slug }: ExpectedColumn,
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
  if (
    !project ||
    !slug.trim() ||
    VIRTUAL_STATUSES.some((value) => value === slug)
  )
    throw selectionChanged();

  if ((await findInaccessibleProjectIds(userId, [projectId], tx)).length)
    throw new HTTPException(403, {
      message: "You don't have access to this project",
    });

  // Take locks in the same immutable order as reorderColumns. Sort by the
  // positions returned after any wait, which may have changed meanwhile.
  const locked = tx
    .select({
      id: columnTable.id,
      name: columnTable.name,
      position: columnTable.position,
      isFinal: columnTable.isFinal,
      slug: columnTable.slug,
    })
    .from(columnTable)
    .where(eq(columnTable.projectId, projectId))
    .orderBy(columnTable.id)
    .for("share")
    .as("locked_columns");
  const columns = await tx
    .select()
    .from(locked)
    .orderBy(locked.position, locked.id);
  const counts = new Map<string, number>();
  for (const column of columns)
    counts.set(column.slug, (counts.get(column.slug) ?? 0) + 1);
  const target = columns.find(
    (column) =>
      column.slug.trim() &&
      !VIRTUAL_STATUSES.some((value) => value === column.slug) &&
      counts.get(column.slug) === 1 &&
      (status === "archived"
        ? column.isFinal && column.slug === slug
        : !column.isFinal),
  );
  if (
    !target ||
    target.id !== columnId ||
    target.name !== name ||
    target.slug !== slug ||
    (status !== "archived" && status !== slug)
  )
    throw selectionChanged();
  return status === "archived" ? null : columnId;
}
