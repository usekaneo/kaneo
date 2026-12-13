import { publishEvent } from "../../events";
import { mutateComment, recordCommentMutation } from "./mutate-comment";

export async function publishCommentDeleted(
  {
    comment,
    projectId,
  }: {
    comment: Awaited<ReturnType<typeof recordCommentMutation>>["activity"];
    projectId: string | null;
  },
  userId: string,
) {
  if (projectId)
    await publishEvent("comment.deleted", { ...comment, projectId, userId });
}

async function deleteComment(userId: string, id: string, workspaceId: string) {
  const { activity, projectId } = await mutateComment(
    userId,
    id,
    null,
    workspaceId,
  );
  await publishCommentDeleted({ comment: activity, projectId }, userId);
  return activity;
}

export default deleteComment;
