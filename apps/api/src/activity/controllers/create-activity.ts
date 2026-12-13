import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { activityTable, taskTable } from "../../database/schema";
import {
  assertAssetsAvailable,
  extractAssetIds,
} from "../../storage/cleanup-assets";

import type { ExternalActor } from "../external-actor";

async function createActivity(
  taskId: string,
  type: string,
  userId: string | null,
  content: string | null,
  eventData?: Record<string, unknown> | null,
  externalActor?: ExternalActor,
) {
  const insert = async (tx: Pick<typeof db, "insert">) => {
    const [activity] = await tx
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
  };
  const ids = extractAssetIds(content);
  if (!ids.size) return insert(db);

  return db.transaction(async (tx) => {
    // The cleanup worker rechecks activity references under a task lock.
    const [task] = await tx
      .select({ id: taskTable.id })
      .from(taskTable)
      .where(eq(taskTable.id, taskId))
      .for("share");
    if (!task) throw new HTTPException(404, { message: "Task not found" });
    await assertAssetsAvailable(tx, taskId, [...ids]);
    return insert(tx);
  });
}

export default createActivity;
