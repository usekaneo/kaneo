import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectGroupTable } from "../../database/schema";

// Projects in the group are kept and left ungrouped by the foreign key's
// `on delete set null`.
async function deleteProjectGroup(id: string) {
  const [deletedGroup] = await db
    .delete(projectGroupTable)
    .where(eq(projectGroupTable.id, id))
    .returning();

  if (!deletedGroup) {
    throw new HTTPException(404, { message: "Project group not found" });
  }

  return deletedGroup;
}

export default deleteProjectGroup;
