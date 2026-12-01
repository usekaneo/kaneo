import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { milestoneTable } from "../../database/schema";
import { publishMilestoneChanged } from "../milestone-events";

/** Deletes a milestone. Its tasks stay in the project without a milestone. */
async function deleteMilestone(
  id: string,
  options: { sourceIntegrationId?: string } = {},
) {
  const [deleted] = await db
    .delete(milestoneTable)
    .where(eq(milestoneTable.id, id))
    .returning();

  if (!deleted) {
    throw new HTTPException(404, { message: "Milestone not found" });
  }

  await publishMilestoneChanged({
    projectId: deleted.projectId,
    action: "deleted",
    milestone: deleted,
    sourceIntegrationId: options.sourceIntegrationId,
  });

  return deleted;
}

export default deleteMilestone;
