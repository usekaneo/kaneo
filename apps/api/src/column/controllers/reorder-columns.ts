import { publishEvent } from "../../events";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { columnTable } from "../../database/schema";
import {
  lockPositionRows,
  updatePositions,
} from "../../database/update-positions";

async function reorderColumns(
  projectId: string,
  columns: Array<{ id: string; position: number }>,
) {
  const updated = await db.transaction(async (tx) => {
    const scope = eq(columnTable.projectId, projectId);
    const positions = new Map(
      columns.map(({ id, position }) => [id, position]),
    );
    const locked = await lockPositionRows(tx, columnTable, scope, [
      ...positions.keys(),
    ]);
    // Keep the database's validation order for invalid positions.
    const changes = new Map(locked.map(({ id }) => [id, positions.get(id)!]));
    const missing = columns.find(({ id }) => !changes.has(id));
    if (missing) {
      throw new HTTPException(400, {
        message: `Column ${missing.id} does not belong to this project`,
      });
    }

    await updatePositions(tx, columnTable, scope, changes);

    return tx.query.columnTable.findMany({
      where: scope,
      orderBy: (columns, { asc }) => [asc(columns.position), asc(columns.id)],
    });
  });

  await publishEvent("project.updated", { projectId });

  return updated;
}

export default reorderColumns;
