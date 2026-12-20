import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type db from "../../database";
import { columnTable } from "../../database/schema";
import {
  getValidTaskStatuses,
  VIRTUAL_STATUSES,
} from "../validate-task-fields";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function resolveTaskEditColumn(
  tx: Transaction,
  task: { projectId: string; status: string; columnId: string | null },
  status: string,
): Promise<string | null> {
  const columns = await tx
    .select({ id: columnTable.id })
    .from(columnTable)
    .where(
      and(
        eq(columnTable.projectId, task.projectId),
        eq(columnTable.slug, status),
      ),
    )
    .orderBy(columnTable.id)
    .for("key share");

  const destinations: (string | null)[] = columns.map(({ id }) => id);
  if (VIRTUAL_STATUSES.some((slug) => slug === status)) destinations.push(null);

  // Only the locked task can disambiguate a repeated legacy slug.
  if (task.status === status && destinations.includes(task.columnId))
    return task.columnId;
  if (destinations.length > 1)
    throw new HTTPException(409, {
      message: "The requested status matches more than one destination",
    });

  if (destinations[0] !== undefined) return destinations[0];

  const validStatuses = await getValidTaskStatuses(task.projectId, tx);
  throw new HTTPException(400, {
    message: `Invalid status "${status}". Valid statuses for this project: ${validStatuses.join(", ")}`,
  });
}
