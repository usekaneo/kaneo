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
  { requireUnique = false }: { requireUnique?: boolean } = {},
): Promise<string | null> {
  const [column, duplicate] = await tx
    .select({ id: columnTable.id })
    .from(columnTable)
    .where(
      and(eq(columnTable.projectId, projectId), eq(columnTable.slug, status)),
    )
    .limit(requireUnique ? 2 : 1)
    .for("key share");
  const isVirtual = VIRTUAL_STATUSES.some((slug) => slug === status);
  if (requireUnique && column && (duplicate || isVirtual))
    throw new HTTPException(409, {
      message: "The requested status matches more than one destination",
    });
  if (column) return column.id;
  if (isVirtual) return null;

  const validStatuses = await getValidTaskStatuses(projectId, tx);
  throw new HTTPException(400, {
    message: `Invalid status "${status}". Valid statuses for this project: ${validStatuses.join(", ")}`,
  });
}
