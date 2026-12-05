import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { milestoneTable } from "../../database/schema";
import { publishMilestoneChanged } from "../milestone-events";
import { parseMilestoneDate } from "../parse-milestone-date";
import { withTitleConflict } from "../title-conflict";

async function createMilestone(
  projectId: string,
  data: {
    title: string;
    description?: string | null;
    dueDate?: string | null;
    state?: "active" | "closed";
  },
  options: { sourceIntegrationId?: string } = {},
) {
  const [created] = await withTitleConflict(() =>
    db
      .insert(milestoneTable)
      .values({
        projectId,
        title: data.title.trim(),
        description: data.description ?? null,
        dueDate: parseMilestoneDate(data.dueDate) ?? null,
        state: data.state ?? "active",
      })
      .returning(),
  );

  if (!created) {
    throw new HTTPException(500, { message: "Failed to create milestone" });
  }

  await publishMilestoneChanged({
    projectId,
    action: "created",
    milestone: created,
    sourceIntegrationId: options.sourceIntegrationId,
  });

  return created;
}

export default createMilestone;
