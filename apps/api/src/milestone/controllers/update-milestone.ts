import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { milestoneTable } from "../../database/schema";
import { publishMilestoneChanged } from "../milestone-events";
import { parseMilestoneDate } from "../parse-milestone-date";
import { withTitleConflict } from "../title-conflict";

async function updateMilestone(
  id: string,
  data: {
    title?: string;
    description?: string | null;
    dueDate?: string | null;
    state?: "active" | "closed";
  },
  options: { sourceIntegrationId?: string } = {},
) {
  const existing = await db.query.milestoneTable.findFirst({
    where: eq(milestoneTable.id, id),
  });

  if (!existing) {
    throw new HTTPException(404, { message: "Milestone not found" });
  }

  const dueDate = parseMilestoneDate(data.dueDate);
  const [updated] = await withTitleConflict(() =>
    db
      .update(milestoneTable)
      .set({
        ...(data.title !== undefined && { title: data.title.trim() }),
        ...(data.description !== undefined && {
          description: data.description,
        }),
        ...(dueDate !== undefined && { dueDate }),
        ...(data.state !== undefined && { state: data.state }),
      })
      .where(eq(milestoneTable.id, id))
      .returning(),
  );

  if (!updated) {
    throw new HTTPException(404, { message: "Milestone not found" });
  }

  await publishMilestoneChanged({
    projectId: updated.projectId,
    action: "updated",
    milestone: updated,
    ...(existing.title !== updated.title
      ? { previousTitle: existing.title }
      : {}),
    sourceIntegrationId: options.sourceIntegrationId,
  });

  return updated;
}

export default updateMilestone;
