import { publishEvent } from "../../events";
import { mutateComment } from "./mutate-comment";

async function deleteComment(userId: string, id: string, workspaceId: string) {
  const { activity, projectId } = await mutateComment(
    userId,
    id,
    null,
    workspaceId,
  );
  await publishEvent("comment.deleted", { ...activity, projectId, userId });
  return activity;
}

export default deleteComment;
