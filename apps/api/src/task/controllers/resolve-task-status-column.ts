import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type db from "../../database";
import { columnTable } from "../../database/schema";
import {
  getValidTaskStatuses,
  VIRTUAL_STATUSES,
} from "../validate-task-fields";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function resolveTaskStatusColumn(
  tx: Transaction,
  projectId: string,
  status: string,
): Promise<string | null> {
  const [column] = await tx
    .select({ id: columnTable.id })
    .from(columnTable)
    .where(
      and(eq(columnTable.projectId, projectId), eq(columnTable.slug, status)),
    )
    .limit(1)
    .for("key share");
  if (column) return column.id;
  if (status === VIRTUAL_STATUSES[0] || status === VIRTUAL_STATUSES[1])
    return null;

  const validStatuses = await getValidTaskStatuses(projectId, tx);
  throw new HTTPException(400, {
    message: `Invalid status "${status}". Valid statuses for this project: ${validStatuses.join(", ")}`,
  });
}

export async function resolveCompletedBeforeArchive(
  tx: Transaction,
  projectId: string,
  previousStatus: string,
  nextStatus: string,
): Promise<boolean | undefined> {
  if (nextStatus !== "archived") return false;
  if (previousStatus === "archived") return undefined;

  const [finalColumn] = await tx
    .select({ id: columnTable.id })
    .from(columnTable)
    .where(
      and(
        eq(columnTable.projectId, projectId),
        eq(columnTable.slug, previousStatus),
        eq(columnTable.isFinal, true),
      ),
    )
    .limit(1);

  return Boolean(finalColumn);
}
