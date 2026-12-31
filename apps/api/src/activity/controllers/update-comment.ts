import { publishEvent } from "../../events";
import { mutateComment } from "./mutate-comment";

async function updateComment(
  userId: string,
  id: string,
  content: string,
  workspaceId: string,
) {
  const { activity, projectId } = await mutateComment(
    userId,
    id,
    content,
    workspaceId,
  );
  await publishEvent("comment.updated", { ...activity, projectId, userId });
  return activity;
}

export default updateComment;
