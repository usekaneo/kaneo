import { publishEvent } from "../../events";
import { and, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { columnTable } from "../../database/schema";

async function reorderColumns(
  projectId: string,
  columns: Array<{ id: string; position: number }>,
) {
  const updated = await db.transaction(async (tx) => {
    // Match the database's ID order in lockConfirmedColumn even when its
    // collation differs from the server's locale. Only lock the requested rows.
    const positions = new Map(
      columns.map(({ id, position }) => [id, position]),
    );
    const locked = await tx
      .select({ id: columnTable.id })
      .from(columnTable)
      .where(
        and(
          eq(columnTable.projectId, projectId),
          sql`${columnTable.id} = ANY(${sql.param([...positions.keys()])}::text[])`,
        ),
      )
      .orderBy(columnTable.id)
      .for("no key update");
    if (locked.length !== positions.size) {
      const found = new Set(locked.map(({ id }) => id));
      const missing = columns.find(({ id }) => !found.has(id))!;
      throw new HTTPException(400, {
        message: `Column ${missing.id} does not belong to this project`,
      });
    }

    for (const { id } of locked) {
      await tx
        .update(columnTable)
        .set({ position: positions.get(id)! })
        .where(
          and(eq(columnTable.id, id), eq(columnTable.projectId, projectId)),
        );
    }

    return tx.query.columnTable.findMany({
      where: eq(columnTable.projectId, projectId),
      orderBy: (columns, { asc }) => [asc(columns.position), asc(columns.id)],
    });
  });

  await publishEvent("project.updated", { projectId });

  return updated;
}

export default reorderColumns;
