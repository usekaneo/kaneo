import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectTable } from "../../database/schema";

async function archiveProject(id: string, workspaceId: string) {
  const [archivedProject] = await db
    .update(projectTable)
    .set({ archivedAt: new Date() })
    .where(
      and(eq(projectTable.id, id), eq(projectTable.workspaceId, workspaceId)),
    )
    .returning();

  if (!archivedProject) {
    throw new HTTPException(404, {
      message:
        "Project doesn't exist or doesn't belong to the specified workspace",
    });
  }

  return archivedProject;
}

export default archiveProject;
