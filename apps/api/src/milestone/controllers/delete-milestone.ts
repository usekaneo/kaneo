import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { milestoneTable } from "../../database/schema";
import { milestoneExternalIds } from "../external-links";
import { publishMilestoneChanged } from "../milestone-events";

/** Deletes a milestone. Its tasks stay in the project without a milestone. */
async function deleteMilestone(
  id: string,
  options: { sourceIntegrationId?: string } = {},
) {
  const externalIds = await milestoneExternalIds(db, id);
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
    externalIds,
    sourceIntegrationId: options.sourceIntegrationId,
  });

  return deleted;
}

export default deleteMilestone;
