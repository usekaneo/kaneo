import db from "../../database";
import { activityTable } from "../../database/schema";
import type { ExternalActor } from "../external-actor";

async function createActivity(
  taskId: string,
  type: string,
  userId: string | null,
  content: string | null,
  eventData?: Record<string, unknown> | null,
  externalActor?: ExternalActor,
) {
  const [activity] = await db
    .insert(activityTable)
    .values({
      taskId,
      type,
      userId,
      content,
      eventData: eventData ?? null,
      externalUserName: externalActor?.name,
      externalUserAvatar: externalActor?.avatar,
      externalSource: externalActor?.source,
    })
    .returning();
  return activity;
}

export default createActivity;
