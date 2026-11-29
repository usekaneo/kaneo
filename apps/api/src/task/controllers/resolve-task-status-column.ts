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
  if (status === VIRTUAL_STATUSES[0] || status === VIRTUAL_STATUSES[1])
    return null;

  const [column] = await tx
    .select({ id: columnTable.id })
    .from(columnTable)
    .where(
      and(eq(columnTable.projectId, projectId), eq(columnTable.slug, status)),
    )
    .limit(1)
    .for("key share");
  if (column) return column.id;

  const validStatuses = await getValidTaskStatuses(projectId, tx);
  throw new HTTPException(400, {
    message: `Invalid status "${status}". Valid statuses for this project: ${validStatuses.join(", ")}`,
  });
}
