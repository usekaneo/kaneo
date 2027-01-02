import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { announceComment } from "../../activity/controllers/announce-comment";
import { insertComment } from "../../activity/controllers/insert-comment";
import { createCommentBody } from "../../comment/schema";
import { taskTable } from "../../database/schema";
import { loadTaskAssignees } from "../../task/assignees/load-task-assignees";
import {
  publishTaskMutation,
  recordTaskMutation,
} from "../../task/controllers/task-mutation-effects";
import {
  appendEmbed,
  isLegacyHtml,
  renderAttachmentEmbed,
} from "../attachment-markup";
import { serializeAttachment } from "../serialize-attachment";
import { assertUploadAllowed } from "./assert-upload-allowed";
import { finalizeTaskUpload } from "./finalize-task-upload";
import type {
  AttachmentAccess,
  AttachmentScope,
  Transaction,
} from "./lock-task-attachment-scope";

type Written = { commentId?: string; publish: () => Promise<void> };

async function addEmbedComment(
  tx: Transaction,
  { taskId, workspaceId }: AttachmentScope,
  userId: string,
  content: string,
): Promise<Written> {
  if (!createCommentBody.shape.content.safeParse(content).success)
    throw new HTTPException(400, {
      message: "The comment with its attachment is too long.",
    });
  const [task] = await tx
    .select({
      projectId: taskTable.projectId,
      title: taskTable.title,
    })
    .from(taskTable)
    .where(eq(taskTable.id, taskId));
  if (!task) throw new HTTPException(404, { message: "Task not found" });
  const { activity, user } = await insertComment(tx, {
    taskId,
    userId,
    content,
  });
  const assignees = await loadTaskAssignees(tx, [taskId]);
  return {
    commentId: activity.id,
    publish: () =>
      announceComment({
        task: {
          ...task,
          workspaceId,
          assignees: assignees.get(taskId) ?? [],
        },
        activity,
        user,
        userId,
        content,
      }),
  };
}

async function appendToDescription(
  tx: Transaction,
  { taskId, workspaceId }: AttachmentScope,
  userId: string,
  embed: (asHtml: boolean) => string,
): Promise<Written> {
  const [before] = await tx
    .select()
    .from(taskTable)
    .where(eq(taskTable.id, taskId));
  if (!before) throw new HTTPException(404, { message: "Task not found" });
  const added = embed(isLegacyHtml(before.description ?? ""));
  const description = appendEmbed(before.description, added);
  const [after] = await tx
    .update(taskTable)
    .set({ description })
    .where(eq(taskTable.id, taskId))
    .returning();
  if (!after) throw new HTTPException(404, { message: "Task not found" });
  await recordTaskMutation(tx, before, { description }, userId);
  return {
    publish: () =>
      publishTaskMutation(before, after, userId, {
        workspaceId,
        fields: ["description"],
      }),
  };
}

export async function finalizeTaskAttachment(
  access: AttachmentAccess,
  {
    key,
    placement = "comment",
    text,
    ...file
  }: {
    key: string;
    filename: string;
    contentType: string;
    size: number;
    placement?: "comment" | "description";
    text?: string;
  },
  apiUrl: string,
) {
  const { userId } = access;
  assertUploadAllowed(file.contentType, file.size);
  const { asset, written } = await finalizeTaskUpload<Written>({
    access,
    key: key.trim(),
    file,
    surface: placement,
    onInsert: (tx, inserted, scope) => {
      const embed = (asHtml: boolean) =>
        renderAttachmentEmbed({
          ...serializeAttachment(inserted, apiUrl),
          asHtml,
        });
      if (placement === "description")
        return appendToDescription(tx, scope, userId, embed);
      const intro = text?.trim() ?? "";
      const content = appendEmbed(intro, embed(isLegacyHtml(intro)));
      return addEmbedComment(tx, scope, userId, content);
    },
  });
  await written?.publish();
  return {
    attachment: serializeAttachment(asset, apiUrl),
    commentId: written?.commentId,
  };
}
