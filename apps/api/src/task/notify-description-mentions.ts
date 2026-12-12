import { eq } from "drizzle-orm";
import db from "../database";
import { userTable } from "../database/schema";
import createNotification from "../notification/controllers/create-notification";
import { parseMentionIds } from "../utils/parse-mentions";

export async function notifyDescriptionMentions({
  task,
  previousDescription,
  description,
  mentionerId,
}: {
  task: { id: string; title: string };
  previousDescription: string | null | undefined;
  description: string | null | undefined;
  mentionerId: string | undefined;
}) {
  const previousMentions = new Set(parseMentionIds(previousDescription));
  const mentionedIds = parseMentionIds(description).filter(
    (id) => id !== mentionerId && !previousMentions.has(id),
  );
  if (!mentionedIds.length) return;

  const [mentioner] = mentionerId
    ? await db
        .select({ name: userTable.name })
        .from(userTable)
        .where(eq(userTable.id, mentionerId))
        .limit(1)
    : [];
  for (const mentionedId of mentionedIds) {
    try {
      await createNotification({
        userId: mentionedId,
        type: "task_mention",
        eventData: {
          taskTitle: task.title,
          mentionerName: mentioner?.name ?? null,
        },
        resourceId: task.id,
        resourceType: "task",
      });
    } catch {
      console.error("Failed to create mention notification");
    }
  }
}
