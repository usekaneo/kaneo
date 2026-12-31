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

  if (status === "archived") {
    const matching = columns.filter((column) => column.slug === slug);
    const source = matching.find((column) => column.id === columnId);
    if (!source?.isFinal || source.name !== name) throw selectionChanged();

    // Match getTasks: a valid saved link wins, then the first open column,
    // then the first final column in position and ID order.
    const ids = new Set(matching.map((column) => column.id));
    const fallback = matching.find((column) => !column.isFinal) ?? matching[0];
    return {
      projectId,
      destinationId: null,
      matchesTask(task: { status: string; columnId: string | null }) {
        const saved = task.columnId;
        const resolved =
          saved !== null && ids.has(saved) ? saved : fallback?.id;
        return task.status === slug && resolved === columnId;
      },
    };
  }

  const counts = new Map<string, number>();
  for (const column of columns)
    counts.set(column.slug, (counts.get(column.slug) ?? 0) + 1);
  const target = columns.find(
    (column) =>
      column.slug.trim() &&
      !VIRTUAL_STATUSES.some((value) => value === column.slug) &&
      counts.get(column.slug) === 1 &&
      !column.isFinal,
  );
  if (
    !target ||
    target.id !== columnId ||
    target.name !== name ||
    target.slug !== slug ||
    status !== slug
  )
    throw selectionChanged();
  return {
    projectId,
    destinationId: columnId,
    matchesTask: (task: { status: string }) => task.status === "planned",
  };
}
