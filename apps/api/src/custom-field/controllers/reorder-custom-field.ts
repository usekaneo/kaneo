import { eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { customFieldDefinitionTable } from "../../database/schema";
import {
  lockPositionRows,
  updatePositions,
} from "../../database/update-positions";

async function reorderCustomFields(
  projectId: string,
  customFields: Array<{ id: string; position: number }>,
) {
  const scope = eq(customFieldDefinitionTable.projectId, projectId);
  await db.transaction(async (tx) => {
    if (!customFields.length) return;
    const locked = await lockPositionRows(
      tx,
      customFieldDefinitionTable,
      scope,
      customFields.map(({ id }) => id),
    );
    const found = new Set(locked.map(({ id }) => id));
    const positions = new Map<string, number>();
    for (const { id, position } of customFields) {
      // Each position used to reach PostgreSQL before checking the next ID.
      // A later duplicate must not hide an invalid integer.
      if (
        !Number.isInteger(position) ||
        position < -2_147_483_648 ||
        position > 2_147_483_647
      ) {
        await tx.execute(sql`select ${position}::integer`);
      }
      if (!found.has(id)) {
        throw new HTTPException(400, {
          message: `Custom field ${id} does not belong to this project`,
        });
      }
      positions.set(id, position);
    }
    await updatePositions(tx, customFieldDefinitionTable, scope, positions);
  });

  return db.query.customFieldDefinitionTable.findMany({
    where: scope,
    orderBy: (columns, { asc }) => [asc(columns.position)],
  });
}

export default reorderCustomFields;
