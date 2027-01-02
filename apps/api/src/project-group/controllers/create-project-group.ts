import { eq, max, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectGroupTable } from "../../database/schema";

function normalizeName(name: string) {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new HTTPException(400, {
      message: "Group name is required",
    });
  }
  return trimmed;
}

async function createProjectGroup(workspaceId: string, name: string) {
  const groupName = normalizeName(name);

  return db.transaction(async (tx) => {
    // Serialize ordering writes per workspace so two concurrent creates cannot
    // claim the same slot.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(1525, hashtext(${workspaceId}))`,
    );

    const [{ maxPosition } = { maxPosition: null }] = await tx
      .select({ maxPosition: max(projectGroupTable.position) })
      .from(projectGroupTable)
      .where(eq(projectGroupTable.workspaceId, workspaceId));

    const [createdGroup] = await tx
      .insert(projectGroupTable)
      .values({
        workspaceId,
        name: groupName,
        position: maxPosition === null ? 0 : maxPosition + 1,
      })
      .returning();

    return createdGroup;
  });
}

export default createProjectGroup;
