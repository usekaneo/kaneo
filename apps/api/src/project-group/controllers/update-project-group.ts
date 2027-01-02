import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectGroupTable } from "../../database/schema";

async function updateProjectGroup(id: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new HTTPException(400, { message: "Group name is required" });
  }

  const [updatedGroup] = await db
    .update(projectGroupTable)
    .set({ name: trimmed })
    .where(eq(projectGroupTable.id, id))
    .returning();

  if (!updatedGroup) {
    throw new HTTPException(404, { message: "Project group not found" });
  }

  return updatedGroup;
}

export default updateProjectGroup;
